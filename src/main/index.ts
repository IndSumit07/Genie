import { app, dialog, globalShortcut, Menu, nativeImage, nativeTheme, net, protocol, Tray } from 'electron'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import log from 'electron-log'
import { initSettings, getSettings, putSettings } from './settings'
import { initDb, closeDb, getPresets } from './db'
import { initWindows, navigate, showPopup, getWindows, setQuitting } from './windows'
import { approveFiles, mediaTokens } from './files'
import { JobQueue } from './jobs/queue'
import { detectHardware } from './jobs/process'
import { broadcast, initIpc } from './ipc'
import { registerHotkeys, watchFolders, closeWatchers } from './integrations'
import { clearPreviews } from './preview'
import { initUpdates, checkUpdates } from './updates'
import { mediaResponse } from './media'
app.setName('Genie')
if (process.env.GENIE_USER_DATA) app.setPath('userData', process.env.GENIE_USER_DATA)
else if (process.env.PORTABLE_EXECUTABLE_DIR) app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'GenieData'))
protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])
const cliIndex = process.argv.indexOf('convert')
const isCli = cliIndex >= 0 && !!process.argv[cliIndex + 1] && !!process.argv[cliIndex + 2]
const lock = app.requestSingleInstanceLock()
let tray: Tray | undefined, queue: JobQueue, closing = false, debounce: ReturnType<typeof setTimeout> | undefined, contextPaths: string[] = []
let idleIcon: Electron.NativeImage | undefined, busyIcon: Electron.NativeImage | undefined, wasActive = false
function fromArgs(argv: string[]): string[] { const index = argv.indexOf('--convert'); return index >= 0 ? argv.slice(index + 1).filter(arg => !arg.startsWith('--')) : [] }
function collect(argv: string[]): void {
  if (argv.includes('convert')) return
  const files = fromArgs(argv)
  if (!files.length) { if (!argv.includes('--background')) navigate(); return }
  contextPaths.push(...files); clearTimeout(debounce)
  debounce = setTimeout(() => { const paths = contextPaths; contextPaths = []; void approveFiles(paths).then(() => { broadcast(queue); showPopup() }).catch(e => { log.error('Selection', e); navigate() }) }, 300)
}
async function quit(): Promise<void> {
  if (closing) return
  if (queue?.active()) {
    const result = await dialog.showMessageBox({ type: 'question', title: 'Jobs are still running', message: 'Finish your conversions before quitting?', buttons: ['Keep working', 'Cancel jobs and quit'], defaultId: 0, cancelId: 0 })
    if (result.response === 0) return
    queue.cancelAll(); await queue.idle()
  }
  closing = true; setQuitting(); globalShortcut.unregisterAll(); await closeWatchers(); await clearPreviews(); closeDb(); tray?.destroy(); if (isCli) app.exit(Number(process.exitCode ?? 0)); else app.quit()
}
function updateTray(): void {
  if (!tray) return
  const active = queue.list().filter(j => ['queued', 'running'].includes(j.status)).length
  if (!!active !== wasActive && idleIcon && busyIcon) { tray.setImage(active ? busyIcon : idleIcon); wasActive = !!active }
  tray.setToolTip(active ? `Genie · ${active} active job${active > 1 ? 's' : ''}` : 'Genie · A little magic for your files')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Genie', click: () => navigate() }, { label: 'Conversion history', click: () => navigate('history') },
    { label: queue.paused ? 'Resume waiting jobs' : 'Pause waiting jobs', click: () => queue.pause(!queue.paused) },
    { label: 'Pause shortcuts', type: 'checkbox', checked: getSettings().shortcutsPaused, click: item => { putSettings({ ...getSettings(), shortcutsPaused: item.checked }); registerHotkeys(queue, () => broadcast(queue)); broadcast(queue); updateTray() } },
    { type: 'separator' }, { label: 'Settings', click: () => navigate('settings') }, { label: 'Check for updates', click: () => { void checkUpdates().then(() => { broadcast(queue); navigate('settings') }) } },
    { type: 'separator' }, { label: 'Quit Genie', click: () => { void quit() } }
  ]))
}
if (!lock) { if (isCli) { process.stderr.write('Close the running Genie instance before starting a standalone CLI conversion.\n'); app.exit(1) } else app.quit() }
else {
  app.on('second-instance', (_event, argv) => collect(argv))
  app.on('window-all-closed', () => {})
  app.on('activate', () => navigate())
  app.on('before-quit', event => { if (!closing) { event.preventDefault(); void quit() } })
  app.whenReady().then(async () => {
    await mkdir(app.getPath('userData'), { recursive: true }); log.initialize(); initSettings(); initDb(); queue = new JobQueue()
    if (isCli) {
      try { const files = await approveFiles([process.argv[cliIndex + 1]]); const jobs = await queue.submit({ fileIds: files.map(f => f.id), action: 'convert', format: process.argv[cliIndex + 2].toLowerCase(), options: {} }); await queue.idle(); const job = queue.jobs.get(jobs[0].id)!; process.stdout.write(JSON.stringify({ status: job.status, output: job.output, error: job.error }) + '\n'); if (job.status !== 'completed') process.exitCode = 1; await quit() } catch (e) { process.stderr.write(String(e)); process.exitCode = 1; await quit() }
      return
    }
    nativeTheme.themeSource = getSettings().theme
    protocol.handle('media', mediaResponse)
    initWindows(); initIpc(queue, quit)
    queue.onChange = () => { broadcast(queue); updateTray() }; queue.isVisible = () => getWindows().some(w => w.isVisible())
    const iconPath = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'resources', 'icons', 'tray.png')
    let icon = nativeImage.createFromPath(iconPath)
    if (icon.isEmpty()) icon = nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
    idleIcon = icon; busyIcon = nativeImage.createFromPath(iconPath.replace('tray.png', 'tray-busy.png')); if (busyIcon.isEmpty()) busyIcon = icon
    tray = new Tray(icon); tray.on('double-click', () => navigate()); tray.on('click', () => navigate()); updateTray()
    registerHotkeys(queue, () => broadcast(queue)); await watchFolders(queue, () => broadcast(queue)); initUpdates(() => broadcast(queue))
    void detectHardware().then(value => { queue.hardware = value; broadcast(queue) })
    if (fromArgs(process.argv).length) collect(process.argv)
    else if (!process.argv.includes('--background')) navigate(getSettings().onboarded ? 'convert' : 'welcome')
  }).catch(error => { log.error(error); dialog.showErrorBox('Genie could not start', String(error)); closing = true; app.quit() })
}
process.on('unhandledRejection', error => log.error('Unhandled rejection', error))
