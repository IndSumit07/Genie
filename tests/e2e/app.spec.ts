import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import type { InputFile, Job, JobRequest } from '../../src/shared/types'
let app: ElectronApplication, page: Page, directory: string
const errors: string[] = []
test.beforeAll(async () => {
  await mkdir('.test-data', { recursive: true }); directory = await mkdtemp(path.resolve('.test-data/e2e-'))
  await sharp({ create: { width: 320, height: 180, channels: 4, background: '#9274df' } }).png().toFile(path.join(directory, 'A little रंग & magic.png'))
  app = await electron.launch({ executablePath: process.env.GENIE_EXECUTABLE, args: process.env.GENIE_EXECUTABLE ? [] : ['.'], cwd: process.cwd(), env: { ...process.env, GENIE_USER_DATA: path.join(directory, 'profile'), ELECTRON_ENABLE_LOGGING: '1' }, timeout: 60000 })
  app.process().stderr?.on('data', chunk => { const text = chunk.toString(); if (/Error|SyntaxError|TypeError/.test(text)) process.stderr.write(text) })
  await app.firstWindow({ timeout: 30000 }); await expect.poll(() => app.windows().some(w => w.url().endsWith('#/convert'))).toBe(true)
  page = app.windows().find(w => w.url().endsWith('#/convert'))!; page.on('pageerror', e => errors.push(e.message)); await page.waitForFunction(() => !!window.api); await page.getByText('Skip for now').click(); await expect(page.getByText('A whole new format.')).toBeVisible()
})
test.afterAll(async () => { if (app) await app.close() })
async function pick(paths: string[]): Promise<InputFile[]> {
  await app.evaluate(({ dialog }, paths) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: paths })) as typeof dialog.showOpenDialog }, paths)
  return page.evaluate(async () => { await window.api.clearFiles(); return window.api.pickFiles() })
}
async function convert(request: JobRequest): Promise<Job> {
  const jobs = await page.evaluate(request => window.api.startJob(request), request)
  await expect.poll(async () => (await page.evaluate(() => window.api.state())).jobs.find(j => j.id === jobs[0].id)?.status, { timeout: 90000 }).toMatch(/completed|failed|cancelled/)
  const job = (await page.evaluate(() => window.api.state())).jobs.find(j => j.id === jobs[0].id)!
  expect(job.error, job.details).toBeUndefined(); expect(job.status).toBe('completed'); expect(job.output).toBeTruthy(); expect((await stat(job.output!)).isFile() || (await stat(job.output!)).isDirectory()).toBe(true); return job
}
test('studio looks right and exposes only the isolated API', async () => {
  expect(await page.evaluate(() => typeof (window as unknown as { require?: unknown }).require)).toBe('undefined')
  await expect(page.getByRole('button', { name: /Choose files/ })).toBeVisible()
  await page.screenshot({ path: 'test-results/genie-studio.png', fullPage: true })
  await page.getByRole('button', { name: 'Magic tools NEW' }).click(); await expect(page.getByText('What’s your next little wonder?')).toBeVisible(); await page.screenshot({ path: 'test-results/genie-tools.png', fullPage: true })
  await page.getByRole('button', { name: 'Convert', exact: true }).click()
})
test('real image conversion preserves Unicode originals and handles collisions', async () => {
  const input = path.join(directory, 'A little रंग & magic.png'); await sharp({ create: { width: 320, height: 180, channels: 4, background: '#9274df' } }).png().toFile(input)
  const original = await readFile(input), files = await pick([input])
  await page.getByRole('button', { name: 'WEBP', exact: true }).click(); await page.getByRole('button', { name: /Convert file to WEBP/ }).click()
  await expect.poll(async () => (await page.evaluate(() => window.api.state())).jobs[0]?.status).toBe('completed')
  const first = (await page.evaluate(() => window.api.state())).jobs[0]; expect((await sharp(first.output!).metadata()).format).toBe('webp')
  const second = await convert({ fileIds: files.map(f => f.id), action: 'convert', format: 'webp', options: {} }); expect(second.output).not.toBe(first.output); expect(await readFile(input)).toEqual(original)
})
test('multi-image PDF choice writes one ordered document or individual PDFs', async () => {
  const sizes = [{ width: 64, height: 112 }, { width: 90, height: 60 }]
  const paths = [path.join(directory, 'Z portrait.png'), path.join(directory, 'A landscape.jpg')]
  for (const [i, file] of paths.entries()) {
    await sharp({ create: { ...sizes[i], channels: 3, background: '#817d75' } }).toFile(file)
  }
  for (const combined of [true, false]) {
    await page.getByRole('button', { name: 'Convert', exact: true }).click()
    const files = await pick(paths)
    const matches = (jobs: Job[]) => jobs.filter(job => job.inputs.some(input => files.some(f => f.id === input.id)))
    const previous = new Set(matches((await page.evaluate(() => window.api.state())).jobs).map(j => j.id))
    await page.getByRole('button', { name: 'PDF', exact: true }).click()
    await page.getByRole('button', { name: combined ? 'One combined PDF' : 'Separate PDFs' }).click()
    await page.getByRole('button', { name: combined ? 'Create one PDF · 2 pages' : 'Create 2 separate PDFs' }).click()
    const completed = async () => matches((await page.evaluate(() => window.api.state())).jobs)
      .filter(job => !previous.has(job.id) && job.status === 'completed')
    await expect.poll(async () => (await completed()).length).toBe(combined ? 1 : 2)
    for (const job of await completed()) {
      const pdf = await PDFDocument.load(await readFile(job.output!))
      expect(pdf.getPages().map(p => p.getSize())).toEqual(combined ? sizes : [sizes[paths.indexOf(job.inputs[0].path)]])
    }
  }
})
test('sample, audio extraction, trim preview, exact trim and target-size compression', async () => {
  const files = await page.evaluate(() => window.api.sample()), file = files[0]
  await convert({ fileIds: [file.id], action: 'convert', format: 'mp3', options: {} })
  const opus = await convert({ fileIds: [file.id], action: 'convert', format: 'opus', options: {} })
  expect((await readFile(opus.output!)).includes(Buffer.from('OpusHead'))).toBe(true)
  const preview = await page.evaluate(id => window.api.preview(id), file.id); expect(preview.thumbnails.length).toBeGreaterThan(0); expect(preview.duration).toBeGreaterThan(3)
  const invalid = await page.evaluate(async id => { try { await window.api.startJob({ fileIds: [id], action: 'trim', format: 'mp4', options: { start: 3, end: 2, trimMode: 'precise' } }); return 'queued' } catch { return 'rejected' } }, file.id)
  expect(invalid).toBe('rejected')
  const trimmed = await convert({ fileIds: [file.id], action: 'trim', format: 'mp4', options: { start: .5, end: 2, trimMode: 'precise' } }); expect(trimmed.outputSize).toBeGreaterThan(100)
  const compressed = await convert({ fileIds: [file.id], action: 'compress', format: 'mp4', options: { targetMB: .5 } }); expect(compressed.outputSize!).toBeLessThanOrEqual(500000)
  await page.getByRole('button', { name: 'Convert', exact: true }).click(); await page.getByRole('button', { name: 'Trim first' }).click(); await expect(page.getByText('Your moment. Perfectly framed.')).toBeVisible(); await expect(page.getByRole('button', { name: /Export your moment/ })).toBeEnabled({ timeout: 30000 })
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20000 }).toBeGreaterThanOrEqual(2)
  await page.locator('video').evaluate(async (v: HTMLVideoElement) => { v.currentTime = 1; await v.play() })
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(1.2)
  await page.locator('video').evaluate((v: HTMLVideoElement) => v.pause())
  const rangeStatus = await app.evaluate(async ({ net }, url) => (await net.fetch(url, { headers: { Range: 'bytes=0-1023' } })).status, preview.url); expect(rangeStatus).toBe(206)
  await page.locator('.main-content').evaluate(el => { el.scrollTop = 0 }); await page.screenshot({ path: 'test-results/genie-trim.png', fullPage: true })
  await page.getByRole('button', { name: /Back to your files/ }).click()
})
test('PDF, documents, safe archives, and batch rename produce real outputs', async () => {
  const input = path.join(directory, 'A little रंग & magic.png'), images = await pick([input])
  const pdf = await convert({ fileIds: images.map(f => f.id), action: 'images-pdf', format: 'pdf', options: {} }); const pdfDoc = await PDFDocument.load(await readFile(pdf.output!)); expect(pdfDoc.getPageCount()).toBe(1)
  const pdfFiles = await pick([pdf.output!]); await convert({ fileIds: pdfFiles.map(f => f.id), action: 'pdf-images', format: 'png', options: {} }); await convert({ fileIds: pdfFiles.map(f => f.id), action: 'pdf-split', format: 'pdf', options: { pages: '1' } })
  const textPath = path.join(directory, 'read me.md'); await writeFile(textPath, '# A little magic\n\nThis document was converted entirely offline.\n')
  const docs = await pick([textPath]); const rendered = await convert({ fileIds: docs.map(f => f.id), action: 'convert', format: 'pdf', options: {} }); expect((await PDFDocument.load(await readFile(rendered.output!))).getPageCount()).toBe(1)
  const textPdf = await pick([rendered.output!]); const textOutput = await convert({ fileIds: textPdf.map(f => f.id), action: 'convert', format: 'txt', options: {} }); expect(await readFile(textOutput.output!, 'utf8')).toContain('A little magic')
  const archiveFiles = await pick([input, textPath]); const archive = await convert({ fileIds: archiveFiles.map(f => f.id), action: 'archive', format: 'zip', options: {} }); const zipped = await pick([archive.output!]); await convert({ fileIds: zipped.map(f => f.id), action: 'extract', format: 'zip', options: {} }); await convert({ fileIds: archiveFiles.map(f => f.id), action: 'rename', format: 'zip', options: { renamePattern: 'sample_{n}' } })
})
test('pause, cancel, invalid input, theme preferences and privacy diagnostics', async () => {
  const files = await page.evaluate(() => window.api.sample()); await page.evaluate(() => window.api.pauseQueue(true))
  const job = (await page.evaluate(id => window.api.startJob({ fileIds: [id], action: 'convert', format: 'mkv', options: {} }), files[0].id))[0]
  expect(job.status).toBe('queued'); await page.evaluate(id => window.api.cancelJob(id), job.id); expect((await page.evaluate(() => window.api.state())).jobs.find(j => j.id === job.id)?.status).toBe('cancelled'); await page.evaluate(() => window.api.pauseQueue(false))
  const invalid = await page.evaluate(async () => { try { await window.api.startJob({ fileIds: ['not-approved'], action: 'convert', format: 'exe', options: {} }); return false } catch { return true } }); expect(invalid).toBe(true)
  const diagnostic = await page.evaluate(() => window.api.diagnostics()); expect(diagnostic.find(d => d.name === 'FFmpeg engine')?.status).toBe('ok')
  await page.getByRole('button', { name: 'Settings', exact: true }).click(); await page.getByRole('button', { name: 'Soft ivory' }).click(); await page.getByRole('button', { name: 'Save changes' }).click(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light'); await page.screenshot({ path: 'test-results/genie-light.png', fullPage: true }); await page.getByRole('button', { name: 'Warm charcoal' }).click(); await page.getByRole('button', { name: 'Save changes' }).click()
  expect(errors).toEqual([])
})
test('image transforms, video edits, subtitles, metadata, and batch operations', async () => {
  const image = (await pick([path.join(directory, 'A little रंग & magic.png')]))[0]
  for (const format of ['jpg', 'avif', 'tiff']) { const job = await convert({ fileIds: [image.id], action: 'convert', format, options: { width: 160 } }); expect((await sharp(job.output!).metadata()).width).toBe(160) }
  await convert({ fileIds: [image.id], action: 'watermark', format: 'png', options: { watermark: 'Made with Genie <3' } })
  const cropped = await convert({ fileIds: [image.id], action: 'crop', format: 'png', options: { width: 100, height: 100, cropX: 5, cropY: 5 } }); expect((await sharp(cropped.output!).metadata()).width).toBe(100)
  const rotated = await convert({ fileIds: [image.id], action: 'rotate', format: 'png', options: { rotate: 90 } }); expect((await sharp(rotated.output!).metadata()).width).toBe(180)
  const file = (await page.evaluate(() => window.api.sample()))[0]
  await convert({ fileIds: [file.id], action: 'frame', format: 'png', options: { start: 1 } })
  await convert({ fileIds: [file.id], action: 'rotate', format: 'mp4', options: { rotate: 90 } })
  await convert({ fileIds: [file.id], action: 'crop', format: 'mp4', options: { width: 320, height: 240 } })
  const normal = await convert({ fileIds: [file.id], action: 'normalize', format: 'mp3', options: { speed: 1.25, title: 'Genie sample', artist: 'Local artist', coverId: image.id } })
  const subtitlePath = path.join(directory, 'captions.srt'); await writeFile(subtitlePath, '1\n00:00:00,000 --> 00:00:02,000\nA little magic\n')
  const sub = (await pick([subtitlePath]))[0]; await convert({ fileIds: [file.id], action: 'burn-subtitles', format: 'mp4', options: { subtitleId: sub.id } })
  const second = await convert({ fileIds: [file.id], action: 'trim', format: 'mp4', options: { start: 0, end: 1, trimMode: 'fast' } })
  const secondFile = (await pick([second.output!]))[0]; await convert({ fileIds: [file.id, secondFile.id], action: 'merge', format: 'mp4', options: {} })
  const pdf1 = await convert({ fileIds: [image.id], action: 'images-pdf', format: 'pdf', options: {} }); const pdf2 = await convert({ fileIds: [image.id], action: 'images-pdf', format: 'pdf', options: {} })
  const pdfs = await pick([pdf1.output!, pdf2.output!]); const merged = await convert({ fileIds: pdfs.map(f => f.id), action: 'pdf-merge', format: 'pdf', options: {} }); expect((await PDFDocument.load(await readFile(merged.output!))).getPageCount()).toBe(2)
  await convert({ fileIds: [pdfs[0].id], action: 'pdf-compress', format: 'pdf', options: {} })
  expect(errors).toEqual([])
})
test('compact picker receives a context-menu selection and shows a real conversion', async () => {
  const filePath = path.join(directory, 'A little रंग & magic.png')
  await app.evaluate(({ app }, filePath) => { app.emit('second-instance', {}, ['Genie.exe', '--convert', filePath], process.cwd(), {}) }, filePath)
  await expect.poll(() => app.windows().length).toBe(2)
  const popup = app.windows().find(w => w !== page)!
  await expect(popup.getByText('1 file ready for a little magic')).toBeVisible({ timeout: 10000 })
  await popup.getByRole('button', { name: 'WEBP', exact: true }).click(); await popup.getByRole('button', { name: /Convert file to WEBP/ }).click()
  await expect.poll(async () => (await popup.evaluate(() => window.api.state())).jobs[0].status).toBe('completed')
  await expect(popup.locator('.compact-progress')).toHaveCSS('opacity', '1')
  await expect(popup.locator('.compact-job-list .job-row').first()).toHaveCSS('opacity', '1')
  await popup.waitForTimeout(700) // Finish the drawn success-check animation before visual capture.
  await popup.screenshot({ path: 'test-results/genie-popup.png' })
  await popup.getByRole('button', { name: 'Hide to tray' }).click()
})
test('watch folders convert stable arrivals without replacing the current selection', async () => {
  const watch = path.join(directory, 'watched'); await mkdir(watch)
  const before = (await page.evaluate(() => window.api.state())).files.map(f => f.id)
  await page.evaluate(async watch => { const state = await window.api.state(); await window.api.saveSettings({ ...state.settings, watchFolders: [{ id: 'watch-test', path: watch, presetId: 'web', enabled: true }], outputRule: 'subfolder' }) }, watch)
  await new Promise(resolve => setTimeout(resolve, 500))
  const input = path.join(watch, 'new arrival.png'); await sharp({ create: { width: 96, height: 96, channels: 3, background: '#7299ef' } }).png().toFile(input)
  await expect.poll(async () => (await page.evaluate(() => window.api.state())).jobs.find(j => j.inputs[0].path === input)?.status, { timeout: 20000 }).toBe('completed')
  expect((await page.evaluate(() => window.api.state())).files.map(f => f.id)).toEqual(before)
  await page.evaluate(async () => { const state = await window.api.state(); await window.api.saveSettings({ ...state.settings, watchFolders: [] }) })
})
test('running cancellation cleans temporary outputs and keeps the original', async () => {
  const files = await page.evaluate(() => window.api.sample()), input = files[0]
  const jobs = await page.evaluate(id => window.api.startJob({ fileIds: [id], action: 'convert', format: 'webm', options: { width: 3840, height: 2160 } }), input.id)
  await expect.poll(async () => (await page.evaluate(() => window.api.state())).jobs.find(j => j.id === jobs[0].id)?.status).toBe('running')
  await page.evaluate(id => window.api.cancelJob(id), jobs[0].id)
  await expect.poll(async () => (await page.evaluate(() => window.api.state())).jobs.find(j => j.id === jobs[0].id)?.status).toBe('cancelled')
  await expect.poll(async () => (await readdir(path.join(path.dirname(input.path), 'Converted'))).filter(name => name.startsWith('.genie-')).length).toBe(0)
  expect((await stat(input.path)).size).toBeGreaterThan(0)
})
test('a 100-file batch commits every output without overwriting any input', async () => {
  const batch = path.join(directory, 'batch'); await mkdir(batch)
  const buffer = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#8f74df' } }).png().toBuffer()
  const paths = Array.from({ length: 100 }, (_, i) => path.join(batch, `image ${i + 1}.png`))
  await Promise.all(paths.map(file => writeFile(file, buffer)))
  const files = await pick(paths), jobs = await page.evaluate(ids => window.api.startJob({ fileIds: ids, action: 'convert', format: 'webp', options: {} }), files.map(f => f.id))
  expect(jobs.length).toBe(100)
  await expect.poll(async () => (await page.evaluate(() => window.api.state())).jobs.filter(j => jobs.some(created => created.id === j.id) && j.status === 'completed').length, { timeout: 30000 }).toBe(100)
  expect((await readdir(path.join(batch, 'Converted'))).length).toBe(100)
  expect(await readFile(paths[0])).toEqual(buffer)
})

test('mixed selection picks a shared format and Escape cancels history clearing', async () => {
  await page.getByRole('button', { name: 'Convert', exact: true }).click()
  const image = path.join(directory, 'A little रंग & magic.png')
  const note = path.join(directory, 'mixed-selection.md')
  await writeFile(note, '# Shared format')
  await pick([image])
  await page.getByRole('button', { name: 'WEBP', exact: true }).click()
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog
  }, note)
  await page.getByRole('button', { name: 'Add more files' }).click()
  await expect(page.getByRole('button', { name: /Convert 2 files to PDF/ })).toBeEnabled()
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page.getByRole('button', { name: 'Clear history' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Clear history' })).toBeFocused()
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.isVisible())).toBe(true)
})

test('scanned PDF pages are recognized in order by Windows OCR', async () => {
  test.skip(process.platform !== 'win32', 'Windows OCR is required')
  const pdf = await PDFDocument.create()
  for (const phrase of ['GENIE OFFLINE TEST', 'SECOND PAGE TOTAL']) {
    const png = await sharp(Buffer.from(`<svg width="720" height="200"><rect width="100%" height="100%" fill="white"/><text x="30" y="100" font-family="Arial" font-size="46" fill="black">${phrase}</text></svg>`)).png().toBuffer()
    const image = await pdf.embedPng(png)
    pdf.addPage([720, 200]).drawImage(image, { x: 0, y: 0, width: 720, height: 200 })
  }
  const input = path.join(directory, 'scanned receipt.pdf')
  await writeFile(input, await pdf.save())
  const [file] = await pick([input])
  const result = await convert({ fileIds: [file.id], action: 'ocr', format: 'txt', options: {} })
  expect(await readFile(result.output!, 'utf8')).toMatch(/GENIE OFFLINE TEST[\s\S]*SECOND PAGE TOTAL/i)
})

test('LibreOffice exports real spreadsheets and slide decks', async () => {
  const engine = process.env.GENIE_TEST_SOFFICE
  test.skip(!engine, 'Set GENIE_TEST_SOFFICE to test the optional local engine')
  test.setTimeout(300000)
  await page.evaluate(async engine => {
    const { settings } = await window.api.state()
    await window.api.saveSettings({ ...settings, tools: { ...settings.tools, libreoffice: engine } })
  }, engine!)
  const csv = path.join(directory, 'sales figures.csv')
  await writeFile(csv, 'Name,Amount\nGenie,42\n')
  const [sheet] = await pick([csv])
  expect(sheet.kind).toBe('spreadsheet')
  const exportFile = async (file: InputFile, format: string) => {
    const result = await convert({ fileIds: [file.id], action: 'convert', format, options: {} })
    const bytes = await readFile(result.output!)
    if (format === 'pdf') expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0)
    else if (format === 'csv') expect(bytes.toString('utf8')).toMatch(/^"?Genie"?,"?42"?\r?$/m)
    else expect(bytes.subarray(0, 2).toString()).toBe('PK')
    return result.output!
  }
  const xlsx = await exportFile(sheet, 'xlsx')
  const [workbook] = await pick([xlsx])
  for (const format of ['ods','csv','pdf']) await exportFile(workbook, format)
  const template = path.resolve('tests/fixtures/genie-slide.odp')
  const input = path.join(directory, 'slide deck.odp')
  await writeFile(input, await readFile(template))
  const [slide] = await pick([input])
  expect(slide.kind).toBe('presentation')
  const pptx = await exportFile(slide, 'pptx')
  const [deck] = await pick([pptx])
  for (const format of ['odp','pdf']) await exportFile(deck, format)
})
