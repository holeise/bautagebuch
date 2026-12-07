import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const project = '10000000-0000-4000-8000-000000000001'
const otherProject = '10000000-0000-4000-8000-000000000002'
const admin = '20000000-0000-4000-8000-000000000001'
const otherAdmin = '20000000-0000-4000-8000-000000000002'
const visitor = '20000000-0000-4000-8000-000000000003'
const pending = '20000000-0000-4000-8000-000000000004'

async function asRole(role, userId, work) {
  await db.exec(`set role ${role};`)
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ''])
  try {
    await work()
  } finally {
    await db.exec('reset role;')
  }
}

async function values(sql, params = []) {
  const { rows } = await db.query(sql, params)
  return rows
}

async function denied(sql, params = []) {
  await assert.rejects(db.query(sql, params), { code: '42501' })
}

before(async () => {
  // Minimal Supabase auth fixtures. RLS and the migration execute in PostgreSQL (WASM).
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (
      id uuid primary key, email text, email_confirmed_at timestamptz, invited_at timestamptz
    );
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `)
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000100_phase_1.sql', import.meta.url), 'utf8'))
  await db.exec(`
    insert into auth.users values
      ('${admin}', 'admin@example.invalid', now(), null),
      ('${otherAdmin}', 'other@example.invalid', now(), null),
      ('${visitor}', 'visitor@example.invalid', now(), null),
      ('${pending}', 'pending@example.invalid', null, now());
    insert into public.projects (id, slug) values
      ('${project}', 'unser-hausbau'), ('${otherProject}', 'anderes-projekt');
    insert into public.project_public_settings (project_id, name) values
      ('${project}', 'Internes Testvorhaben'), ('${otherProject}', 'Anderer Entwurf');
    insert into public.project_members (project_id, user_id) values
      ('${project}', '${admin}'), ('${otherProject}', '${otherAdmin}');
    insert into public.profiles (user_id, display_name) values ('${admin}', 'Privat');
    insert into public.project_milestones (project_id, title, is_published) values
      ('${project}', 'Freigegebener Meilenstein', true), ('${project}', 'Privater Meilenstein', false);
  `)
})

after(async () => db.close())

test('anonyme Besuche dürfen ausschließlich die öffentliche Projektion abrufen', async () => {
  await asRole('anon', null, async () => {
    for (const table of ['projects', 'project_public_settings', 'project_members', 'project_milestones', 'profiles']) {
      await denied(`select * from public.${table}`)
    }
    await denied('select public.list_project_admins($1)', [project])
    await denied('select public.add_project_admin($1, $2)', [project, 'visitor@example.invalid'])
    await denied('select public.remove_project_admin($1, $2)', [project, admin])
    assert.deepEqual(await values("select * from public.read_public_project('unser-hausbau')"), [])
  })
})

test('ein angemeldetes Konto ohne Projektrolle sieht keine privaten Daten und kann keine Rolle vergeben', async () => {
  await asRole('authenticated', visitor, async () => {
    for (const table of ['projects', 'project_public_settings', 'project_members', 'project_milestones', 'profiles']) {
      assert.deepEqual(await values(`select * from public.${table}`), [])
    }
    await denied('select public.add_project_admin($1, $2)', [project, 'visitor@example.invalid'])
    await denied('select public.list_project_admins($1)', [project])
    assert.deepEqual(await values("update public.project_public_settings set phase = 'fremd' returning project_id"), [])
  })
})

test('Projektadmins können nur eigene Einstellungen ändern und eigene Admins auflisten', async () => {
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values('select id from public.projects'), [{ id: project }])
    assert.deepEqual(await values('select user_id from public.list_project_admins($1)', [project]), [{ user_id: admin }])
    await denied('select public.list_project_admins($1)', [otherProject])
    await denied('select public.add_project_admin($1, $2)', [otherProject, 'visitor@example.invalid'])
    await denied('select public.remove_project_admin($1, $2)', [otherProject, otherAdmin])
    assert.deepEqual(await values(
      "update public.project_public_settings set phase = 'fremd' where project_id = $1 returning phase", [otherProject],
    ), [])
    await denied('update public.project_public_settings set project_id = $1', [otherProject])
    await denied('delete from public.project_members where project_id = $1', [project])
    await assert.rejects(db.query('update public.project_public_settings set progress = 101'), { code: '23514' })
    await db.query("update public.project_public_settings set name = 'Öffentliches Testprojekt', progress = 0, is_published = true")
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values("select * from public.read_public_project('unser-hausbau')"), [{
      name: 'Öffentliches Testprojekt',
      description: '',
      phase: '',
      progress: 0,
      milestones: [{ title: 'Freigegebener Meilenstein', date: null }],
    }])
    assert.deepEqual(await values("select * from public.read_public_project('anderes-projekt')"), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query('update public.project_public_settings set is_published = false')
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values("select * from public.read_public_project('unser-hausbau')"), [])
  })
})

test('private Einladungen erzwingen Projektscope, Ablauf, RLS und sofortigen Widerruf', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000200_private_access.sql', import.meta.url), 'utf8'))
  const tokens = ['a'.repeat(43), 'b'.repeat(43), 'c'.repeat(43)]
  const secrets = ['d'.repeat(43), 'e'.repeat(43), 'f'.repeat(43)]
  await asRole('authenticated', admin, async () => {
    await db.query("update public.project_public_settings set phase = 'Rohbau', is_published = true")
    await db.query(`insert into public.visitor_invites (project_id, label, scope, token_hash, expires_at) values
      ($1, 'Familie', 'project', sha256(convert_to($2, 'UTF8')), null),
      ($1, 'Fotos', 'upload', sha256(convert_to($3, 'UTF8')), null),
      ($1, 'Alt', 'project', sha256(convert_to($4, 'UTF8')), now() - interval '1 day')`, [project, ...tokens])
    await denied('select token_hash from public.visitor_invites')
    await denied('select * from public.visitor_sessions')
    await denied('select public.read_public_project($1)', ['unser-hausbau'])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select label from public.visitor_invites'), [])
    assert.deepEqual(await values('update public.visitor_invites set revoked_at = now() returning id'), [])
  })
  await asRole('anon', null, async () => {
    await denied('select public.read_public_project($1)', ['unser-hausbau'])
    await denied('select label from public.visitor_invites')
    await denied('select * from public.resolve_visitor($1)', [secrets[0]])
    assert.deepEqual(await values('select * from public.read_visitor_project($1)', [secrets[0]]), [])
    assert.deepEqual(await values('select public.exchange_visitor_invite($1, $2) as scope', [tokens[2], secrets[2]]), [{ scope: null }])
    assert.deepEqual(await values('select public.exchange_visitor_invite($1, $2) as scope', [tokens[0], secrets[0]]), [{ scope: 'project' }])
    assert.deepEqual(await values('select public.exchange_visitor_invite($1, $2) as scope', [tokens[1], secrets[1]]), [{ scope: 'upload' }])
    assert.deepEqual(await values('select phase, milestones from public.read_visitor_project($1)', [secrets[0]]), [{
      phase: 'Rohbau', milestones: [{ title: 'Freigegebener Meilenstein', date: null }],
    }])
    assert.deepEqual(await values('select * from public.read_visitor_project($1)', [secrets[1]]), [])
  })
  const renewed = 'g'.repeat(43)
  await asRole('authenticated', admin, async () => {
    await db.query("update public.visitor_invites set token_hash = sha256(convert_to($1, 'UTF8')) where scope = 'project' and label = 'Familie'", [renewed])
    await db.query("update public.visitor_invites set revoked_at = now() where scope = 'upload'")
  })
  await asRole('anon', null, async () => {
    for (const secret of secrets) {
      assert.deepEqual(await values('select public.visitor_access($1) as scope', [secret]), [{ scope: null }])
    }
    assert.deepEqual(await values('select public.exchange_visitor_invite($1, $2) as scope', [tokens[0], secrets[0]]), [{ scope: null }])
    assert.deepEqual(await values('select public.exchange_visitor_invite($1, $2) as scope', [renewed, secrets[0]]), [{ scope: 'project' }])
    assert.deepEqual(await values('select public.visitor_access($1) as scope', [secrets[0]]), [{ scope: 'project' }])
  })
})

test('Bautage bleiben als Entwurf privat und Einzelzugänge sehen genau einen veröffentlichten Bautag', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000300_journal.sql', import.meta.url), 'utf8'))
  let id
  let second
  const token = 'i'.repeat(43)
  const secret = 'j'.repeat(43)
  const projectSecret = 'd'.repeat(43)
  const visitorRead = (credential, dayId) => values('select * from public.read_visitor_day($1, $2)', [credential, dayId])
  await asRole('authenticated', admin, async () => {
    const days = await values(`insert into public.journal_days (project_id, day_date, title) values
      ($1, '2026-10-12', 'Fundament'), ($1, '2026-12-03', 'Richtfest') returning id`, [project])
    id = days[0].id
    second = days[1].id
    await db.query("update public.journal_days set open_issues = 'Privater Text' where id = $1", [id])
    await denied('update public.journal_days set version = 200 where id = $1', [id])
    await assert.rejects(db.query(`update public.journal_days set blocks = '[{"kind":"video","text":"test"}]' where id = $1`, [id]), { code: '23514' })
    assert.deepEqual(await values('select public.change_journal_publication($1, $2, 1, true) result', [project, id]), [{ result: false }])
    assert.deepEqual(await values('select public.change_journal_publication($1, $2, 2, true) result', [project, id]), [{ result: true }])
    await db.query("update public.journal_days set title = 'Neuer Entwurf' where id = $1", [id])
    await db.query(`insert into public.visitor_invites (project_id, label, scope, token_hash, day_id)
      values ($1, 'Fundament', 'day', sha256(convert_to($2, 'UTF8')), $3)`, [project, token, id])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select id from public.journal_days'), [])
    assert.deepEqual(await values('select public.change_journal_publication($1, $2, 3, true) result', [project, id]), [{ result: false }])
    await assert.rejects(db.query(`insert into public.visitor_invites (project_id, label, scope, token_hash, day_id)
      values ($1, 'Fremder Tag', 'day', sha256(convert_to($2, 'UTF8')), $3)`, [otherProject, 'k'.repeat(43), id]), { code: '23503' })
  })
  await asRole('anon', null, async () => {
    await denied('select * from public.journal_days')
    await denied('select * from public.journal_publications')
    await denied('select public.change_journal_publication($1, $2, 3, true)', [project, id])
    assert.deepEqual(await visitorRead(projectSecret, second), [])
    const [day] = await visitorRead(projectSecret, id)
    assert.equal(day.title, 'Fundament')
    assert.equal('open_issues' in day, false)
    assert.deepEqual(await values('select public.exchange_visitor_invite($1, $2) as scope', [token, secret]), [{ scope: 'day' }])
    assert.deepEqual(await visitorRead(secret, second), [])
    assert.deepEqual(await values('select * from public.read_visitor_project($1)', [secret]), [])
    assert.equal((await visitorRead(secret, id))[0].title, 'Fundament')
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values('select public.change_journal_publication($1, $2, 1, true) result', [project, second]), [{ result: true }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await visitorRead(secret, second), [])
    assert.equal((await visitorRead(projectSecret, second))[0].title, 'Richtfest')
    const days = await values("select title from public.read_visitor_days($1, null, null, null, 0, 30, 'richt', null, null)", [projectSecret])
    assert.deepEqual(days, [{ title: 'Richtfest' }])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values('select public.change_journal_publication($1, $2, 3, false) result', [project, id]), [{ result: true }])
    await db.query('delete from public.journal_days where id = $1', [second])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await visitorRead(secret, id), [])
    assert.deepEqual(await visitorRead(projectSecret, second), [])
  })
})

test('Foto-Originale bleiben privat und die Vorschau folgt der Freigabe und dem Sitzungswiderruf', async () => {
  await db.exec(`
    create schema storage;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update on storage.objects to anon, authenticated;
  `)
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000400_media.sql', import.meta.url), 'utf8'))
  const media = '30000000-0000-4000-8000-000000000001'
  const original = project + '/' + media + '/original'
  const preview = project + '/' + media + '/preview.webp'
  const secret = 'd'.repeat(43)
  let day
  await asRole('authenticated', admin, async () => {
    day = (await values("select id from public.journal_days where title = 'Neuer Entwurf'"))[0].id
    await db.query('select public.change_journal_publication($1, $2, 3, true)', [project, day])
    await db.query(`insert into public.project_media (id, project_id, day_id, original_name, original_mime, original_bytes)
      values ($1, $2, $3, 'Test.jpg', 'image/jpeg', 940)`, [media, project, day])
    await denied("insert into storage.objects values ('house-originals', $1)", [otherProject + '/x/original'])
    await db.query("insert into storage.objects values ('house-originals', $1), ('house-previews', $2)", [original, preview])
    await assert.rejects(db.query('update public.project_media set is_published = true'), { code: '23514' })
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select * from storage.objects'), [])
    await denied("insert into storage.objects values ('house-originals', $1)", [original])
    await denied('select id from public.project_media')
    assert.deepEqual(await values('select public.resolve_visitor_preview($1, $2) as path', [secret, media]), [{ path: null }])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select * from storage.objects'), [])
    assert.deepEqual(await values('select id from public.project_media'), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query("update public.project_media set status = 'ready', is_published = true, preview_bytes = 440")
    assert.equal((await values('select id from public.published_media'))[0].id, media)
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select public.resolve_visitor_preview($1, $2) as path', [secret, media]), [{ path: preview }])
    assert.deepEqual(await values('select * from storage.objects'), [])
    const [item] = await values('select * from public.read_visitor_media($1, $2, null, 0, 5)', [secret, day])
    assert.equal(item.id, media)
    assert.equal('original_name' in item, false)
  })
  await asRole('authenticated', admin, async () => {
    await db.query("update public.visitor_invites set revoked_at = now() where label = 'Familie'")
    await db.query('delete from public.journal_days where id = $1', [day])
    assert.deepEqual(await values('select day_id from public.project_media'), [{ day_id: null }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select public.resolve_visitor_preview($1, $2) as path', [secret, media]), [{ path: null }])
  })
})

test('Besucherbeiträge sind idempotent, begrenzt und werden erst nach Prüfung separat projiziert', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000500_contributions.sql', import.meta.url), 'utf8'))
  const uploadToken = 'm'.repeat(43)
  const projectToken = 'n'.repeat(43)
  const uploadSecret = 'o'.repeat(43)
  const projectSecret = 'p'.repeat(43)
  let day
  let id
  await asRole('authenticated', admin, async () => {
    day = (await values("insert into public.journal_days (project_id, day_date, title) values ($1, '2026-03-10', 'Neuer Bautag') returning id", [project]))[0].id
    await db.query('select public.change_journal_publication($1, $2, 1, true)', [project, day])
    await db.query(`insert into public.visitor_invites (project_id, label, scope, token_hash) values
      ($1, 'Uploadbeitrag', 'upload', sha256(convert_to($2, 'UTF8'))),
      ($1, 'Projektbeitrag', 'project', sha256(convert_to($3, 'UTF8')))`, [project, uploadToken, projectToken])
  })
  await asRole('anon', null, async () => {
    id = (await values('select gen_random_uuid() as id'))[0].id
    await denied('select * from public.visitor_contributions')
    await db.query('select public.exchange_visitor_invite($1, $2)', [uploadToken, uploadSecret])
    await db.query('select public.exchange_visitor_invite($1, $2)', [projectToken, projectSecret])
    const submit = (credential, selected = null, key = id) => values(
      "select public.submit_visitor_contribution($1, $2, $3, date '2026-03-10', 'Privater Name', 'Testbeitrag') as result",
      [credential, key, selected],
    )
    assert.deepEqual(await submit(uploadSecret, day), [{ result: 'forbidden' }])
    assert.deepEqual(await submit(uploadSecret), [{ result: 'saved' }])
    assert.deepEqual(await submit(uploadSecret), [{ result: 'saved' }])
    assert.deepEqual(await values('select * from public.read_visitor_contributions($1, $2)', [projectSecret, day]), [])
    for (let index = 0; index < 11; index++) {
      const row = (await values('select gen_random_uuid() as id'))[0]
      assert.deepEqual(await submit(uploadSecret, null, row.id), [{ result: 'saved' }])
    }
    const row = (await values('select gen_random_uuid() as id'))[0]
    assert.deepEqual(await submit(uploadSecret, null, row.id), [{ result: 'limited' }])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select * from public.visitor_contributions'), [])
    assert.deepEqual(await values("update public.visitor_contributions set status = 'approved' returning id"), [])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values('select status, day_id from public.visitor_contributions where id = $1', [id]), [{ status: 'pending', day_id: null }])
    await db.query("update public.visitor_contributions set status = 'approved', day_id = $1 where id = $2", [day, id])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select * from public.read_visitor_contributions($1, $2)', [uploadSecret, day]), [])
    assert.deepEqual(await values('select * from public.read_visitor_contributions($1, $2)', [projectSecret, day]), [{ id, message: 'Testbeitrag' }])
    await db.query('select public.end_visitor_session($1)', [projectSecret])
    assert.deepEqual(await values('select * from public.read_visitor_contributions($1, $2)', [projectSecret, day]), [])
  })
})

test('Gastdateien bleiben in Quarantäne und werden nur als geprüfter Beitrag im erlaubten Bautag sichtbar', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000600_guest_media.sql', import.meta.url), 'utf8'))
  const media = '30000000-0000-4000-8000-000000000022'
  const batch = '30000000-0000-4000-8000-000000000023'
  const operation = '30000000-0000-4000-8000-000000000024'
  const secret = 's'.repeat(43)
  const secondSession = 't'.repeat(43)
  const upload = 'o'.repeat(43)
  const token = 'u'.repeat(43)
  const day = (await values("select id from public.journal_days where title = 'Neuer Bautag'"))[0].id
  const reserve = 'select * from public.reserve_guest_media($1, $2, $3, $4, $5, $6)'
  const args = [secret, media, batch, 'Testvideo.mov', 'video/quicktime', 1200000]
  const read = 'select id from public.read_visitor_guest_media($1, $2, null)'
  await asRole('authenticated', admin, async () => {
    await db.query(`insert into public.visitor_invites (project_id, label, scope, token_hash, day_id)
      values ($1, 'Einzelzugang Gastmedien', 'day', sha256(convert_to($2, 'UTF8')), $3)`, [project, token, day])
  })
  await asRole('anon', null, async () => {
    await db.query('select public.exchange_visitor_invite($1, $2)', [token, secret])
    await db.query('select public.exchange_visitor_invite($1, $2)', [token, secondSession])
    await denied(reserve, args)
    await denied('select id from public.guest_media')
    await denied("insert into storage.objects values ('house-guest-originals', $1)", [project + '/' + media + '/original'])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values(reserve, [...args.slice(0, -1), 41943041]), [])
    assert.deepEqual(await values(reserve, args), [{ project_id: project, state: 'reserved', may_sign: true }])
    assert.deepEqual(await values(reserve, [secondSession, ...args.slice(1)]), [])
    assert.deepEqual(await values('select * from public.claim_guest_media($1, $2, $3, $4)', [secret, media, batch, operation]), [{
      project_id: project, original_mime: 'video/quicktime', original_bytes: 1200000, state: 'reserved',
    }])
    assert.deepEqual(await values('select * from public.claim_guest_media($1, $2, $3, $4)', [secret, media, batch, operation]), [])
  })
  const submit = (credential, selected = day) => values(
    "select public.submit_visitor_contribution_with_media($1, $2, $3, date '2026-03-10', 'Privat', '', array[$4::uuid]) as status",
    [credential, batch, selected, media],
  )
  await asRole('anon', null, async () => {
    assert.deepEqual(await submit(secret), [{ status: 'invalid' }])
    assert.deepEqual(await values(read, [secret, day]), [])
  })
  await asRole('service_role', null, async () => {
    const complete = "select public.complete_guest_media($1, $2, $3, 'ready', 'video/mp4', 100000) as ok"
    assert.deepEqual(await values(complete, [secondSession, media, operation]), [{ ok: false }])
    assert.deepEqual(await values(complete, [secret, media, operation]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await submit(secondSession), [{ status: 'invalid' }])
    assert.deepEqual(await submit(secret), [{ status: 'saved' }])
    assert.deepEqual(await submit(secret), [{ status: 'saved' }])
    assert.deepEqual(await values(read, [secret, day]), [])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select id from public.guest_media'), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query("update public.visitor_contributions set status = 'approved' where id = $1", [batch])
    assert.deepEqual(await values('select id from public.approved_guest_media'), [{ id: media }])
    await denied('select owner_hash from public.guest_media')
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values(read, [secret, day]), [{ id: media }])
    assert.deepEqual(await values(read, [upload, day]), [])
    assert.deepEqual(await values(read, [secret, batch]), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query("update public.visitor_invites set revoked_at = now() where label = 'Einzelzugang Gastmedien'")
    await db.query("delete from public.visitor_contributions where id = $1", [batch])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values(read, [secret, day]), [])
  })
  await asRole('service_role', null, async () => {
    const claim = 'select * from public.claim_expired_guest_media($1, $2)'
    assert.deepEqual(await values(claim, [project, operation]), [])
    // Advance only this fixture reservation past the signed URL lifetime.
    await db.exec('reset role')
    await db.query("update public.guest_media set expires_at = now() - interval '1 minute' where id = $1", [media])
    await db.exec('set role service_role')
    assert.deepEqual(await values(claim, [otherProject, operation]), [])
    assert.deepEqual(await values(claim, [project, operation]), [{ id: media, project_id: project }])
    assert.deepEqual(await values('select public.complete_guest_media_cleanup($1, array[$2::uuid]) as count', [operation, media]), [{ count: 1 }])
  })
})

test('Medienblöcke akzeptieren nur zum Bautag gehörende freigegebene Medien und Markierungen folgen der Freigabe', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000700_inline_media.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000800_photo_annotations.sql', import.meta.url), 'utf8'))
  const media = '30000000-0000-4000-8000-000000000001'
  const projectSecret = 'p'.repeat(43)
  const day = (await values("select id from public.journal_days where title = 'Neuer Bautag'"))[0].id
  // The earlier sign-out revoked this test session; establish a fresh project session.
  await asRole('anon', null, async () => {
    await db.query('select public.exchange_visitor_invite($1, $2)', ['n'.repeat(43), projectSecret])
  })
  const annotation = [{ kind: 'text', ink: 'espresso', points: [{ x: 100, y: 200 }], text: 'Fundament' }]
  let version
  await asRole('authenticated', admin, async () => {
    await db.query('update public.project_media set day_id = $1, is_published = false, annotations = $2 where id = $3', [day, JSON.stringify(annotation), media])
    const [saved] = await values('update public.journal_days set blocks = $1 where id = $2 returning version',
      [JSON.stringify([{ kind: 'image', text: 'Das Fundament', mediaIds: [media] }]), day])
    version = saved.version
    await assert.rejects(db.query('select public.change_journal_publication($1, $2, $3, true)', [project, day, version]), { code: '22023' })
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select * from public.read_visitor_photo_annotations($1, array[$2::uuid])', [projectSecret, media]), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query('update public.project_media set is_published = true where id = $1', [media])
    assert.deepEqual(await values('select public.change_journal_publication($1, $2, $3, true) result', [project, day, version]), [{ result: true }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select * from public.read_visitor_photo_annotations($1, array[$2::uuid])', [projectSecret, media]), [{ id: media, annotations: annotation }])
    assert.deepEqual(await values('select * from public.read_visitor_photo_annotations($1, array[$2::uuid])', ['o'.repeat(43), media]), [])
  })
})

test('Helferzeiten sind eindeutig, projektbezogen und nur als ausdrücklich freigegebene Summe sichtbar', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206000900_helpers.sql', import.meta.url), 'utf8'))
  const day = (await values("select id from public.journal_days where title = 'Neuer Bautag'"))[0].id
  const secret = 'p'.repeat(43)
  let helper
  await asRole('authenticated', admin, async () => {
    helper = (await values("insert into public.helpers (project_id, name, contact) values ($1, 'Helferin', 'Privater Kontakt') returning id", [project]))[0].id
    const insert = "insert into public.helper_work (project_id, helper_id, day_id, minutes, activity) values ($1, $2, $3, $4, 'Schalung')"
    await db.query(insert, [project, helper, day, 95])
    await assert.rejects(db.query(insert, [project, helper, day, 45]), { code: '23505' })
    await assert.rejects(db.query("update public.helper_work set minutes = -6"), { code: '23514' })
    assert.deepEqual(await values('select * from public.admin_helper_totals($1)', [project]), [{ helper_count: 1, minutes: 95 }])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select * from public.helper_work_report'), [])
    await assert.rejects(db.query('insert into public.helper_work (project_id, helper_id, day_id, minutes) values ($1,$2,$3,30)',
      [otherProject, helper, day]), { code: '23503' })
  })
  await asRole('anon', null, async () => {
    await denied('select * from public.helpers')
    assert.deepEqual(await values('select * from public.visitor_helper_totals($1)', [secret]), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query('insert into public.helper_visibility values ($1,true)', [project])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select * from public.visitor_helper_totals($1)', [secret]), [{ helper_count: 1, minutes: 95 }])
    assert.deepEqual(await values('select * from public.visitor_helper_totals($1)', ['o'.repeat(43)]), [])
  })
})

test('Budget und Kontakte sind privat, Teilzahlungen werden exakt verrechnet und Belege bleiben projektbezogen', async () => {
  for (const migration of ['20261206001000_contacts.sql', '20261206001100_budget.sql', '20261206001200_documents.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + migration, import.meta.url), 'utf8'))
  }
  let position
  let contact
  let invoice
  await asRole('authenticated', admin, async () => {
    contact = (await values("insert into public.contacts (project_id, company) values ($1, 'Testfirma') returning id", [project]))[0].id
    const insertPos = "insert into public.budget_positions (project_id, title, planned_cents, contact_id) values ($1, 'Rohbau', 95000, $2) returning id"
    position = (await values(insertPos, [project, contact]))[0].id
    await db.query('insert into public.budget_settings values ($1, 150000)', [project])
    const entry = async (kind, ref, amount, parent = null) => (await values(`
      insert into public.budget_entries (project_id, position_id, kind, reference, entry_date, amount_cents, parent_id)
      values ($1, $2, $3, $4, date '2026-03-10', $5, $6) returning id`, [project, position, kind, ref, amount, parent]))[0].id
    await entry('offer', 'Angebot', 120000)
    const order = await entry('order', 'Auftrag', 100000)
    await entry('variation', 'Nachtrag', 15000, order)
    invoice = await entry('invoice', 'Rechnung-1', 80000, order)
    await entry('payment', 'Teilzahlung A', 10000, invoice)
    await entry('payment', 'Teilzahlung B', 20000, invoice)
    await assert.rejects(entry('payment', 'Falscher Typ', 7000, order), { code: '23503' })
    await assert.rejects(entry('payment', 'Zu viel', 50001, invoice), { code: '23514' })
    await assert.rejects(entry('invoice', 'rechnung-1', 80000, order), { code: '23505' })
    await assert.rejects(db.query('update public.budget_entries set amount_cents = 29999 where id = $1', [invoice]), { code: '23514' })
    assert.deepEqual(await values('select * from public.admin_budget_totals($1)', [project]), [{
      limit_cents: 150000, planned: 95000, committed: 115000, paid: 30000, outstanding: 50000, forecast: 115000,
    }])
    await db.query(`insert into public.project_documents (project_id, position_id, entry_id, original_name, mime, bytes)
      values ($1, $2, $3, 'Rechnung.pdf', 'application/pdf', 200)`, [project, position, invoice])
    await assert.rejects(db.query('delete from public.budget_entries where id = $1', [invoice]), { code: '23001' })
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select * from public.budget_summary'), [])
    assert.deepEqual(await values('select * from public.budget_invoice_status'), [])
    assert.deepEqual(await values('select * from public.contacts'), [])
    assert.deepEqual(await values('select * from public.project_documents'), [])
    await assert.rejects(db.query(`insert into public.project_documents (project_id, contact_id, original_name, mime, bytes)
      values ($1, $2, 'Fremder Beleg.pdf', 'application/pdf', 200)`, [otherProject, contact]), { code: '23503' })
  })
  await asRole('anon', null, async () => {
    for (const table of ['budget_entries', 'budget_summary', 'budget_invoice_status', 'contacts', 'project_documents']) {
      await denied(`select * from public.${table}`)
    }
    await denied('select * from public.admin_budget_totals($1)', [project])
  })
})

test('Besprechungen und Mängel bleiben privat, Zeitplan verhindert Zyklen und projiziert nur freigegebene Meilensteine', async () => {
  for (const migration of ['20261206001300_meetings_and_schedule.sql', '20261206001400_defects.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + migration, import.meta.url), 'utf8'))
  }
  let meeting
  let first
  let defect
  const photo = '30000000-0000-4000-8000-000000000001'
  await asRole('authenticated', admin, async () => {
    meeting = (await values("insert into public.meetings (project_id, title, meeting_date) values ($1,'Testbesprechung','2026-03-10') returning id", [project]))[0].id
    const contact = (await values('select id from public.contacts'))[0].id
    const update = "select public.save_meeting_detail($1,$2,'Protokoll',date '2026-03-10',time '10:00','Firma','Rohbau','Interner Teilnehmer',array[$3::uuid]) as ok"
    assert.deepEqual(await values(update, [project, meeting, contact]), [{ ok: true }])
    const store = 'update public.meetings set notes = $1 where id = $2 and sketch_version = $3 returning sketch_version'
    assert.deepEqual(await values(store, ['Private Notiz', meeting, 1]), [{ sketch_version: 2 }])
    assert.deepEqual(await values(store, ['Veraltete Fassung', meeting, 1]), [])
    const task = `insert into public.project_tasks (project_id, title, start_date, end_date, meeting_id, predecessor_id, milestone, share_milestone)
      values ($1,$2,'2026-03-10','2026-03-15',$3,$4,true,$5) returning id`
    first = (await values(task, [project, 'Freigegebener Bauzeiten-Meilenstein', meeting, null, true]))[0].id
    const next = (await values(task, [project, 'Privater Bauzeiten-Meilenstein', meeting, first, false]))[0].id
    await assert.rejects(db.query('update public.project_tasks set predecessor_id = $1 where id = $2', [next, first]), { code: '23514' })
    defect = (await values(`insert into public.defects (project_id, title, reported_date, due_date, task_id)
      values ($1,'Testmangel','2026-03-10','2026-03-31',$2) returning id`, [project, first]))[0].id
    const attach = "insert into public.defect_photos(project_id, defect_id, photo_id, stage) values ($1,$2,$3,'before')"
    await assert.rejects(db.query(attach, [project, defect, photo]), { code: '23514' })
    await db.query('update public.project_media set is_published = false where id = $1', [photo])
    await db.query(attach, [project, defect, photo])
    await assert.rejects(db.query('update public.project_media set is_published = true where id = $1', [photo]), { code: '23514' })
    await db.query("update public.defects set state = 'accepted' where id = $1", [defect])
    assert.ok((await values('select closed_date from public.defects where id = $1', [defect]))[0].closed_date)
    const changes = await values('select state from public.defect_history where defect_id = $1 order by created_at', [defect])
    assert.deepEqual(changes, [{ state: 'open' }, { state: 'accepted' }])
    await denied('delete from public.defect_history where defect_id = $1', [defect])
  })
  await asRole('authenticated', otherAdmin, async () => {
    for (const table of ['meetings', 'meeting_contacts', 'project_tasks', 'defects', 'defect_history', 'defect_photos']) {
      assert.deepEqual(await values(`select * from public.${table}`), [])
    }
  })
  await asRole('anon', null, async () => {
    for (const table of ['meetings', 'meeting_contacts', 'project_tasks', 'defects', 'defect_history', 'defect_photos']) {
      await denied(`select * from public.${table}`)
    }
    const [visitorView] = await values('select milestones from public.read_visitor_project($1)', ['p'.repeat(43)])
    const text = JSON.stringify(visitorView)
    assert.ok(text.includes('Freigegebener Bauzeiten-Meilenstein'))
    assert.equal(text.includes('Privater Bauzeiten-Meilenstein'), false)
  })
})

test('Wetterstandort und Assistenzkontingent sind privat, Wetteränderungen bleiben im Entwurf', async () => {
  for (const migration of ['20261206001500_weather_and_assistant.sql', '20261206001600_gallery_and_storage_usage.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + migration, import.meta.url), 'utf8'))
  }
  const day = (await values("select id, version from public.journal_days where title = 'Neuer Bautag'"))[0]
  const secret = 'p'.repeat(43)
  await asRole('authenticated', admin, async () => {
    await db.query('insert into public.project_weather_settings (project_id, latitude, longitude) values ($1, 51, 10)', [project])
    const sql = "select public.save_day_weather($1,$2,$3,'Bewölkt',8.5,2.1,14.2,'manual','Bewölkt · Manuell') as saved"
    assert.deepEqual(await values(sql, [project, day.id, day.version]), [{ saved: true }])
    assert.deepEqual(await values(sql, [project, day.id, day.version]), [{ saved: false }])
    assert.deepEqual(await values('select source, temperature from public.day_weather'), [{ source: 'manual', temperature: '8.5' }])
    assert.deepEqual(await values('select public.reserve_assistant_request($1, 2) as ok', [project]), [{ ok: true }])
    assert.deepEqual(await values('select public.reserve_assistant_request($1, 2) as ok', [project]), [{ ok: false }])
    assert.ok((await values('select public.project_media_usage($1) as bytes', [project]))[0].bytes > 0)
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select * from public.project_weather_settings'), [])
    assert.deepEqual(await values('select public.reserve_assistant_request($1, 2) as ok', [project]), [{ ok: false }])
    assert.deepEqual(await values('select public.project_media_usage($1) as bytes', [project]), [{ bytes: 0 }])
  })
  await asRole('anon', null, async () => {
    await denied('select * from public.project_weather_settings')
    await denied('select * from public.assistant_requests')
    await denied('select public.reserve_assistant_request($1, 2)', [project])
    await denied('select public.project_media_usage($1)', [project])
    assert.deepEqual(await values('select weather from public.read_visitor_day($1,$2)', [secret, day.id]), [{ weather: '' }])
    assert.deepEqual(await values('select * from public.visitor_guest_gallery($1,0,20)', ['o'.repeat(43)]), [])
  })
})

test('Archivjobs werden automatisch erfasst, erfordern Prüfsumme und Cloud-Bestätigung und sperren widerrufene Mac-Clients', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206001700_icloud_archive.sql', import.meta.url), 'utf8'))
  const token = 'z'.repeat(43)
  const otherToken = 'y'.repeat(43)
  const hash = 'a'.repeat(64)
  const path = 'Unser Hausbau/2026/Bautag/Originalfotos/test.jpg'
  let asset
  let client
  await asRole('authenticated', admin, async () => {
    client = (await values("insert into public.archive_clients(project_id,name,secret_hash) values ($1,'Test-Mac',sha256(convert_to($2,'UTF8'))) returning id", [project, token]))[0].id
    assert.ok((await values('select id from public.archive_assets')).length > 0)
    await denied('select secret_hash from public.archive_clients')
    await denied('select public.archive_claim($1)', [token])
  })
  await asRole('authenticated', otherAdmin, async () => {
    await db.query("insert into public.archive_clients(project_id,name,secret_hash) values ($1,'Fremder Mac',sha256(convert_to($2,'UTF8')))", [otherProject, otherToken])
    assert.deepEqual(await values('select id from public.archive_assets'), [])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values('select id from public.archive_claim($1)', ['x'.repeat(43)]), [])
    assert.deepEqual(await values('select id from public.archive_claim($1)', [otherToken]), [{ id: null }])
    const [claimed] = await values('select id, lease, project_id, sha256 from public.archive_claim($1)', [token])
    asset = claimed
    assert.ok(asset.id && asset.lease)
    assert.equal(asset.project_id, project)
    assert.equal(asset.sha256, null)
    const prepare = 'select public.archive_prepare($1,$2,$3,$4,$5) as ready'
    assert.deepEqual(await values(prepare, [token, asset.id, asset.lease, hash, path]), [{ ready: true }])
    const [retry] = await values('select id, lease, proposed_path from public.archive_claim($1)', [token])
    assert.deepEqual(retry, { id: asset.id, lease: asset.lease, proposed_path: path })
    const result = "select public.archive_result($1,$2,$3,$4,'uploaded',null) as ok"
    assert.deepEqual(await values(result, [otherToken, asset.id, asset.lease, hash]), [{ ok: false }])
    assert.deepEqual(await values(result, [token, asset.id, asset.lease, 'b'.repeat(64)]), [{ ok: false }])
    assert.deepEqual(await values(result, [token, asset.id, asset.lease, hash]), [{ ok: true }])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values('select state, cloud_indicator from public.archive_assets where id = $1', [asset.id]), [{ state: 'verified', cloud_indicator: 'uploaded' }])
    assert.deepEqual(await values("select * from public.archive_begin_maintenance($1,$2,'remove')", [project, asset.id]), [])
    assert.deepEqual(await values('select public.confirm_archive_copy($1,$2,$3) as ok', [project, asset.id, hash]), [{ ok: true }])
    assert.deepEqual(await values("select * from public.archive_begin_maintenance($1,$2,'remove')", [project, asset.id]), [])
    await db.query('update public.archive_clients set revoked_at = now() where id = $1', [client])
    await db.query('update public.archive_clients set revoked_at = null where id = $1', [client])
    const [revoked] = await values('select revoked_at from public.archive_clients where id = $1', [client])
    assert.ok(revoked.revoked_at)
  })
  await db.query("update public.archive_assets set confirmed_at = now() - interval '31 days' where id = $1", [asset.id])
  let maintenance
  await asRole('authenticated', admin, async () => {
    const [row] = await values("select operation from public.archive_begin_maintenance($1,$2,'remove')", [project, asset.id])
    maintenance = row.operation
    await denied("select public.archive_finish_maintenance($1,$2,$3,'archive_only')", [project, asset.id, maintenance])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values('select id from public.archive_claim($1)', [token]), [])
    assert.deepEqual(await values("select public.archive_finish_maintenance($1,$2,$3,'archive_only') as ok", [project, asset.id, maintenance]), [{ ok: true }])
  })
  await asRole('authenticated', admin, async () => {
    const [row] = await values("select operation from public.archive_begin_maintenance($1,$2,'restore')", [project, asset.id])
    maintenance = row.operation
    assert.deepEqual(await values('select sha256 from public.archive_get_restore($1,$2,$3)', [project, asset.id, maintenance]), [{ sha256: hash }])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values("select public.archive_finish_maintenance($1,$2,$3,'online') as ok", [project, asset.id, maintenance]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    await denied('select id from public.archive_assets')
    await denied('select public.archive_claim($1)', [token])
  })
})

test('Speicherreservierungen begrenzen Uploads projektbezogen und geben Platz nach sicherer Bereinigung frei', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206001800_storage_reservations.sql', import.meta.url), 'utf8'))
  await asRole('authenticated', otherAdmin, async () => {
    await db.query('insert into public.archive_settings(project_id,storage_budget_mb,photo_quality,photo_limit_mb) values ($1,240,69,2)', [otherProject])
    assert.deepEqual(await values('select * from public.project_storage_account($1)', [project]), [])
    let insert = "insert into public.project_media(project_id,original_name,original_mime,original_bytes) values ($1,'Test.jpg','image/jpeg',$2)"
    await assert.rejects(db.query(insert, [otherProject,2097153]), { code: '23514', message: 'archive_file_limit' })
    for (let index = 0; index < 4; index++) await db.query(insert, [otherProject,1024])
    assert.deepEqual(await values('select * from public.project_storage_account($1)', [otherProject]), [{ registered: 0, committed: 251658240 }])
    await assert.rejects(db.query(insert, [otherProject,1024]), { code: '23514', message: 'archive_storage_limit' })
  })
  await db.query("delete from public.project_media where project_id = $1 and status = 'pending'", [otherProject])
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select * from public.project_storage_account($1)', [otherProject]), [{ registered: 0, committed: 0 }])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values('select public.archive_photo_quality($1) as quality', [otherProject]), [{ quality: 69 }])
  })
  await asRole('anon', null, async () => {
    await denied('select public.archive_photo_quality($1)', [otherProject])
    await denied('select * from public.project_storage_account($1)', [otherProject])
  })
})

test('Öffentliche und gemischte Freigaben bleiben getrennt von Einladungen und übernehmen keine späteren Fassungen', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206001900_web_publication.sql', import.meta.url), 'utf8'))
  const media = '30000000-0000-4000-8000-000000000099'
  const day = (await values("select id from public.journal_days where title = 'Neuer Bautag'"))[0].id
  const mode = 'select public.save_web_mode($1,$2,$3,$4,$5) as ok'
  const share = 'select public.share_web_content($1,$2,$3,$4,$5) as ok'
  const read = 'select title,blocks from public.read_web_day($1,$2)'
  const slug = 'unser-hausbau'
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select * from public.web_access($1)', [slug]), [])
    await denied('select * from public.web_days')
    await denied('select * from public.web_live_media')
    await denied('select public.resolve_web_preview($1,$2,$3)', [slug, media, 'photo'])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values(mode, [project,'public',true,true,true]), [{ ok: false }])
  })
  await asRole('authenticated', admin, async () => {
    await db.query("insert into public.project_media(id,project_id,day_id,original_name,original_mime,original_bytes) values ($1,$2,$3,'Freigabe.jpg','image/jpeg',30)", [media,project,day])
    await db.query("update public.project_media set status = 'ready', is_published = true, preview_bytes = 24 where id = $1", [media])
    const [draft] = await values('update public.journal_days set blocks = $1 where id = $2 returning version',
      [JSON.stringify([{ kind: 'image',text: 'Bildunterschrift',mediaIds: [media] }]),day])
    await db.query('select public.change_journal_publication($1,$2,$3,true)', [project,day,draft.version])
    assert.deepEqual(await values(mode, [project,'mixed',false,false,false]), [{ ok: false }])
    assert.deepEqual(await values(mode, [project,'mixed',false,false,true]), [{ ok: true }])
    assert.deepEqual(await values(share, [project,'photo',media,true,true]), [{ ok: false }])
    assert.deepEqual(await values(share, [project,'day',day,true,false]), [{ ok: false }])
    assert.deepEqual(await values(share, [project,'day',day,true,true]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select * from public.web_access($1)', [slug]), [{ mode: 'mixed', show_home: false, show_gallery: false }])
    assert.deepEqual(await values('select * from public.read_web_dashboard($1)', [slug]), [])
    assert.deepEqual(await values(read, [slug,day]), [{ title: 'Neuer Bautag', blocks: [] }])
    assert.deepEqual(await values(read, ['anderes-projekt',day]), [])
    assert.deepEqual(await values('select * from public.read_web_media($1,$2,$3,0,10)', [slug,day,'photo']), [])
    await denied('select original_name from public.project_media')
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(share, [project,'photo',media,true,true]), [{ ok: true }])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values('select * from public.resolve_web_preview($1,$2,$3)', [slug,media,'photo']),
      [{ project_id: project, preview_mime: 'image/webp' }])
  })
  await asRole('anon', null, async () => {
    assert.equal((await values(read, [slug,day]))[0].blocks.length, 1)
    assert.deepEqual(await values('select id from public.read_web_media($1,$2,$3,0,10)', [slug,null,'photo']), [])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(mode, [project,'public',false,false,true]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select id from public.read_web_media($1,$2,$3,0,10)', [slug,null,'photo']), [{ id: media }])
  })
  await asRole('authenticated', admin, async () => {
    const [draft] = await values("update public.journal_days set summary = 'Eine neue Fassung' where id = $1 returning version", [day])
    await db.query('select public.change_journal_publication($1,$2,$3,true)', [project,day,draft.version])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values(read, [slug,day]), [])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(mode, [project,'private',false,false,false]), [{ ok: true }])
    assert.deepEqual(await values('select day_id from public.web_days where project_id = $1', [project]), [])
  })
})

test('Projektvideos brauchen eine separate Vorschau und lassen sich nur als Videoblock veröffentlichen', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206002000_admin_video.sql', import.meta.url), 'utf8'))
  const video = '30000000-0000-4000-8000-000000000098'
  const day = (await values("select id from public.journal_days where title = 'Neuer Bautag'"))[0].id
  await asRole('authenticated', admin, async () => {
    await db.query("insert into public.project_media(id,project_id,day_id,original_name,original_mime,original_bytes) values ($1,$2,$3,'Test.mov','video/quicktime',25000000)", [video,project,day])
    await db.query("update public.project_media set status = 'ready', is_published = true, preview_bytes = 5000000 where id = $1", [video])
    await assert.rejects(db.query("update public.project_media set is_cover = true where id = $1", [video]), { code: '23514' })
    for (const kind of ['image','video']) {
      const [draft] = await values('update public.journal_days set blocks = $1 where id = $2 returning version',
        [JSON.stringify([{ kind, text: 'Projektvideo',mediaIds: [video] }]),day])
      const publish = () => db.query('select public.change_journal_publication($1,$2,$3,true)', [project,day,draft.version])
      if (kind === 'image') await assert.rejects(publish(), { code: '22023' })
      else await publish()
    }
    assert.deepEqual(await values('select preview_mime from public.published_media where id = $1', [video]), [{ preview_mime: 'video/mp4' }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select public.resolve_visitor_preview($1,$2) as path', ['p'.repeat(43), video]), [{ path: project + '/' + video + '/preview.mp4' }])
    assert.deepEqual(await values('select public.resolve_visitor_preview($1,$2) as path', ['o'.repeat(43), video]), [{ path: null }])
  })
})

test('Abgelaufene Uploads bleiben privat und Projektaufgaben können mehrere zyklusfreie Vorgänger haben', async () => {
  for (const migration of ['20261206002100_expired_uploads.sql', '20261206002200_schedule_dependencies.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + migration, import.meta.url), 'utf8'))
  }
  const stale = (await values("insert into public.project_media(project_id,original_name,original_mime,original_bytes,created_at) values ($1,'Abbruch.jpg','image/jpeg',30,now() - interval '5 hours') returning id",[project]))[0].id
  await asRole('authenticated', admin, async () => {
    await assert.rejects(db.query("update public.project_media set status = 'ready',preview_bytes = 24 where id = $1", [stale]), { code: '23514' })
    await denied('select * from public.expired_admin_uploads($1)', [project])
    const task = "insert into public.project_tasks(project_id,title,start_date,end_date) values ($1,$2,'2026-03-10','2026-03-15') returning id"
    const [main] = await values(task, [project,'Ende'])
    const [first] = await values(task, [project,'Erster Vorgänger'])
    const [second] = await values(task, [project,'Zweiter Vorgänger'])
    const edge = 'insert into public.task_dependencies(project_id,task_id,predecessor_id) values ($1,$2,$3)'
    await db.query(edge, [project,main.id,first.id])
    await db.query(edge, [project,main.id,second.id])
    await assert.rejects(db.query(edge, [project,second.id,main.id]), { code: '23514' })
    await assert.rejects(db.query('update public.project_tasks set predecessor_id = $1 where id = $2', [main.id,first.id]), { code: '23514' })
    assert.deepEqual(await values('select count(*)::integer as count from public.task_dependencies where task_id = $1', [main.id]), [{ count: 2 }])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values("select id from public.expired_admin_uploads($1) where kind = 'photo'", [otherProject]), [])
    assert.deepEqual(await values("select id from public.expired_admin_uploads($1) where kind = 'photo'", [project]), [{ id: stale }])
    assert.deepEqual(await values("select public.finish_expired_admin_upload($1,'photo',$2,null) as ok", [project,stale]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    await denied('select * from public.task_dependencies')
  })
})

test('Gastmarkierungen bleiben bis zur Freigabe und bei fehlender Besucherberechtigung geschützt', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206002300_guest_annotations.sql', import.meta.url), 'utf8'))
  const media = '30000000-0000-4000-8000-000000000075'
  const contribution = '30000000-0000-4000-8000-000000000076'
  const [day] = await values("select id from public.journal_days where title = 'Neuer Bautag'")
  const annotation = [{ kind: 'text', ink: 'espresso', points: [{ x: 100, y: 200 }], text: 'Prüfmarkierung' }]
  await db.query("insert into public.visitor_contributions(id,project_id,day_id,contribution_date,message) values ($1,$2,$3,'2026-03-10','Testbeitrag')", [contribution,project,day.id])
  await db.query(`insert into public.guest_media(id,project_id,contribution_id,batch_id,owner_hash,original_name,original_mime,original_bytes,state,preview_mime,preview_bytes)
    values ($1,$2,$3,$3,sha256(convert_to('test','UTF8')),'Test.jpg','image/jpeg',30,'ready','image/webp',20)`, [media,project,contribution])
  const write = 'select public.save_guest_annotations($1,$2,$3,$4) as ok'
  const read = 'select annotations from public.read_guest_annotations($1,array[$2::uuid])'
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values(write, [project,media,JSON.stringify(annotation),true]), [{ ok: false }])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(write, [project,media,JSON.stringify(annotation),false]), [{ ok: false }])
    assert.deepEqual(await values(write, [project,media,JSON.stringify(annotation),true]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values(read, ['p'.repeat(43),media]), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query("update public.visitor_contributions set status = 'approved' where id = $1", [contribution])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values(read, ['p'.repeat(43),media]), [{ annotations: annotation }])
    assert.deepEqual(await values(read, ['o'.repeat(43),media]), [])
  })
})

test('Geprüfte und freigegebene Gast-PDFs werden privat archiviert', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206002400_guest_attachments.sql', import.meta.url), 'utf8'))
  const media = '30000000-0000-4000-8000-000000000077'
  const contribution = '30000000-0000-4000-8000-000000000078'
  const [day] = await values("select id from public.journal_days where title = 'Neuer Bautag'")
  await db.query("insert into public.visitor_contributions(id,project_id,day_id,contribution_date,message) values ($1,$2,$3,'2026-03-10','Testbeitrag')", [contribution,project,day.id])
  await db.query(`insert into public.guest_media(id,project_id,contribution_id,batch_id,owner_hash,original_name,original_mime,original_bytes,state)
    values ($1,$2,$3,$3,sha256(convert_to('test','UTF8')),'Test.pdf','application/pdf',30,'original_only')`, [media,project,contribution])
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values('select source_id from public.archive_assets where source_id = $1', [media]), [])
    await db.query("update public.visitor_contributions set status = 'approved' where id = $1", [contribution])
    assert.deepEqual(await values('select source_id from public.archive_assets where source_id = $1', [media]), [{ source_id: media }])
    assert.deepEqual(await values('select id from public.approved_guest_media where id = $1', [media]), [])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select id from public.read_visitor_guest_media($1,$2,$3)', ['p'.repeat(43),day.id,media]), [])
  })
})

test('Der Mac kann seinen iCloud-Hinweis aktualisieren. Die Cloud-Bestätigung bleibt eine Adminentscheidung.', async () => {
  await db.exec(await readFile(new URL('../supabase/migrations/20261206002500_archive_cloud_status.sql', import.meta.url), 'utf8'))
  const mac = 't'.repeat(43)
  const otherMac = 'u'.repeat(43)
  const hash = 'd'.repeat(64)
  const path = 'Unser Hausbau/2026/Bautag/Originalfotos/Prüfdatei.jpg'
  let asset
  await asRole('authenticated', admin, async () => {
    for (const token of [mac, otherMac]) {
      await db.query("insert into public.archive_clients(project_id,name,secret_hash) values ($1,$2,sha256(convert_to($2,'UTF8')))", [project,token])
    }
    await denied('select public.archive_cloud_checklist($1)', [mac])
  })
  const updates = (cloud) => JSON.stringify([{ id: asset.id, cloud }])
  await asRole('service_role', null, async () => {
    asset = (await values('select id, lease, sha256 from public.archive_claim($1)', [mac]))[0]
    assert.ok(asset.id && asset.lease)
    const digest = asset.sha256 ?? hash
    assert.deepEqual(await values('select public.archive_prepare($1,$2,$3,$4,$5) as ready', [mac,asset.id,asset.lease,digest,path]), [{ ready: true }])
    const completed = "select public.archive_result($1,$2,$3,$4,'waiting',null) as ok"
    assert.deepEqual(await values(completed, [mac,asset.id,asset.lease,digest]), [{ ok: true }])
    assert.deepEqual(await values('select public.archive_cloud_checklist($1) as list', [mac]), [{ list: [{ id: asset.id, path }] }])
    assert.deepEqual(await values('select public.archive_cloud_checklist($1) as list', [otherMac]), [{ list: [] }])
    assert.deepEqual(await values('select public.archive_report_cloud_status($1,$2) as n', [otherMac,updates('uploaded')]), [{ n: 0 }])
    assert.deepEqual(await values('select public.archive_report_cloud_status($1,$2) as n', [mac,updates('uploaded')]), [{ n: 1 }])
    assert.deepEqual(await values('select public.archive_report_cloud_status($1,$2) as n', [mac,updates('waiting')]), [{ n: 0 }])
    assert.deepEqual(await values('select public.archive_cloud_checklist($1) as list', [mac]), [{ list: [] }])
  })
  await asRole('authenticated', admin, async () => {
    const [row] = await values('select state, storage_state, cloud_indicator, cloud_checked_at, confirmed_at from public.archive_assets where id = $1', [asset.id])
    assert.equal(row.state, 'verified')
    assert.equal(row.storage_state, 'online')
    assert.equal(row.cloud_indicator, 'uploaded')
    assert.equal(row.confirmed_at, null)
    assert.ok(row.cloud_checked_at)
    assert.deepEqual(await values("select * from public.archive_begin_maintenance($1,$2,'remove')", [project,asset.id]), [])
    await db.query("update public.archive_clients set revoked_at = now() where project_id = $1 and name = $2", [project,mac])
  })
  await asRole('service_role', null, async () => {
    assert.deepEqual(await values('select public.archive_cloud_checklist($1) as list', [mac]), [{ list: null }])
    assert.deepEqual(await values('select public.archive_report_cloud_status($1,$2) as n', [mac,updates('uploaded')]), [{ n: null }])
  })
})

test('Upgrade 026–028 erhält Bestandsdaten und beschränkt gemeinsame Zugänge, Galerie und Bautagsfreigabe', async () => {
  const before = await values('select phase, progress, is_published from public.project_public_settings where project_id = $1', [project])
  await db.exec(await readFile(new URL('../supabase/upgrade_phase_4.sql', import.meta.url), 'utf8'))
  assert.deepEqual(await values('select phase, progress, is_published from public.project_public_settings where project_id = $1', [project]), before)
  assert.deepEqual(await values('select name from public.project_public_settings where project_id = $1', [project]), [{ name: 'Casa del Holei' }])
  assert.deepEqual(await values('select name from public.project_public_settings where project_id = $1', [otherProject]), [{ name: 'Anderer Entwurf' }])
  await db.query("update public.web_publication set mode = 'private' where project_id = $1", [project])

  const day = 'f0000000-0000-4000-8000-000000000001'
  const asset = 'f0000000-0000-4000-8000-000000000002'
  const privateAsset = 'f0000000-0000-4000-8000-000000000003'
  const seed = 'f0000000-0000-4000-8000-000000000004'
  const contribution = 'f0000000-0000-4000-8000-000000000005'
  const token = 'S'.repeat(43)
  const secret1 = 'T'.repeat(43)
  const secret2 = 'U'.repeat(43)
  const create = "select public.manage_shared_invite($1,'create',$2,sha256(convert_to($3,'UTF8'))) as ok"
  const selectGallery = "select id from public.read_casa_gallery('unser-hausbau',$1,$2,null,null,0,20)"
  const selectCards = "select cover_id,photo_count,contribution_count from public.read_casa_day_cards('unser-hausbau',$1,$2)"
  const publish = 'select public.publish_mobile_day($1,$2,$3) as ok'
  const submit = 'select public.submit_visitor_contribution($1,$2,$3,null,$4,$5) as result'

  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values(create, [project, seed, token]), [{ ok: false }])
    assert.deepEqual(await values('select * from public.read_shared_invite($1)', [project]), [])
    assert.deepEqual(await values(selectGallery, [null, day]), [])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(create, [project, seed, token]), [{ ok: true }])
    assert.deepEqual(await values(create, [project, seed, 'R'.repeat(43)]), [{ ok: false }])
    await denied('select token_hash from public.visitor_invites')
    assert.deepEqual(await values('select seed,revoked_at from public.read_shared_invite($1)', [project]), [{ seed, revoked_at: null }])
    const ensure = 'select public.ensure_mobile_draft($1,$2,$3,$4) as version'
    assert.deepEqual(await values(ensure, [project, day, '2026-07-07', 'Mobil erfasster Bautag']), [{ version: 1 }])
    assert.deepEqual(await values(ensure, [project, day, '2026-07-07', 'Wiederholung']), [{ version: 1 }])
    for (const [id, staged] of [[asset, true], [privateAsset, false]]) {
      await db.query("insert into public.project_media(id,project_id,day_id,original_name,original_mime,original_bytes,share_with_day) values ($1,$2,$3,'test.jpg','image/jpeg',96,$4)", [id, project, day, staged])
      await db.query("update public.project_media set status='ready',preview_bytes=75 where id=$1", [id])
    }
    assert.deepEqual(await values('select eligible from public.archive_assets where project_id = $1 and source_id = $2', [project, asset]), [{ eligible: true }])
    assert.deepEqual(await values("select public.edit_day_media($1,$2,$3,'cover',null) as ok", [project, day, asset]), [{ ok: true }])
    assert.deepEqual(await values(publish, [project, day, 0]), [{ ok: false }])
  })
  await asRole('anon', null, async () => {
    await denied('select * from public.read_shared_invite($1)', [project])
    await denied(publish, [project, day, 1])
    await denied("select * from public.casa_visible_media('unser-hausbau',null,true,null)")
    for (const secret of [secret1, secret2]) {
      assert.deepEqual(await values('select public.exchange_visitor_invite($1,$2) as scope', [token, secret]), [{ scope: 'project' }])
      assert.deepEqual(await values('select public.visitor_is_shared($1) as shared', [secret]), [{ shared: true }])
      assert.deepEqual(await values(selectGallery, [secret, day]), [])
    }
    assert.deepEqual(await values(selectGallery, [null, day]), [])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(publish, [project, day, 1]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values(selectGallery, [secret1, day]), [{ id: asset }])
    assert.deepEqual(await values(selectCards, [secret2, [day]]), [{ cover_id: asset, photo_count: 1, contribution_count: 0 }])
    assert.deepEqual(await values(selectGallery, [null, day]), [])
    await assert.rejects(values(submit, [secret1, contribution, day, '', 'Kommentar']), { code: '22023' })
    assert.deepEqual(await values(submit, [secret1, contribution, day, 'Bauteam', 'Kommentar']), [{ result: 'saved' }])
    assert.deepEqual(await values('select * from public.read_day_contributions($1,$2)', [secret2, day]), [])
  })
  await asRole('authenticated', admin, async () => {
    await db.query("update public.visitor_contributions set status='approved' where id=$1", [contribution])
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values('select author_name,message from public.read_day_contributions($1,$2)', [secret2, day]), [{ author_name: 'Bauteam', message: 'Kommentar' }])
    assert.deepEqual(await values(selectCards, [secret2, [day]]), [{ cover_id: asset, photo_count: 1, contribution_count: 1 }])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values("select public.manage_shared_invite($1,'revoke',null,null) as ok", [project]), [{ ok: true }])
  })
  await asRole('anon', null, async () => {
    for (const secret of [secret1, secret2]) {
      assert.deepEqual(await values('select public.visitor_access($1) as scope', [secret]), [{ scope: null }])
      assert.deepEqual(await values(selectGallery, [secret, day]), [])
    }
    assert.deepEqual(await values('select public.exchange_visitor_invite($1,$2) as scope', [token, secret1]), [{ scope: null }])
  })
})

test('Migration 029 sichert bestehende Minuten ohne Anwesenheiten zu erzeugen und sperrt alte Leser und Schreiber', async () => {
  const day = 'f9000000-0000-4000-8000-000000000001'
  const helper = 'f9000000-0000-4000-8000-000000000002'
  const work = 'f9000000-0000-4000-8000-000000000003'
  await db.query("insert into public.journal_days (id,project_id,day_date,title) values ($1,$2,'2026-02-13','Alter Bautag')", [day, project])
  await db.query("insert into public.helpers (id,project_id,name,contact) values ($1,$2,'Archivperson','Privater Kontakt')", [helper, project])
  await db.query("insert into public.helper_work(id,project_id,helper_id,day_id,minutes,activity) values ($1,$2,$3,$4,123,'Archivnotiz')", [work, project, helper, day])
  const original = await values('select * from public.helper_work where id=$1', [work])
  await db.exec(await readFile(new URL('../supabase/upgrade_helfer.sql', import.meta.url), 'utf8'))
  assert.deepEqual(await values('select * from public.helper_work where id=$1', [work]), original)
  assert.deepEqual(await values('select * from public.helper_attendance'), [])
  await asRole('authenticated', admin, async () => {
    await denied('update public.helper_work set minutes=50 where id=$1', [work])
    await denied('delete from public.helper_work where id=$1', [work])
    await db.query("update public.journal_days set day_date='2026-02-14', title='Neuer Titel' where id=$1", [day])
    await db.query('delete from public.journal_days where id=$1', [day])
    const [archived] = await values('select * from public.helper_work_archive where id=$1', [work])
    for (const [key, value] of Object.entries(original[0])) assert.deepEqual(archived[key], value)
    assert.deepEqual(await values('select day_title, day_date::text from public.helper_work_report where id=$1', [work]),
      [{ day_title: 'Alter Bautag', day_date: '2026-02-13' }])
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values('select id from public.helper_work_archive'), [])
  })
  await asRole('anon', null, async () => {
    for (const table of ['helpers', 'helper_attendance', 'helper_attendance_report', 'helper_work_archive', 'helper_work_report']) {
      await denied(`select * from public.${table}`)
    }
    await denied('select public.visitor_helper_totals($1)', ['S'.repeat(43)])
  })
})

test('Anwesenheiten zählen je veröffentlichtes Kalenderdatum und Besucher erhalten nur die passenden Namen', async () => {
  const first = 'fa000000-0000-4000-8000-000000000001'
  const second = 'fa000000-0000-4000-8000-000000000002'
  const anna = 'fa000000-0000-4000-8000-000000000003'
  const bert = 'fa000000-0000-4000-8000-000000000004'
  const foreign = 'fa000000-0000-4000-8000-000000000005'
  const inactive = 'fa000000-0000-4000-8000-000000000006'
  const projectSession = 'H'.repeat(43)
  const uploadSession = 'K'.repeat(43)
  const daySession = 'M'.repeat(43)
  await db.query("insert into public.helpers(id,project_id,name,contact) values ($1,$5,'Anna','Privat'),($2,$5,'Bert','Privat'),($3,$6,'Fremd','Privat'),($4,$5,'Inaktiv','Privat')",
    [anna, bert, foreign, inactive, project, otherProject])
  await db.query('update public.helpers set is_active=false where id=$1', [inactive])
  for (const day of [first, second]) {
    await db.query("insert into public.journal_days(id,project_id,day_date,title) values ($1,$2,'2026-12-01','Anwesenheitstest')", [day, project])
  }
  for (const [scope, token, secret, day] of [
    ['project', 'I'.repeat(43), projectSession, null],
    ['upload', 'L'.repeat(43), uploadSession, null],
    ['day', 'N'.repeat(43), daySession, first],
  ]) {
    await db.query("insert into public.visitor_invites(project_id,label,scope,day_id,token_hash) values ($1,'Test',$2,$3,sha256(convert_to($4,'UTF8')))",
      [project, scope, day, token])
    await asRole('anon', null, async () => {
      assert.deepEqual(await values('select public.exchange_visitor_invite($1,$2) as scope', [token, secret]), [{ scope }])
    })
  }
  const save = "select public.save_journal_with_attendance($1,$2,$3,$4,$5) as version"
  const release = 'select public.change_journal_publication($1,$2,$3,$4) as ok'
  const names = 'select * from public.read_visitor_day_helpers($1,$2)'
  function draft(date) {
    return JSON.stringify({ day_date: date, title: 'Anwesenheitstest', summary: '', phase: '', trade: '', weather: '',
      work_done: '', moments: '', open_issues: '', next_steps: '', blocks: [] })
  }
  async function total(expected) {
    assert.deepEqual(await values('select count(distinct day_date)::integer as amount from public.helper_attendance_report where project_id=$1 and helper_id=$2', [project, anna]),
      [{ amount: expected }])
  }
  const date = '2026-12-01'
  await asRole('authenticated', admin, async () => {
    for (const id of [foreign, inactive]) await assert.rejects(values(save, [project, first, 1, draft(date), [id]]), { code: '22023' })
    assert.deepEqual(await values(save, [project, first, 1, draft(date), [anna, anna, bert]]), [{ version: 2 }])
    assert.deepEqual(await values(save, [project, first, 1, draft(date), []]), [{ version: null }])
    assert.deepEqual(await values(save, [project, first, 2, draft(date), [anna, bert]]), [{ version: 3 }])
    assert.deepEqual(await values('select helper_id from public.helper_attendance where day_id=$1 order by helper_id', [first]),
      [{ helper_id: anna }, { helper_id: bert }])
    await total(0)
    assert.deepEqual(await values(release, [project, first, 3, true]), [{ ok: true }])
    assert.deepEqual(await values(save, [project, second, 1, draft(date), [anna]]), [{ version: 2 }])
    assert.deepEqual(await values(release, [project, second, 2, true]), [{ ok: true }])
    await total(1)
    assert.deepEqual(await values(save, [project, second, 2, draft('2026-12-02'), [anna]]), [{ version: 3 }])
    await total(2)
  })
  await asRole('authenticated', otherAdmin, async () => {
    assert.deepEqual(await values(save, [project, first, 3, draft(date), []]), [{ version: null }])
    assert.deepEqual(await values('select helper_id from public.helper_attendance_report where project_id=$1', [project]), [])
  })
  await asRole('anon', null, async () => {
    await denied(save, [project, first, 3, draft(date), []])
    assert.deepEqual(await values(names, [projectSession, first]), [{ name: 'Anna' }, { name: 'Bert' }])
    assert.deepEqual(await values(names, [daySession, first]), [{ name: 'Anna' }, { name: 'Bert' }])
    assert.deepEqual(await values(names, [daySession, second]), [])
    assert.deepEqual(await values(names, [uploadSession, first]), [])
    assert.deepEqual(await values(names, [null, first]), [])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(save, [project, first, 3, draft(date), [bert]]), [{ version: 4 }])
    await total(1)
    assert.deepEqual(await values(release, [project, second, 3, false]), [{ ok: true }])
    await total(0)
    assert.deepEqual(await values(release, [project, second, 3, true]), [{ ok: true }])
    await total(1)
    await db.query('delete from public.journal_days where id=$1', [second])
    await total(0)
  })
  await asRole('anon', null, async () => {
    assert.deepEqual(await values(names, [projectSession, first]), [{ name: 'Bert' }])
    assert.deepEqual(await values(names, [projectSession, second]), [])
  })
})

test('Kontakt-Upgrade erhält Stammdaten, schützt die Historie und verknüpft bestehende Originale projektbezogen', async () => {
  const first = 'fb000000-0000-4000-8000-000000000001'
  const second = 'fb000000-0000-4000-8000-000000000002'
  const foreign = 'fb000000-0000-4000-8000-000000000003'
  const document = 'fb000000-0000-4000-8000-000000000004'
  const legacyDocument = 'fb000000-0000-4000-8000-000000000006'
  const legacySha = 'b'.repeat(64)
  const sha = 'a'.repeat(64)
  await db.query("insert into public.contacts(id,project_id,company,phone,address,notes) values ($1,$2,'Altbestand','030 123','Altstraße 11','Vertraulich')", [first, project])
  await db.query("insert into public.project_documents(id,project_id,contact_id,original_name,mime,bytes,state) values ($1,$2,$3,'Altbeleg.pdf','application/pdf',11,'ready')", [legacyDocument,project,first])
  await db.query("update public.archive_assets set sha256=$1 where project_id=$2 and source_kind='document' and source_id=$3", [legacySha,project,legacyDocument])
  const before = await values('select company,phone,address,notes,created_at from public.contacts where id=$1', [first])
  await db.exec(await readFile(new URL('../supabase/upgrade_kontakte.sql', import.meta.url), 'utf8'))
  assert.deepEqual(await values('select company,phone,address,notes,created_at from public.contacts where id=$1', [first]), before)
  assert.deepEqual(await values('select updated_at from public.contacts where id=$1', [first]), [{ updated_at: before[0].created_at }])
  await db.query("insert into public.contacts(id,project_id,company) values ($1,$3,'Weitere Firma'),($2,$4,'Fremd')", [second, foreign, project, otherProject])
  assert.deepEqual(await values("select public, 'text/plain'=any(allowed_mime_types) as restore_text from storage.buckets where id='house-restore'"),
    [{ public: false, restore_text: true }])
  await db.exec('grant delete on storage.objects to authenticated')
  const object = `${project}/${document}/document`
  await db.query("insert into storage.objects(bucket_id,name) values ('house-documents',$1)", [object])
  const attach = 'select public.attach_contact_document($1,$2,$3,$4,$5) as id'
  const remove = 'select public.prepare_unlinked_document_removal($1,$2,$3) as status'
  await asRole('authenticated', admin, async () => {
    await db.query("update public.contacts set category='Planung',street='Ring 3',postal_code='01234',city='Bauort' where id=$1", [first])
    await db.query("insert into public.contact_information(project_id,contact_id,entry_date,kind,title,body) values ($1,$2,'2026-03-01','phone','Rückfrage','Suchwort für Telefonat'),($1,$2,'2026-05-01','note','','Neuere Information')", [project, first])
    assert.deepEqual(await values("select id from public.contact_directory where search_terms ilike '%suchwort%' and category='Planung' and postal_code='01234'"), [{ id: first }])
    const insert = "insert into public.project_documents(id,project_id,contact_id,original_name,mime,bytes,contact_sha256) values ($1,$2,$3,'daten.txt','text/plain',10,$4)"
    await db.query(insert, [document, project, first, sha])
    await assert.rejects(values(insert, ['fb000000-0000-4000-8000-000000000005', project, second, sha]), { code: '23505' })
    assert.deepEqual(await values(attach, [project, second, document, null, null]), [{ id: null }])
    await db.query("update public.project_documents set state='ready' where id=$1", [document])
    assert.deepEqual(await values("select eligible from public.archive_assets where project_id=$1 and source_kind='document' and source_id=$2", [project, document]), [{ eligible: true }])
    for (const target of [first, second, second]) assert.deepEqual(await values(attach, [project, target, null, sha, 10]), [{ id: document }])
    assert.deepEqual(await values(attach, [project, foreign, document, null, null]), [{ id: null }])
    assert.deepEqual(await values(attach, [project, second, null, legacySha, 11]), [{ id: legacyDocument }])
    assert.deepEqual(await values('select public.detach_contact_document($1,$2,$3) as ok', [project, second, legacyDocument]), [{ ok: true }])
    assert.deepEqual(await values('select id,owned from public.contact_attachments where project_id=$1 and contact_id=$2', [project, second]), [{ id: document, owned: false }])
    assert.deepEqual(await values(remove, [project, document, false]), [{ status: 'linked' }])
    assert.deepEqual(await values('delete from storage.objects where name=$1 returning name', [object]), [])
    await assert.rejects(values('delete from public.project_documents where id=$1', [document]), (error) => ['23503', '23001'].includes(error.code))
    assert.deepEqual(await values('select public.detach_contact_document($1,$2,$3) as ok', [project, first, document]), [{ ok: true }])
    assert.deepEqual(await values('select id from public.contact_attachments where project_id=$1 and contact_id=$2', [project, first]), [{ id: legacyDocument }])
    assert.deepEqual(await values('select id from public.contact_attachments where project_id=$1 and contact_id=$2', [project, second]), [{ id: document }])
    assert.deepEqual(await values('select public.detach_contact_document($1,$2,$3) as ok', [project, second, document]), [{ ok: true }])
    assert.deepEqual(await values(remove, [project, document, false]), [{ status: 'ready' }])
    assert.deepEqual(await values(attach, [project, second, document, null, null]), [{ id: null }])
    assert.deepEqual(await values(remove, [project, document, true]), [{ status: 'ready' }])
    assert.deepEqual(await values('delete from storage.objects where name=$1 returning name', [object]), [{ name: object }])
    assert.deepEqual(await values(attach, [project, first, document, null, null]), [{ id: document }])
  })
  await asRole('authenticated', otherAdmin, async () => {
    for (const table of ['contact_directory','contact_information','contact_attachments','contact_document_links']) {
      assert.deepEqual(await values(`select * from public.${table} where project_id=$1`, [project]), [])
    }
    assert.deepEqual(await values(attach, [project, second, document, null, null]), [{ id: null }])
    assert.deepEqual(await values(attach, [otherProject, foreign, document, null, null]), [{ id: null }])
  })
  await asRole('anon', null, async () => {
    for (const table of ['contacts','contact_directory','contact_information','contact_attachments','contact_document_links','project_documents']) {
      await denied(`select * from public.${table}`)
    }
    await denied(attach, [project, second, document, null, null])
  })
})

test('Migration 031 speichert optionale ganze Stunden privat und atomar zur Anwesenheit', async () => {
  const first = 'fc000000-0000-4000-8000-000000000001'
  const second = 'fc000000-0000-4000-8000-000000000002'
  const anna = 'fa000000-0000-4000-8000-000000000003'
  const bert = 'fa000000-0000-4000-8000-000000000004'
  const foreign = 'fa000000-0000-4000-8000-000000000005'
  const date = '2026-12-03'
  const legacy = 'select public.save_journal_with_attendance($1,$2,$3,$4,$5) as version'
  const save = 'select public.save_journal_with_helper_hours($1,$2,$3,$4,$5) as version'
  const release = 'select public.change_journal_publication($1,$2,$3,$4) as ok'
  const assignments = 'select helper_id, hours from public.helper_attendance where day_id=$1 order by helper_id'
  const draft = (day_date = date) => ({ day_date, title: 'Stunden privat', summary: '', phase: '', trade: '', weather: '',
    work_done: '', moments: '', open_issues: '', next_steps: '', blocks: [] })
  for (const day of [first, second]) {
    await db.query('insert into public.journal_days(id,project_id,day_date,title) values ($1,$2,$3,$4)', [day, project, date, 'Bestand'])
  }
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(legacy, [project, first, 1, draft(), [anna, bert]]), [{ version: 2 }])
    assert.deepEqual(await values(release, [project, first, 2, true]), [{ ok: true }])
  })
  const archives = 'select * from public.helper_work_archive order by id'
  const historical = await values(archives)
  const attendance = await values('select * from public.helper_attendance order by project_id,day_id,helper_id')
  const sql = await readFile(new URL('../supabase/upgrade_helferstunden.sql', import.meta.url), 'utf8')
  assert.equal(sql, await readFile(new URL('../supabase/migrations/20261206003100_helper_day_hours.sql', import.meta.url), 'utf8'))
  await db.exec(sql)
  assert.deepEqual(await values(archives), historical)
  assert.deepEqual(await values('select * from public.helper_attendance order by project_id,day_id,helper_id'),
    attendance.map((row) => ({ ...row, hours: null })))

  async function stats(days, hours) {
    assert.deepEqual(await values(`select count(distinct day_date)::integer as days, sum(hours)::integer as hours
      from public.helper_attendance_report where day_id=any($1::uuid[]) and helper_id=$2`, [[first, second], anna]), [{ days, hours }])
  }
  await asRole('authenticated', admin, async () => {
    await stats(1, null)
    for (const hours of [-1, 25, 1.5, '8', '04:30', {}, true]) {
      await assert.rejects(values(save, [project, first, 2, draft(), { [anna]: hours }]), { code: '22023' })
    }
    await assert.rejects(values(save, [project, first, 2, draft(), { [foreign]: 12 }]), { code: '22023' })
    assert.deepEqual(await values(assignments, [first]), [{ helper_id: anna, hours: null }, { helper_id: bert, hours: null }])
    assert.deepEqual(await values(save, [project, first, 2, draft(), { [anna]: 0, [bert]: null }]), [{ version: 3 }])
    await stats(1, 0)
    assert.deepEqual(await values(save, [project, first, 2, draft(), { [anna]: 24 }]), [{ version: null }])
    assert.deepEqual(await values(assignments, [first]), [{ helper_id: anna, hours: 0 }, { helper_id: bert, hours: null }])
    assert.deepEqual(await values(save, [project, first, 3, draft(), { [anna]: 24, [bert]: null }]), [{ version: 4 }])
    assert.deepEqual(await values(save, [project, first, 4, draft(), { [anna]: 24, [bert]: null }]), [{ version: 5 }])
    assert.deepEqual(await values(legacy, [project, first, 5, draft(), [anna, bert]]), [{ version: 6 }])
    await stats(1, 24)
    assert.deepEqual(await values(save, [project, second, 1, draft(), { [anna]: 3 }]), [{ version: 2 }])
    await stats(1, 24)
    assert.deepEqual(await values(release, [project, second, 2, true]), [{ ok: true }])
    await stats(1, 27)
    assert.deepEqual(await values(save, [project, second, 2, draft('2026-12-04'), { [anna]: 5 }]), [{ version: 3 }])
    await stats(2, 29)
    assert.deepEqual(await values(release, [project, second, 3, false]), [{ ok: true }])
    await stats(1, 24)
    assert.deepEqual(await values(release, [project, second, 3, true]), [{ ok: true }])
    await denied('update public.helper_attendance set hours=7 where day_id=$1', [first])
  })
  await asRole('anon', null, async () => {
    await denied(assignments, [first])
    await denied('select hours from public.helper_attendance_report')
    await denied(save, [project, first, 6, draft(), {}])
    assert.deepEqual(await values('select * from public.read_visitor_day_helpers($1,$2)', ['H'.repeat(43), first]),
      [{ name: 'Anna' }, { name: 'Bert' }])
  })
  for (const user of [otherAdmin, visitor]) await asRole('authenticated', user, async () => {
    assert.deepEqual(await values(assignments, [first]), [])
    assert.deepEqual(await values('select hours from public.helper_attendance_report where day_id=$1', [first]), [])
    assert.deepEqual(await values(save, [project, first, 6, draft(), { [anna]: 3 }]), [{ version: null }])
  })
  await asRole('authenticated', admin, async () => {
    assert.deepEqual(await values(save, [project, first, 6, draft(), { [bert]: 2 }]), [{ version: 7 }])
    await stats(1, 5)
    await db.query('delete from public.journal_days where id=$1', [second])
    await stats(0, null)
  })
  assert.deepEqual(await values(archives), historical)
})

test('Rollenänderungen sind idempotent und eine Einladung ersetzt keinen bestätigten letzten Admin', async () => {
  await asRole('authenticated', admin, async () => {
    const add = async (email) => (await values('select public.add_project_admin($1, $2) as result', [project, email]))[0].result
    const remove = async (id) => (await values('select public.remove_project_admin($1, $2) as result', [project, id]))[0].result

    assert.equal(await add('absent@example.invalid'), 'missing_account')
    assert.equal(await add('pending@example.invalid'), 'added')
    assert.equal(await remove(admin), 'last_admin')
    assert.equal(await remove(pending), 'removed')
    assert.equal(await add('visitor@example.invalid'), 'added')
    assert.equal(await add('Visitor@example.invalid'), 'already_member')
    assert.equal(await remove(admin), 'removed')
  })

  await asRole('authenticated', admin, async () => {
    await denied('select public.list_project_admins($1)', [project])
    assert.deepEqual(await values('select id from public.projects'), [])
  })
  await asRole('authenticated', visitor, async () => {
    assert.deepEqual(await values('select user_id from public.list_project_admins($1)', [project]), [{ user_id: visitor }])
    assert.deepEqual(await values('select public.remove_project_admin($1, $2) as result', [project, visitor]), [
      { result: 'last_admin' },
    ])
  })
})
