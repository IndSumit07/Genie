import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { GenieAPI } from '../shared/types'
const listen = <T>(channel: string, callback: (value: T) => void): (() => void) => { const handler = (_event: Electron.IpcRendererEvent, value: T): void => callback(value); ipcRenderer.on(channel, handler); return () => ipcRenderer.removeListener(channel, handler) }
const api: GenieAPI = {
  state: () => ipcRenderer.invoke('app:state'), pickFiles: () => ipcRenderer.invoke('files:pick'), addDroppedFiles: files => ipcRenderer.invoke('files:drop', files.map(f => webUtils.getPathForFile(f)).filter(Boolean)),
  removeFile: id => ipcRenderer.invoke('files:remove', id), clearFiles: () => ipcRenderer.invoke('files:clear'), startJob: request => ipcRenderer.invoke('job:start', request),
  cancelJob: id => ipcRenderer.invoke('job:cancel', id), retryJob: id => ipcRenderer.invoke('job:retry', id), pauseQueue: paused => ipcRenderer.invoke('queue:pause', paused),
  saveSettings: settings => ipcRenderer.invoke('settings:save', settings), savePresets: presets => ipcRenderer.invoke('presets:save', presets),
  chooseFolder: () => ipcRenderer.invoke('dialog:folder'), chooseTool: key => ipcRenderer.invoke('dialog:tool', key),
  showOutput: (id, open) => ipcRenderer.invoke('output:show', id, open), preview: (id, proxy) => ipcRenderer.invoke('media:preview', id, proxy), releasePreview: id => ipcRenderer.invoke('media:release', id),
  diagnostics: () => ipcRenderer.invoke('diagnostics:run'), copyDiagnostics: includePaths => ipcRenderer.invoke('diagnostics:copy', includePaths), copyText: text => ipcRenderer.invoke('clipboard:text', text),
  openLogs: () => ipcRenderer.invoke('logs:open'), clearHistory: () => ipcRenderer.invoke('history:clear'), sample: () => ipcRenderer.invoke('files:sample'), checkUpdates: () => ipcRenderer.invoke('updates:check'),
  importPlugin: () => ipcRenderer.invoke('plugins:import'), removePlugin: id => ipcRenderer.invoke('plugins:remove', id), windowAction: (action, revision) => ipcRenderer.invoke('window:action', action, revision),
  windowReady: () => ipcRenderer.invoke('window:ready'), windowPresented: revision => ipcRenderer.invoke('window:presented', revision), windowHidden: revision => ipcRenderer.invoke('window:hidden', revision), openStudio: page => ipcRenderer.invoke('window:studio', page),
  onState: cb => listen('app:state', cb), onNavigate: cb => listen('navigate', cb), onDismiss: cb => listen('window:dismiss', cb)
}
contextBridge.exposeInMainWorld('api', api)
