import type { FileKind, Preset } from './types'
export const formats: Record<FileKind, string[]> = {
  video: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'gif', 'mp3', 'm4a', 'wav', 'aac', 'flac', 'ogg', 'opus'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus'], image: ['png', 'jpg', 'webp', 'avif', 'tiff', 'pdf'],
  pdf: ['png', 'jpg', 'txt', 'md', 'html', 'docx', 'pdf'], document: ['pdf', 'docx', 'md', 'html', 'txt'],
  spreadsheet: ['xlsx', 'ods', 'csv', 'pdf'], presentation: ['pptx', 'odp', 'pdf'],
  archive: ['zip', '7z', 'tar'], other: ['zip', '7z', 'tar']
}
export function kindFor(extension: string): FileKind {
  const ext = extension.toLowerCase().replace(/^\./, '')
  if (['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'wmv', 'mpeg', 'mpg', 'ts'].includes(ext)) return 'video'
  if (['mp3', 'm4a', 'wav', 'aac', 'flac', 'ogg', 'opus', 'aiff', 'wma'].includes(ext)) return 'audio'
  if (['png', 'jpg', 'jpeg', 'webp', 'avif', 'tif', 'tiff', 'gif', 'bmp', 'heic', 'svg'].includes(ext)) return 'image'
  if (['xlsx', 'xls', 'ods', 'csv'].includes(ext)) return 'spreadsheet'
  if (['pptx', 'ppt', 'odp'].includes(ext)) return 'presentation'
  if (ext === 'pdf') return 'pdf'
  if (['docx', 'doc', 'md', 'markdown', 'html', 'htm', 'txt', 'rtf', 'odt', 'epub', 'srt', 'vtt'].includes(ext)) return 'document'
  if (['zip', '7z', 'tar', 'gz', 'rar'].includes(ext)) return 'archive'
  return 'other'
}
export const defaultPresets: Preset[] = [
  { id: 'share', name: 'Small enough to share', description: 'Video under 25 MB. Ready for the group chat.', icon: 'send', kinds: ['video'], action: 'compress', format: 'mp4', options: { targetMB: 25 } },
  { id: 'audio', name: 'Just the audio', description: 'Turn any video into a high-quality MP3.', icon: 'music', kinds: ['video', 'audio'], action: 'convert', format: 'mp3', options: { bitrate: 192 } },
  { id: 'web', name: 'Made for the web', description: 'Crisp WebP images, a fraction of the size.', icon: 'globe', kinds: ['image'], action: 'convert', format: 'webp', options: { quality: 80, width: 1920, stripMetadata: true } },
  { id: '720p', name: 'Pocket-sized video', description: 'Smooth 720p video that goes everywhere.', icon: 'video', kinds: ['video'], action: 'convert', format: 'mp4', options: { height: 720, quality: 26 } },
  { id: 'gif', name: 'Make it loop', description: 'A little moment, on repeat. 480px GIF.', icon: 'sparkles', kinds: ['video'], action: 'convert', format: 'gif', options: { width: 480, fps: 12 } },
  { id: 'pdf', name: 'One neat PDF', description: 'Gather your images into a single document.', icon: 'files', kinds: ['image'], action: 'images-pdf', format: 'pdf', options: {} }
]
export function bytes(value: number): string { if (!value) return '0 B'; const i = Math.min(Math.floor(Math.log(value) / Math.log(1024)), 3); return `${(value / 1024 ** i).toFixed(i ? 1 : 0)} ${['B', 'KB', 'MB', 'GB'][i]}` }
export function time(value = 0): string { const seconds = Math.max(0, value); return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}` }
