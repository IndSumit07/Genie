import updater from 'electron-updater'
import { app } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import log from 'electron-log'
import { getSettings } from './settings'
const { autoUpdater } = updater
export let updateMessage = 'Updates are opt-in. Conversion always works offline.'
export function initUpdates(changed: () => void): void {
  autoUpdater.logger = log; autoUpdater.autoDownload = true; autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', () => { updateMessage = 'Downloading an update in the background…'; changed() })
  autoUpdater.on('update-not-available', () => { updateMessage = 'You are using the latest available version.'; changed() })
  autoUpdater.on('update-downloaded', () => { updateMessage = 'Update ready. It will install when Genie quits after your jobs finish.'; changed() })
  autoUpdater.on('error', () => { updateMessage = 'The update server is unavailable. Your offline tools are ready.'; changed() })
  if (getSettings().autoUpdate) void checkUpdates()
  const timer = setInterval(() => { if (getSettings().autoUpdate) void checkUpdates() }, 6 * 3600_000); timer.unref()
}
export async function checkUpdates(): Promise<string> {
  if (!app.isPackaged || !existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return updateMessage = 'No release server is configured for this development build.'
  try { await autoUpdater.checkForUpdates(); return updateMessage } catch { return updateMessage = 'Could not reach the update server. Try again when online.' }
}
