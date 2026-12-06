import 'server-only'
import { PassThrough, Readable } from 'node:stream'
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

export async function makeProjectArchive(access: Admin, records: ProjectArchive, part: number | null, signal: AbortSignal) {
  const parts = groups(records.files)
  if (part !== null && (part < 0 || part > parts.length)) return null
  const includeMetadata = part === null || part === 0
  const spreadsheet = includeMetadata ? await tableXlsx(archiveWorkbook(records)) : null
  const files = part === null ? records.files : part === 0 ? [] : parts[part - 1]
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
  const manifest = {
    version: 1, project: records.name, generated_at: new Date().toISOString(), part: part ?? 'full',
    parts: parts.map((files, index) => ({ number: index + 1, bytes: files.reduce((total, file) => total + file.bytes, 0), files: files.length })),
    files: parts.flatMap((files, index) => files.map((file) => ({ ...file, part: index + 1 }))),
  }
  archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' })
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
        source.once('error', (error) => archive.destroy(error))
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
        archive.append(source, { name: file.name })
        await written
      }
      await archive.finalize()
    } catch (error) {
      archive.abort()
      output.destroy(error instanceof Error ? error : new Error('Archive failed'))
    }
  })()

  return Readable.toWeb(output) as ReadableStream<Uint8Array>
}
