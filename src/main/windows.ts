import { BrowserWindow, nativeTheme, screen } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page, WindowPresentation } from '../shared/types'

interface WindowState {
  presentation: WindowPresentation
  ready: boolean
  wantsShow: boolean
  closing?: number
  dialogs: number
  blurTimer?: ReturnType<typeof setTimeout>
  hideTimer?: ReturnType<typeof setTimeout>
}
const states = new Map<number, WindowState>()
const bundleDirectory = path.dirname(fileURLToPath(import.meta.url))
let studio: BrowserWindow | undefined, popup: BrowserWindow | undefined
export let quitting = false
export function setQuitting(): void { quitting = true }
function stateFor(window: BrowserWindow): WindowState {
  const state = states.get(window.id)
  if (!state) throw new Error('This window is no longer available.')
  return state
}
function cancelTimers(state: WindowState): void { clearTimeout(state.blurTimer); clearTimeout(state.hideTimer) }
function create(compact: boolean): BrowserWindow {
  const area = screen.getPrimaryDisplay().workArea
  const window = new BrowserWindow({
    width: Math.min(compact ? 490 : 1240, area.width), height: Math.min(compact ? 640 : 840, area.height),
    minWidth: Math.min(compact ? 320 : 980, area.width), minHeight: Math.min(compact ? 320 : 700, area.height),
    show: false, frame: false, transparent: compact,
    backgroundColor: compact ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#222220' : '#f4f3ed',
    alwaysOnTop: compact, skipTaskbar: compact, resizable: !compact, title: 'Genie', autoHideMenuBar: true,
    webPreferences: { preload: path.join(bundleDirectory, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false }
  })
  const state: WindowState = { presentation: { revision: 0, page: 'convert' }, ready: false, wantsShow: false, dialogs: 0 }
  states.set(window.id, state)
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.on('will-attach-webview', event => event.preventDefault())
  window.webContents.on('did-start-loading', () => { state.ready = false })
  window.on('close', event => { if (!quitting) { event.preventDefault(); requestDismiss(window, state.presentation.revision) } })
  window.on('closed', () => { cancelTimers(state); states.delete(window.id) })
  if (compact) {
    window.on('focus', () => clearTimeout(state.blurTimer))
    window.on('blur', () => {
      if (state.presentation.readingSelection || state.dialogs || !window.isVisible()) return
      clearTimeout(state.blurTimer)
      const revision = state.presentation.revision
      state.blurTimer = setTimeout(() => {
        if (!window.isDestroyed() && !window.isFocused() && !state.dialogs && state.presentation.revision === revision) requestDismiss(window, revision)
      }, 180)
    })
  }
  const hash = compact ? '/picker' : '/convert'
  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/#${hash}`)
  else void window.loadFile(path.join(bundleDirectory, '../renderer/index.html'), { hash })
  return window
}
export function initWindows(): void { studio = create(false); popup = create(true) }
export function getWindows(): BrowserWindow[] { return [studio, popup].filter((w): w is BrowserWindow => !!w && !w.isDestroyed()) }
export function getStudio(): BrowserWindow { if (!studio || studio.isDestroyed()) studio = create(false); return studio }
function present(window: BrowserWindow, page: Page, readingSelection = false): void {
  const state = stateFor(window)
  cancelTimers(state); state.closing = undefined; state.wantsShow = true
  state.presentation = { revision: state.presentation.revision + 1, page, readingSelection }
  if (state.ready) window.webContents.send('navigate', state.presentation)
}
// Subscribe, receive the latest presentation, paint it, then show the native window.
export function rendererReady(window: BrowserWindow): WindowPresentation {
  const state = stateFor(window); state.ready = true; return state.presentation
}
export function rendererPresented(window: BrowserWindow, revision: number): void {
  const state = stateFor(window)
  if (revision !== state.presentation.revision || state.closing !== undefined || !state.wantsShow) return
  state.wantsShow = false
  if (window.isMinimized()) window.restore()
  if (state.presentation.readingSelection) window.showInactive()
  else { window.show(); window.focus() }
}
export function requestDismiss(window: BrowserWindow, revision: number): void {
  const state = stateFor(window)
  if (revision !== state.presentation.revision || state.dialogs || state.closing !== undefined) return
  state.closing = revision; window.webContents.send('window:dismiss', revision)
  // A stalled renderer must not leave an unresponsive always-on-top popup behind.
  state.hideTimer = setTimeout(() => { if (!window.isDestroyed()) rendererHidden(window, revision) }, 350)
}
export function rendererHidden(window: BrowserWindow, revision: number): void {
  const state = stateFor(window)
  if (revision !== state.presentation.revision || state.closing !== revision || state.dialogs) return
  cancelTimers(state); state.closing = undefined; state.wantsShow = false; window.hide(); state.presentation.readingSelection = false
}
export async function withNativeDialog<T>(window: BrowserWindow, operation: () => Promise<T>): Promise<T> {
  const state = stateFor(window); clearTimeout(state.blurTimer); state.dialogs++
  try { return await operation() }
  finally { state.dialogs--; if (!window.isDestroyed() && window.isVisible() && state.closing === undefined) window.focus() }
}
export function navigate(page: Page = 'convert'): void { present(getStudio(), page) }
export function openStudio(window: BrowserWindow, page: Page): void {
  if (window === popup) requestDismiss(window, stateFor(window).presentation.revision)
  navigate(page)
}
export function showPopup(readingSelection = false): number {
  if (!popup || popup.isDestroyed()) popup = create(true)
  const point = screen.getCursorScreenPoint(), area = screen.getDisplayNearestPoint(point).workArea
  // Leave room for native DPI rounding and the window's soft outer shadow.
  const inset = 6, width = Math.min(490, area.width - inset * 2), height = Math.min(640, area.height - inset * 2)
  popup.setMinimumSize(Math.min(320, width), Math.min(320, height))
  popup.setBounds({ width, height, x: Math.max(area.x + inset, Math.min(point.x - 30, area.x + area.width - width - inset)), y: Math.max(area.y + inset, Math.min(point.y + 12, area.y + area.height - height - inset)) })
  popup.setFocusable(!readingSelection)
  present(popup, 'convert', readingSelection)
  return stateFor(popup).presentation.revision
}

export function isPendingSelection(revision: number): boolean {
  if (!popup || popup.isDestroyed()) return false
  const state = stateFor(popup)
  return state.presentation.revision === revision && !!state.presentation.readingSelection && state.closing === undefined
}
