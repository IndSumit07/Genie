import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import ffmpeg from 'ffmpeg-static'
import ffprobe from 'ffprobe-static'
import { ffmpegArgs, targetBitrate, validateTrim } from '../../src/main/jobs/recipes'
import { requestSchema, settingsSchema } from '../../src/shared/validation'
import { kindFor } from '../../src/shared/catalog'
import type { InputFile, JobRequest } from '../../src/shared/types'
const file: InputFile = { id: '11111111-1111-4111-8111-111111111111', name: 'a b & नमस्ते.mp4', path: 'C:\\media\\a b & नमस्ते.mp4', kind: 'video', size: 1000, extension: 'mp4', duration: 4, hasAudio: true }
const request = (format = 'mp4', options: JobRequest['options'] = {}): JobRequest => ({ fileIds: [file.id], action: 'convert', format, options })
describe('conversion contracts', () => {
  it.each(['mp4', 'mkv', 'mov'])('builds safe H.264/AAC arguments for %s', format => {
    const args = ffmpegArgs(request(format), file, `out.${format}`)
    expect(args.slice(0, 2)).toEqual(['-i', file.path]); expect(args).toContain('libx264'); expect(args).toContain('aac'); expect(args.at(-1)).toBe(`out.${format}`)
  })
  it.each([['mp3', 'libmp3lame'], ['m4a', 'aac'], ['aac', 'aac'], ['wav', 'pcm_s16le'], ['flac', 'flac'], ['ogg', 'libvorbis']])('selects the right audio codec for %s', (format, codec) => { const args = ffmpegArgs(request(format), file, `out.${format}`); expect(args).toContain('-vn'); expect(args).toContain(codec) })
  it('rejects audio extraction from silent video', () => expect(() => ffmpegArgs(request('mp3'), { ...file, hasAudio: false }, 'out.mp3')).toThrow('no audio'))
  it('validates finite trim boundaries', () => { expect(() => validateTrim(0, 4, 4)).not.toThrow(); for (const range of [[-1, 2], [2, 2], [3, 2], [0, 5], [NaN, 2], [0, Infinity]]) expect(() => validateTrim(range[0], range[1], 4)).toThrow() })
  it('builds lossless trims without re-encoding', () => { const args = ffmpegArgs({ ...request(), action: 'trim', options: { start: 1, end: 3, trimMode: 'fast' } }, file, 'clip.mp4'); expect(args).toEqual(['-ss', '1', '-i', file.path, '-t', '2', '-map', '0', '-c', 'copy', '-avoid_negative_ts', 'make_zero', 'clip.mp4']) })
  it('copies audio packets in fast trim mode too', () => { const args = ffmpegArgs({ ...request('mp3'), action: 'trim', options: { start: 1, end: 3, trimMode: 'fast' } }, { ...file, kind: 'audio', extension: 'mp3' }, 'clip.mp3'); expect(args).toContain('copy'); expect(args).not.toContain('libmp3lame') })
  it('uses expected resize, speed, and audio normalization filters', () => { const args = ffmpegArgs(request('mp4', { height: 720, fps: 24, speed: 1.5, normalize: true }), file, 'out.mp4'); expect(args[args.indexOf('-vf') + 1]).toContain('scale=-2:720'); expect(args[args.indexOf('-vf') + 1]).toContain('setpts=PTS/1.5'); expect(args[args.indexOf('-af') + 1]).toContain('atempo=1.5') })
  it('reserves audio and mux overhead for size targets', () => { expect(targetBitrate(25, 60, true)).toBe(3072); expect(targetBitrate(25, 60, false)).toBe(3200); expect(() => targetBitrate(.1, 3600, true)).toThrow('too small') })
  it('rejects untrusted formats, paths, unknown options and nonfinite numbers', () => { expect(requestSchema.safeParse(request('mp4;calc')).success).toBe(false); expect(requestSchema.safeParse({ ...request(), fileIds: ['C:\\secret.txt'] }).success).toBe(false); expect(requestSchema.safeParse(request('mp4', { width: Infinity })).success).toBe(false); expect(requestSchema.safeParse({ ...request(), options: { shell: true } }).success).toBe(false) })
  it('recognizes uppercase and uncommon extensions', () => { expect(kindFor('.JPEG')).toBe('image'); expect(kindFor('MKV')).toBe('video'); expect(kindFor('docx')).toBe('document'); expect(kindFor('exe')).toBe('other') })
})
describe('real bundled FFmpeg golden conversions', () => {
  it('converts a Unicode input to all video and audio formats and produces a precise trim', () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'genie-golden-')), input = path.join(directory, 'hello & नमस्ते.mp4')
    const run = (args: string[]) => { const result = spawnSync(ffmpeg!, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, encoding: 'utf8' }); if (result.status !== 0) throw new Error(result.stderr || String(result.error)) }
    try {
      run(['-f', 'lavfi', '-i', 'testsrc2=size=128x96:rate=12:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', input])
      const actual = { ...file, path: input, duration: 2 }
      for (const format of ['mp4', 'mkv', 'webm', 'mov', 'avi', 'gif', 'mp3', 'm4a', 'wav', 'aac', 'flac', 'ogg']) {
        const output = path.join(directory, `out.${format}`); run(ffmpegArgs(request(format), actual, output)); expect(statSync(output).size).toBeGreaterThan(100)
        const result = spawnSync(ffprobe.path, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', output], { windowsHide: true, encoding: 'utf8' }); expect(result.status).toBe(0); const info = JSON.parse(result.stdout); expect(info.streams.length).toBeGreaterThan(0)
      }
      const trimmed = path.join(directory, 'trim.mp4'); run(ffmpegArgs({ ...request(), action: 'trim', options: { start: .5, end: 1.5, trimMode: 'precise' } }, actual, trimmed))
      const result = spawnSync(ffprobe.path, ['-v', 'error', '-show_format', '-of', 'json', trimmed], { windowsHide: true, encoding: 'utf8' }); expect(Number(JSON.parse(result.stdout).format.duration)).toBeCloseTo(1, 0)
    } finally { rmSync(directory, { recursive: true, force: true }) }
  }, 120000)
})
