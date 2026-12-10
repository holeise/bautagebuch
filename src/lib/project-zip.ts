import 'server-only'
import { createHash } from 'node:crypto'
import { PassThrough, Readable, Transform } from 'node:stream'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { ZipArchive } from 'archiver-node'
import { archiveHtml, archiveWorkbook, type AssetFile, type ProjectArchive } from './project-export'
import { tableXlsx } from './export-files'
import type { getProjectAdmin } from './project'

type Admin = Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>
const partBytes = 90 * 1024 * 1024

function groups(files: AssetFile[]) {
  const result: AssetFile[][] = []
  let current: AssetFile[] = []
  let size = 0
  for (const file of files) {
    if (size + file.bytes > partBytes && current.length) {
      result.push(current)
      size = 0
      current = []
    }
    current.push(file)
    size += file.bytes
  }
  if (current.length) result.push(current)
  return result
}

export async function makeProjectArchive(access: Admin, records: ProjectArchive, part: number | null, signal: AbortSignal, onlineOnly = false) {
  const parts = groups(records.files)
  if (part !== null && (part < 0 || part > parts.length)) return null
  const includeMetadata = part === null || part === 0
  const spreadsheet = includeMetadata ? await tableXlsx(archiveWorkbook(records)) : null
  const selection = part === null ? records.files : part === 0 ? [] : parts[part - 1]
  const available = (file: AssetFile) => !file.archive || file.archive.storage === 'online'
  if (!onlineOnly && selection.some((file) => !available(file))) return 'restore_required' as const
  const files = onlineOnly ? selection.filter(available) : selection
  const hashByName = new Map<string, string>()
  const archive = new ZipArchive({ store: true })
  const output = new PassThrough({ highWaterMark: 65536 })
  archive.on('warning', (error) => output.destroy(error))
  archive.on('error', (error) => output.destroy(error))
  const abort = () => {
    archive.abort()
    output.destroy()
  }
  output.once('close', () => {
    if (!output.writableFinished) archive.abort()
    signal.removeEventListener('abort', abort)
  })
  signal.addEventListener('abort', abort, { once: true })
  archive.pipe(output)
  function writeManifest() {
    const manifest = {
      version: 2, project: records.name, generated_at: new Date().toISOString(), part: part ?? 'full', online_only: onlineOnly,
      parts: parts.map((files, index) => ({ number: index + 1, bytes: files.reduce((total, file) => total + file.bytes, 0), files: files.length })),
      files: parts.flatMap((files, index) => files.map((file) => ({
        id: file.id, name: file.name, bytes: file.bytes, original: file.original, part: index + 1,
        included: hashByName.has(file.name), sha256: hashByName.get(file.name) ?? file.archive?.sha256 ?? null,
        archivePath: file.archive?.path ?? null, online: !file.archive || file.archive.storage === 'online',
      }))),
    }
    archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' })
  }
  if (includeMetadata) {
    const tables = Object.fromEntries(records.records)
    archive.append(JSON.stringify({
      ...tables, journal_days: records.days, project_media: records.photos, guest_media: records.guests, project_documents: records.documents,
    }, null, 2), { name: 'projektdaten.json' })
    archive.append(archiveHtml(records), { name: 'bautagebuch.html' })
    if (spreadsheet) archive.append(Buffer.from(spreadsheet), { name: 'bautagebuch-und-bauverwaltung.xlsx' })
  }

  void (async () => {
    try {
      for (const file of files) {
        if (signal.aborted || output.destroyed) return
        const signed = await access.client.storage.from(file.bucket).createSignedUrl(file.key, 60)
        if (!signed.data) throw new Error('Archive file unavailable')
        const response = await fetch(signed.data.signedUrl, { cache: 'no-store', signal, redirect: 'error' })
        if (!response.ok || !response.body) throw new Error('Archive file unavailable')
        const source = Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>)
        const hash = createHash('sha256')
        let bytes = 0
        const integrity = new Transform({
          transform(chunk: Buffer, _encoding, done) {
            bytes += chunk.length
            hash.update(chunk)
            done(null, chunk)
          },
          flush(done) {
            const digest = hash.digest('hex')
            if (bytes !== file.bytes || (file.archive?.sha256 && file.archive.sha256 !== digest)) {
              done(new Error('Archive file integrity mismatch'))
              return
            }
            hashByName.set(file.name, digest)
            done()
          },
        })
        source.once('error', (error) => integrity.destroy(error))
        integrity.once('error', (error) => archive.destroy(error))
        const written = new Promise<void>((resolve, reject) => {
          const close = () => { archive.removeListener('entry', finished); reject(new Error('Archive stream closed')) }
          const finished = ({ name }: { name: string }) => {
            if (name !== file.name) return
            output.removeListener('close', close)
            archive.removeListener('entry', finished)
            resolve()
          }
          output.once('close', close)
          archive.on('entry', finished)
        })
        archive.append(source.pipe(integrity), { name: file.name })
        await written
      }
      writeManifest()
      await archive.finalize()
    } catch (error) {
      archive.abort()
      output.destroy(error instanceof Error ? error : new Error('Archive failed'))
    }
  })()

  return Readable.toWeb(output) as ReadableStream<Uint8Array>
}
