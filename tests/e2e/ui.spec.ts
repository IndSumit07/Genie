import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

test.describe.configure({ mode: 'serial' })
let app: ElectronApplication, popup: Page, studio: Page, input: string
const errors: string[] = []
const nativeState = () => app.evaluate(({ BrowserWindow }) => {
  const window = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#/picker'))!
  return { visible: window.isVisible(), focused: window.isFocused(), bounds: window.getBounds() }
})
async function reopen(file = input) {
  const before = await popup.evaluate(() => window.api.windowReady())
  await app.evaluate(({ app }, file) => { app.emit('second-instance', {}, ['Genie.exe', '--convert', file], process.cwd(), {}) }, file)
  await expect.poll(async () => (await popup.evaluate(() => window.api.windowReady())).revision).toBeGreaterThan(before.revision)
  await expect.poll(async () => (await nativeState()).visible).toBe(true)
  await expect(popup.locator('.selected-panel')).toBeVisible()
}
test.beforeAll(async () => {
  await mkdir('.test-data', { recursive: true }); const dir = await mkdtemp(path.resolve('.test-data/ui-'))
  input = path.join(dir, 'Quiet morning.png')
  await sharp({ create: { width: 320, height: 180, channels: 3, background: '#b4ab97' } }).png().toFile(input)
  app = await electron.launch({ executablePath: process.env.GENIE_EXECUTABLE, args: [...(process.env.GENIE_EXECUTABLE ? [] : ['.']), '--convert', input], env: { ...process.env, GENIE_USER_DATA: path.join(dir, 'profile') }, timeout: 60000 })
  await app.firstWindow(); await expect.poll(() => app.windows().length).toBe(2)
  popup = app.windows().find(w => w.url().endsWith('#/picker'))!; studio = app.windows().find(w => w.url().endsWith('#/convert'))!
  for (const page of [popup, studio]) page.on('pageerror', e => errors.push(e.message))
})
test.afterAll(async () => { if (app) await app.close() })

test('cold context launch shows a ready picker with transparent corners and clamped bounds', async () => {
  await expect.poll(async () => (await nativeState()).visible).toBe(true)
  await expect(popup.getByText('Quiet morning.png', { exact: true })).toBeVisible()
  await expect(popup.locator('html')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const within = await app.evaluate(({ BrowserWindow, screen }) => {
    const window = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#/picker'))!, b = window.getBounds(), a = screen.getDisplayMatching(b).workArea
    return { b, a, within: b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height }
  })
  expect(within.within, JSON.stringify(within)).toBe(true)
})

test('native file chooser does not dismiss its parent, including cancel', async () => {
  for (const canceled of [true, false]) {
    await app.evaluate(({ dialog }, args) => {
      dialog.showOpenDialog = (async (parent: Electron.BrowserWindow) => {
        parent.blur(); await new Promise(resolve => setTimeout(resolve, 700))
        return { canceled: args.canceled, filePaths: args.canceled ? [] : [args.input] }
      }) as typeof dialog.showOpenDialog
    }, { canceled, input })
    const choosing = popup.evaluate(() => window.api.pickFiles())
    await new Promise(resolve => setTimeout(resolve, 400))
    expect((await nativeState()).visible).toBe(true)
    await choosing
    await expect.poll(async () => (await nativeState()).focused).toBe(true)
    await expect(popup.getByRole('button', { name: /Convert file to/ })).toBeVisible()
  }
})

test('same-file reopen resets success; an obsolete close cannot hide the new presentation', async () => {
  await popup.getByRole('button', { name: 'WEBP', exact: true }).click()
  await popup.getByRole('button', { name: /Convert file to WEBP/ }).click()
  await expect(popup.getByText('A little magic, done.', { exact: true })).toBeVisible()
  await reopen()
  await expect(popup.locator('.compact-progress')).toHaveCount(0)
  const old = await popup.evaluate(() => window.api.windowReady())
  await app.evaluate(({ app }, file) => { app.emit('second-instance', {}, ['Genie.exe', '--convert', file], process.cwd(), {}) }, input)
  await new Promise(resolve => setTimeout(resolve, 230))
  await popup.evaluate(revision => window.api.windowAction('hide', revision), old.revision)
  await expect.poll(async () => (await popup.evaluate(() => window.api.windowReady())).revision).toBeGreaterThan(old.revision)
  await popup.evaluate(revision => window.api.windowHidden(revision), old.revision)
  await new Promise(resolve => setTimeout(resolve, 500))
  expect((await nativeState()).visible).toBe(true)
  await expect(popup.locator('.app')).toHaveCSS('opacity', '1')
  await popup.screenshot({ path: 'test-results/genie-popup-charcoal.png' })
})

test('close and Escape repeatedly hide the native window; open in studio preserves selection', async () => {
  for (let i = 0; i < 3; i++) {
    if (i % 2) await popup.keyboard.press('Escape')
    else await popup.getByRole('button', { name: 'Hide to tray' }).click()
    await expect.poll(async () => (await nativeState()).visible).toBe(false)
    await reopen()
  }
  await popup.getByRole('button', { name: 'Open in studio' }).click()
  await expect.poll(async () => (await nativeState()).visible).toBe(false)
  await expect(studio.locator('.selected-file').getByText('Quiet morning.png', { exact: true })).toBeVisible()
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#/convert'))!.isVisible())).toBe(true)
})

test('transient focus loss recovers; intentional outside focus dismisses', async () => {
  await reopen()
  await app.evaluate(async ({ BrowserWindow }) => {
    const popup = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#/picker'))!
    popup.blur(); await new Promise(resolve => setTimeout(resolve, 50)); popup.focus()
  })
  await new Promise(resolve => setTimeout(resolve, 450)); expect((await nativeState()).visible).toBe(true)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#/convert'))!.focus())
  await expect.poll(async () => (await nativeState()).visible).toBe(false)
})

test('trim from popup opens the full editor with the selected video', async () => {
  const files = await studio.evaluate(() => window.api.sample())
  await reopen(files[0].path)
  await popup.getByRole('button', { name: 'Trim first' }).click()
  await expect.poll(async () => (await nativeState()).visible).toBe(false)
  await expect(studio.getByText('Your moment. Perfectly framed.')).toBeVisible()
  await expect(studio.getByRole('button', { name: /Export your moment/ })).toBeEnabled({ timeout: 30000 })
  await studio.getByRole('button', { name: /Back to your files/ }).click()
})

test('both themes cover studio and popup with legible neutral surfaces and reduced motion', async () => {
  await studio.evaluate(() => window.api.clearFiles())
  for (const theme of ['dark', 'light'] as const) {
    await studio.evaluate(async theme => { const s = await window.api.state(); await window.api.saveSettings({ ...s.settings, theme, reducedMotion: true }) }, theme)
    await expect(studio.locator('html')).toHaveAttribute('data-theme', theme)
    await studio.evaluate(() => document.fonts.ready)
    expect(await studio.evaluate(() => document.fonts.check('400 12px "Space Grotesk"') && document.fonts.check('500 35px "Sora"'))).toBe(true)
    await expect(studio.locator('body')).toHaveCSS('font-family', '"Space Grotesk", "Segoe UI", sans-serif')
    await expect(studio.locator('h1')).toHaveCSS('font-family', 'Sora, "Space Grotesk", sans-serif')
    await expect(studio.locator('.app')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(34, 34, 32)' : 'rgb(244, 243, 237)')
    const contrast = await studio.evaluate(() => {
      const style = getComputedStyle(document.documentElement)
      const luminance = (hex: string) => {
        const c = hex.trim().slice(1).match(/../g)!.map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
        return c[0] * .2126 + c[1] * .7152 + c[2] * .0722
      }
      const surface = luminance(style.getPropertyValue('--surface')), faint = luminance(style.getPropertyValue('--faint'))
      return (Math.max(surface, faint) + .05) / (Math.min(surface, faint) + .05)
    })
    expect(contrast).toBeGreaterThan(4.5)
    await studio.waitForTimeout(400)
    await expect(studio.locator('.main-content>div')).toHaveCSS('opacity', '1')
    await expect(studio.getByRole('button', { name: /Choose files/ })).toBeVisible()
    await expect(studio.locator('.drop-content')).toHaveCSS('opacity', '1')
    await studio.screenshot({ path: `test-results/genie-${theme === 'dark' ? 'charcoal' : 'ivory'}.png` })
    await reopen()
    await expect(popup.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(popup.locator('.app')).toHaveCSS('opacity', '1')
    await expect(popup.locator('.format-chip').last()).toHaveCSS('opacity', '1')
    await expect(popup.locator('.selected-panel')).toHaveCSS('opacity', '1')
    await popup.screenshot({ path: `test-results/genie-popup-${theme}.png` })
    await popup.getByRole('button', { name: 'Open in studio' }).click()
    await studio.evaluate(() => window.api.clearFiles())
  }
  expect(errors).toEqual([])
})

test('Explorer multi-selection offers both PDF layouts in the shortcut popup', async () => {
  const second = path.join(path.dirname(input), 'Afternoon.png')
  await sharp({ create: { width: 80, height: 120, channels: 3, background: '#cbbfb1' } }).png().toFile(second)
  await app.evaluate(({ app }, files) => {
    app.emit('second-instance', {}, ['Genie.exe', '--convert', ...files], process.cwd(), {})
  }, [input, second])
  await expect(popup.getByText('Afternoon.png', { exact: true })).toBeVisible()
  await popup.getByRole('button', { name: 'PDF', exact: true }).click()
  await popup.getByRole('button', { name: 'Separate PDFs' }).click()
  await expect(popup.getByRole('button', { name: 'Create 2 separate PDFs' })).toBeEnabled()
  await popup.getByRole('button', { name: 'One combined PDF' }).click()
  await popup.getByRole('button', { name: 'Create one PDF · 2 pages' }).click()
  await expect(popup.getByText('A little magic, done.', { exact: true })).toBeVisible()
})
test('shortcut shows selection feedback before focusing the ready picker', async () => {
  await reopen()
  await popup.getByRole('button', { name: 'Hide to tray' }).click()
  await expect.poll(async () => (await nativeState()).visible).toBe(false)
  const settings = (await studio.evaluate(() => window.api.state())).settings
  // Invoke the registered handler even when another installed Genie owns the OS shortcut.
  await app.evaluate(({ globalShortcut }, hotkey) => {
    const original = globalShortcut.register.bind(globalShortcut)
    globalShortcut.register = (key, callback) => {
      if (key !== hotkey) return original(key, callback)
      Object.assign(globalThis, { triggerGenieShortcut: callback })
      globalShortcut.register = original
      return true
    }
  }, settings.hotkey)
  await studio.evaluate(settings => window.api.saveSettings({ ...settings, clipboardFallback: false }), settings)
  const transitions = popup.evaluate(() => new Promise<boolean[]>(resolve => {
    const states: boolean[] = []
    const off = window.api.onNavigate(next => {
      states.push(Boolean(next.readingSelection))
      if (!next.readingSelection) { off(); resolve(states) }
    })
  }))
  await app.evaluate(() => (globalThis as typeof globalThis & { triggerGenieShortcut(): void }).triggerGenieShortcut())
  expect(await transitions).toEqual([true, false])
  await expect.poll(async () => (await nativeState()).focused).toBe(true)
  await expect(popup.getByRole('status').filter({ hasText: 'Reading selected files' })).toHaveCount(0)
  await studio.evaluate(settings => window.api.saveSettings(settings), settings)
})
test('keyboard focus pauses completion dismissal and Enter cannot submit again', async () => {
  await reopen()
  await popup.clock.install()
  await popup.getByRole('button', { name: 'WEBP', exact: true }).click()
  await popup.getByRole('button', { name: /Convert file to WEBP/ }).click()
  await expect(popup.getByText('A little magic, done.', { exact: true })).toBeVisible()
  const count = (await popup.evaluate(() => window.api.state())).jobs.length
  await popup.locator('.compact-progress').evaluate(el => { el.setAttribute('tabindex', '-1'); (el as HTMLElement).focus() })
  await expect(popup.locator('.compact-progress')).toBeFocused()
  await popup.mouse.move(4, 4); await popup.keyboard.press('Enter')
  await popup.clock.fastForward(7300)
  expect((await nativeState()).visible).toBe(true)
  expect((await popup.evaluate(() => window.api.state())).jobs.length).toBe(count)
})
