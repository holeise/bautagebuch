import { execFileSync, spawn } from 'node:child_process'
import { createServer, request as upstreamRequest } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const projectId = '10000000-0000-4000-8000-000000000001'
const adminId = '20000000-0000-4000-8000-000000000001'
const admin = { id: adminId, email: 'admin@example.invalid', aud: 'authenticated', role: 'authenticated' }
const publishableKey = 'sb_publishable_regression_fixture'
const serviceKey = 'supabase_service_regression_fixture'
const objects = new Map()
const signedUploads = new Map()
const signedPreviews = new Map()
const resumableUploads = new Map()
const activeSessions = new Map()
const refreshSessions = new Map()

// The production app speaks to an isolated HTTP fixture. SQL runs against the actual migration.
// Synthetic tokens only exist in the fixture; it recognizes them by exact value.
await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, invited_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
`)
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000100_phase_1.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000200_private_access.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000300_journal.sql', import.meta.url), 'utf8'))
await db.exec(`
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
`)
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000400_media.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000500_contributions.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000600_guest_media.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000700_inline_media.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/migrations/20261206000800_photo_annotations.sql', import.meta.url), 'utf8'))
for (const migration of ['20261206000900_helpers.sql', '20261206001000_contacts.sql', '20261206001100_budget.sql', '20261206001200_documents.sql']) {
  await db.exec(await readFile(new URL('../../supabase/migrations/' + migration, import.meta.url), 'utf8'))
}
for (const migration of ['20261206001300_meetings_and_schedule.sql', '20261206001400_defects.sql']) {
  await db.exec(await readFile(new URL('../../supabase/migrations/' + migration, import.meta.url), 'utf8'))
}
await db.exec(await readFile(new URL('../../supabase/migrations/20261206001500_weather_and_assistant.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/migrations/20261206001600_gallery_and_storage_usage.sql', import.meta.url), 'utf8'))
for (const migration of ['20261206001700_icloud_archive.sql', '20261206001800_storage_reservations.sql', '20261206001900_web_publication.sql', '20261206002000_admin_video.sql', '20261206002100_expired_uploads.sql', '20261206002200_schedule_dependencies.sql', '20261206002300_guest_annotations.sql', '20261206002400_guest_attachments.sql', '20261206002500_archive_cloud_status.sql']) {
  await db.exec(await readFile(new URL('../../supabase/migrations/' + migration, import.meta.url), 'utf8'))
}
await db.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [adminId, admin.email])
await db.query("insert into public.projects (id, slug) values ($1, 'unser-hausbau')", [projectId])
await db.query("insert into public.project_public_settings (project_id, name) values ($1, 'Regressionstest')", [projectId])
await db.query('insert into public.project_members (project_id, user_id) values ($1, $2)', [projectId, adminId])

await db.exec(await readFile(new URL('../../supabase/upgrade_phase_4.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/upgrade_helfer.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/upgrade_kontakte.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../../supabase/upgrade_helferstunden.sql', import.meta.url), 'utf8'))

function newSession() {
  const expiry = Math.floor(Date.now() / 1000) + 3600
  const json = (value) => Buffer.from(JSON.stringify(value, (key, val) => ['day_date', 'contribution_date', 'entry_date', 'due_date', 'meeting_date', 'reported_date', 'closed_date', 'start_date', 'end_date', 'actual_start', 'actual_end'].includes(key) && typeof val === 'string' ? val.slice(0, 10) : val)).toString('base64url')
  const accessToken = [
    json({ typ: 'JWT', alg: 'HS256' }),
    json({ sub: adminId, exp: expiry, session_id: randomUUID() }),
    Buffer.from(randomUUID()).toString('base64url'),
  ].join('.')
  const refreshToken = randomUUID()
  activeSessions.set(accessToken, refreshToken)
  refreshSessions.set(refreshToken, accessToken)
  return { access_token: accessToken, refresh_token: refreshToken, expires_at: expiry, expires_in: 3600, token_type: 'bearer', user: admin }
}

function revoke(token) {
  const refreshToken = activeSessions.get(token)
  activeSessions.delete(token)
  refreshSessions.delete(refreshToken)
}

async function projectQuery(authenticated, work, service = false) {
  return db.transaction(async (tx) => {
    await tx.exec(service ? 'set local role service_role' : authenticated ? 'set local role authenticated' : 'set local role anon')
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [authenticated ? adminId : ''])
    return work(tx)
  })
}

async function handle(request, response) {
  const url = new URL(request.url, 'http://127.0.0.1:3102')
  const { pathname, searchParams } = url
  const token = request.headers.authorization?.replace(/^Bearer /, '')
  function send(status, value) {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(value === undefined ? undefined : JSON.stringify(value, (key, val) => ['day_date', 'contribution_date', 'entry_date', 'due_date', 'meeting_date', 'reported_date', 'closed_date', 'start_date', 'end_date', 'actual_start', 'actual_end'].includes(key) && typeof val === 'string' ? val.slice(0, 10) : val))
  }
  async function bytes() {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    return Buffer.concat(chunks)
  }
  async function body() {
    return JSON.parse((await bytes()).toString())
  }

  if (request.method === 'POST' && pathname === '/fixture/reset') {
    await db.query(`
      insert into public.project_public_settings (project_id, name) values ($1, 'Regressionstest')
      on conflict (project_id) do update set
        name = excluded.name, description = '', phase = '', progress = null, is_published = false
    `, [projectId])
    await db.exec('delete from public.assistant_requests; delete from public.project_weather_settings; delete from public.defects; delete from public.project_tasks;')
    await db.exec(`delete from public.contact_document_links; delete from public.project_documents; delete from public.meetings; delete from public.budget_entries; delete from public.budget_positions;
      delete from public.budget_settings; delete from public.contacts; delete from public.helper_attendance; delete from public.helper_work_archive; delete from public.helper_work; delete from public.helpers; delete from public.helper_visibility;`)
    await db.exec('delete from public.visitor_contributions; delete from public.project_media; delete from public.visitor_invites; delete from public.journal_days;')
    await db.query('delete from public.guest_media')
    await db.exec('delete from public.archive_assets; delete from public.archive_clients; delete from public.archive_settings; delete from public.web_publication;')
    objects.clear()
    signedUploads.clear()
    signedPreviews.clear()
    resumableUploads.clear()
    activeSessions.clear()
    refreshSessions.clear()
    return send(204)
  }

  if (request.method === 'DELETE' && pathname === '/fixture/settings') {
    await db.query('delete from public.project_public_settings where project_id = $1', [projectId])
    return send(204)
  }

  if (pathname === '/fixture/visitor' && request.method === 'POST') {
    const { token, scope = 'project', day = null } = await body()
    await db.query(`insert into public.visitor_invites (project_id, label, scope, token_hash, day_id)
      values ($1, 'Browsertest', $2, sha256(convert_to($3, 'UTF8')), $4)`, [projectId, scope, token, day])
    return send(204)
  }

  if (pathname === '/fixture/verwaltung' && request.method === 'POST') {
    const helper = (await db.query("insert into public.helpers (project_id, name) values ($1, 'Testhelferin') returning id", [projectId])).rows[0].id
    const day = (await db.query("insert into public.journal_days (project_id, title, day_date) values ($1, 'Mauerwerk', '2026-04-04') returning id", [projectId])).rows[0].id
    await db.query(`insert into public.helper_work_archive
      (id, project_id, helper_id, day_id, minutes, activity, created_at, helper_name, day_date, day_title, phase, trade)
      values ($1,$2,$3,$4,135,'Historische Testbuchung',now(),'Testhelferin','2026-04-04','Mauerwerk','','')`,
    [randomUUID(), projectId, helper, day])
    const contact = (await db.query("insert into public.contacts (project_id, company, phone) values ($1, 'Testfirma', '+49 30 555000') returning id", [projectId])).rows[0].id
    const position = (await db.query("insert into public.budget_positions (project_id, title, planned_cents, contact_id, day_id) values ($1, 'Mauerwerk', 80000, $2, $3) returning id", [projectId, contact, day])).rows[0].id
    const invoice = (await db.query(`insert into public.budget_entries (project_id, position_id, kind, reference, entry_date, due_date, amount_cents)
      values ($1, $2, 'invoice', 'Testrechnung 01', '2026-04-04', '2026-04-30', 65432) returning id`, [projectId, position])).rows[0].id
    await db.query('insert into public.budget_settings values ($1, 150000)', [projectId])
    return send(200, { helper, day, contact, position, invoice })
  }

  if (pathname === '/fixture/phase3' && request.method === 'POST') {
    const { mode, token, seed, restore, revoke, asset, sha } = await body()
    if (revoke) await db.query("update public.archive_clients set revoked_at = now() where project_id = $1", [projectId])
    if (restore) {
      await projectQuery(true, (tx) => tx.query('select public.confirm_archive_copy($1,$2,$3)', [projectId, asset, sha]))
      await db.query("update public.archive_assets set storage_state = 'archive_only' where id = $1 and state = 'confirmed'", [asset])
    }
    if (mode) await projectQuery(true, (tx) => tx.query('select public.save_web_mode($1,$2,false,false,true)', [projectId, mode]))
    if (!seed) return send(204)

    const day = (await db.query("insert into public.journal_days(project_id,title,day_date) values ($1,'Öffentlicher Prüfbautag','2026-04-04') returning id,version", [projectId])).rows[0]
    const hidden = (await db.query("insert into public.journal_days(project_id,title,day_date) values ($1,'Nur eingeladene Besucher','2026-04-05') returning id,version", [projectId])).rows[0]
    const media = randomUUID()
    const original = Buffer.from('isolated test original', 'utf8')
    const preview = Buffer.from('isolated test derivative', 'utf8')
    await db.query(`insert into public.project_media(id,project_id,day_id,original_name,original_mime,original_bytes,preview_bytes,status,caption,is_published)
      values ($1,$2,$3,'Pruefvideo.mov','video/quicktime',$4,$5,'ready','Testfilm',true)`, [media,projectId,day.id,original.length,preview.length])
    await projectQuery(true, async (tx) => {
      for (const draft of [day, hidden]) {
        await tx.query('select public.change_journal_publication($1,$2,$3,true)', [projectId,draft.id,draft.version])
      }
      await tx.query('select public.share_web_content($1,$2,$3,true,true)', [projectId,'day',day.id])
      await tx.query('select public.share_web_content($1,$2,$3,true,true)', [projectId,'photo',media])
    })
    await db.query("insert into public.archive_clients(project_id,name,secret_hash) values ($1,'Mock-Mac',sha256(convert_to($2,'UTF8')))", [projectId, token])
    await db.query("update public.project_public_settings set is_published = true where project_id = $1", [projectId])
    if (mode) await projectQuery(true, (tx) => tx.query('select public.save_web_mode($1,$2,false,false,true)', [projectId, mode]))
    objects.set(`house-originals/${projectId}/${media}/original`, { bytes: original, mime: 'video/quicktime' })
    objects.set(`house-previews/${projectId}/${media}/preview.mp4`, { bytes: preview, mime: 'video/mp4' })
    return send(200, { media, day: day.id, hidden: hidden.id, original: original.toString() })
  }

  const service = request.headers.apikey === serviceKey && token === serviceKey
  const authenticated = activeSessions.has(token)

  if (pathname.startsWith('/storage/v1/upload/resumable/sign')) {
    response.setHeader('Access-Control-Allow-Origin', 'https://127.0.0.1:3101')
    response.setHeader('Access-Control-Allow-Methods', 'POST, HEAD, PATCH, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'apikey,x-signature,tus-resumable,upload-offset,upload-metadata,upload-length,content-type')
    response.setHeader('Access-Control-Expose-Headers', 'location,upload-offset,upload-length')
    if (request.method === 'OPTIONS') return send(204)
    const signed = request.headers['x-signature']
    const key = signedUploads.get(signed)
    if (!key || request.headers.apikey !== publishableKey) return send(403)
    response.setHeader('Tus-Resumable', '1.0.0')
    if (request.method === 'POST') {
      const pairs = request.headers['upload-metadata'].split(',').map((field) => {
        const [name, value] = field.split(' ')
        return [name, Buffer.from(value, 'base64').toString()]
      })
      const metadata = Object.fromEntries(pairs)
      if (key !== metadata.bucketName + '/' + metadata.objectName) return send(403)
      const id = randomUUID()
      const uploadSize = Number(request.headers['upload-length'])
      if (!Number.isSafeInteger(uploadSize) || uploadSize < 1 || uploadSize > 48 * 1024 * 1024) return send(400)
      resumableUploads.set(id, { key, length: uploadSize, received: Buffer.alloc(0), mime: metadata.contentType, probes: 0 })
      response.setHeader('Location', `http://127.0.0.1:3102/storage/v1/upload/resumable/sign/${id}`)
      return send(201)
    }
    const job = resumableUploads.get(pathname.split('/').at(-1))
    if (!job || job.key !== key) return send(404)
    if (request.method === 'HEAD') {
      job.probes++
      response.setHeader('Upload-Offset', String(job.received.length))
      response.setHeader('Upload-Length', String(job.length))
      return send(200)
    }
    if (request.method === 'PATCH') {
      if (job.received.length !== Number(request.headers['upload-offset'])) return send(409)
      const first = job.received.length === 0
      job.received = Buffer.concat([job.received, await bytes()])
      if (job.received.length > job.length) return send(413)
      if (job.received.length === job.length) {
        if (objects.has(key)) return send(409)
        objects.set(key, { bytes: job.received, mime: job.mime })
      }
      // The first acknowledgement is lost. A correctly resumed upload probes the server offset.
      if (first && job.received.length < job.length) return send(503)
      response.setHeader('Upload-Offset', String(job.received.length))
      return send(204)
    }
    return send(405)
  }
  if (pathname === '/fixture/tus-result') {
    return send(200, Array.from(resumableUploads.values(), ({ length, received, probes }) => ({ length, received: received.length, probes })))
  }

  if (pathname.startsWith('/storage/v1/object/')) {
    const path = pathname.slice('/storage/v1/object/'.length)
    const method = request.method
    const signedToken = searchParams.get('token')
    response.setHeader('Access-Control-Allow-Origin', 'https://127.0.0.1:3101')
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'content-type,x-upsert,apikey')
    if (method === 'OPTIONS') return send(204)
    if (method === 'POST' && path.startsWith('upload/sign/') && (service || authenticated)) {
      const key = path.slice('upload/sign/'.length)
      const signed = randomUUID()
      signedUploads.set(signed, key)
      return send(200, { url: '/object/' + path + '?token=' + signed, token: signed })
    }
    if (method === 'PUT' && path.startsWith('upload/sign/')) {
      const key = path.slice('upload/sign/'.length)
      if (signedUploads.get(signedToken) !== key || objects.has(key)) return send(403, { message: 'Bad upload link' })
      objects.set(key, { bytes: await bytes(), mime: request.headers['content-type'] })
      return send(200, { Key: key })
    }
    if (method === 'DELETE' && (service || authenticated) && !path.includes('/')) {
      const { prefixes } = await body()
      const deleted = prefixes.filter((name) => objects.delete(path + '/' + name))
      return send(200, deleted.map((name) => ({ name })))
    }
    if (method === 'GET' && path.startsWith('info/') && (service || authenticated)) {
      const key = path.slice('info/'.length)
      return objects.has(key) ? send(200, { name: key }) : send(404, { code: 'NoSuchKey', message: 'Missing' })
    }
    if (method === 'POST' && path.startsWith('sign/') && (service || authenticated)) {
      const key = path.slice('sign/'.length)
      if (!objects.has(key)) return send(404, { message: 'Missing' })
      const signed = randomUUID()
      signedPreviews.set(signed, key)
      return send(200, { signedURL: '/object/' + path + '?token=' + signed })
    }
    if (method === 'POST' && ((path.startsWith('house-guest-previews/') && service) || (path.startsWith('house-previews/') && authenticated))) {
      objects.set(path, { bytes: await bytes(), mime: request.headers['content-type'] })
      return send(200, { Key: path })
    }
    if (method === 'GET' && (service || authenticated || path.startsWith('sign/'))) {
      const key = path.startsWith('sign/') ? path.slice('sign/'.length) : path
      if (!service && !authenticated && signedPreviews.get(signedToken) !== key) return send(403, { message: 'Missing authorization' })
      const object = objects.get(key)
      if (!object) return send(404, { message: 'Missing' })
      const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '')
      if (range) {
        const part = object.bytes.subarray(Number(range[1]), Number(range[2]) + 1)
        response.writeHead(206, { 'Content-Type': object.mime, 'Content-Length': part.length,
          'Content-Range': `bytes ${range[1]}-${range[2]}/${object.bytes.length}`, 'Accept-Ranges': 'bytes' })
        return response.end(part)
      }
      response.writeHead(200, { 'Content-Type': object.mime, 'Content-Length': object.bytes.length })
      return response.end(object.bytes)
    }
    return send(403, { message: 'Missing authorization' })
  }
  if (!service && request.headers.apikey !== publishableKey) return send(401, { message: 'Unexpected fixture key' })

  if (request.method === 'POST' && pathname === '/auth/v1/token') {
    const grant = searchParams.get('grant_type')
    const data = await body()
    if (grant === 'password' && data.email === admin.email && data.password === 'fixture-password') {
      return send(200, newSession())
    }
    const previousToken = refreshSessions.get(data.refresh_token)
    if (grant === 'refresh_token' && previousToken) {
      revoke(previousToken)
      return send(200, newSession())
    }
    return send(400, { code: 'invalid_grant', message: 'Invalid fixture credentials' })
  }
  if (pathname === '/auth/v1/user') {
    return authenticated ? send(200, admin) : send(401, { code: 'session_not_found', message: 'Missing fixture session' })
  }
  if (pathname === '/auth/v1/logout' && request.method === 'POST' && authenticated) {
    revoke(token)
    return send(204)
  }

  if (request.method === 'POST') {
    const rpc = {
      '/rest/v1/rpc/archive_cloud_checklist': ['select public.archive_cloud_checklist($1) as result', ['p_secret'], true],
      '/rest/v1/rpc/archive_report_cloud_status': [
        'select public.archive_report_cloud_status($1,$2) as result', ['p_secret', 'p_updates'], true,
      ],
      '/rest/v1/rpc/archive_claim': ['select * from public.archive_claim($1)', ['p_secret'], false],
      '/rest/v1/rpc/archive_prepare': [
        'select public.archive_prepare($1,$2,$3,$4,$5) as result', ['p_secret', 'p_id', 'p_lease', 'p_sha', 'p_path'], true,
      ],
      '/rest/v1/rpc/archive_result': [
        'select public.archive_result($1,$2,$3,$4,$5,$6) as result', ['p_secret', 'p_id', 'p_lease', 'p_sha', 'p_cloud', 'p_error'], true,
      ],
      '/rest/v1/rpc/confirm_archive_copy': [
        'select public.confirm_archive_copy($1,$2,$3) as result', ['p_project', 'p_id', 'p_sha'], true,
      ],
      '/rest/v1/rpc/web_access': ['select * from public.web_access($1)', ['p_slug'], false],
      '/rest/v1/rpc/read_guest_annotations': ['select * from public.read_guest_annotations($1,$2)', ['p_secret', 'p_ids'], false],
      '/rest/v1/rpc/read_web_dashboard': ['select * from public.read_web_dashboard($1)', ['p_slug'], false],
      '/rest/v1/rpc/read_web_days': [
        'select * from public.read_web_days($1,$2,$3,$4,$5,$6,$7,$8)',
        ['p_slug', 'p_before', 'p_after', 'p_offset', 'p_limit', 'p_query', 'p_phase', 'p_trade'], false,
      ],
      '/rest/v1/rpc/read_web_day': ['select * from public.read_web_day($1,$2)', ['p_slug', 'p_day'], false],
      '/rest/v1/rpc/read_web_media': ['select * from public.read_web_media($1,$2,$3,$4,$5)', ['p_slug', 'p_day', 'p_kind', 'p_offset', 'p_limit'], false],
      '/rest/v1/rpc/web_counts': ['select * from public.web_counts($1)', ['p_slug'], false],
      '/rest/v1/rpc/resolve_web_preview': ['select * from public.resolve_web_preview($1,$2,$3)', ['p_slug', 'p_id', 'p_kind'], false],
      '/rest/v1/rpc/archive_photo_quality': ['select public.archive_photo_quality($1) as result', ['p_project'], true],
      '/rest/v1/rpc/record_archive_checksum': [
        'select public.record_archive_checksum($1,$2,$3,$4) as result', ['p_project', 'p_kind', 'p_source', 'p_sha'], true,
      ],
      '/rest/v1/rpc/attach_contact_document': ['select public.attach_contact_document($1,$2,$3,$4,$5) as result',
        ['p_project','p_contact','p_document','p_sha','p_size'], true],
      '/rest/v1/rpc/detach_contact_document': ['select public.detach_contact_document($1,$2,$3) as result',
        ['p_project','p_contact','p_document'], true],
      '/rest/v1/rpc/prepare_unlinked_document_removal': ['select public.prepare_unlinked_document_removal($1,$2,$3) as result',
        ['p_project','p_document','p_cancel'], true],
      '/rest/v1/rpc/read_visitor_day_helpers': ['select * from public.read_visitor_day_helpers($1,$2)', ['p_secret','p_day'], false],
      '/rest/v1/rpc/save_journal_with_attendance': ['select public.save_journal_with_attendance($1,$2,$3,$4,$5) as result',
        ['p_project','p_day','p_version','p_draft','p_helpers'], true],
      '/rest/v1/rpc/save_journal_with_helper_hours': ['select public.save_journal_with_helper_hours($1,$2,$3,$4,$5) as result',
        ['p_project','p_day','p_version','p_draft','p_hours'], true],
      '/rest/v1/rpc/read_shared_invite': ['select * from public.read_shared_invite($1)', ['p_project'], false],
      '/rest/v1/rpc/manage_shared_invite': ['select public.manage_shared_invite($1,$2,$3,$4::text::bytea) as result', ['p_project','p_operation','p_seed','p_hash'], true],
      '/rest/v1/rpc/visitor_is_shared': ['select public.visitor_is_shared($1) as result', ['p_secret'], true],
      '/rest/v1/rpc/read_day_contributions': ['select * from public.read_day_contributions($1,$2)', ['p_secret','p_day'], false],
      '/rest/v1/rpc/read_casa_gallery': ['select * from public.read_casa_gallery($1,$2,$3,$4,$5,$6,$7)',
        ['p_slug','p_secret','p_day','p_kind','p_source','p_offset','p_limit'], false],
      '/rest/v1/rpc/read_casa_day_cards': ['select * from public.read_casa_day_cards($1,$2,$3)', ['p_slug','p_secret','p_days'], false],
      '/rest/v1/rpc/ensure_mobile_draft': ['select public.ensure_mobile_draft($1,$2,$3,$4) as result', ['p_project','p_day','p_date','p_title'], true],
      '/rest/v1/rpc/edit_day_media': ['select public.edit_day_media($1,$2,$3,$4,$5) as result', ['p_project','p_day','p_media','p_operation','p_caption'], true],
      '/rest/v1/rpc/publish_mobile_day': ['select public.publish_mobile_day($1,$2,$3) as result', ['p_project','p_day','p_version'], true],
      '/rest/v1/rpc/visitor_access': ['select public.visitor_access($1) as result', ['p_secret'], true],
      '/rest/v1/rpc/exchange_visitor_invite': ['select public.exchange_visitor_invite($1, $2) as result', ['p_token', 'p_secret'], true],
      '/rest/v1/rpc/read_visitor_days': [
        'select * from public.read_visitor_days($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        ['p_secret', 'p_day_id', 'p_before', 'p_after', 'p_offset', 'p_limit', 'p_query', 'p_phase', 'p_trade'], false,
      ],
      '/rest/v1/rpc/count_visitor_days': ['select public.count_visitor_days($1) as result', ['p_secret'], true],
      '/rest/v1/rpc/read_visitor_day': ['select * from public.read_visitor_day($1, $2)', ['p_secret', 'p_day_id'], false],
      '/rest/v1/rpc/change_journal_publication': [
        'select public.change_journal_publication($1, $2, $3, $4) as result',
        ['p_project_id', 'p_day_id', 'p_version', 'p_publish'], true,
      ],
      '/rest/v1/rpc/read_visitor_media': [
        'select * from public.read_visitor_media($1, $2, $3, $4, $5)',
        ['p_secret', 'p_day_id', 'p_media_id', 'p_offset', 'p_limit'], false,
      ],
      '/rest/v1/rpc/count_visitor_media': ['select public.count_visitor_media($1) as result', ['p_secret'], true],
      '/rest/v1/rpc/project_media_usage': ['select public.project_media_usage($1) as result', ['p_project_id'], true],
      '/rest/v1/rpc/submit_visitor_contribution': [
        'select public.submit_visitor_contribution($1, $2, $3, $4, $5, $6) as result',
        ['p_secret', 'p_id', 'p_day_id', 'p_date', 'p_name', 'p_message'], true,
      ],
      '/rest/v1/rpc/reserve_guest_media': [
        'select * from public.reserve_guest_media($1, $2, $3, $4, $5, $6)',
        ['p_secret', 'p_id', 'p_batch', 'p_name', 'p_mime', 'p_bytes'], false,
      ],
      '/rest/v1/rpc/claim_guest_media': [
        'select * from public.claim_guest_media($1, $2, $3, $4)',
        ['p_secret', 'p_id', 'p_batch', 'p_operation'], false,
      ],
      '/rest/v1/rpc/complete_guest_media': [
        'select public.complete_guest_media($1, $2, $3, $4, $5, $6) as result',
        ['p_secret', 'p_id', 'p_operation', 'p_state', 'p_mime', 'p_bytes'], true,
      ],
      '/rest/v1/rpc/submit_visitor_contribution_with_media': [
        'select public.submit_visitor_contribution_with_media($1, $2, $3, $4, $5, $6, $7) as result',
        ['p_secret', 'p_id', 'p_day_id', 'p_date', 'p_name', 'p_message', 'p_assets'], true,
      ],
      '/rest/v1/rpc/visitor_guest_gallery': [
        'select * from public.visitor_guest_gallery($1, $2, $3)', ['p_secret', 'p_offset', 'p_limit'], false,
      ],
      '/rest/v1/rpc/count_visitor_guest_gallery': ['select public.count_visitor_guest_gallery($1) as result', ['p_secret'], true],
      '/rest/v1/rpc/read_visitor_guest_media': [
        'select * from public.read_visitor_guest_media($1, $2, $3)', ['p_secret', 'p_day_id', 'p_asset'], false,
      ],
      '/rest/v1/rpc/admin_helper_totals': ['select * from public.admin_helper_totals($1)', ['p_project'], false],
      '/rest/v1/rpc/visitor_helper_totals': ['select * from public.visitor_helper_totals($1)', ['p_secret'], false],
      '/rest/v1/rpc/admin_budget_totals': ['select * from public.admin_budget_totals($1)', ['p_project'], false],
      '/rest/v1/rpc/read_visitor_contributions': [
        'select * from public.read_visitor_contributions($1, $2)', ['p_secret', 'p_day_id'], false,
      ],
      '/rest/v1/rpc/end_visitor_session': ['select public.end_visitor_session($1) as result', ['p_secret'], true],
      '/rest/v1/rpc/read_visitor_project': ['select * from public.read_visitor_project($1)', ['p_secret'], false],
    }[pathname]
    if (rpc) {
      const [sql, keys, scalar] = rpc
      const input = await body()
      const { rows } = await projectQuery(authenticated, (tx) => tx.query(sql, keys.map((key) => input[key])), service)
      return send(200, scalar ? rows[0].result : rows)
    }
  }

  if (pathname === '/rest/v1/project_milestones' && request.method === 'GET') {
    return send(200, [])
  }
  if (pathname === '/rest/v1/projects' && request.method === 'GET') {
    const slug = searchParams.get('slug')?.replace(/^eq\./, '')
    const { rows } = await projectQuery(authenticated, (tx) => tx.query('select id from public.projects where slug = $1', [slug]))
    return send(200, rows)
  }
  if (pathname === '/rest/v1/project_public_settings') {
    const id = searchParams.get('project_id')?.replace(/^eq\./, '')
    if (request.method === 'GET') {
      const { rows } = await projectQuery(authenticated, (tx) => tx.query(
        'select name, description, phase, progress, is_published from public.project_public_settings where project_id = $1 and (not $2 or is_published)',
        [id, searchParams.get('is_published') === 'eq.true'],
      ))
      return send(200, rows)
    }
    if (request.method === 'PATCH') {
      const { name, description, phase, progress, is_published } = await body()
      const { rows } = await projectQuery(authenticated, (tx) => tx.query(`
        update public.project_public_settings set name = $1, description = $2, phase = $3, progress = $4, is_published = $5
        where project_id = $6 returning is_published
      `, [name, description, phase, progress, is_published, id]))
      return send(200, rows)
    }
  }
  const equals = (key) => {
    const raw = searchParams.get(key)
    return raw?.startsWith('eq.') ? raw.slice(3) : null
  }
  const sendRows = (rows) => send(200, request.headers.accept === 'application/vnd.pgrst.object+json' ? rows[0] : rows)
  const project = equals('project_id')
  const id = equals('id')
  if (pathname === '/rest/v1/project_documents' && request.method !== 'GET') {
    const input = request.method === 'DELETE' ? {} : await body()
    const { rows } = await projectQuery(authenticated, (tx) => {
      if (request.method === 'POST') return tx.query(`insert into public.project_documents
         (id,project_id,contact_id,position_id,entry_id,meeting_id,original_name,mime,bytes,contact_sha256)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [input.id, input.project_id, input.contact_id, input.position_id, input.entry_id, input.meeting_id, input.original_name, input.mime, input.bytes, input.contact_sha256 ?? null])
      if (request.method === 'DELETE') return tx.query('delete from public.project_documents where project_id = $1 and id = $2 returning id', [project, id])
      return tx.query('update public.project_documents set state = $1 where project_id = $2 and id = $3 returning id', [input.state, project, id])
    })
    return sendRows(rows)
  }

  if (['/rest/v1/contacts', '/rest/v1/contact_information'].includes(pathname) && request.method !== 'GET') {
    const table = pathname.endsWith('/contacts') ? 'contacts' : 'contact_information'
    const fields = table === 'contacts'
      ? ['company', 'person', 'trade', 'category', 'phone', 'mobile', 'email', 'street', 'postal_code', 'city', 'address', 'website', 'notes']
      : ['entry_date', 'kind', 'title', 'body']
    const input = request.method === 'DELETE' ? {} : await body()
    const { rows } = await projectQuery(authenticated, (tx) => {
      if (request.method === 'POST') {
        return tx.query(`insert into public.${table} (${['project_id', ...fields, ...(table === 'contacts' ? [] : ['contact_id'])].join(',')})
          values (${Array.from({ length: fields.length + (table === 'contacts' ? 1 : 2) }, (_, index) => '$' + (index + 1)).join(',')}) returning id`,
        [input.project_id, ...fields.map((field) => input[field]), ...(table === 'contacts' ? [] : [input.contact_id])])
      }
      const args = [project, id, ...(table === 'contacts' ? [] : [equals('contact_id')])]
      const where = 'where project_id = $1 and id = $2' + (table === 'contacts' ? '' : ' and contact_id = $3')
      if (request.method === 'DELETE') return tx.query(`delete from public.${table} ${where} returning id`, args)
      return tx.query(`update public.${table} set ${fields.map((field, index) => field + ' = $' + (args.length + index + 1)).join(',')} ${where} returning id`,
        [...args, ...fields.map((field) => input[field])])
    })
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/meetings' && request.method !== 'GET') {
    const input = await body()
    const { rows } = await projectQuery(authenticated, (tx) => request.method === 'POST'
      ? tx.query('insert into public.meetings (project_id, title, meeting_date) values ($1,$2,$3) returning id',
        [input.project_id, input.title, input.meeting_date])
      : tx.query(`update public.meetings set notes = $1, sketch = $2, background_id = $3
        where project_id = $4 and id = $5 and sketch_version = $6 returning sketch_version`,
      [input.notes, JSON.stringify(input.sketch), input.background_id, project, id, equals('sketch_version')]))
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/project_tasks' && request.method === 'POST') {
    const input = await body()
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(`
      insert into public.project_tasks (project_id, title, start_date, end_date, meeting_id, state, progress)
      values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [input.project_id, input.title, input.start_date, input.end_date, input.meeting_id, input.state, input.progress]))
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/helpers' && request.method === 'POST') {
    const input = await body()
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(`
      insert into public.helpers (project_id, name) values ($1,$2) returning id, name, is_active`,
    [input.project_id, input.name]))
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/budget_entries' && request.method === 'POST') {
    const input = await body()
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(`
      insert into public.budget_entries (project_id, position_id, parent_id, kind, reference, entry_date, due_date, amount_cents)
      values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [input.project_id, input.position_id, input.parent_id, input.kind, input.reference, input.entry_date, input.due_date, input.amount_cents]))
    return sendRows(rows)
  }

  if (request.method === 'GET' && pathname === '/rest/v1/archive_assets') {
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(
      'select source_kind,source_id,copy_path,sha256,storage_state from public.archive_assets where project_id = $1 and ($2::uuid is null or source_id = $2) and ($3::text is null or source_kind = $3) and ($4::text is null or sha256 = $4)',
      [project, equals('source_id'), equals('source_kind'), equals('sha256')],
    ))
    return sendRows(rows)
  }

  const projectReads = {
    '/rest/v1/archive_settings': 'archive_settings',
    '/rest/v1/guest_gallery': 'guest_gallery',
    '/rest/v1/meetings': 'meetings',
    '/rest/v1/meeting_contacts': 'meeting_contacts',
    '/rest/v1/project_tasks': 'project_tasks',
    '/rest/v1/task_dependencies': 'task_dependencies',
    '/rest/v1/defects': 'defects',
    '/rest/v1/defect_history': 'defect_history',
    '/rest/v1/defect_photos': 'defect_photos',
    '/rest/v1/day_weather': 'day_weather',
    '/rest/v1/project_weather_settings': 'project_weather_settings',
    '/rest/v1/helpers': 'helpers',
    '/rest/v1/helper_work_report': 'helper_work_report',
    '/rest/v1/helper_work': 'helper_work',
    '/rest/v1/helper_work_archive': 'helper_work_archive',
    '/rest/v1/helper_attendance': 'helper_attendance',
    '/rest/v1/helper_attendance_report': 'helper_attendance_report',
    '/rest/v1/helper_visibility': 'helper_visibility',
    '/rest/v1/contacts': 'contacts',
    '/rest/v1/contact_information': 'contact_information',
    '/rest/v1/contact_directory': 'contact_directory',
    '/rest/v1/contact_attachments': 'contact_attachments',
    '/rest/v1/contact_document_links': 'contact_document_links',
    '/rest/v1/budget_settings': 'budget_settings',
    '/rest/v1/budget_entries': 'budget_entries',
    '/rest/v1/budget_positions': 'budget_positions',
    '/rest/v1/budget_summary': 'budget_summary',
    '/rest/v1/budget_invoice_status': 'budget_invoice_status',
    '/rest/v1/project_documents': 'project_documents',
  }
  if (request.method === 'GET' && projectReads[pathname]) {
    const table = projectReads[pathname]
    const clauses = ['project_id = $1']
    const args = [project]
    for (const key of ['id', 'helper_id', 'day_id', 'position_id', 'contact_id', 'meeting_id',
      'trade', 'category', 'company', 'person', 'state', 'removal_pending', 'search_terms', 'original_name']) {
      for (const raw of searchParams.getAll(key)) {
        const match = /^(eq|ilike|in)\.(.*)$/.exec(raw)
        if (!match) continue
        if (match[1] === 'in') {
          args.push(match[2].slice(1, -1).split(','))
          clauses.push(key + ' = any($' + args.length + ')')
        } else {
          args.push(match[2])
          clauses.push(key + (match[1] === 'ilike' ? ' ilike $' : ' = $') + args.length)
        }
      }
    }
    const contactTable = table.startsWith('contact') || table === 'project_documents'
    const order = contactTable ? (searchParams.get('order') ?? '').split(',').map((entry) => {
      const [column, direction] = entry.split('.')
      return ['id', 'company', 'person', 'trade', 'company_sort', 'person_sort', 'trade_sort', 'created_at', 'updated_at', 'entry_date', 'contact_id', 'document_id'].includes(column)
        && ['asc', 'desc'].includes(direction) ? column + ' ' + direction : ''
    }).filter(Boolean).join(', ') : table === 'helper_attendance_report' ? 'day_date desc, day_id, helper_id' : ''
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(
      `select * from public.${table} where ${clauses.join(' and ')} ${order ? 'order by ' + order : ''}`, args,
    ))
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/published_media') {
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(
      'select * from public.published_media where project_id = $1 and ($2::uuid is null or day_id = $2)',
      [project, equals('day_id')],
    ))
    if (request.method === 'HEAD') {
      response.writeHead(200, { 'Content-Range': `*/${rows.length}` })
      return response.end()
    }
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/guest_media') {
    const filter = searchParams.get('contribution_id')
    const contributions = filter?.startsWith('in.(') ? filter.slice(4, -1).split(',') : null
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(`
      select id, project_id, contribution_id, original_name, original_mime, original_bytes, preview_mime, preview_bytes, state, created_at from public.guest_media
      where project_id = $1 and ($2::uuid is null or id = $2)
      and ($3::uuid[] is null or contribution_id = any($3))`, [project, id, contributions]))
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/project_media') {
    if (request.method === 'POST' || request.method === 'PATCH') {
      const input = await body()
      const { rows } = await projectQuery(authenticated, (tx) => request.method === 'POST'
        ? tx.query(`insert into public.project_media(id,project_id,day_id,original_name,original_mime,original_bytes,resumable,share_with_day)
          values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
          [input.id, input.project_id, input.day_id, input.original_name, input.original_mime, input.original_bytes, input.resumable, input.share_with_day ?? false])
        : tx.query('update public.project_media set status = $1, preview_bytes = $2, captured_on = $3 where project_id = $4 and id = $5 returning status',
          [input.status, input.preview_bytes, input.captured_on, project, id]))
      return sendRows(rows)
    }

    const { rows } = await projectQuery(authenticated, (tx) => tx.query(
      `select * from public.project_media where project_id = $1 and ($2::uuid is null or day_id = $2)
        and ($3::uuid is null or id = $3) and ($4::text is null or status = $4)
        and ($5::text is null or status <> $5) order by position, created_at desc, id`,
      [project, equals('day_id'), id, equals('status'), searchParams.get('status')?.startsWith('neq.') ? searchParams.get('status').slice(4) : null],
    ))
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/approved_guest_media') {
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(
      'select * from public.approved_guest_media where project_id = $1 and day_id = $2', [project, equals('day_id')],
    ))
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/visitor_contributions') {
    const input = request.method === 'PATCH' ? await body() : {}
    const { rows } = await projectQuery(authenticated, (tx) => {
      if (request.method === 'PATCH' && Object.keys(input).length === 1 && 'status' in input) return tx.query(
        'update public.visitor_contributions set status = $1 where project_id = $2 and id = $3 and status = $4 returning id',
        [input.status, project, id, equals('status')])
      if (request.method === 'PATCH') return tx.query(`
        update public.visitor_contributions set day_id = $1, contribution_date = $2, author_name = $3, message = $4, status = $5
        where project_id = $6 and id = $7 returning id`,
      [input.day_id, input.contribution_date, input.author_name, input.message, input.status, project, id])
      return tx.query(`
        select * from public.visitor_contributions
        where project_id = $1 and ($2::text is null or status = $2) and ($3::uuid is null or day_id = $3)
          and ($4::uuid is null or id = $4)
        order by created_at desc, id`, [project, equals('status'), equals('day_id'), id])
    })
    if (request.method === 'HEAD') {
      response.writeHead(200, { 'Content-Range': `*/${rows.length}` })
      return response.end()
    }
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/journal_publications') {
    const { rows } = await projectQuery(authenticated, (tx) => tx.query(`
      select * from public.journal_publications
      where project_id = $1 and ($2::uuid is null or day_id = $2) order by day_date desc`,
    [project, equals('day_id')]))
    if (request.method === 'HEAD') {
      response.writeHead(200, { 'Content-Range': `*/${rows.length}` })
      return response.end()
    }
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/visitor_invites') {
    const input = request.method === 'GET' ? {} : await body()
    const { rows } = await projectQuery(authenticated, (tx) => {
      if (request.method === 'POST') return tx.query(`
        insert into public.visitor_invites (project_id, label, scope, token_hash, expires_at, day_id)
        values ($1, $2, $3, $4::text::bytea, $5, $6)`,
      [input.project_id, input.label, input.scope, input.token_hash, input.expires_at, input.day_id])
      if (request.method === 'PATCH') return tx.query(`
        update public.visitor_invites set revoked_at = $1
        where project_id = $2 and id = $3 returning id`, [input.revoked_at, project, id])
      return tx.query(`
        select id, label, scope, expires_at, revoked_at from public.visitor_invites
        where project_id = $1 order by created_at desc`, [project])
    })
    return sendRows(rows)
  }

  if (pathname === '/rest/v1/journal_days') {
    const input = ['POST', 'PATCH'].includes(request.method) ? await body() : {}
    const { rows } = await projectQuery(authenticated, (tx) => {
      if (request.method === 'POST') return tx.query(`
        insert into public.journal_days (project_id, day_date, title) values ($1, $2, $3) returning id`,
      [input.project_id, input.day_date, input.title])
      if (request.method === 'PATCH') return tx.query(`
        update public.journal_days set day_date = $1, title = $2, summary = $3, phase = $4, trade = $5, weather = $6,
          work_done = $7, moments = $8, open_issues = $9, next_steps = $10, blocks = $11
        where project_id = $12 and id = $13 and version = $14 returning version`,
      [input.day_date, input.title, input.summary, input.phase, input.trade, input.weather, input.work_done,
        input.moments, input.open_issues, input.next_steps, JSON.stringify(input.blocks), project, id, equals('version')])
      if (request.method === 'DELETE') return tx.query('delete from public.journal_days where project_id = $1 and id = $2 returning id', [project, id])
      return tx.query(`
        select * from public.journal_days where project_id = $1 and ($2::uuid is null or id = $2)
        order by day_date desc, id`, [project, id])
    })
    return sendRows(rows)
  }
  return send(404, { message: `Unhandled fixture request ${request.method} ${pathname}` })
}

const server = createServer((request, response) => {
  handle(request, response).catch((error) => {
    response.writeHead(error.code === '42501' ? 403 : 500, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ code: error.code, message: error.message }))
  })
}).listen(3102, '127.0.0.1')

// Exercise Secure cookies on HTTPS in Chromium and WebKit. The certificate is temporary.
const tlsDirectory = mkdtempSync(join(tmpdir(), 'hausbau-test-'))
const keyPath = join(tlsDirectory, 'key.pem')
const certPath = join(tlsDirectory, 'cert.pem')
try {
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
    '-keyout', keyPath, '-out', certPath,
  ], { stdio: 'ignore' })
} catch (error) {
  rmSync(tlsDirectory, { recursive: true, force: true })
  throw error
}

const https = createHttpsServer({
  key: await readFile(keyPath), cert: await readFile(certPath),
}, (request, response) => {
  const upstream = upstreamRequest({
    hostname: '127.0.0.1', port: 3103, path: request.url, method: request.method,
    headers: { ...request.headers, 'x-forwarded-proto': 'https' },
  }, (result) => {
    response.writeHead(result.statusCode, result.headers)
    result.pipe(response)
  })
  upstream.on('error', () => response.writeHead(503).end())
  request.pipe(upstream)
}).listen(3101, '127.0.0.1')

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3103'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3102',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    APP_ORIGIN: 'https://127.0.0.1:3101',
    NODE_EXTRA_CA_CERTS: certPath,
  },
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => app.kill(signal))
}
app.on('exit', (code) => {
  https.close()
  server.close()
  rmSync(tlsDirectory, { recursive: true, force: true })
  process.exit(code ?? 1)
})
