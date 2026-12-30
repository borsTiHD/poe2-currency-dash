import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import gggItems from '~~/shared/data/gggItems.json'
import { itemArtSourceUrl } from '~~/shared/utils/itemArt'
import { buildItemIconArt, itemIconName } from '~~/shared/utils/itemIcons'
import { resolveDataConfigPath } from '~~/server/utils/configFile'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'

/** Kept in memory; most pictures are 3-30 kB. */
const MAX_CACHE_BYTES = 24 * 1024 * 1024
const MAX_PICTURE_BYTES = 512 * 1024
const MAX_CONCURRENT = 6
/** Enough for the largest page (market map) of several visitors while nothing is stored yet. */
const MAX_WAITING = 500
const REQUEST_TIMEOUT_MS = 10_000
/** A picture that could not be loaded is not asked for again right away. */
const RETRY_AFTER_MS = 5 * 60_000
/** After this many failures in a row the host is left alone for a while, so nobody waits for one timeout after another. */
const MAX_FAILURES_IN_ROW = 3
const PAUSE_MS = 60_000

let known: Promise<ReadonlySet<string>> | undefined
const iconArt = buildItemIconArt(gggItems)
const pictures = new Map<string, Buffer>()
let cachedBytes = 0
const failures = new Map<string, number>()
const pending = new Map<string, Promise<Buffer | null>>()
const waiting: Array<() => void> = []
let running = 0
let failuresInRow = 0
let pausedUntil = 0
let storeFailed = false

/** Only pictures of the committed lists are ever requested, so callers cannot choose an address. */
export async function isItemArt(path: string): Promise<boolean> {
  known ??= import('~~/shared/data/itemArt.json')
    .then(({ default: list }) => new Set([...Object.values(list.bases), ...Object.values(list.uniques)]))
  return (await known).has(path)
}

/** Picture path of an icon name (`itemIconName`). */
export function findIconArt(icon: string): string | undefined {
  return iconArt.get(icon)
}

/** Icon address for other services such as Discord, which load the picture themselves. */
export function publicIconUrl(image: string): string | undefined {
  const icon = itemIconName(image)
  if (!icon) return image
  const path = iconArt.get(icon)
  return path ? itemArtSourceUrl(path) : undefined
}

/** Next to the database, so the pictures survive a restart. */
function storedFile(path: string): string {
  return join(resolveDataConfigPath('', 'item-art'), `${encodeURIComponent(path)}.webp`)
}

function remember(path: string, picture: Buffer) {
  cachedBytes += picture.length - (pictures.get(path)?.length ?? 0)
  pictures.set(path, picture)
  for (const [oldest, { length }] of pictures) {
    if (cachedBytes <= MAX_CACHE_BYTES) break
    pictures.delete(oldest)
    cachedBytes -= length
  }
}

async function store(path: string, picture: Buffer) {
  const file = storedFile(path)
  const temporary = `${file}.${process.pid}.tmp`
  try {
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(temporary, picture)
    await rename(temporary, file)
  } catch (err) {
    await rm(temporary, { force: true }).catch(() => {})
    if (!storeFailed) serverLog.warn('[item-art] pictures cannot be stored, they are only kept in memory', err)
    storeFailed = true
  }
}

/** Picture from memory or disk; null when it has to be loaded first. */
export async function readItemArt(path: string): Promise<Buffer | null> {
  const cached = pictures.get(path)
  if (cached) {
    // The oldest entries are dropped first.
    pictures.delete(path)
    pictures.set(path, cached)
    return cached
  }
  const stored = await readFile(storedFile(path)).catch(() => null)
  if (!stored?.length) return null
  remember(path, stored)
  return stored
}

async function download(path: string): Promise<Buffer | null> {
  if (running >= MAX_CONCURRENT) await new Promise<void>(resolve => waiting.push(resolve))
  else running++
  try {
    if (pausedUntil > Date.now()) return null
    const response = await fetch(itemArtSourceUrl(path), {
      headers: { 'User-Agent': resolveAppUserAgent({ contact: false }), 'Accept': 'image/webp' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    // A missing picture says nothing about the host.
    if (response.status === 404) failuresInRow = 0
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    if (!response.headers.get('content-type')?.startsWith('image/webp')) throw new Error('not a picture')
    const picture = Buffer.from(await response.arrayBuffer())
    if (!picture.length || picture.length > MAX_PICTURE_BYTES) throw new Error(`unexpected size (${picture.length} bytes)`)
    failuresInRow = 0
    failures.delete(path)
    remember(path, picture)
    await store(path, picture)
    return picture
  } catch (err) {
    const message = err instanceof Error ? err.message : 'failed'
    failures.set(path, Date.now() + RETRY_AFTER_MS)
    serverLog.warn(`[item-art] ${path}: ${message}`)
    if (message !== 'HTTP 404' && ++failuresInRow >= MAX_FAILURES_IN_ROW) {
      failuresInRow = 0
      pausedUntil = Date.now() + PAUSE_MS
    }
    return null
  } finally {
    // The slot goes straight to the next one in line.
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

/** Loads a picture (WebP) from the RePoE export; null when that is not possible right now. */
export async function loadItemArt(path: string): Promise<Buffer | null> {
  const started = pending.get(path)
  if (started) return started
  const now = Date.now()
  if ((failures.get(path) ?? 0) > now || pausedUntil > now || waiting.length >= MAX_WAITING) return null
  const request = download(path).finally(() => pending.delete(path))
  pending.set(path, request)
  return request
}
