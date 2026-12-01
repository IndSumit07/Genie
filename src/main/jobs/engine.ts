import { copyFile, readFile, writeFile, mkdir, readdir, lstat } from 'node:fs/promises'
import path from 'node:path'
import { getPlugins } from '../db'
import type { InputFile, JobRequest, Settings } from '../../shared/types'
import { resolveFiles } from '../files'
import { binary, encode, run, type RunOptions } from './process'
import { audioCodec, ffmpegArgs, isAudioFormat, targetBitrate } from './recipes'
import { imageJob } from './image'
import { officeJob } from './office'
import { documentJob } from './document'
export function isDirectoryOutput(request: JobRequest, files: InputFile[]): boolean { return request.action === 'extract' || request.action === 'rename' || (files[0].kind === 'pdf' && ['png', 'jpg'].includes(request.format)) }
export function validateArchiveListing(listing: string): void {
  const divider = listing.indexOf('----------'), body = divider >= 0 ? listing.slice(divider + 10) : ''
  if (!body.trim()) throw new Error('The archive is empty or cannot be inspected safely.')
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith('Path = ')) { const entry = line.slice(7).replace(/\\/g, '/'); if (/^\/|^[a-z]:/i.test(entry) || entry.split('/').includes('..') || entry.includes(':')) throw new Error('This archive contains an unsafe path.') }
    if (/^(Symbolic Link|Hard Link) = .+/.test(line) || /^Attributes = .*\bl/.test(line) || /^Mode = l/.test(line)) throw new Error('Archives with links are not supported for safe extraction.')
  }
}
async function checkTree(root: string): Promise<void> { for (const entry of await readdir(root, { withFileTypes: true })) { const full = path.join(root, entry.name), info = await lstat(full); if (info.isSymbolicLink()) throw new Error('The archive contains a link. Extraction was stopped.'); if (info.isDirectory()) await checkTree(full) } }
export async function execute(request: JobRequest, files: InputFile[], output: string, settings: Settings, hardware: string, options: RunOptions): Promise<void> {
  const first = files[0], o = request.options, action = request.action, signal = options.signal!
  signal.throwIfAborted()
  if (action === 'plugin') {
    const plugin = getPlugins().find(p => p.id === o.pluginId)
    if (!plugin || !plugin.formats.includes(request.format) || !plugin.kinds.includes(first.kind)) throw new Error('Choose an installed plugin that supports this format.')
    const args = plugin.args.map(a => a.replaceAll('{input}', first.path).replaceAll('{output}', output).replaceAll('{format}', request.format))
    await run(plugin.executable, args, options); return
  }
  if (action === 'rename') {
    await mkdir(output, { recursive: true })
    const pattern = o.renamePattern || '{name}_{n}'
    for (const [index, file] of files.entries()) {
      signal.throwIfAborted()
      const name = pattern.replaceAll('{name}', path.parse(file.name).name).replaceAll('{n}', String(index + 1).padStart(3, '0'))
      if (!name || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /^\.+$/.test(name)) throw new Error('The rename pattern contains invalid characters.')
      await copyFile(file.path, path.join(output, `${name}.${file.extension}`), 1)
    }
    return
  }
  if (action === 'archive' || first.kind === 'other' || first.kind === 'archive') {
    if (action === 'extract') {
      const listing = await run(binary('7za'), ['l', '-slt', first.path], options); validateArchiveListing(listing)
      await mkdir(output, { recursive: true }); await run(binary('7za'), ['x', '-y', '-aoa', `-o${output}`, '--', first.path], options); await checkTree(output)
    } else await run(binary('7za'), ['a', `-t${request.format}`, '-y', '--', output, ...files.map(f => f.path)], options)
    return
  }
  if (action === 'transcribe') {
    if (!settings.tools.whisper || !settings.tools.whisperModel) throw new Error('Add the Whisper executable and a local model in Settings → Local engines.')
    const wav = path.join(path.dirname(output), 'whisper-input.wav')
    await encode(['-i', first.path, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], options)
    const stem = output.slice(0, -path.extname(output).length)
    await run(settings.tools.whisper, ['-m', settings.tools.whisperModel, '-f', wav, request.format === 'srt' ? '-osrt' : '-otxt', '-of', stem], options); return
  }
  if (action === 'upscale') {
    if (!settings.tools.realesrgan) throw new Error('Add the Real-ESRGAN local engine in Settings first.')
    await run(settings.tools.realesrgan, ['-i', first.path, '-o', output, '-s', String(o.scale ?? 4), '-n', 'realesrgan-x4plus', '-m', path.join(path.dirname(settings.tools.realesrgan), 'models')], options); return
  }
  if (action === 'remove-background') {
    if (!settings.tools.rembg) throw new Error('Add the rembg local engine and pre-cache its model before working offline.')
    await run(settings.tools.rembg, ['i', first.path, output], options); return
  }
  if (first.kind === 'image' || action === 'images-pdf') { await imageJob(request, files, output, options); return }
  if (first.kind === 'spreadsheet' || first.kind === 'presentation') { await officeJob(first, request.format, output, settings, signal); return }
  if (first.kind === 'pdf' || first.kind === 'document') { await documentJob(request, files, output, settings, signal); return }
  if (action === 'merge') {
    const args = files.flatMap(f => ['-i', f.path])
    const audioOnly = isAudioFormat(request.format)
    const hasAudio = files.every(f => f.hasAudio)
    const filters = audioOnly
      ? `${files.map((_, i) => `[${i}:a]`).join('')}concat=n=${files.length}:v=0:a=1[a]`
      : `${files.map((f, i) => `[${i}:v]scale=${first.width && first.width % 2 === 0 ? first.width : 1280}:${first.height && first.height % 2 === 0 ? first.height : 720}:force_original_aspect_ratio=decrease,pad=${first.width && first.width % 2 === 0 ? first.width : 1280}:${first.height && first.height % 2 === 0 ? first.height : 720}:(ow-iw)/2:(oh-ih)/2,setsar=1,setpts=PTS-STARTPTS[v${i}]`).join(';')};${files.map((_, i) => `[v${i}]${hasAudio ? `[${i}:a]` : ''}`).join('')}concat=n=${files.length}:v=1:a=${hasAudio ? 1 : 0}[v]${hasAudio ? '[a]' : ''}`
    args.push('-filter_complex', filters)
    if (!audioOnly) args.push('-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p')
    if (audioOnly || hasAudio) args.push('-map', '[a]', ...audioCodec(audioOnly ? request.format : 'm4a', o.bitrate))
    await encode([...args, output], { ...options, duration: files.reduce((s, f) => s + (f.duration ?? 0), 0) }); return
  }
  if (action === 'compress' && o.targetMB && first.kind === 'video') {
    const duration = o.end !== undefined ? o.end - (o.start ?? 0) : first.duration ?? 0
    if (duration <= 0) throw new Error('Cannot determine the video duration.')
    const rate = targetBitrate(o.targetMB, duration, !!first.hasAudio && !o.mute)
    const base = ffmpegArgs({ ...request, format: 'mp4' }, first, output, 'libx264'); base.pop()
    const crf = base.indexOf('-crf'); if (crf >= 0) base.splice(crf, 2)
    const bitrate = base.indexOf('-b:a'); if (bitrate >= 0) base[bitrate + 1] = '128k'
    const passlog = path.join(path.dirname(output), 'pass')
    await encode([...base, '-b:v', `${rate}k`, '-pass', '1', '-passlogfile', passlog, '-an', '-f', 'null', '-'], { ...options, duration, onProgress: (p, s) => options.onProgress?.(p / 2, s) })
    await encode([...base, '-b:v', `${rate}k`, '-pass', '2', '-passlogfile', passlog, output], { ...options, duration, onProgress: (p, s) => options.onProgress?.(50 + p / 2, s) }); return
  }
  let args = ffmpegArgs(request, first, output, hardware)
  if (action === 'burn-subtitles') {
    if (!o.subtitleId) throw new Error('Choose a subtitle file first.')
    const subtitle = resolveFiles([o.subtitleId])[0], temporary = path.join(path.dirname(output), 'subtitles.srt')
    await copyFile(subtitle.path, temporary)
    const index = args.indexOf('-vf'), filter = 'subtitles=subtitles.srt'
    if (index >= 0) args[index + 1] += `,${filter}`; else args.splice(args.length - 1, 0, '-vf', filter)
    options.cwd = path.dirname(output)
  }
  if (o.coverId && isAudioFormat(request.format) && ['mp3', 'm4a', 'flac'].includes(request.format)) {
    const cover = resolveFiles([o.coverId])[0]; args.splice(2, 0, '-i', cover.path); const vn = args.indexOf('-vn'); if (vn >= 0) args.splice(vn, 1)
    args.splice(args.length - 1, 0, '-map', '0:a', '-map', '1:v', '-c:v', 'mjpeg', '-disposition:v', 'attached_pic')
  }
  try { await encode(args, { ...options, duration: o.end !== undefined ? o.end - (o.start ?? 0) : first.duration }) }
  catch (error) { if (hardware !== 'libx264' && args.includes(hardware) && !signal.aborted) { args[args.indexOf(hardware)] = 'libx264'; const cq = args.indexOf('-cq'); if (cq >= 0) args[cq] = '-crf'; await encode(args, { ...options, duration: first.duration }) } else throw error }
}
