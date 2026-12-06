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
