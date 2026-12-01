import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import path from 'node:path'
import { mediaTokens } from './files'
import { parseByteRange } from '../shared/range'
const contentTypes: Record<string, string> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml' }
export async function mediaResponse(request: Request): Promise<Response> {
  const file = mediaTokens.get(new URL(request.url).hostname)
  if (!file || !['GET', 'HEAD'].includes(request.method)) return new Response('Not found', { status: 404 })
  try {
    const info = await stat(file)
    if (!info.isFile()) return new Response('Not found', { status: 404 })
    let range: ReturnType<typeof parseByteRange>
    try { range = parseByteRange(request.headers.get('range'), info.size) } catch { return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}`, 'Accept-Ranges': 'bytes' } }) }
    const start = range?.start ?? 0, end = range?.end ?? Math.max(0, info.size - 1)
    const headers: Record<string, string> = { 'Content-Type': contentTypes[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': String(range ? end - start + 1 : info.size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`
    if (request.method === 'HEAD' || info.size === 0) return new Response(null, { status: range ? 206 : 200, headers })
    const stream = createReadStream(file, { start, end })
    const abort = (): void => { stream.destroy() }; request.signal.addEventListener('abort', abort, { once: true }); stream.once('close', () => request.signal.removeEventListener('abort', abort))
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status: range ? 206 : 200, headers })
  } catch { return new Response('Not found', { status: 404 }) }
}
