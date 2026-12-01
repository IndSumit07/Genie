import { z } from 'zod'
export const optionsSchema = z.object({
  start: z.number().finite().min(0).optional(), end: z.number().finite().positive().optional(), trimMode: z.enum(['fast', 'precise', 'audio']).optional(),
  quality: z.number().min(1).max(100).optional(), width: z.number().int().min(16).max(16384).optional(), height: z.number().int().min(16).max(16384).optional(),
  fps: z.number().min(1).max(240).optional(), mute: z.boolean().optional(), targetMB: z.number().min(0.1).max(100000).optional(),
  bitrate: z.number().min(16).max(1536).optional(), rotate: z.number().refine(x => [0, 90, 180, 270].includes(x)).optional(),
  cropX: z.number().int().min(0).max(32768).optional(), cropY: z.number().int().min(0).max(32768).optional(),
  speed: z.number().min(0.5).max(2).optional(), normalize: z.boolean().optional(), title: z.string().max(300).optional(),
  artist: z.string().max(300).optional(), album: z.string().max(300).optional(), coverId: z.string().uuid().optional(), subtitleId: z.string().uuid().optional(),
  watermark: z.string().max(120).optional(), stripMetadata: z.boolean().optional(), pages: z.string().regex(/^[\d,\s-]+$/).max(2000).optional(),
  renamePattern: z.string().max(100).regex(/^[^<>:"/\\|?*]+$/).optional(), pluginId: z.string().max(100).optional(), scale: z.number().int().min(2).max(4).optional()
}).strict()
export const requestSchema = z.object({ fileIds: z.array(z.string().uuid()).min(1).max(500), action: z.enum(['convert', 'compress', 'trim', 'merge', 'crop', 'rotate', 'frame', 'subtitles', 'burn-subtitles', 'normalize', 'watermark', 'ocr', 'images-pdf', 'pdf-images', 'pdf-merge', 'pdf-split', 'pdf-compress', 'archive', 'extract', 'rename', 'transcribe', 'upscale', 'remove-background', 'plugin']), format: z.string().regex(/^[a-z0-9]{1,12}$/), options: optionsSchema }).strict()
export const settingsSchema = z.object({
  version: z.literal(1), hotkey: z.string().min(3).max(80), theme: z.enum(['dark', 'light', 'system']), outputRule: z.enum(['alongside', 'subfolder', 'custom']),
  outputFolder: z.string().max(4096), startOnLogin: z.boolean(), notifications: z.boolean(), sound: z.boolean(), reducedMotion: z.boolean(),
  concurrency: z.number().int().min(1).max(4), onboarded: z.boolean(), contextMenu: z.boolean(), clipboardFallback: z.boolean(),
  lastFormats: z.record(z.string(), z.string().regex(/^[a-z0-9]{1,12}$/)), watchFolders: z.array(z.object({ id: z.string(), path: z.string().min(1), presetId: z.string(), enabled: z.boolean() }).strict()).max(20),
  shortcutsPaused: z.boolean(), tools: z.object({ pandoc: z.string(), libreoffice: z.string(), whisper: z.string(), whisperModel: z.string(), realesrgan: z.string(), rembg: z.string() }).strict(), autoUpdate: z.boolean()
}).strict()
export const presetSchema = z.object({ id: z.string().min(1).max(80), name: z.string().min(1).max(80), description: z.string().max(250), icon: z.string().max(30), kinds: z.array(z.enum(['video', 'audio', 'image', 'pdf', 'document', 'spreadsheet', 'presentation', 'archive', 'other'])).min(1), action: requestSchema.shape.action, format: requestSchema.shape.format, options: optionsSchema, hotkey: z.string().max(80).optional() }).strict()
export const pluginSchema = z.object({ id: z.string().regex(/^[a-z0-9-]{1,60}$/), name: z.string().min(1).max(80), description: z.string().max(300), executable: z.string().min(1), args: z.array(z.string().max(2000)).max(100), formats: z.array(z.string().regex(/^[a-z0-9]{1,12}$/)).min(1), kinds: z.array(z.enum(['video', 'audio', 'image', 'pdf', 'document', 'spreadsheet', 'presentation', 'archive', 'other'])).min(1) }).strict()
