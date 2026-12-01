import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { app, BrowserWindow, session } from 'electron'
import { PDFDocument } from 'pdf-lib'
import { marked } from 'marked'
import TurndownService from 'turndown'
import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas'
import type { InputFile, JobRequest, Settings } from '../../shared/types'
import { run } from './process'
export function pageNumbers(spec: string | undefined, count: number): number[] {
  if (!spec) return Array.from({ length: count }, (_, i) => i)
  const result = new Set<number>()
  for (const segment of spec.split(',')) {
    const match = segment.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!match) throw new Error('Use page numbers such as 1-3, 5, 8.')
    const first = Number(match[1]), last = Number(match[2] ?? first)
    if (first < 1 || last < first || last > count) throw new Error(`Page range must be between 1 and ${count}.`)
    for (let p = first; p <= last; p++) result.add(p - 1)
  }
  return [...result]
}
async function loadPdf(filePath: string) {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D })
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({ data: new Uint8Array(await readFile(filePath)), useSystemFonts: true })
  return { pdf: await task.promise, destroy: () => task.destroy() }
}
async function pdfText(filePath: string): Promise<string> {
  const { pdf, destroy } = await loadPdf(filePath), pages: string[] = []
  try { for (let i = 1; i <= pdf.numPages; i++) { const page = await pdf.getPage(i), content = await page.getTextContent(); pages.push(content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('')) } } finally { await destroy() }
  return pages.join('\n\n')
}
export async function printHtml(html: string, output: string): Promise<void> {
  const isolated = session.fromPartition(`pdf-${Date.now()}-${Math.random()}`)
  isolated.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith('data:') && details.url !== 'about:blank' }))
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, session: isolated } })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try { await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<style>body{font-family:Arial,sans-serif;font-size:12pt;line-height:1.6;padding:24px;color:#151525}img{max-width:100%}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{padding:8px;border:1px solid #ccc}</style>${html}`)}`); await writeFile(output, await window.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })) } finally { window.destroy() }
}
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
export async function documentJob(request: JobRequest, files: InputFile[], output: string, settings: Settings, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  const action = request.action, format = request.format, first = files[0]
  if (action === 'ocr') {
    const script = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'scripts', 'read-scan.ps1')
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, first.path, output], { signal, timeout: 30 * 60_000 })
    return
  }
  if (['pdf-merge', 'pdf-split', 'pdf-compress'].includes(action) || (first.kind === 'pdf' && format === 'pdf')) {
    const result = await PDFDocument.create()
    for (const file of files) {
      const source = await PDFDocument.load(await readFile(file.path))
      const pages = action === 'pdf-split' ? pageNumbers(request.options.pages, source.getPageCount()) : source.getPageIndices()
      for (const page of await result.copyPages(source, pages)) result.addPage(page)
    }
    await writeFile(output, await result.save({ useObjectStreams: true, addDefaultPage: false })); return
  }
  if (first.kind === 'pdf' && ['png', 'jpg'].includes(format)) {
    await mkdir(output, { recursive: true }); const { pdf, destroy } = await loadPdf(first.path)
    try { for (const p of pageNumbers(request.options.pages, pdf.numPages)) { signal.throwIfAborted(); const page = await pdf.getPage(p + 1), viewport = page.getViewport({ scale: 1.5 }); const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height)); await page.render({ canvasContext: canvas.getContext('2d') as never, viewport, canvas: canvas as never }).promise; await writeFile(path.join(output, `page-${String(p + 1).padStart(3, '0')}.${format}`), format === 'png' ? canvas.toBuffer('image/png') : canvas.toBuffer('image/jpeg')); } } finally { await destroy() }
    return
  }
  let text: string | undefined
  if (first.kind === 'pdf') text = await pdfText(first.path)
  else if (['md', 'markdown', 'txt', 'html', 'htm'].includes(first.extension)) text = await readFile(first.path, 'utf8')
  if (text !== undefined && ['txt', 'md', 'html', 'pdf'].includes(format)) {
    const isHtml = ['html', 'htm'].includes(first.extension), isMarkdown = ['md', 'markdown'].includes(first.extension)
    const html = isHtml ? text : isMarkdown ? await marked(text) : `<pre>${escapeHtml(text)}</pre>`
    if (format === 'pdf') await printHtml(html, output)
    else if (format === 'html') await writeFile(output, `<!doctype html><meta charset="utf-8">${html}`)
    else await writeFile(output, isHtml ? new TurndownService().turndown(text) : text)
    return
  }
  const pandoc = settings.tools.pandoc
  if (!pandoc && format === 'pdf' && settings.tools.libreoffice) {
    const directory = path.dirname(output)
    await run(settings.tools.libreoffice, ['--headless', `-env:UserInstallation=file:///${directory.replace(/\\/g, '/')}/lo-profile`, '--convert-to', 'pdf', '--outdir', directory, first.path], { signal })
    const generated = path.join(directory, `${path.parse(first.path).name}.pdf`)
    if (generated !== output) await writeFile(output, await readFile(generated))
    return
  }
  if (!pandoc) throw new Error('Install the optional Pandoc pack in Settings → Local engines for DOCX and advanced document conversion.')
  let input = first.path
  if (text !== undefined) { input = path.join(path.dirname(output), 'source.txt'); await writeFile(input, text) }
  if (format === 'pdf') {
    const htmlPath = path.join(path.dirname(output), 'document.html'); await run(pandoc, [input, '-t', 'html', '--standalone', '-o', htmlPath], { signal }); await printHtml(await readFile(htmlPath, 'utf8'), output)
  } else await run(pandoc, [input, '-f', first.kind === 'pdf' ? 'markdown' : first.extension === 'txt' ? 'markdown' : first.extension, '-t', format === 'txt' ? 'plain' : format === 'md' ? 'markdown' : format, '-o', output], { signal })
}
