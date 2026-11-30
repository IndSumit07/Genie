import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { access, mkdir, readFile, statfs, writeFile, rm } from 'node:fs/promises'
import { constants, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import log from 'electron-log'
import type { AppState, Diagnostic, Settings } from '../shared/types'
import { pluginSchema, presetSchema, settingsSchema } from '../shared/validation'
import { approveFiles, clearFiles, removeFile, selectedFiles } from './files'
import { clearHistory, getPlugins, getPresets, savePlugins, savePresets } from './db'
import { getSettings, putSettings } from './settings'
import { contextMenu, registerHotkeys, shortcutError, watchFolders } from './integrations'
import { getStudio, getWindows, navigate, openStudio, rendererReady, rendererPresented, rendererHidden, requestDismiss, withNativeDialog } from './windows'
import { preview, releasePreview } from './preview'
import { binary, encode, run } from './jobs/process'
import { checkUpdates, updateMessage } from './updates'
import type { JobQueue } from './jobs/queue'
import { selection } from './selection'
const idSchema = z.string().uuid()
export function state(queue: JobQueue): AppState { return { files: selectedFiles, jobs: queue.list(), settings: getSettings(), presets: getPresets(), paused: queue.paused, version: app.getVersion(), hardware: queue.hardware, shortcutError, updateMessage, plugins: getPlugins() } }
export function broadcast(queue: JobQueue): void { const data = state(queue); for (const window of getWindows()) window.webContents.send('app:state', data) }
export async function diagnostics(queue: JobQueue): Promise<Diagnostic[]> {
  const result: Diagnostic[] = [], settings = getSettings()
  result.push({ name: 'Global shortcut', status: shortcutError ? 'error' : settings.shortcutsPaused ? 'warning' : 'ok', detail: shortcutError || (settings.shortcutsPaused ? 'Shortcuts are paused.' : `${settings.hotkey} is registered.`) })
  try { await run(binary('ffmpeg'), ['-version'], { timeout: 10000 }); result.push({ name: 'FFmpeg engine', status: 'ok', detail: 'Bundled conversion engine is ready.' }) } catch { result.push({ name: 'FFmpeg engine', status: 'error', detail: 'Reinstall Genie to restore the bundled engine.' }) }
  try { await run(binary('ffprobe'), ['-version'], { timeout: 10000 }); result.push({ name: 'Media inspection', status: 'ok', detail: 'FFprobe is ready.' }) } catch { result.push({ name: 'Media inspection', status: 'error', detail: 'FFprobe is unavailable.' }) }
  const selected = await selection(false)
  result.push({ name: 'Explorer selection', status: selected.length ? 'ok' : 'warning', detail: selected.length ? 'Selected files detected.' : 'No foreground Explorer selection. Select a file in Explorer and press the shortcut; file browsing and drop are also available.' })
  const dir = settings.outputRule === 'custom' ? settings.outputFolder : app.getPath('userData')
  try { if (!dir) throw new Error(); await access(dir, constants.W_OK); const disk = await statfs(dir); result.push({ name: 'Output storage', status: disk.bavail * disk.bsize > 100_000_000 ? 'ok' : 'warning', detail: `${Math.round(disk.bavail * disk.bsize / 1e9)} GB available. ${settings.outputRule === 'custom' ? 'Custom folder is writable.' : 'Each source folder is checked when a job starts.'}` }) } catch { result.push({ name: 'Output storage', status: 'error', detail: 'Choose a writable output folder in Preferences.' }) }
  result.push({ name: 'Video acceleration', status: 'ok', detail: queue.hardware === 'libx264' ? 'Reliable CPU encoding. No compatible hardware encoder detected.' : `${queue.hardware} is ready; CPU fallback is enabled.` })
  result.push({ name: 'Start with Windows', status: 'ok', detail: app.getLoginItemSettings().openAtLogin ? 'Enabled.' : 'Disabled.' })
  for (const [key, value] of Object.entries(settings.tools)) if (value) result.push({ name: `Local pack: ${key}`, status: existsSync(value) ? 'ok' : 'error', detail: existsSync(value) ? 'Configured file is available.' : 'Configured file is missing; select it again.' })
  return result
}
export function initIpc(queue: JobQueue, quit: () => Promise<void>): void {
  const changed = (): void => broadcast(queue)
  const handle = (channel: string, callback: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown): void => {
    ipcMain.handle(channel, (event, ...args) => {
      const trusted = getWindows().some(w => w.webContents === event.sender)
      if (!trusted || event.senderFrame !== event.sender.mainFrame) throw new Error('Untrusted IPC sender.')
      return callback(event, ...args)
    })
  }
  handle('app:state', () => state(queue))
  handle('files:pick', async event => { const window = BrowserWindow.fromWebContents(event.sender)!; return withNativeDialog(window, async () => { const result = await dialog.showOpenDialog(window, { title: 'Choose files for Genie', properties: ['openFile', 'multiSelections'] }); if (result.canceled) return selectedFiles; const files = await approveFiles(result.filePaths, true); changed(); return files }) })
  handle('files:drop', async (_event, paths) => { const files = await approveFiles(z.array(z.string().min(1).max(32768)).max(500).parse(paths), true); changed(); return files })
  handle('files:remove', (_event, id) => { removeFile(idSchema.parse(id)); changed() })
  handle('files:clear', () => { clearFiles(); changed() })
  handle('job:start', (_event, request) => queue.submit(request))
  handle('job:cancel', (_event, id) => queue.cancel(idSchema.parse(id)))
  handle('job:retry', (_event, id) => queue.retry(idSchema.parse(id)))
  handle('queue:pause', (_event, paused) => queue.pause(z.boolean().parse(paused)))
  handle('settings:save', async (_event, raw) => {
    const next = settingsSchema.parse(raw) as Settings, previous = getSettings()
    if (next.outputRule === 'custom') { if (!next.outputFolder || !path.isAbsolute(next.outputFolder)) throw new Error('Choose an absolute output folder.'); await access(next.outputFolder, constants.W_OK) }
    if (next.watchFolders.some(f => f.enabled) && next.outputRule === 'alongside') throw new Error('Watch folders need a Converted subfolder or a separate custom output folder to avoid conversion loops.')
    if (next.hotkey !== previous.hotkey) {
      const { globalShortcut } = await import('electron')
      if (!globalShortcut.isRegistered(next.hotkey)) { let works = false; try { works = globalShortcut.register(next.hotkey, () => {}) } catch { /* invalid shortcut */ } if (!works) throw new Error('That shortcut is unavailable. Try a different combination.'); globalShortcut.unregister(next.hotkey) }
    }
    if (next.contextMenu !== previous.contextMenu) await contextMenu(next.contextMenu)
    if (next.startOnLogin !== previous.startOnLogin) {
      if (!app.isPackaged && next.startOnLogin) throw new Error('Start with Windows is available after installing Genie.')
      app.setLoginItemSettings({ openAtLogin: next.startOnLogin, args: ['--background'] })
    }
    putSettings(next); nativeTheme.themeSource = next.theme; queue.setConcurrency(next.concurrency); registerHotkeys(queue, changed); await watchFolders(queue, changed); if (next.autoUpdate && !previous.autoUpdate) void checkUpdates().then(changed); changed(); return next
  })
  handle('presets:save', (_event, presets) => { savePresets(z.array(presetSchema).max(100).parse(presets)); registerHotkeys(queue, changed); changed() })
  handle('dialog:folder', async event => { const window = BrowserWindow.fromWebContents(event.sender)!; return withNativeDialog(window, async () => { const result = await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] }); return result.filePaths[0] ?? null }) })
  handle('dialog:tool', async (event, key) => { z.enum(['pandoc', 'libreoffice', 'whisper', 'whisperModel', 'realesrgan', 'rembg']).parse(key); const window = BrowserWindow.fromWebContents(event.sender)!; return withNativeDialog(window, async () => { const result = await dialog.showOpenDialog(window, { title: `Locate ${key}`, properties: ['openFile'], filters: key === 'whisperModel' ? [{ name: 'Model', extensions: ['bin', 'gguf'] }] : [{ name: 'Executable', extensions: ['exe'] }] }); return result.filePaths[0] ?? null }) })
  handle('output:show', async (_event, id, open) => { const job = queue.jobs.get(idSchema.parse(id)); if (job?.status !== 'completed' || !job.output) throw new Error('The output is not ready.'); if (open === true) { const error = await shell.openPath(job.output); if (error) throw new Error(error) } else shell.showItemInFolder(job.output) })
  handle('media:preview', (_event, id, forceProxy) => preview(idSchema.parse(id), forceProxy === true))
  handle('media:release', (_event, id) => releasePreview(idSchema.parse(id)))
  handle('diagnostics:run', () => diagnostics(queue))
  handle('diagnostics:copy', async (_event, includePaths) => { const checks = await diagnostics(queue); clipboard.writeText(JSON.stringify({ app: `Genie ${app.getVersion()}`, os: `${os.type()} ${os.release()} ${os.arch()}`, electron: process.versions.electron, checks, recentErrors: queue.list().filter(j => j.status === 'failed').slice(0, 10).map(j => ({ id: j.id, error: includePaths === true ? j.details : 'Conversion failed; detailed error excluded for privacy.', ...(includePaths === true ? { files: j.inputs.map(f => f.path) } : {}) })) }, null, 2)) })
  handle('clipboard:text', (_event, text) => clipboard.writeText(z.string().max(100000).parse(text)))
  handle('logs:open', () => shell.openPath(path.dirname(log.transports.file.getFile().path)))
  handle('history:clear', () => { clearHistory(); for (const [id, job] of queue.jobs) if (!['queued', 'running'].includes(job.status)) queue.jobs.delete(id); changed() })
  handle('files:sample', async () => {
    const folder = path.join(app.getPath('userData'), 'samples'); await mkdir(folder, { recursive: true }); const file = path.join(folder, 'A little magic.mp4')
    if (!existsSync(file)) await encode(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file])
    const files = await approveFiles([file]); changed(); return files
  })
  handle('updates:check', async () => { const message = await checkUpdates(); changed(); return message })
  handle('plugins:import', async event => {
    const window = BrowserWindow.fromWebContents(event.sender)!, result = await dialog.showOpenDialog(window, { title: 'Import a local converter manifest', properties: ['openFile'], filters: [{ name: 'Genie plugin', extensions: ['json'] }] })
    if (!result.filePaths[0]) return null
    const plugin = pluginSchema.parse(JSON.parse(await readFile(result.filePaths[0], 'utf8')))
    plugin.executable = path.resolve(path.dirname(result.filePaths[0]), plugin.executable)
    if (!plugin.executable.toLowerCase().endsWith('.exe')) throw new Error('Plugins must use a local executable (.exe).')
    await access(plugin.executable)
    const choice = await dialog.showMessageBox(window, { type: 'question', title: `Add ${plugin.name}?`, message: 'This plugin runs a local program with your Windows permissions.', detail: `${plugin.description}\n\nExecutable: ${plugin.executable}\nArguments: ${JSON.stringify(plugin.args)}`, buttons: ['Cancel', 'Trust and add'], defaultId: 0, cancelId: 0 })
    if (choice.response !== 1) return null
    savePlugins([...getPlugins().filter(p => p.id !== plugin.id), plugin]); changed(); return plugin
  })
  handle('plugins:remove', (_event, id) => { savePlugins(getPlugins().filter(p => p.id !== z.string().parse(id))); changed() })
  const revisionSchema = z.number().int().min(0)
  handle('window:ready', event => rendererReady(BrowserWindow.fromWebContents(event.sender)!))
  handle('window:presented', (event, revision) => rendererPresented(BrowserWindow.fromWebContents(event.sender)!, revisionSchema.parse(revision)))
  handle('window:hidden', (event, revision) => rendererHidden(BrowserWindow.fromWebContents(event.sender)!, revisionSchema.parse(revision)))
  handle('window:studio', (event, page) => openStudio(BrowserWindow.fromWebContents(event.sender)!, z.enum(['convert', 'tools', 'queue', 'history', 'presets', 'settings', 'trim', 'welcome']).parse(page)))
  handle('window:action', (event, action, revision) => { const window = BrowserWindow.fromWebContents(event.sender)!; switch (z.enum(['hide', 'minimize', 'maximize', 'quit']).parse(action)) { case 'hide': requestDismiss(window, revisionSchema.parse(revision)); break; case 'minimize': window.minimize(); break; case 'maximize': if (window.isMaximized()) window.unmaximize(); else window.maximize(); break; case 'quit': return quit() } })
}
