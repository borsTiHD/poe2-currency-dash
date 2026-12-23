import * as oidc from 'openid-client'
import type { OidcConfig } from '~~/server/utils/oidcConfig'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'

const REQUEST_TIMEOUT_SECONDS = 10
const DISCOVERY_MAX_AGE_MS = 12 * 60 * 60_000
/** After a failed discovery the provider is left alone for this long. */
const DISCOVERY_RETRY_MS = 10_000

interface CachedClient {
  key: string
  at: number
  client: Promise<oidc.Configuration>
  failed: boolean
}

let cached: CachedClient | null = null

function cacheKey(config: OidcConfig): string {
  return JSON.stringify([config.issuer.href, config.clientId, config.clientSecret])
}

const fetchWithUserAgent: oidc.CustomFetch = (url, options) => fetch(url, {
  ...options,
  headers: { ...options.headers, 'user-agent': resolveAppUserAgent({ contact: false }) }
} as RequestInit)

/** Provider metadata, loaded with the first login and reused; rejects when the provider cannot be reached. */
export async function getOidcClient(config: OidcConfig, now = Date.now()): Promise<oidc.Configuration> {
  const key = cacheKey(config)
  if (cached && cached.key === key && now - cached.at < (cached.failed ? DISCOVERY_RETRY_MS : DISCOVERY_MAX_AGE_MS)) {
    return await cached.client
  }
  const entry: CachedClient = {
    key,
    at: now,
    failed: false,
    client: oidc.discovery(config.issuer, config.clientId, config.clientSecret, undefined, {
      timeout: REQUEST_TIMEOUT_SECONDS,
      [oidc.customFetch]: fetchWithUserAgent,
      execute: [
        // Also checks the signature of the ID token, which the library otherwise leaves to TLS.
        oidc.enableNonRepudiationChecks,
        // The configuration only lets http through for localhost.
        ...(config.issuer.protocol === 'http:' ? [oidc.allowInsecureRequests] : [])
      ]
    })
  }
  cached = entry
  try {
    return await entry.client
  } catch (err) {
    entry.failed = true
    throw err
  }
}

export function resetOidcClientCache() {
  cached = null
}

export interface OidcLoginRequest {
  url: URL
  state: string
  nonce: string
  codeVerifier: string
}

export async function createOidcLoginRequest(config: OidcConfig): Promise<OidcLoginRequest> {
  const client = await getOidcClient(config)
  const state = oidc.randomState()
  const nonce = oidc.randomNonce()
  const codeVerifier = oidc.randomPKCECodeVerifier()
  const url = oidc.buildAuthorizationUrl(client, {
    redirect_uri: config.redirectUrl,
    scope: config.scopes,
    state,
    nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256'
  })
  return { url, state, nonce, codeVerifier }
}

/** Group names of a claim (a list, or a single name); undefined when the claim is missing. */
export function readGroups(claims: Record<string, unknown> | undefined, claim: string): string[] | undefined {
  const value = claims?.[claim]
  if (typeof value === 'string') return [value]
  if (!Array.isArray(value)) return undefined
  return value.filter((entry): entry is string => typeof entry === 'string')
}

function displayName(claims: Record<string, unknown>): string {
  for (const key of ['name', 'preferred_username']) {
    const value = claims[key]
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 80)
  }
  return ''
}

export interface OidcIdentity {
  subject: string
  name: string
  /** Undefined when neither the ID token nor the user info names any groups. */
  groups: string[] | undefined
}

/** Exchanges the code of the callback; `openid-client` checks state, nonce, PKCE and the ID token. */
export async function finishOidcLogin(
  config: OidcConfig,
  callbackSearch: string,
  checks: Pick<OidcLoginRequest, 'state' | 'nonce' | 'codeVerifier'>
): Promise<OidcIdentity> {
  const client = await getOidcClient(config)
  // Built from the configured URL: behind a reverse proxy the request shows another host.
  const callbackUrl = new URL(config.redirectUrl)
  callbackUrl.search = callbackSearch
  const tokens = await oidc.authorizationCodeGrant(client, callbackUrl, {
    expectedState: checks.state,
    expectedNonce: checks.nonce,
    pkceCodeVerifier: checks.codeVerifier,
    idTokenExpected: true
  })
  const claims = tokens.claims()
  if (!claims) throw new Error('ID token missing')
  let groups = readGroups(claims, config.groupsClaim)
  let name = displayName(claims)
  if (!groups && client.serverMetadata().userinfo_endpoint) {
    const info = await oidc.fetchUserInfo(client, tokens.access_token, claims.sub)
    groups = readGroups(info, config.groupsClaim)
    name ||= displayName(info)
  }
  return { subject: claims.sub, name, groups }
}

function errorChain(err: unknown): Array<{ name?: unknown, code?: unknown, error?: unknown }> {
  const chain: Array<{ name?: unknown, code?: unknown, error?: unknown }> = []
  let current: unknown = err
  while (current && typeof current === 'object' && chain.length < 5) {
    chain.push(current)
    current = (current as { cause?: unknown }).cause
  }
  return chain
}

/** Network problems and timeouts, as opposed to an answer that was not accepted. */
export function isOidcUnavailable(err: unknown): boolean {
  if (err instanceof TypeError && err.message === 'fetch failed') return true
  return errorChain(err).some(({ name, code }) => name === 'TimeoutError' || code === 'OAUTH_TIMEOUT'
    || (typeof code === 'string' && /^(?:E[A-Z]+|UND_ERR_[A-Z_]+|CERT_[A-Z_]+)$/.test(code)))
}

/** Error codes only: messages and causes may contain claims, codes or tokens. */
export function describeOidcError(err: unknown): string {
  const parts = errorChain(err).flatMap(({ name, code, error }) => [name, code, error])
    .filter((part): part is string => typeof part === 'string' && /^[\w.-]{1,60}$/.test(part))
  return Array.from(new Set(parts)).join(' / ') || 'unknown error'
}
