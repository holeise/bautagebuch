'use server'

import { redirect } from 'next/navigation'
import { authConfirmUrl } from '@/lib/auth-origin'
import type { FormState } from '@/lib/form-state'
import { sessionClient } from '@/lib/supabase/server'

export async function login(_: FormState, values: FormData): Promise<FormState> {
  const client = await sessionClient()
  if (!client) return { error: 'Supabase muss zuerst eingerichtet werden.' }

  const email = values.get('email')
  const password = values.get('password')
  if (typeof email !== 'string' || typeof password !== 'string' ||
      !email.trim() || !password || email.length > 254 || password.length > 1024) {
    return { error: 'Bitte gib eine gültige E-Mail-Adresse und dein Passwort ein.' }
  }

  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
  if (error) {
    return { error: error.status === 429
      ? 'Zu viele Anmeldeversuche. Bitte versuche es später erneut.'
      : 'Die Anmeldung ist fehlgeschlagen. Prüfe E-Mail-Adresse und Passwort.' }
  }
  redirect('/admin')
}

export async function logout(): Promise<void> {
  const client = await sessionClient()
  if (client) {
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) redirect('/login?status=logout-error')
  }
  redirect('/login?status=logout')
}

export async function requestPasswordReset(_: FormState, values: FormData): Promise<FormState> {
  const client = await sessionClient()
  const redirectTo = authConfirmUrl()
  if (!client || !redirectTo) return { error: 'Der Passwort-Reset ist noch nicht eingerichtet.' }

  const email = values.get('email')
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return { error: 'Bitte gib eine gültige E-Mail-Adresse ein.' }
  }

  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo })
  if (error?.status === 429) return { error: 'Bitte warte einen Moment und versuche es erneut.' }
  if (error && (error.status ?? 500) >= 500) {
    return { error: 'Die Anfrage konnte nicht gesendet werden. Bitte versuche es später erneut.' }
  }
  return { success: 'Falls ein Konto zu dieser Adresse besteht, erhältst du eine E-Mail mit einem Link.' }
}

export async function confirmEmailLink(_: FormState, values: FormData): Promise<FormState> {
  const client = await sessionClient()
  const tokenHash = values.get('token_hash')
  const type = values.get('type')
  if (!client || typeof tokenHash !== 'string' || !tokenHash ||
      tokenHash.length > 512 || (type !== 'recovery' && type !== 'invite')) {
    return { error: 'Der Link ist ungültig. Bitte fordere einen neuen Link an.' }
  }

  const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type })
  if (error) return { error: 'Der Link ist abgelaufen oder wurde bereits verwendet. Bitte fordere einen neuen Link an.' }

  redirect('/passwort/setzen')
}

export async function setPassword(_: FormState, values: FormData): Promise<FormState> {
  const client = await sessionClient()
  const session = await client?.auth.getUser()
  if (!client || !session?.data.user || session.error) {
    return { error: 'Deine Sitzung ist abgelaufen. Bitte öffne einen neuen Link.' }
  }

  const password = values.get('password')
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    return { error: 'Das Passwort muss zwischen 12 und 128 Zeichen lang sein.' }
  }
  if (password !== values.get('repeatPassword')) {
    return { error: 'Die beiden Passwörter stimmen nicht überein.' }
  }

  const { error } = await client.auth.updateUser({ password })
  if (error) return { error: 'Das Passwort konnte nicht gespeichert werden. Verwende ein neues, sicheres Passwort.' }
  redirect('/admin?status=password-saved')
}
