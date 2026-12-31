import { isIPv6 } from 'node:net'
import type { H3Event } from 'h3'

const MAX_TRUSTED_PROXY_HOPS = 10

/**
 * Number of reverse proxies in front of the app whose `X-Forwarded-For`
 * entries are trusted. `POE2_TRUST_PROXY`: false/0 = none (default),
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

/**
 * One key per connection instead of per address: an IPv6 connection usually has a whole /64 network to pick
 * addresses from. Local addresses stay as they are, there the devices of one home share the network.
 */
export function clientNetwork(address: string): string {
  const plain = address.replace(/%.*$/, '').toLowerCase()
  if (!isIPv6(plain)) return address
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(plain)
  if (mapped) return mapped[1]!
  if (/^(?:f[cd]|fe[89ab]|::)/.test(plain)) return plain
  const [head = '', tail] = plain.split('::')
  const groups = head.split(':')
  if (tail !== undefined) {
    const last = tail ? tail.split(':') : []
    groups.push(...Array.from<string>({ length: Math.max(0, 8 - groups.length - last.length) }).fill('0'), ...last)
  }
  return `${groups.slice(0, 4).map(group => Number.parseInt(group, 16).toString(16)).join(':')}::/64`
}

/** Client for per-client limits (IPv6: its /64 network); honours `POE2_TRUST_PROXY` without trusting spoofed left-most entries. */
export function resolveClientIp(event: H3Event): string {
  const remote = getRequestIP(event) ?? undefined
  const hops = resolveTrustedProxyHops()
  const forwardedFor = hops > 0 ? getRequestHeader(event, 'x-forwarded-for') : undefined
  return clientNetwork(pickClientAddress(forwardedFor, remote, hops) ?? 'unknown')
}
