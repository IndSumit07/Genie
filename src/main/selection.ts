import { execFile } from 'node:child_process'
import path from 'node:path'
import { app } from 'electron'
export function selection(clipboardFallback: boolean): Promise<string[]> {
  if (process.platform !== 'win32') return Promise.resolve([])
  const script = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'scripts', 'get-selection.ps1')
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, ...(clipboardFallback ? ['-ClipboardFallback'] : [])], { windowsHide: true, timeout: 6000, maxBuffer: 1024 * 1024 }, (error, stdout) => { try { const paths = JSON.parse(stdout.trim().replace(/^\uFEFF/, '')); resolve(error ? [] : Array.isArray(paths) ? paths : [paths]) } catch { resolve([]) } }))
}
