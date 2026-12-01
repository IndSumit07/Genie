export type FileKind = 'video' | 'audio' | 'image' | 'pdf' | 'document' | 'spreadsheet' | 'presentation' | 'archive' | 'other'
export type Page = 'convert' | 'tools' | 'queue' | 'history' | 'presets' | 'settings' | 'trim' | 'welcome'
export type Action = 'convert' | 'compress' | 'trim' | 'merge' | 'crop' | 'rotate' | 'frame' | 'subtitles' | 'burn-subtitles' | 'normalize' | 'watermark' | 'ocr' | 'images-pdf' | 'pdf-images' | 'pdf-merge' | 'pdf-split' | 'pdf-compress' | 'archive' | 'extract' | 'rename' | 'transcribe' | 'upscale' | 'remove-background' | 'plugin'
export interface InputFile { id: string; name: string; path: string; size: number; kind: FileKind; extension: string; duration?: number; width?: number; height?: number; fps?: number; hasAudio?: boolean; codec?: string; mediaUrl?: string }
export interface JobOptions {
  start?: number; end?: number; trimMode?: 'fast' | 'precise' | 'audio'; quality?: number;
  width?: number; height?: number; fps?: number; mute?: boolean; targetMB?: number; bitrate?: number;
  rotate?: number; cropX?: number; cropY?: number; speed?: number; normalize?: boolean;
  title?: string; artist?: string; album?: string; coverId?: string; subtitleId?: string;
  watermark?: string; stripMetadata?: boolean; pages?: string; renamePattern?: string;
  pluginId?: string; scale?: number;
}
export interface JobRequest { fileIds: string[]; action: Action; format: string; options: JobOptions }
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
export interface Job { id: string; request: JobRequest; inputs: InputFile[]; status: JobStatus; progress: number; speed?: string; eta?: number; createdAt: number; finishedAt?: number; output?: string; outputs?: string[]; error?: string; details?: string; outputSize?: number }
export interface Preset { id: string; name: string; description: string; icon: string; kinds: FileKind[]; action: Action; format: string; options: JobOptions; hotkey?: string }
export interface WatchFolder { id: string; path: string; presetId: string; enabled: boolean }
export interface Settings {
  version: number; hotkey: string; theme: 'dark' | 'light' | 'system'; outputRule: 'alongside' | 'subfolder' | 'custom';
  outputFolder: string; startOnLogin: boolean; notifications: boolean; sound: boolean; reducedMotion: boolean;
  concurrency: number; onboarded: boolean; contextMenu: boolean; clipboardFallback: boolean;
  lastFormats: Partial<Record<FileKind, string>>; watchFolders: WatchFolder[]; shortcutsPaused: boolean;
  tools: { pandoc: string; libreoffice: string; whisper: string; whisperModel: string; realesrgan: string; rembg: string };
  autoUpdate: boolean;
}
export interface Diagnostic { name: string; status: 'ok' | 'warning' | 'error'; detail: string }
export interface ToolPack { id: string; name: string; description: string; ready: boolean; path: string }
export interface Plugin { id: string; name: string; description: string; executable: string; args: string[]; formats: string[]; kinds: FileKind[] }
export interface AppState { files: InputFile[]; jobs: Job[]; settings: Settings; presets: Preset[]; paused: boolean; version: string; hardware: string; shortcutError?: string; updateMessage?: string; plugins: Plugin[] }
export interface Preview { url: string; thumbnails: string[]; duration: number; fps: number; proxy: boolean }
export interface WindowPresentation { readingSelection?: boolean; revision: number; page: Page }
export interface GenieAPI {
  state(): Promise<AppState>; pickFiles(): Promise<InputFile[]>; addDroppedFiles(files: File[]): Promise<InputFile[]>;
  removeFile(id: string): Promise<void>; clearFiles(): Promise<void>; startJob(request: JobRequest): Promise<Job[]>;
  cancelJob(id: string): Promise<void>; retryJob(id: string): Promise<void>; pauseQueue(paused: boolean): Promise<void>;
  saveSettings(settings: Settings): Promise<Settings>; savePresets(presets: Preset[]): Promise<void>;
  chooseFolder(): Promise<string | null>; chooseTool(key: string): Promise<string | null>;
  showOutput(id: string, open?: boolean): Promise<void>; preview(id: string, forceProxy?: boolean): Promise<Preview>; releasePreview(id: string): Promise<void>;
  diagnostics(): Promise<Diagnostic[]>; copyDiagnostics(includePaths: boolean): Promise<void>; copyText(text: string): Promise<void>;
  openLogs(): Promise<void>; clearHistory(): Promise<void>; sample(): Promise<InputFile[]>; checkUpdates(): Promise<string>;
  importPlugin(): Promise<Plugin | null>; removePlugin(id: string): Promise<void>;
  windowAction(action: 'hide' | 'minimize' | 'maximize' | 'quit', revision?: number): Promise<void>;
  windowReady(): Promise<WindowPresentation>; windowPresented(revision: number): Promise<void>; windowHidden(revision: number): Promise<void>; openStudio(page: Page): Promise<void>;
  onState(callback: (state: AppState) => void): () => void; onNavigate(callback: (presentation: WindowPresentation) => void): () => void;
  onDismiss(callback: (revision: number) => void): () => void;
}
declare global { interface Window { api: GenieAPI } }
