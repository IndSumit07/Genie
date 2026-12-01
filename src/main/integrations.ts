import { app, globalShortcut } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import log from 'electron-log'
import { getSettings } from './settings'
import { getPresets } from './db'
import { selection, prepareSelection } from './selection'
import { approveFiles, setSelectedFiles } from './files'
import { showPopup, isPendingSelection } from './windows'
import type { JobQueue } from './jobs/queue'
const exec = promisify(execFile)
let busy = false
export let shortcutError: string | undefined
export function registerHotkeys(queue: JobQueue, changed: () => void): void {
  globalShortcut.unregisterAll(); shortcutError = undefined
  const settings = getSettings()
  prepareSelection(!settings.shortcutsPaused)
  if (settings.shortcutsPaused) return
  const bind = (hotkey: string, action: () => Promise<void>): void => {
    try { if (!globalShortcut.register(hotkey, () => { if (busy) return; busy = true; void action().catch(e => { log.warn('Shortcut failed', e); showPopup() }).finally(() => { busy = false }) })) shortcutError = `The shortcut ${hotkey} is already in use. Choose another combination.` } catch { shortcutError = `The shortcut ${hotkey} is not valid.` }
  }
  bind(settings.hotkey, async () => {
    const capture = selection(settings.clipboardFallback)
    const revision = showPopup(true)
    try {
      const files = await approveFiles(await capture, false, false)
      if (isPendingSelection(revision)) setSelectedFiles(files)
    } catch (error) {
      if (isPendingSelection(revision)) setSelectedFiles([])
      log.warn('Could not read shortcut selection', error)
    } finally {
      if (isPendingSelection(revision)) { changed(); showPopup() }
    }
  })
  for (const preset of getPresets().filter(p => p.hotkey)) bind(preset.hotkey!, async () => { const files = await approveFiles(await selection(settings.clipboardFallback)); changed(); showPopup(); if (files.length && files.every(f => preset.kinds.includes(f.kind))) await queue.submit({ fileIds: files.map(f => f.id), action: preset.action, format: preset.format, options: preset.options }) })
}
export async function contextMenu(enabled: boolean): Promise<void> {
  if (process.platform !== 'win32') return
  if (process.env.PORTABLE_EXECUTABLE_DIR && enabled) throw new Error('Context-menu integration is available in the installed edition.')
  const key = 'HKCU\\Software\\Classes\\*\\shell\\Genie'
  if (enabled) {
    await exec('reg.exe', ['add', key, '/ve', '/d', 'Convert with Genie', '/f'], { windowsHide: true })
    await exec('reg.exe', ['add', key, '/v', 'Icon', '/d', process.execPath, '/f'], { windowsHide: true })
    const command = app.isPackaged ? `"${process.execPath}" --convert "%1"` : `"${process.execPath}" "${app.getAppPath()}" --convert "%1"`
    await exec('reg.exe', ['add', `${key}\\command`, '/ve', '/d', command, '/f'], { windowsHide: true })
  } else { try { await exec('reg.exe', ['delete', key, '/f'], { windowsHide: true }) } catch { /* already absent */ } }
}
let watchers: FSWatcher[] = []
export async function watchFolders(queue: JobQueue, changed: () => void): Promise<void> {
  await Promise.all(watchers.map(w => w.close())); watchers = []
  const settings = getSettings()
  for (const folder of settings.watchFolders.filter(f => f.enabled)) {
    if (settings.outputRule === 'alongside' || (settings.outputRule === 'custom' && path.resolve(settings.outputFolder).toLowerCase() === path.resolve(folder.path).toLowerCase())) { log.warn('Watch folder needs a separate output directory.'); continue }
    const watcher = chokidar.watch(folder.path, { depth: 0, ignoreInitial: true, ignored: p => path.basename(p).startsWith('.') || path.basename(p) === 'Converted', awaitWriteFinish: { stabilityThreshold: 2000, pollInterval: 250 } })
    watcher.on('add', file => { void (async () => { const preset = getPresets().find(p => p.id === folder.presetId); if (!preset) return; const files = await approveFiles([file], false, false); if (files[0] && preset.kinds.includes(files[0].kind)) await queue.submit({ fileIds: [files[0].id], action: preset.action, format: preset.format, options: preset.options }); changed() })().catch(e => log.warn('Watch folder', e)) })
    watcher.on('error', e => log.warn('Watch folder', e)); watchers.push(watcher)
  }
}
export async function closeWatchers(): Promise<void> { await Promise.all(watchers.map(w => w.close())) }
