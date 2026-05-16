import { NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import {
  storeProviderKey,
  createTokenForStoredProvider,
  createEphemeralToken
} from '@/lib/key-store'

export async function POST (req: NextRequest) {
  const url = new URL(req.url)
  const body = await req.json().catch(() => ({}))
  const action = body.action || 'token'

  if (action === 'store') {
    const admin = req.headers.get('x-admin-secret')
    if (!admin || admin !== process.env.KEY_ADMIN_SECRET) {
      return new Response('unauthorized', { status: 401 })
    }

    const { provider, apiKey } = body
    if (!provider || !apiKey)
      return new Response('bad request', { status: 400 })
    storeProviderKey(provider, apiKey)
    return new Response(JSON.stringify({ ok: true }))
  }

  // create token: either by passing apiKey in body, or using stored provider key
  const provider = body.provider
  const apiKey = body.apiKey
  if (!provider) return new Response('missing provider', { status: 400 })

  // origin check if configured
  const origin = req.headers.get('origin') || req.headers.get('referer') || ''
  if (
    process.env.OPENROUTER_SITE_URL &&
    origin &&
    !origin.startsWith(process.env.OPENROUTER_SITE_URL)
  ) {
    return new Response('forbidden', { status: 403 })
  }

  if (apiKey) {
    const token = createEphemeralToken(provider, apiKey)
    return new Response(JSON.stringify({ token }))
  }

  const token = createTokenForStoredProvider(provider)
  if (!token) return new Response('no key for provider', { status: 404 })
  return new Response(JSON.stringify({ token }))
}
