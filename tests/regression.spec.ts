import { expect, test, type Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('E-Mail-Adresse').fill('admin@example.invalid')
  await page.getByLabel('Passwort', { exact: true }).fill('fixture-password')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Projektverwaltung' })).toBeVisible()
}

test.beforeEach(async ({ request }) => {
  expect((await request.post('http://127.0.0.1:3102/fixture/reset')).ok()).toBe(true)
})

test('eine gültige Sitzung bleibt von Admin über Übersicht zurück zu Admin erhalten', async ({ context, page }) => {
  await login(page)
  const sessionCookie = (await context.cookies()).find(({ name }) => name.endsWith('-auth-token'))
  if (!sessionCookie) throw new Error('Das Supabase-Session-Cookie fehlt.')
  expect(sessionCookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' })

  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' })
  await nav.getByRole('link', { name: 'Übersicht' }).click()
  await expect(page.getByRole('heading', { name: 'Projektstand' })).toBeVisible()
  expect((await context.cookies()).some(({ name }) => name === sessionCookie.name)).toBe(true)
  await nav.getByRole('link', { name: 'Adminbereich' }).click()
  await expect(page).toHaveURL('/admin')
  await expect(page.getByRole('heading', { name: 'Projektverwaltung' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Projektverwaltung' })).toBeVisible()
  await page.goto('/login')
  await expect(page).toHaveURL('/admin')

  await nav.getByRole('link', { name: 'Übersicht' }).click()
  // Expire the access-token timestamp while keeping the fixture refresh token valid.
  const storedSession = JSON.parse(Buffer.from(sessionCookie.value.replace(/^base64-/, ''), 'base64url').toString())
  storedSession.expires_at = 1
  const expiredValue = 'base64-' + Buffer.from(JSON.stringify(storedSession)).toString('base64url')
  await context.addCookies([{ ...sessionCookie, value: expiredValue }])
  await nav.getByRole('link', { name: 'Adminbereich' }).click()
  await expect(page.getByRole('heading', { name: 'Projektverwaltung' })).toBeVisible()
  const refreshed = (await context.cookies()).find(({ name }) => name === sessionCookie.name)
  expect(refreshed).toBeDefined()
  expect(refreshed?.value).not.toBe(expiredValue)
  expect(refreshed?.value).not.toBe(sessionCookie.value)

  const otherTab = await context.newPage()
  await otherTab.goto('/galerie')
  await otherTab.bringToFront()
  await page.bringToFront()
  await nav.getByRole('link', { name: 'Übersicht' }).click()
  await nav.getByRole('link', { name: 'Adminbereich' }).click()
  await expect(page.getByRole('heading', { name: 'Projektverwaltung' })).toBeVisible()
  await otherTab.close()

  await page.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page.getByText('Du bist abgemeldet.')).toBeVisible()
  expect((await context.cookies()).some(({ name }) => name === sessionCookie.name)).toBe(false)
  const response = await page.goto('/admin/einstellungen')
  await expect(page).toHaveURL('/login?status=required')
  expect(response?.headers()['cache-control']).toContain('no-store')
})

test('Projektänderungen bleiben privat, erscheinen nach Freigabe sofort und überdauern einen erneuten Login', async ({ baseURL, browser, page, request }) => {
  const anonymous = await browser.newPage({ baseURL, ignoreHTTPSErrors: true })
  const invite = 'a'.repeat(43)
  expect((await request.post('http://127.0.0.1:3102/fixture/visitor', { data: { token: invite } })).ok()).toBe(true)
  const publicResponse = await anonymous.goto('/')
  expect(publicResponse?.headers()['cache-control']).toContain('no-store')
  const publicHeading = anonymous.getByRole('heading', { level: 1 })
  await expect(publicHeading).toHaveText('Privates Bautagebuch')

  await anonymous.goto('/einladung#' + invite)
  await expect(anonymous).toHaveURL('/')
  const cookie = (await anonymous.context().cookies()).find(({ name }) => name === '__Host-hausbau-visitor')
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' })

  await login(page)
  const overview = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Übersicht' })
  await overview.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unser Hausbau')
  await page.goto('/admin/einstellungen')
  await page.getByRole('textbox', { name: 'Projektname', exact: true }).fill('Projekt aus dem Praxistest')
  await page.getByLabel('Projektbeschreibung').fill('Eine freigegebene Beschreibung')
  await page.getByRole('textbox', { name: 'Bauphase', exact: true }).fill('Rohbau')
  await page.getByLabel('Baufortschritt in Prozent').fill('0')

  const save = page.getByRole('button', { name: 'Einstellungen speichern' })
  await save.click()
  await expect(page.getByRole('status')).toContainText('privat gespeichert')
  await anonymous.reload()
  await expect(publicHeading).toHaveText('Unser Hausbau')

  await page.getByLabel(/für eingeladene Besucher anzeigen/).check()
  await save.click()
  await expect(page.getByRole('status')).toContainText('für eingeladene Besucher sichtbar')

  await overview.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Projekt aus dem Praxistest')
  await anonymous.reload()
  await expect(publicHeading).toHaveText('Projekt aus dem Praxistest')
  await expect(anonymous.getByText('Eine freigegebene Beschreibung')).toBeVisible()
  await expect(anonymous.getByText('Rohbau')).toBeVisible()
  await expect(anonymous.getByRole('progressbar')).toHaveAttribute('value', '0')

  await page.goto('/admin')
  await page.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page.getByText('Du bist abgemeldet.')).toBeVisible()
  await login(page)
  await page.getByRole('link', { name: 'Einstellungen', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Projektname', exact: true })).toHaveValue('Projekt aus dem Praxistest')
  await expect(page.getByLabel(/für eingeladene Besucher anzeigen/)).toBeChecked()

  await page.getByLabel(/für eingeladene Besucher anzeigen/).uncheck()
  await save.click()
  await expect(page.getByRole('status')).toContainText('privat gespeichert')
  await overview.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unser Hausbau')
  await anonymous.reload()
  await expect(publicHeading).toHaveText('Unser Hausbau')
  await expect(anonymous.getByText('Eine freigegebene Beschreibung')).toHaveCount(0)
  await anonymous.close()
})

test('ein Speichervorgang ohne aktualisierte Zeile meldet einen Fehler', async ({ page, request }) => {
  await login(page)
  await page.goto('/admin/einstellungen')
  const name = page.getByRole('textbox', { name: 'Projektname', exact: true })
  await name.fill('Ungespeicherte Änderung')
  expect((await request.delete('http://127.0.0.1:3102/fixture/settings')).ok()).toBe(true)
  await page.getByRole('button', { name: 'Einstellungen speichern' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Die Projekteinstellungen konnten nicht geändert werden.')
  await expect(name).toHaveValue('Ungespeicherte Änderung')
})
