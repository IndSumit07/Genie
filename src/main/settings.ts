import Store from 'electron-store'
import { app } from 'electron'
import { cpus } from 'node:os'
import type { Settings } from '../shared/types'
import { settingsSchema } from '../shared/validation'
import { execFileSync } from 'node:child_process'
export const defaultSettings: Settings = {
  version: 1, hotkey: 'CommandOrControl+Alt+C', theme: 'dark', outputRule: 'subfolder', outputFolder: '',
  startOnLogin: false, notifications: true, sound: false, reducedMotion: false, concurrency: Math.max(1, Math.min(2, Math.floor(cpus().length / 2))),
  onboarded: false, contextMenu: false, clipboardFallback: false, lastFormats: {}, watchFolders: [], shortcutsPaused: false,
  tools: { pandoc: '', libreoffice: '', whisper: '', whisperModel: '', realesrgan: '', rembg: '' }, autoUpdate: false
}
let store: Store<{ preferences: Settings }>
export function initSettings(): void {
  store = new Store({ name: 'settings', cwd: app.getPath('userData'), defaults: { preferences: defaultSettings } })
  if (app.isPackaged && process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_DIR) {
    const settings = getSettings(); settings.startOnLogin = app.getLoginItemSettings().openAtLogin
    try { const entry = execFileSync('reg.exe', ['query', 'HKCU\\Software\\Classes\\*\\shell\\Genie\\command', '/ve'], { windowsHide: true, timeout: 3000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); settings.contextMenu = entry.toLowerCase().includes(process.execPath.toLowerCase()) } catch { settings.contextMenu = false }
    putSettings(settings)
  }
}
export function getSettings(): Settings {
  const raw = store.get('preferences'), merged = { ...defaultSettings, ...raw, tools: { ...defaultSettings.tools, ...raw?.tools }, version: 1 }
  const parsed = settingsSchema.safeParse(merged)
  return parsed.success ? parsed.data as Settings : defaultSettings
}
export function putSettings(settings: Settings): void { store.set('preferences', settingsSchema.parse(settings) as Settings) }
