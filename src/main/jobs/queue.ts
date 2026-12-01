import PQueue from 'p-queue'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, stat, statfs, copyFile, cp, readdir } from 'node:fs/promises'
import path from 'node:path'
import { Notification } from 'electron'
import log from 'electron-log'
import type { InputFile, Job, JobRequest } from '../../shared/types'
import { requestSchema } from '../../shared/validation'
import { formats } from '../../shared/catalog'
import { getSettings, putSettings } from '../settings'
import { approvedFiles, resolveFiles, uniqueOutput } from '../files'
import { getJobs, saveJob } from '../db'
import { execute, isDirectoryOutput } from './engine'
import { humanError, isAudioFormat, validateTrim } from './recipes'
const collective = ['merge', 'pdf-merge', 'images-pdf', 'archive', 'rename']
export class JobQueue {
  private queue = new PQueue({ concurrency: 2 })
  private controllers = new Map<string, AbortController>()
  jobs = new Map<string, Job>()
  hardware = 'libx264'
  paused = false
  onChange: () => void = () => {}
  isVisible: () => boolean = () => true
  constructor() { for (const job of getJobs()) this.jobs.set(job.id, job); this.queue.concurrency = getSettings().concurrency }
  list(): Job[] { return [...this.jobs.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 500) }
  active(): boolean { return this.list().some(j => ['queued', 'running'].includes(j.status)) }
  private persist(job: Job): void { saveJob(job); this.onChange() }
  setConcurrency(n: number): void { this.queue.concurrency = n }
  pause(value: boolean): void { this.paused = value; if (value) this.queue.pause(); else this.queue.start(); this.onChange() }
  async submit(raw: JobRequest): Promise<Job[]> {
    const request = requestSchema.parse(raw) as JobRequest, inputs = resolveFiles(request.fileIds)
    this.validate(request, inputs)
    const groups = collective.includes(request.action) ? [inputs] : inputs.map(f => [f])
    const jobs: Job[] = []
    for (const group of groups) {
      const job: Job = { id: randomUUID(), request: { ...request, fileIds: group.map(f => f.id) }, inputs: group, status: 'queued', progress: 0, createdAt: Date.now() }
      this.jobs.set(job.id, job); this.persist(job); jobs.push(job)
      const controller = new AbortController(); this.controllers.set(job.id, controller)
      void this.queue.add(() => this.perform(job, controller)).catch(error => log.error('Queue failure', error))
    }
    const settings = getSettings(); settings.lastFormats[inputs[0].kind] = request.format; putSettings(settings)
    return jobs
  }
  private validate(r: JobRequest, inputs: InputFile[]): void {
    if (new Set(inputs.map(f => f.id)).size !== inputs.length) throw new Error('Remove duplicate inputs.')
    if (r.action === 'convert' && inputs.some(f => !formats[f.kind].includes(r.format))) throw new Error('This output format is not supported for every selected file.')
    const kinds: Partial<Record<JobRequest['action'], string[]>> = {
      trim: ['video', 'audio'], compress: ['video', 'image'], merge: ['video', 'audio'], crop: ['video', 'image'], rotate: ['video', 'image'], frame: ['video'], subtitles: ['video'], 'burn-subtitles': ['video'], normalize: ['audio', 'video'], watermark: ['image'], 'images-pdf': ['image'], 'pdf-images': ['pdf'], 'ocr': ['pdf'], 'pdf-merge': ['pdf'], 'pdf-split': ['pdf'], 'pdf-compress': ['pdf'], extract: ['archive'], transcribe: ['audio', 'video'], upscale: ['image'], 'remove-background': ['image']
    }
    if (r.action === 'ocr' && r.format !== 'txt') throw new Error('OCR exports a text file.')
    if (kinds[r.action] && inputs.some(f => !kinds[r.action]!.includes(f.kind))) throw new Error('This tool does not support all the selected file types.')
    if (['merge', 'pdf-merge'].includes(r.action) && inputs.length < 2) throw new Error('Select at least two files to merge.')
    if (r.action === 'merge' && (new Set(inputs.map(f => f.kind)).size !== 1 || !['mp4', 'mkv', 'mp3', 'wav', 'm4a', 'flac', 'ogg'].includes(r.format))) throw new Error('Merge files of one media type into MP4, MKV, or an audio format.')
    if (r.action === 'compress' && inputs[0].kind === 'video' && r.format !== 'mp4') throw new Error('Target-size video compression exports MP4.')
    if (r.action === 'archive' && !['zip', '7z', 'tar'].includes(r.format)) throw new Error('Choose ZIP, 7Z, or TAR.')
    if (r.action === 'trim' || r.options.start !== undefined || r.options.end !== undefined) for (const file of inputs) validateTrim(r.options.start ?? 0, r.options.end ?? file.duration ?? 0, file.duration ?? 0)
    if (inputs.some(f => f.kind === 'video' && f.hasAudio === false) && (isAudioFormat(r.format) || ['normalize', 'transcribe'].includes(r.action))) throw new Error('This video has no audio track.')
    if (r.options.coverId && !['mp3', 'm4a', 'flac'].includes(r.format)) throw new Error('Cover art is supported for MP3, M4A, and FLAC outputs.')
    if (r.action === 'trim' && r.options.trimMode === 'fast' && inputs.some(f => f.extension !== r.format)) throw new Error('Fast trimming keeps the original file format. Use precise mode to change formats.')
  }
  private async perform(job: Job, controller: AbortController): Promise<void> {
    if (controller.signal.aborted) { this.controllers.delete(job.id); return }
    const settings = getSettings(), first = job.inputs[0]
    const directory = settings.outputRule === 'custom' ? settings.outputFolder : settings.outputRule === 'subfolder' ? path.join(path.dirname(first.path), 'Converted') : path.dirname(first.path)
    let staging: string | undefined
    job.status = 'running'; this.persist(job)
    const started = Date.now()
    try {
      if (!directory || !path.isAbsolute(directory)) throw new Error('Choose a valid output folder in Settings.')
      for (const file of job.inputs) { const info = await stat(file.path); if (!info.isFile()) throw new Error('An input file is no longer available.') }
      await mkdir(directory, { recursive: true })
      const disk = await statfs(directory), estimate = job.request.options.targetMB ? job.request.options.targetMB * 1_000_000 : Math.max(10_000_000, job.inputs.reduce((n, f) => n + f.size, 0) * 1.5)
      if (disk.bavail * disk.bsize < estimate) throw new Error('No space left on the output disk. Choose another output folder.')
      staging = await mkdtemp(path.join(directory, '.genie-'))
      const isDirectory = isDirectoryOutput(job.request, job.inputs)
      const temp = path.join(staging, isDirectory ? 'result' : `result.${job.request.format}`)
      await execute(job.request, job.inputs, temp, settings, this.hardware, { signal: controller.signal, onProgress: (p, speed) => { job.progress = Math.max(job.progress, Math.min(99, p)); if (speed) job.speed = speed; job.eta = p > 0 ? (Date.now() - started) / 1000 / p * (100 - p) : undefined; this.onChange() } })
      controller.signal.throwIfAborted()
      const stem = `${path.parse(first.name).name}_${job.request.action === 'convert' ? 'converted' : job.request.action.replaceAll('-', '_')}`
      let output = ''
      for (let attempt = 0; attempt < 100; attempt++) {
        const candidate = await uniqueOutput(directory, stem, isDirectory ? '' : job.request.format)
        try { if (isDirectory) await mkdir(candidate); else await copyFile(temp, candidate, 1); output = candidate; break }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
      }
      if (!output) throw new Error('Could not reserve an output filename. Try another output folder.')
      if (isDirectory) { try { for (const entry of await readdir(temp)) await cp(path.join(temp, entry), path.join(output, entry), { recursive: true, errorOnExist: true, force: false }) } catch (error) { await rm(output, { recursive: true, force: true }); throw error } }
      job.output = output; job.outputSize = isDirectory ? undefined : (await stat(output)).size
      job.status = 'completed'; job.progress = 100; job.finishedAt = Date.now(); this.persist(job)
      if (settings.notifications && !this.isVisible() && Notification.isSupported()) new Notification({ title: 'A little magic, done.', body: `${first.name} is ready.`, silent: !settings.sound }).show()
    } catch (error) {
      const details = error instanceof Error ? error.message : String(error)
      job.status = controller.signal.aborted ? 'cancelled' : 'failed'; job.error = job.status === 'cancelled' ? undefined : humanError(details); job.details = details; job.finishedAt = Date.now(); this.persist(job)
      if (job.status === 'failed') log.error(`Job ${job.id} failed: ${humanError(details)}`)
    } finally { if (staging) await rm(staging, { recursive: true, force: true }).catch(() => {}); this.controllers.delete(job.id); this.onChange() }
  }
  cancel(id: string): void { const job = this.jobs.get(id); if (!job) throw new Error('Job not found.'); this.controllers.get(id)?.abort(); if (job.status === 'queued') { job.status = 'cancelled'; job.finishedAt = Date.now(); this.persist(job) } }
  async retry(id: string): Promise<void> { const job = this.jobs.get(id); if (!job) throw new Error('Job not found.'); if (['queued', 'running'].includes(job.status)) throw new Error('This job is already active.'); for (const f of job.inputs) approvedFiles.set(f.id, f); await this.submit(job.request) }
  cancelAll(): void { for (const [id] of this.controllers) this.cancel(id) }
  async idle(): Promise<void> { this.queue.start(); await this.queue.onIdle() }
}
