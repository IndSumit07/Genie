import sharp, { type FormatEnum } from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { InputFile, JobRequest } from '../../shared/types'
import type { RunOptions } from './process'
export async function imageJob(request: JobRequest, files: InputFile[], output: string, { signal, onProgress }: RunOptions): Promise<void> {
  const o = request.options
  if (request.action === 'images-pdf' || request.format === 'pdf') {
    const pdf = await PDFDocument.create()
    for (const [index, file] of files.entries()) {
      signal?.throwIfAborted()
      const data = await sharp(file.path).rotate().png().toBuffer(), image = await pdf.embedPng(data)
      const scale = Math.min(1, 1440 / Math.max(image.width, image.height)), width = image.width * scale, height = image.height * scale
      const page = pdf.addPage([width, height]); page.drawImage(image, { x: 0, y: 0, width, height })
      await image.embed()
      onProgress?.(90 * (index + 1) / files.length)
    }
    signal?.throwIfAborted()
    await writeFile(output, await pdf.save()); return
  }
  let image = sharp(files[0].path, { animated: request.format === 'webp' }).rotate()
  if (o.width || o.height) image = image.resize(o.width, o.height, { fit: 'inside', withoutEnlargement: true })
  if (o.rotate) image = image.rotate(o.rotate)
  if (request.action === 'crop' && o.width && o.height) image = sharp(files[0].path).extract({ left: o.cropX ?? 0, top: o.cropY ?? 0, width: o.width, height: o.height })
  if (o.stripMetadata === false) image = image.keepMetadata()
  if (request.action === 'watermark' && o.watermark) {
    const escaped = o.watermark.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]!))
    const prepared = await image.toBuffer(), meta = await sharp(prepared).metadata(), width = meta.width ?? 400, height = meta.height ?? 300
    const fontSize = Math.max(12, Math.min(64, width / 22))
    const overlay = Buffer.from(`<svg width="${width}" height="${height}"><text x="${width - 20}" y="${height - 20}" text-anchor="end" fill="white" stroke="black" stroke-width="0.7" font-family="Arial" font-size="${fontSize}">${escaped}</text></svg>`)
    image = sharp(prepared).composite([{ input: overlay }])
  }
  const format = request.format === 'jpg' ? 'jpeg' : request.format
  await image.toFormat(format as keyof FormatEnum, { quality: Math.round(o.quality ?? 85) }).toFile(output)
}
