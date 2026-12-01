import type { InputFile, JobRequest } from '../../shared/types'
const audioFormats = ['mp3', 'wav', 'aac', 'm4a', 'flac', 'ogg', 'opus']
export const isAudioFormat = (format: string): boolean => audioFormats.includes(format)
export function audioCodec(format: string, bitrate = 192): string[] {
  switch (format) {
    case 'mp3': return ['-c:a', 'libmp3lame', '-b:a', `${bitrate}k`]
    case 'wav': return ['-c:a', 'pcm_s16le']
    case 'flac': return ['-c:a', 'flac']
    case 'opus': return ['-c:a', 'libopus', '-b:a', `${bitrate}k`]
    case 'ogg': return ['-c:a', 'libvorbis', '-q:a', '5']
    default: return ['-c:a', 'aac', '-b:a', `${bitrate}k`]
  }
}
export function targetBitrate(targetMB: number, duration: number, hasAudio: boolean): number {
  const rate = Math.floor(targetMB * 1_000_000 * 8 * 0.96 / duration / 1000) - (hasAudio ? 128 : 0)
  if (rate < 50) throw new Error('That size is too small for this duration. Choose a larger target or trim the video.')
  return rate
}
export function validateTrim(start: number, end: number, duration: number): void {
  if (![start, end, duration].every(Number.isFinite) || start < 0 || start >= end || end > duration + 0.01) throw new Error('Choose a valid range inside the original media duration.')
}
export function ffmpegArgs(request: JobRequest, file: InputFile, output: string, encoder = 'libx264'): string[] {
  const o = request.options, f = request.format, action = request.action
  const args: string[] = []
  if (action === 'trim' || o.start !== undefined) {
    validateTrim(o.start ?? 0, o.end ?? file.duration ?? 0, file.duration ?? 0)
    args.push('-ss', String(o.start ?? 0))
  }
  args.push('-i', file.path)
  if (o.end !== undefined) args.push('-t', String(o.end - (o.start ?? 0)))
  if (action === 'trim' && o.trimMode === 'fast') return [...args, '-map', '0', '-c', 'copy', '-avoid_negative_ts', 'make_zero', output]
  if (action === 'subtitles') return [...args, '-map', '0:s:0', '-c:s', f === 'vtt' ? 'webvtt' : 'srt', output]
  if (action === 'frame') return [...args, '-frames:v', '1', '-update', '1', output]
  const filters: string[] = []
  if (action === 'crop') {
    if (!o.width || !o.height) throw new Error('Enter a crop width and height.')
    filters.push(`crop=${o.width}:${o.height}:${o.cropX ?? 0}:${o.cropY ?? 0}`)
  } else if (o.width || o.height) filters.push(`scale=${o.width ?? -2}:${o.height ?? -2}:force_original_aspect_ratio=decrease:force_divisible_by=2`)
  if (o.rotate === 90) filters.push('transpose=1')
  if (o.rotate === 180) filters.push('hflip,vflip')
  if (o.rotate === 270) filters.push('transpose=2')
  if (o.fps) filters.push(`fps=${o.fps}`)
  if (o.speed && o.speed !== 1) filters.push(`setpts=PTS/${o.speed}`)
  const af: string[] = []
  if (o.normalize || action === 'normalize') af.push('loudnorm=I=-16:TP=-1.5:LRA=11')
  if (o.speed && o.speed !== 1) af.push(`atempo=${o.speed}`)
  if (isAudioFormat(f)) {
    if (file.hasAudio === false) throw new Error('This video has no audio track to extract.')
    args.push('-vn', ...audioCodec(f, o.bitrate))
  } else if (f === 'gif') {
    if (!o.width && !o.height) filters.push('scale=480:-1:flags=lanczos')
    if (!o.fps) filters.push('fps=12')
    filters.push('split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse')
    args.push('-an', '-loop', '0')
  } else {
    if (f === 'webm') args.push('-c:v', 'libvpx-vp9', '-crf', String(o.quality ?? 32), '-b:v', '0', '-c:a', 'libopus')
    else if (f === 'avi') args.push('-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'libmp3lame')
    else {
      args.push('-c:v', encoder)
      if (encoder === 'libx264') args.push('-preset', 'medium', '-crf', String(Math.min(o.quality ?? 23, 51)))
      else if (encoder === 'h264_nvenc') args.push('-cq', String(Math.min(o.quality ?? 23, 51)))
      else args.push('-b:v', '5M')
      args.push('-c:a', 'aac', '-b:a', `${o.bitrate ?? 192}k`)
      if (f === 'mp4' || f === 'mov') args.push('-movflags', '+faststart')
    }
    args.push('-pix_fmt', 'yuv420p')
    if (o.mute) args.push('-an')
  }
  if (filters.length && !isAudioFormat(f)) args.push('-vf', filters.join(','))
  if (af.length && !o.mute) args.push('-af', af.join(','))
  for (const key of ['title', 'artist', 'album'] as const) if (o[key]) args.push('-metadata', `${key}=${o[key]}`)
  if (o.stripMetadata) args.push('-map_metadata', '-1')
  return [...args, output]
}
export function humanError(message: string): string {
  if (/No space left|ENOSPC/i.test(message)) return 'Your disk is full. Free some space or choose another output folder.'
  if (/Invalid data|moov atom|corrupt/i.test(message)) return 'This file looks damaged or its format is not supported.'
  if (/Permission denied|EACCES|EPERM/i.test(message)) return 'Genie cannot write here. Close apps using the file or choose another output folder.'
  if (/ENOENT|not found/i.test(message)) return 'A file or local tool is missing. Check Settings → Local engines.'
  if (/matches no streams|does not contain any stream/i.test(message)) return 'This file does not contain the requested audio, video, or subtitle track.'
  return message.split('\n').filter(Boolean).slice(-3).join('\n').slice(0, 500) || 'The conversion could not finish. Try another format.'
}
