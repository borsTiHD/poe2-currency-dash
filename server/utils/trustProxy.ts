import type { H3Event } from 'h3'

const MAX_TRUSTED_PROXY_HOPS = 10

/**
 * Number of reverse proxies in front of the app whose `X-Forwarded-For`
 * entries are trusted. `NUXT_TRUST_PROXY`: false/0 = none (default),
 * true = 1 (a single reverse proxy), or an explicit hop count.
 */
export function resolveTrustedProxyHops(): number {
  const raw: unknown = useRuntimeConfig().trustProxy
  if (typeof raw === 'boolean') return raw ? 1 : 0
  if (typeof raw === 'number') return clampHops(raw)
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase()
    if (['true', 'yes', 'on'].includes(normalized)) return 1
    if (['false', 'no', 'off', ''].includes(normalized)) return 0
    const parsed = Number(normalized)
    if (Number.isFinite(parsed)) return clampHops(parsed)
  }
  return 0
}

export function resolveTrustProxy(): boolean {
  return resolveTrustedProxyHops() > 0
}

function clampHops(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.min(MAX_TRUSTED_PROXY_HOPS, Math.floor(value))
}

/**
 * Picks the client address from the forwarding chain. Proxies append the
 * address they received the request from, so only the rightmost `hops`
 * entries are trustworthy; everything left of them is client-controlled.
 */
export function pickClientAddress(forwardedFor: string | undefined, remoteAddress: string | undefined, hops: number): string | undefined {
  if (hops <= 0 || !forwardedFor) return remoteAddress
  const chain = forwardedFor.split(',').map(part => part.trim()).filter(Boolean)
  if (!chain.length) return remoteAddress
  const index = chain.length - hops
  return chain[Math.max(0, index)]
}

/** Client IP for per-client limits; honours `NUXT_TRUST_PROXY` without trusting spoofed left-most entries. */
export function resolveClientIp(event: H3Event): string {
  const remote = getRequestIP(event) ?? undefined
  const hops = resolveTrustedProxyHops()
  const forwardedFor = hops > 0 ? getRequestHeader(event, 'x-forwarded-for') : undefined
  return pickClientAddress(forwardedFor, remote, hops) ?? 'unknown'
}
