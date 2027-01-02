import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateStatusResponse } from '~~/shared/types/poe'
import { isNewerVersion, parseVersion } from '~~/shared/utils/appVersion'
import { installNitroGlobals, jsonResponse } from './helpers/nitro'

const runtime = {
  public: { appVersion: '0.29.0' },
  contact: 'operator@example.com',
  serverInfo: { enabled: true },
  updateCheck: { enabled: true as unknown }
}
installNitroGlobals(runtime)

const updateStatus = (await import('~~/server/api/server-info/update.get')).default as unknown as () => Promise<UpdateStatusResponse>
const { resetUpdateCheckForTests } = await import('~~/server/utils/updateCheck')

const START = Date.UTC(2027, 0, 2, 12)
const HOUR = 60 * 60_000
const release = (tag: unknown) => jsonResponse({ tag_name: tag, html_url: 'https://evil.example', published_at: '2027-01-02T11:21:54Z' })
const request = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', request)
  request.mockReset()
  resetUpdateCheckForTests()
  runtime.public.appVersion = '0.29.0'
  runtime.serverInfo.enabled = true
  runtime.updateCheck.enabled = true
})

afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('versions', () => {
  it('reads release tags with and without v', () => {
    expect(parseVersion('v0.29.0')).toEqual([0, 29, 0])
    expect(parseVersion('0.29.0')).toEqual([0, 29, 0])
    for (const value of ['1.2', '1.2.3-beta.1', 'latest', '', undefined, 1]) expect(parseVersion(value)).toBeNull()
  })

  it('compares by number, not by text', () => {
    expect(isNewerVersion('0.10.0', '0.9.9')).toBe(true)
    expect(isNewerVersion('1.0.0', '0.99.99')).toBe(true)
    expect(isNewerVersion('0.29.1', '0.29.0')).toBe(true)
    expect(isNewerVersion('0.29.0', '0.29.0')).toBe(false)
    expect(isNewerVersion('0.28.9', '0.29.0')).toBe(false)
    expect(isNewerVersion('0.30.0', 'dev')).toBe(false)
  })
})

describe('GET /api/server-info/update', () => {
  it('names the newer release and builds the link itself', async () => {
    request.mockResolvedValue(release('0.30.0'))
    expect(await updateStatus()).toEqual({
      state: 'outdated',
      latest: {
        version: '0.30.0',
        url: 'https://github.com/borsTiHD/poe2-currency-dash/releases/tag/0.30.0',
        publishedAt: Date.UTC(2027, 0, 2, 11, 21, 54)
      },
      checkedAt: START
    })
    const [url, init] = request.mock.calls[0]!
    expect(url).toBe('https://api.github.com/repos/borsTiHD/poe2-currency-dash/releases/latest')
    expect(JSON.stringify(init?.headers)).toContain('poe2-currency-dash/0.29.0')
    expect(JSON.stringify(init?.headers)).not.toContain('operator@example.com')
  })

  it.each(['0.29.0', 'v0.29.0', '0.28.0'])('is up to date when the latest release is %s', async (tag) => {
    request.mockResolvedValue(release(tag))
    expect(await updateStatus()).toMatchObject({ state: 'current' })
  })

  it('asks GitHub once for simultaneous callers and again after six hours', async () => {
    request.mockImplementation(async () => release('0.29.0'))
    await Promise.all([updateStatus(), updateStatus()])
    vi.setSystemTime(START + 6 * HOUR - 1)
    await updateStatus()
    expect(request).toHaveBeenCalledTimes(1)
    vi.setSystemTime(START + 6 * HOUR)
    request.mockImplementation(async () => release('0.30.0'))
    expect(await updateStatus()).toMatchObject({ state: 'outdated', checkedAt: START + 6 * HOUR })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['an error', () => Promise.reject(new Error('offline'))],
    ['a refusal', () => Promise.resolve(jsonResponse({}, { status: 403 }))],
    ['a tag without a version', () => Promise.resolve(release('nightly'))]
  ])('knows nothing after %s and tries again half an hour later', async (_name, answer) => {
    request.mockImplementation(answer)
    const unknown = { state: 'unknown', latest: null, checkedAt: null }
    expect(await updateStatus()).toEqual(unknown)
    expect(await updateStatus()).toEqual(unknown)
    expect(request).toHaveBeenCalledTimes(1)
    vi.setSystemTime(START + HOUR / 2)
    request.mockImplementation(async () => release('0.30.0'))
    expect(await updateStatus()).toMatchObject({ state: 'outdated' })
  })

  it('keeps the last answer while GitHub fails', async () => {
    request.mockImplementation(async () => release('0.30.0'))
    await updateStatus()
    vi.setSystemTime(START + 7 * HOUR)
    request.mockRejectedValue(new Error('offline'))
    expect(await updateStatus()).toMatchObject({ state: 'outdated', checkedAt: START })
  })

  it('never asks GitHub when it is switched off', async () => {
    runtime.updateCheck.enabled = 'false'
    expect(await updateStatus()).toEqual({ state: 'off', latest: null, checkedAt: null })
    expect(request).not.toHaveBeenCalled()
  })

  it('follows the access rules of the server info', async () => {
    runtime.serverInfo.enabled = false
    await expect(updateStatus()).rejects.toMatchObject({ statusCode: 404 })
    expect(request).not.toHaveBeenCalled()
  })
})
