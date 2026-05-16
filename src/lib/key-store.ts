import { randomUUID } from 'node:crypto'

type TokenEntry = {
  token: string
  provider: string
  key: string
  expiresAt: number
}

const providerKeys: Record<string, string> = {}
const tokenMap: Record<string, TokenEntry> = {}

export function storeProviderKey (provider: string, key: string) {
  providerKeys[provider] = key
}

export function getProviderKey (provider: string): string | undefined {
  return providerKeys[provider]
}

export function createEphemeralToken (
  provider: string,
  key: string,
  ttlMs = 1000 * 60 * 5
) {
  const token = randomUUID()
  const entry: TokenEntry = {
    token,
    provider,
    key,
    expiresAt: Date.now() + ttlMs
  }
  tokenMap[token] = entry
  return token
}

export function resolveToken (token: string): string | null {
  const entry = tokenMap[token]
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    delete tokenMap[token]
    return null
  }
  return entry.key
}

export function createTokenForStoredProvider (
  provider: string,
  ttlMs = 1000 * 60 * 5
) {
  const key = getProviderKey(provider)
  if (!key) return null
  return createEphemeralToken(provider, key, ttlMs)
}
