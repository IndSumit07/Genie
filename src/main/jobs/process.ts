import { spawn } from 'node:child_process'
import { setPriority, constants } from 'node:os'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import ffmpeg from 'ffmpeg-static'
import ffprobe from 'ffprobe-static'
import sevenZip from '7zip-bin'
export function binary(name: 'ffmpeg' | 'ffprobe' | '7za'): string {
  const packaged = path.join(process.resourcesPath || '', 'bin', `${name}.exe`)
  if (app.isPackaged) { if (!existsSync(packaged)) throw new Error(`Bundled ${name} is missing. Reinstall Genie.`); return packaged }
  if (name === 'ffmpeg') { if (!ffmpeg) throw new Error('FFmpeg is not installed.'); return ffmpeg }
  return name === 'ffprobe' ? ffprobe.path : sevenZip.path7za
}
export interface RunOptions { signal?: AbortSignal; onProgress?: (percent: number, speed?: string, eta?: number) => void; duration?: number; cwd?: string; timeout?: number; ffmpeg?: boolean }
export async function run(executable: string, args: string[], options: RunOptions = {}): Promise<string> {
  options.signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true, shell: false, cwd: options.cwd, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = '', stderr = '', pending = '', killTimer: ReturnType<typeof setTimeout> | undefined
    const timeout = options.timeout ? setTimeout(() => { child.kill(); reject(new Error('The local tool timed out.')) }, options.timeout) : undefined
    const cancel = (): void => { if (options.ffmpeg) { child.stdin.write('q\n', () => {}); killTimer = setTimeout(() => child.kill(), 2000) } else child.kill() }
    options.signal?.addEventListener('abort', cancel, { once: true })
    child.stdin.on('error', () => {})
    child.on('spawn', () => { try { if (child.pid) setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ } })
    child.stdout.on('data', (chunk: Buffer) => {
      const str = chunk.toString(); stdout = (stdout + str).slice(-4_000_000); pending += str
      const lines = pending.split(/\r?\n/); pending = lines.pop() ?? ''
      let progress: number | undefined, speed: string | undefined
      for (const line of lines) { const [key, value] = line.split('='); if (key === 'out_time_us' && options.duration) progress = Math.min(99, Number(value) / 1_000_000 / options.duration * 100); if (key === 'speed') speed = value.trim() }
      if (progress !== undefined) options.onProgress?.(progress, speed)
    })
    child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-16000) })
    const cleanup = (): void => { clearTimeout(timeout); clearTimeout(killTimer); options.signal?.removeEventListener('abort', cancel) }
    child.on('error', error => { cleanup(); reject(error) })
    child.on('close', code => { cleanup(); if (options.signal?.aborted) reject(new Error('Cancelled')); else if (code === 0) resolve(stdout); else reject(new Error(stderr || `Local tool exited with code ${code}.`)) })
  })
}
export async function probe(file: string): Promise<{ duration: number; width?: number; height?: number; fps?: number; hasAudio: boolean; codec?: string }> {
  const raw = await run(binary('ffprobe'), ['-v', 'error', '-protocol_whitelist', 'file,pipe,crypto,data', '-show_format', '-show_streams', '-of', 'json', file], { timeout: 30000 })
  const info = JSON.parse(raw), video = info.streams?.find((s: { codec_type: string }) => s.codec_type === 'video')
  const fraction = (video?.avg_frame_rate || '30/1').split('/').map(Number)
  return { duration: Number(info.format?.duration) || 0, width: video?.width, height: video?.height, fps: fraction[1] ? fraction[0] / fraction[1] : 30, hasAudio: info.streams?.some((s: { codec_type: string }) => s.codec_type === 'audio') ?? false, codec: video?.codec_name }
}
export async function encode(args: string[], options: RunOptions = {}): Promise<void> {
  const localOnly = args.flatMap(arg => arg === '-i' ? ['-protocol_whitelist', 'file,pipe,crypto,data', '-i'] : [arg])
  await run(binary('ffmpeg'), ['-hide_banner', '-nostats', '-y', '-progress', 'pipe:1', ...localOnly], { ...options, ffmpeg: true })
}
export async function detectHardware(): Promise<string> {
  for (const encoder of ['h264_nvenc', 'h264_qsv', 'h264_amf']) {
    try { await encode(['-f', 'lavfi', '-i', 'color=s=128x128:d=0.1', '-c:v', encoder, '-f', 'null', '-'], { timeout: 8000 }); return encoder } catch { /* try next encoder */ }
  }
  return 'libx264'
}
