import { readFileSync } from 'node:fs'
const manifest = JSON.parse(readFileSync(new URL('../src/release-info.json', import.meta.url), 'utf8')) as { version: string; artifacts: { file: string; sha256: string }[] }
import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test('selected sample images become ordered pages of a downloadable PDF', async ({ page }) => {
  await page.goto('/#experience')
  const demo = page.getByRole('region', { name: 'Images to one PDF' })
  await demo.getByRole('button', { name: 'Cover', exact: true }).click()
  await demo.getByRole('button', { name: 'Ivory studio', exact: true }).click()
  await demo.getByRole('button', { name: 'Cover', exact: true }).click()
  const dimensions = await demo.locator('img').evaluateAll(images => Promise.all(images.map(async node => {
    const img = node as HTMLImageElement
    await img.decode()
    return { width: img.naturalWidth, height: img.naturalHeight }
  })))
  await demo.getByRole('button', { name: 'Create PDF' }).click()
  await expect(demo.getByRole('status')).toHaveText('1 PDF · 3 pages')
  const downloading = page.waitForEvent('download')
  await demo.getByRole('link', { name: 'Save PDF' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('Genie samples.pdf')
  const pdf = await PDFDocument.load(readFileSync((await download.path())!))
  expect(pdf.getPages().map(p => p.getSize())).toEqual([dimensions[1], dimensions[2], dimensions[0]])
  await demo.getByRole('button', { name: 'Choose images again' }).click()
  await expect(demo.getByRole('button', { name: 'Create PDF' })).toBeEnabled()
})

test('desktop presentation, local typography, themes, and no overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  await page.goto('/'); await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('heading', { name: /A little magic. A lot less file friction./ })).toBeVisible()
  expect(await page.evaluate(() => document.fonts.check('400 16px "Space Grotesk"') && document.fonts.check('500 50px "Sora"'))).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.waitForTimeout(900); await page.screenshot({ path: 'test-results/website-dark.png' })
  await page.getByRole('button', { name: 'Switch to light theme' }).click(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.screenshot({ path: 'test-results/website-light.png' })
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Pause motion' }).click(); await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
  expect(errors).toEqual([])
})

test('shortcut, format changes, real keyboard Enter, replay, and cancel', async ({ page }) => {
  await page.goto('/#experience'); const demo = page.getByLabel('Interactive shortcut demo')
  await demo.getByRole('button', { name: /Cover image.png/ }).click()
  await page.keyboard.press('Control+Alt+c')
  await expect(demo.getByRole('button', { name: 'Convert to WEBP' })).toBeVisible()
  await demo.getByRole('button', { name: 'AVIF', exact: true }).click()
  await demo.getByRole('button', { name: 'Convert to AVIF' }).focus(); await page.keyboard.press('Enter')
  await expect(demo.getByText('A little magic, done.', { exact: true })).toBeVisible()
  await expect(demo.getByText('Cover image.avif', { exact: true })).toBeVisible()
  await demo.getByRole('button', { name: 'Try another file' }).click()
  await demo.getByRole('button', { name: /Voice memo.wav/ }).click(); await demo.getByRole('button', { name: 'Try Ctrl Alt C' }).click()
  await expect(demo.getByRole('button', { name: 'Convert to MP3' })).toBeVisible(); await page.keyboard.press('Escape')
  await expect(demo.locator('.demo-picker')).toHaveCount(0)
  await expect(demo.getByRole('button', { name: 'Try Ctrl Alt C' })).toBeFocused()
  await demo.getByRole('button', { name: 'Reset demo' }).click(); await expect(demo.getByRole('button', { name: /Morning edit.mov/ })).toHaveAttribute('aria-pressed', 'true')
})

test('tool widgets respond and tabs work with the keyboard', async ({ page }) => {
  await page.goto('/#toolkit')
  await page.getByLabel('Timeline preview keyboard controls').focus()
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('i')
  await expect(page.getByLabel('Trim start', { exact: true })).toHaveValue('2.5')
  await page.getByLabel('Trim start', { exact: true }).fill('3'); await expect(page.locator('.clip-length')).toHaveText('6.0s selected')
  await page.getByRole('button', { name: 'Play timeline preview' }).click(); await expect(page.getByRole('button', { name: 'Pause timeline preview' })).toBeVisible()
  await page.getByRole('tab', { name: 'Images', exact: true }).click(); await page.getByLabel('Export width').fill('800'); await expect(page.locator('.size-label')).toHaveText('800 × 600')
  await page.getByRole('tab', { name: 'Images', exact: true }).focus(); await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Documents', exact: true })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: 'Change page order' }).click(); await expect(page.locator('.paper-page').first()).toContainText('Appendix')
  await page.getByRole('tab', { name: 'Everyday files', exact: true }).click(); await page.getByRole('checkbox').first().uncheck(); await expect(page.locator('.archive-drawing')).toContainText('2 items')
})

test('download chooser, hashes, dialogs and focus return work', async ({ page, request }) => {
  await page.goto('/'); const trigger = page.getByRole('button', { name: 'Get Genie for Windows', exact: true })
  await trigger.click(); const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Make room for Genie.' })).toBeVisible()
  const setup = dialog.getByRole('link', { name: 'Download Setup', exact: true }); await expect(setup).toHaveAttribute('href', new RegExp(`Genie-${manifest.version}-x64-Setup.exe`))
  const head = await request.head((await setup.getAttribute('href'))!); expect(head.status()).toBe(200); expect(head.headers()['content-type']).toBe('application/octet-stream'); expect(Number(head.headers()['content-length'])).toBeGreaterThan(100000000)
  await dialog.getByText('Verify SHA-256', { exact: true }).first().click(); await expect(dialog.locator('code').first()).toHaveText(manifest.artifacts.find(a => a.file.endsWith('-Setup.exe'))!.sha256)
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused()
  await page.getByRole('button', { name: 'Release notes', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText(`Genie ${manifest.version}`); await page.getByRole('button', { name: 'Close dialog' }).click()
  await page.getByRole('button', { name: 'Privacy', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('do not read or upload your files')
})

test('small phones retain navigation and complete demo without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 }); await page.goto('/')
  await page.waitForTimeout(700); await page.screenshot({ path: 'test-results/website-mobile.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Open navigation' }).click(); await page.getByRole('link', { name: 'The flow', exact: true }).click(); await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible()
  const demo = page.getByLabel('Interactive shortcut demo'); await demo.getByRole('button', { name: 'Try Ctrl Alt C' }).click(); await demo.getByRole('button', { name: 'Convert to MP4' }).click()
  await expect(demo.getByText('A little magic, done.', { exact: true })).toBeVisible()
  await demo.screenshot({ path: 'test-results/website-mobile-demo.png' })
  await page.getByRole('button', { name: 'Get Genie', exact: true }).click(); await expect(page.getByRole('dialog')).toBeVisible()
  expect(await page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('FAQ and screenshot modal are accessible; reduced motion stops decorative loops', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/#questions')
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
  await expect(page.locator('.doc-video')).toHaveCSS('animation-name', 'none')
  const question = page.getByRole('button', { name: 'Are the demos converting my files?' }); await question.click(); await expect(question).toHaveAttribute('aria-expanded', 'true'); await expect(page.getByRole('region', { name: 'Are the demos converting my files?' })).toContainText('never reads or uploads')
  await page.getByRole('button', { name: 'Enlarge real desktop app screenshot' }).click(); await expect(page.getByRole('dialog').locator('img')).toBeVisible(); await page.keyboard.press('Escape')
})

test('hero exports an actual JPEG with the selected quality', async ({ page }) => {
  await page.goto('/')
  const sample = page.locator('.live-sample')
  await sample.getByRole('button', { name: 'JPG', exact: true }).click()
  await sample.getByRole('button', { name: 'Fine-tune' }).click()
  await sample.getByRole('slider').fill('65')
  await sample.getByRole('button', { name: 'Convert sample to JPG' }).click()
  const save = sample.getByRole('link', { name: 'Save JPG' })
  await expect(save).toBeFocused()
  expect(await save.evaluate(async link => {
    const blob = await (await fetch((link as HTMLAnchorElement).href)).blob()
    const bytes = new Uint8Array(await blob.slice(0, 3).arrayBuffer())
    return Array.from(bytes)
  })).toEqual([255, 216, 255])
  await sample.getByRole('button', { name: 'Try another format' }).click()
  await expect(sample.getByRole('button', { name: 'Convert sample to JPG' })).toBeVisible()
})

test('find Office conversions and play either film on demand', async ({ page }) => {
  await page.goto('/#directory')
  const directory = page.locator('#directory')
  await directory.getByRole('searchbox').fill('xlsx')
  await expect(directory.getByRole('status')).toHaveText('1 of 10 groups')
  await directory.getByText('Spreadsheets', { exact: true }).click()
  await expect(directory.getByText(/first worksheet/)).toBeVisible()
  for (const [label, duration] of [['Launch film', 43], ['Tool walkthrough', 99]] as const) {
    await page.getByRole('button', { name: label, exact: true }).click()
    const video = page.locator('.genie-film')
    await video.evaluate(async element => { const film = element as HTMLVideoElement; film.muted = true; await film.play() })
    await expect.poll(() => video.evaluate(el => (el as HTMLVideoElement).duration)).toBeCloseTo(duration, 0)
    await expect.poll(() => video.evaluate(el => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(0)
  }
})
