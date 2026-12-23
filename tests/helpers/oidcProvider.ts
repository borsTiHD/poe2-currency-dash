import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { jsonResponse } from './nitro'

export const TEST_ISSUER = 'https://id.example.test'
export const TEST_CLIENT_ID = 'dashboard-client'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256', use: 'sig' }

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

function signJwt(claims: Record<string, unknown>, valid: boolean): string {
  const input = `${encode({ alg: 'RS256', kid: 'test-key', typ: 'JWT' })}.${encode(claims)}`
  return `${input}.${sign('sha256', Buffer.from(valid ? input : `${input}x`), privateKey).toString('base64url')}`
}

/** In-memory OIDC provider behind a stubbed `fetch`; `idToken`/`userInfo` hold the extra claims of the next login. */
export function createTestProvider() {
  const codes = new Map<string, { nonce: string, challenge: string, redirectUri: string }>()
  const provider = {
    idToken: { name: 'Exile', groups: ['poe2_admins'] } as Record<string, unknown>,
    userInfo: {} as Record<string, unknown>,
    reachable: true,
    validSignature: true,
    requests: [] as Array<{ path: string, userAgent: string | null }>,

    /** What the browser does at the provider: returns the callback URL for an authorization URL. */
    authorize(authorizationUrl: string): URL {
      const url = new URL(authorizationUrl)
      const code = randomUUID()
      codes.set(code, {
        nonce: url.searchParams.get('nonce')!,
        challenge: url.searchParams.get('code_challenge')!,
        redirectUri: url.searchParams.get('redirect_uri')!
      })
      const callback = new URL(url.searchParams.get('redirect_uri')!)
      callback.searchParams.set('code', code)
      callback.searchParams.set('state', url.searchParams.get('state')!)
      return callback
    },

    async fetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
      const url = new URL(input instanceof Request ? input.url : String(input))
      if (url.origin !== TEST_ISSUER) throw new Error(`unexpected request to ${url.origin}`)
      if (!provider.reachable) throw new TypeError('fetch failed', { cause: Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }) })
      provider.requests.push({ path: url.pathname, userAgent: new Headers(init.headers).get('user-agent') })
      if (url.pathname === '/.well-known/openid-configuration') {
        return jsonResponse({
          issuer: TEST_ISSUER,
          authorization_endpoint: `${TEST_ISSUER}/authorize`,
          token_endpoint: `${TEST_ISSUER}/token`,
          userinfo_endpoint: `${TEST_ISSUER}/userinfo`,
          jwks_uri: `${TEST_ISSUER}/jwks`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
          code_challenge_methods_supported: ['S256']
        })
      }
      if (url.pathname === '/jwks') return jsonResponse({ keys: [jwk] })
      if (url.pathname === '/userinfo') return jsonResponse({ sub: 'user-1', ...provider.userInfo })
      if (url.pathname === '/token') {
        const body = new URLSearchParams(String(init.body))
        const code = body.get('code') ?? ''
        const grant = codes.get(code)
        codes.delete(code)
        const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url')
        if (!grant || challenge !== grant.challenge || body.get('redirect_uri') !== grant.redirectUri) {
          return jsonResponse({ error: 'invalid_grant' }, { status: 400 })
        }
        const now = Math.floor(Date.now() / 1000)
        return jsonResponse({
          access_token: 'secret-access-token',
          token_type: 'Bearer',
          expires_in: 300,
          id_token: signJwt({ iss: TEST_ISSUER, aud: TEST_CLIENT_ID, sub: 'user-1', iat: now, exp: now + 300, nonce: grant.nonce, ...provider.idToken }, provider.validSignature)
        })
      }
      return new Response(null, { status: 404 })
    }
  }
  return provider
}
