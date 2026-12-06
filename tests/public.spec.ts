import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

for (const width of [390, 768, 1024, 1440]) {
  test(`Dashboard ist bei ${width} px bedienbar und hat keinen horizontalen Überlauf`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Privates Bautagebuch', exact: true })).toBeVisible()
    await expect(page.getByText(/Öffne deinen persönlichen Einladungslink/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)

    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Zum Inhalt springen' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeFocused()

    if (width <= 720) {
      const menu = page.getByRole('button', { name: 'Menü' })
      await menu.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: 'Schließen' })).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
      await menu.click()
      await page.getByRole('navigation').getByRole('link', { name: 'Galerie' }).click()
      await expect(page.getByRole('heading', { name: 'Privates Bautagebuch' })).toBeVisible()
      await expect(menu).toHaveAttribute('aria-expanded', 'false')
    } else {
      await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Übersicht' })).toHaveAttribute('aria-current', 'page')
    }
  })
}

test('öffentliche Routen zeigen zugängliche Leerzustände', async ({ page }) => {
  for (const [path, title] of [
    ['/', 'Privates Bautagebuch'],
    ['/bautagebuch', 'Privates Bautagebuch'],
    ['/galerie', 'Privates Bautagebuch'],
    ['/login', 'Admin-Anmeldung'],
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
    const violations = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations.violations).toEqual([])
  }
})

test('direkte Admin-URLs geben ohne Konfiguration keine privaten Inhalte aus', async ({ page, request }) => {
  for (const path of ['/admin', '/admin/nutzer', '/admin/einstellungen']) {
    await page.goto(path)
    await expect(page).toHaveURL('/login?status=setup')
    await expect(page.getByText('Die Anmeldung ist verfügbar, sobald Supabase eingerichtet ist.')).toBeVisible()

    const response = await request.get(path, { maxRedirects: 0, headers: { RSC: '1' } })
    expect(response.headers()['cache-control']).toContain('no-store')
    expect(await response.text()).not.toContain('Projektzugriff erteilen')
  }
  await page.goto('/passwort/setzen')
  await expect(page.getByText('Öffne zuerst deinen Einladungs- oder Passwort-Link.')).toBeVisible()
  await page.goto('/auth/confirm?type=invite')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Dieser Link ist ungültig')
})

test('ein direkter Vorschauabruf ohne Sitzung gibt keine privaten Bytes aus', async ({ request }) => {
  const response = await request.get('/api/medien/30000000-0000-4000-8000-000000000001')
  expect(response.status()).toBe(404)
  expect(response.headers()['cache-control']).toContain('no-store')
  expect(await response.body()).toHaveLength(0)
})


test('die PWA hat ein Manifest und zeigt offline eine neutrale Seite ohne Daten-Cache', async ({ context, page, request }) => {
  const response = await request.get('/manifest.webmanifest')
  expect(response.ok()).toBe(true)
  expect(await response.json()).toMatchObject({ name: 'Unser Hausbau', display: 'standalone', start_url: '/' })
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await context.setOffline(true)
  await page.goto('/bautagebuch')
  await expect(page.getByRole('heading', { name: 'Keine Verbindung' })).toBeVisible()
  expect(await page.evaluate(() => caches.keys())).toEqual([])
})
