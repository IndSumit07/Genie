import { app } from 'electron'
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import type { Preview } from '../shared/types'
import { resolveFiles, tokenFor, mediaTokens } from './files'
import { encode } from './jobs/process'
const previews = new Map<string, { result: Preview; directory: string; tokens: string[] }>()
export async function preview(id: string, forceProxy = false): Promise<Preview> {
  const old = previews.get(id); if (old && (!forceProxy || old.result.proxy)) return old.result
  if (old) await releasePreview(id)
  const file = resolveFiles([id])[0]
  if (!['video', 'audio'].includes(file.kind)) throw new Error('Select a video or audio file to trim.')
  const root = path.join(app.getPath('temp'), 'genie-previews'); await mkdir(root, { recursive: true }); const directory = await mkdtemp(path.join(root, 'preview-'))
  try {
    const proxy = file.kind === 'video' && (forceProxy || !['h264', 'vp8', 'vp9', 'av1'].includes(file.codec ?? '') || ['avi', 'mkv', 'wmv'].includes(file.extension))
    let source = file.path
    if (proxy) { source = path.join(directory, 'preview.mp4'); await encode(['-i', file.path, '-vf', 'scale=-2:480', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-c:a', 'aac', source], { timeout: 600000 }) }
    let thumbnails: string[] = []
    if (file.kind === 'video' && (file.duration ?? 0) > 0) {
      await encode(['-i', source, '-vf', `fps=${12 / (file.duration ?? 1)},scale=160:-1`, '-frames:v', '12', path.join(directory, 'thumb-%02d.jpg')], { timeout: 120000 })
      thumbnails = (await readdir(directory)).filter(p => p.startsWith('thumb-')).sort().map(p => tokenFor(path.join(directory, p)))
    }
    const result: Preview = { url: tokenFor(source), thumbnails, duration: file.duration ?? 0, fps: file.fps ?? 30, proxy }
    previews.set(id, { result, directory, tokens: [result.url, ...thumbnails] }); return result
  } catch (error) { await rm(directory, { recursive: true, force: true }); throw error }
}
export async function releasePreview(id: string): Promise<void> { const item = previews.get(id); if (!item) return; for (const url of item.tokens) mediaTokens.delete(new URL(url).hostname); previews.delete(id); await rm(item.directory, { recursive: true, force: true }).catch(() => {}) }
export async function clearPreviews(): Promise<void> { await Promise.all([...previews.keys()].map(releasePreview)) }
