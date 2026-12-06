import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { appOrigin } from '@/lib/auth-origin'
import { publicClient } from '@/lib/supabase/server'
import { visitorCookie, visitorCookieOptions, visitorSecretPattern } from '@/lib/visitor'

export async function POST(request: Request) {
  const origin = appOrigin()
  if (!origin || request.headers.get('origin') !== origin) {
    return NextResponse.json({ error: 'Öffne den Link auf der vorgesehenen Projektadresse.' }, { status: 403 })
  }
  // The client sends exactly 43 ASCII bytes. Bound reads even for chunked requests.
  const reader = request.body?.getReader()
  let token = ''
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.length > 43 - token.length || value.some((byte) => byte > 127)) {
        await reader.cancel()
        return NextResponse.json({ error: 'Der Einladungslink ist ungültig.' }, { status: 400 })
      }
      token += String.fromCharCode(...value)
    }
  }
  const client = publicClient()
  if (!client || !visitorSecretPattern.test(token)) {
    return NextResponse.json({ error: 'Der Einladungslink ist ungültig.' }, { status: 400 })
  }
  const secret = randomBytes(32).toString('base64url')
  const { data, error } = await client.rpc('exchange_visitor_invite', { p_token: token, p_secret: secret })
  if (error) return NextResponse.json({ error: 'Der Zugang konnte gerade nicht geprüft werden.' }, { status: 503 })
  if (data !== 'project' && data !== 'upload' && data !== 'day') {
    return NextResponse.json({ error: 'Der Link ist ungültig, abgelaufen oder vorübergehend gesperrt.' }, { status: 403 })
  }
  const response = NextResponse.json({ destination: data === 'upload' ? '/beitragen' : data === 'day' ? '/bautagebuch' : '/' })
  response.cookies.set(visitorCookie, secret, visitorCookieOptions)
  return response
}
