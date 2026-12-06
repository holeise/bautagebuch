import 'server-only'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import ffmpeg from 'ffmpeg-static'

const run = promisify(execFile)

export class UnsupportedVideo extends Error {}

export async function makeVideoPreview(source: Buffer) {
  // Standard Apple MOV and MP4 variants use ISO Base Media File Format brands.
  // Force the parser and disallow network protocols and external data references.
  if (source.length < 24 || source.toString('ascii', 4, 8) !== 'ftyp') throw new UnsupportedVideo()
  if (!ffmpeg) throw new Error('Video encoder unavailable')
  const directory = await mkdtemp(join(tmpdir(), 'hausbau-video-'))
  try {
    const input = join(directory, 'original')
    const output = join(directory, 'preview.mp4')
    await writeFile(input, source)
    try {
      await run(ffmpeg, [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-max_alloc', '67108864',
        '-protocol_whitelist', 'file', '-threads', '2',
        '-f', 'mov', '-enable_drefs', '0', '-use_absolute_path', '0', '-i', input,
        '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_metadata:s', '-1', '-map_chapters', '-1',
        '-vf', "scale=w='min(960,iw)':h='min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24",
        '-t', '60', '-threads', '2', '-filter_threads', '2', '-c:v', 'libx264', '-preset', 'ultrafast',
        '-pix_fmt', 'yuv420p', '-crf', '26', '-maxrate', '1100k', '-bufsize', '1600k',
        '-c:a', 'aac', '-ac', '2', '-b:a', '96k', '-movflags', '+faststart', output,
      ], { timeout: 36_000, killSignal: 'SIGKILL', maxBuffer: 128 * 1024, env: { NODE_ENV: 'production' } })
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (typeof code === 'number') throw new UnsupportedVideo()
      throw new Error('Video encoder unavailable or timed out')
    }
    const preview = await readFile(output)
    if (preview.length < 128 || preview.length > 12 * 1024 * 1024) throw new UnsupportedVideo()
    return preview
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
