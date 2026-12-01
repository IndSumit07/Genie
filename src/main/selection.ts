import { execFile } from 'node:child_process'
import path from 'node:path'
import { app } from 'electron'

function startReader() {
  const script = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'scripts', 'get-selection.ps1')
  const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-WaitForShortcut'], { windowsHide: true, maxBuffer: 1024 * 1024 }, (error, stdout) => {
    if (standby?.child === child) standby = undefined
    try {
      const paths: unknown = JSON.parse(stdout.trim().replace(/^\uFEFF/, ''))
      finish(!error && Array.isArray(paths) ? paths.filter((p): p is string => typeof p === 'string') : [])
    } catch { finish([]) }
  })
  // A helper that exits before receiving its request can close stdin first.
  child.stdin?.on('error', () => child.kill())
  let finish!: (paths: string[]) => void
  const result = new Promise<string[]>(resolve => { finish = resolve })
  return { child, result }
}

let standby: ReturnType<typeof startReader> | undefined
let keepWarm = false
export function prepareSelection(enabled: boolean): void {
  keepWarm = enabled && process.platform === 'win32'
  if (keepWarm) standby ??= startReader()
  else { standby?.child.kill(); standby = undefined }
}
app.once('will-quit', () => prepareSelection(false))

export async function selection(clipboardFallback: boolean): Promise<string[]> {
  if (process.platform !== 'win32') return []
  const reader = standby ?? startReader()
  standby = undefined
  const timeout = setTimeout(() => reader.child.kill(), 6000)
  reader.child.stdin?.end(clipboardFallback ? 'clipboard\n' : 'selection\n')
  try { return await reader.result }
  finally { clearTimeout(timeout); if (keepWarm) prepareSelection(true) }
}
