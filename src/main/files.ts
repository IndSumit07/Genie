import { randomUUID } from 'node:crypto'
import { stat, realpath, mkdir, access } from 'node:fs/promises'
import { constants } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import type { InputFile } from '../shared/types'
import { kindFor } from '../shared/catalog'
import { probe } from './jobs/process'
export const approvedFiles = new Map<string, InputFile>()
export const mediaTokens = new Map<string, string>()
const modifiedTimes = new Map<string, number>()
export let selectedFiles: InputFile[] = []
export function tokenFor(filePath: string): string { const token = randomUUID(); mediaTokens.set(token, filePath); return `media://${token}/file` }
export async function approveFiles(paths: string[], append = false, select = true): Promise<InputFile[]> {
  const result: InputFile[] = []
  for (const supplied of paths.slice(0, 500)) {
    const fullPath = await realpath(supplied), info = await stat(fullPath)
    if (!info.isFile()) continue
    const existing = [...approvedFiles.values()].find(f => f.path === fullPath && f.size === info.size && modifiedTimes.get(f.id) === info.mtimeMs)
    if (existing) { result.push(existing); continue }
    const extension = path.extname(fullPath).slice(1).toLowerCase(), kind = kindFor(extension)
    const file: InputFile = { id: randomUUID(), path: fullPath, name: path.basename(fullPath), size: info.size, kind, extension }
    if (kind === 'video' || kind === 'audio') Object.assign(file, await probe(fullPath))
    if (kind === 'image') { const metadata = await sharp(fullPath, { animated: false }).metadata(); file.width = metadata.width; file.height = metadata.height }
    if (['video', 'audio', 'image'].includes(kind)) file.mediaUrl = tokenFor(fullPath)
    approvedFiles.set(file.id, file); modifiedTimes.set(file.id, info.mtimeMs); result.push(file)
  }
  if (!select) return result
  selectedFiles = [...new Map([...(append ? selectedFiles : []), ...result].map(f => [f.path, f])).values()].slice(0, 500)
  return selectedFiles
}
export function setSelectedFiles(files: InputFile[]): void { selectedFiles = [...new Map(files.map(file => [file.path, file])).values()] }
export function removeFile(id: string): void { selectedFiles = selectedFiles.filter(f => f.id !== id) }
export function clearFiles(): void { selectedFiles = [] }
export function resolveFiles(ids: string[]): InputFile[] { return ids.map(id => { const f = approvedFiles.get(id); if (!f) throw new Error('Choose the file again before converting.'); return f }) }
export async function uniqueOutput(directory: string, stem: string, extension: string): Promise<string> {
  await mkdir(directory, { recursive: true }); await access(directory, constants.W_OK)
  const safeStem = stem.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/[. ]+$/, '').slice(0, 150) || 'converted'
  for (let i = 0; i < 10000; i++) {
    const candidate = path.join(directory, `${safeStem}${i ? ` (${i})` : ''}${extension ? `.${extension}` : ''}`)
    try { await access(candidate) } catch { return candidate }
  }
  throw new Error('Too many files with this name. Choose another output folder.')
}
