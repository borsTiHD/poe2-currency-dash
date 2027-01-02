import type { AppRelease, UpdateStatusResponse } from '~~/shared/types/poe'
import { isNewerVersion, parseVersion } from '~~/shared/utils/appVersion'
import { APP_REPOSITORY_URL } from '~~/shared/utils/userAgent'
import { isRecord } from '~~/shared/utils/values'
import { parseBoolean } from '~~/server/utils/parseBoolean'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'

/** GitHub allows 60 requests per hour and address without a login. */
const CHECK_INTERVAL_MS = 6 * 60 * 60_000
const RETRY_AFTER_MS = 30 * 60_000
const REQUEST_TIMEOUT_MS = 10_000

/** GitHub's "latest" leaves out drafts and pre-releases. The release workflow creates it after the image is published. */
const LATEST_RELEASE_URL = `https://api.github.com/repos${new URL(APP_REPOSITORY_URL).pathname}/releases/latest`

let latest: AppRelease | null = null
let checkedAt: number | null = null
let nextCheckAt = 0
let pending: Promise<void> | null = null

export function resolveUpdateCheckEnabled(): boolean {
  const raw: unknown = useRuntimeConfig().updateCheck?.enabled
  return parseBoolean(raw, true)
}

/** The link is built from the checked version, so nothing of the answer ends up in an address. */
function readRelease(body: unknown): AppRelease | null {
  const tag = isRecord(body) ? body.tag_name : null
  const version = parseVersion(tag)
  if (!isRecord(body) || !version) return null
  const publishedAt = Date.parse(String(body.published_at))
  return {
    version: version.join('.'),
    url: `${APP_REPOSITORY_URL}/releases/tag/${encodeURIComponent(String(tag).trim())}`,
    publishedAt: Number.isFinite(publishedAt) ? publishedAt : null
  }
}

async function checkLatestRelease(): Promise<void> {
  try {
    const response = await fetch(LATEST_RELEASE_URL, {
      headers: { 'User-Agent': resolveAppUserAgent({ contact: false }), 'Accept': 'application/vnd.github+json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const release = readRelease(await response.json())
    if (!release) throw new Error('no version in the answer')
    latest = release
    checkedAt = Date.now()
    nextCheckAt = checkedAt + CHECK_INTERVAL_MS
  } catch (err) {
    // What was known before stays; `checkedAt` tells how old it is.
    nextCheckAt = Date.now() + RETRY_AFTER_MS
    serverLog.warn(`[update-check] GitHub could not be asked for the latest release: ${err instanceof Error ? err.message : 'failed'}`)
  }
}

/**
 * Compares the running version with the latest release on GitHub. Only asks GitHub when somebody wants to know it,
 * at most once per `CHECK_INTERVAL_MS`; simultaneous callers wait for the same request.
 */
export async function readUpdateStatus(): Promise<UpdateStatusResponse> {
  if (!resolveUpdateCheckEnabled()) return { state: 'off', latest: null, checkedAt: null }
  if (Date.now() >= nextCheckAt) {
    pending ??= checkLatestRelease().finally(() => {
      pending = null
    })
    await pending
  }
  if (!latest) return { state: 'unknown', latest: null, checkedAt: null }
  const outdated = isNewerVersion(latest.version, useRuntimeConfig().public.appVersion)
  return { state: outdated ? 'outdated' : 'current', latest, checkedAt }
}

export function resetUpdateCheckForTests(): void {
  latest = null
  checkedAt = null
  nextCheckAt = 0
  pending = null
}
