import { itemArtSourceUrl } from '~~/shared/utils/itemArt'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'

/** Kept pictures; most are 5-30 kB. */
const MAX_CACHE_BYTES = 24 * 1024 * 1024
const MAX_PICTURE_BYTES = 512 * 1024
const MAX_CONCURRENT = 4
const REQUEST_TIMEOUT_MS = 10_000
/** A picture that could not be loaded is not asked for again right away. */
const RETRY_AFTER_MS = 5 * 60_000

let known: Promise<ReadonlySet<string>> | undefined
const pictures = new Map<string, Buffer>()
let cachedBytes = 0
const failures = new Map<string, number>()
const pending = new Map<string, Promise<Buffer | null>>()

/** Only pictures of the committed list are ever requested, so callers cannot choose an address. */
export async function isItemArt(path: string): Promise<boolean> {
  known ??= import('~~/shared/data/itemArt.json')
    .then(({ default: list }) => new Set([...Object.values(list.bases), ...Object.values(list.uniques)]))
  return (await known).has(path)
}

function remember(path: string, picture: Buffer) {
  pictures.set(path, picture)
  cachedBytes += picture.length
  for (const [oldest, { length }] of pictures) {
    if (cachedBytes <= MAX_CACHE_BYTES) break
    pictures.delete(oldest)
    cachedBytes -= length
  }
}

async function download(path: string): Promise<Buffer | null> {
  try {
    const response = await fetch(itemArtSourceUrl(path), {
      headers: { 'User-Agent': resolveAppUserAgent({ contact: false }), 'Accept': 'image/webp' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    if (!response.headers.get('content-type')?.startsWith('image/webp')) throw new Error('not a picture')
    const picture = Buffer.from(await response.arrayBuffer())
    if (!picture.length || picture.length > MAX_PICTURE_BYTES) throw new Error(`unexpected size (${picture.length} bytes)`)
    failures.delete(path)
    remember(path, picture)
    return picture
  } catch (err) {
    failures.set(path, Date.now() + RETRY_AFTER_MS)
    serverLog.warn(`[item-art] ${path}: ${err instanceof Error ? err.message : 'failed'}`)
    return null
  }
}

/** Picture of an item as WebP, from memory or the RePoE export; null when it cannot be loaded right now. */
export async function loadItemArt(path: string): Promise<Buffer | null> {
  const cached = pictures.get(path)
  if (cached) {
    // The oldest entries are dropped first.
    pictures.delete(path)
    pictures.set(path, cached)
    return cached
  }
  const running = pending.get(path)
  if (running) return running
  if ((failures.get(path) ?? 0) > Date.now() || pending.size >= MAX_CONCURRENT) return null
  const request = download(path).finally(() => pending.delete(path))
  pending.set(path, request)
  return request
}

export function resetItemArt() {
  pictures.clear()
  failures.clear()
  pending.clear()
  cachedBytes = 0
}
