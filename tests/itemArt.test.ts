import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import list from '~~/shared/data/itemArt.json'
import { buildItemArt, findItemArt, itemArtSourceUrl } from '~~/shared/utils/itemArt'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const CUIRASS = 'Armours/BodyArmours/Basetypes/BodyStr03'
let query: Record<string, unknown> = {}

const picture = (body = 'webp', type = 'image/webp', status = 200) => new Response(body, { status, headers: { 'content-type': type } })

describe('list of item pictures', () => {
  it('knows base types and uniques', () => {
    expect(findItemArt(list, { baseType: 'Soldier Cuirass', name: 'Gloom Hide', unique: false })).toBe(CUIRASS)
    expect(findItemArt(list, { name: 'Headhunter', baseType: 'Heavy Belt', unique: true })).toBe('Belts/Uniques/Headhunter')
    // A new unique still has the picture of its base type; a rare item can be called like a unique.
    expect(findItemArt(list, { name: 'Not Listed', baseType: 'Heavy Belt', unique: true })).toBe(list.bases['Heavy Belt'])
    expect(findItemArt(list, { name: 'Headhunter', baseType: 'Heavy Belt', unique: false })).toBe(list.bases['Heavy Belt'])
    expect(findItemArt(list, { baseType: 'constructor', unique: false })).toBeUndefined()
  })

  it('keeps only sellable items and prefers the picture of the base type', () => {
    const item = (name: string, file: string, more = {}) => ({ name, item_class: 'Belt', release_state: 'released', visual_identity: { dds_file: `Art/2DItems/${file}.dds` }, ...more })
    expect(buildItemArt({
      a: item('Golden Belt', 'Belts/Event'),
      b: item('Golden Belt', 'Belts/Basetypes/Belt1'),
      c: item('Coin', 'Currency/Coin', { item_class: 'StackableCurrency' }),
      d: item('Old Belt', 'Belts/Basetypes/Belt2', { release_state: 'unreleased' }),
      e: item('Odd Belt', '../../secret'),
      f: item('No Picture', '', { visual_identity: null })
    }, {
      a: item('Headhunter', 'Belts/Uniques/Alt', { is_alternate_art: true }),
      b: item('Headhunter', 'Belts/Uniques/Headhunter')
    })).toEqual({ bases: { 'Golden Belt': 'Belts/Basetypes/Belt1' }, uniques: { Headhunter: 'Belts/Uniques/Headhunter' } })
  })
})

describe('GET /api/item-art', () => {
  const fetchMock = vi.fn()
  let database: ReturnType<typeof useTempDatabase>

  async function request(path: unknown, ip = '10.0.0.1') {
    return requestQuery({ path }, ip)
  }

  async function requestQuery(params: Record<string, unknown>, ip = '10.0.0.1') {
    const { default: handler } = await import('~~/server/api/item-art.get')
    // Read by the handler right away, so requests at the same time do not mix.
    query = params
    const event = { ip, headers: {} as Record<string, unknown> }
    const body = await (handler as unknown as (event: unknown) => Promise<Buffer>)(event)
    return { body, headers: event.headers }
  }

  beforeEach(() => {
    vi.resetModules()
    database = useTempDatabase('item-art')
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    installNitroGlobals({ public: { appVersion: '1.0.0' }, contact: 'someone@example.com' }, () => query)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    database.cleanup()
  })

  it('loads a picture once and lets browsers keep it', async () => {
    fetchMock.mockImplementation(async () => picture())
    const [first, second] = await Promise.all([request(CUIRASS), request(CUIRASS)])
    expect(String(first.body)).toBe('webp')
    expect(String(second.body)).toBe('webp')
    expect(first.headers).toMatchObject({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=2592000' })
    await request(CUIRASS)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(itemArtSourceUrl(CUIRASS))
    expect(JSON.stringify(init.headers)).not.toContain('someone@example.com')
  })

  it('never asks for anything that is not in the list', async () => {
    for (const path of ['../../index', 'https://evil.example/x', `${CUIRASS}.webp`]) await expect(request(path)).rejects.toMatchObject({ statusCode: 404 })
    for (const path of ['', undefined, ['a'], 'x'.repeat(201)]) await expect(request(path)).rejects.toMatchObject({ statusCode: 400 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not repeat a failed request right away and refuses anything but pictures', async () => {
    fetchMock.mockImplementation(async () => picture('<html>', 'text/html'))
    await expect(request(CUIRASS)).rejects.toMatchObject({ statusCode: 503 })
    await expect(request(CUIRASS)).rejects.toMatchObject({ statusCode: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('finds the picture of an exchange item by the name of its icon', async () => {
    fetchMock.mockImplementation(async () => picture())
    await requestQuery({ icon: 'currencymodvalues' })
    expect(fetchMock.mock.calls[0]![0]).toBe(itemArtSourceUrl('Currency/CurrencyModValues'))
    await expect(requestQuery({ icon: 'constructor' })).rejects.toMatchObject({ statusCode: 404 })
    await expect(requestQuery({ icon: 'x'.repeat(201) })).rejects.toMatchObject({ statusCode: 400 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('still has a loaded picture after a restart', async () => {
    fetchMock.mockImplementation(async () => picture())
    await request(CUIRASS)
    expect(readdirSync(join(database.dir, 'item-art'))).toEqual([`${encodeURIComponent(CUIRASS)}.webp`])
    vi.resetModules()
    expect(String((await request(CUIRASS)).body)).toBe('webp')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('works without a place to store pictures', async () => {
    fetchMock.mockImplementation(async () => picture())
    writeFileSync(join(database.dir, 'item-art'), 'not a folder')
    await request(CUIRASS)
    await request(CUIRASS)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('loads a whole page of pictures, but only a few at the same time', async () => {
    let active = 0
    let most = 0
    fetchMock.mockImplementation(async () => {
      most = Math.max(most, ++active)
      await new Promise(resolve => setTimeout(resolve, 1))
      active--
      return picture()
    })
    const paths = [...new Set(Object.values(list.uniques))].slice(0, 150)
    const answers = await Promise.all(paths.map(path => request(path)))
    expect(answers.every(({ body }) => String(body) === 'webp')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(150)
    expect(most).toBe(6)
  })

  it('leaves the host alone for a while when nothing works', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    fetchMock.mockImplementation(async () => {
      throw new Error('timeout')
    })
    const paths = [...new Set(Object.values(list.uniques))].slice(0, 60)
    const failed = await Promise.allSettled(paths.map(path => request(path)))
    expect(failed.every(({ status }) => status === 'rejected')).toBe(true)
    expect(fetchMock.mock.calls.length).toBeLessThan(10)
    fetchMock.mockReset().mockImplementation(async () => picture())
    await expect(request(CUIRASS)).rejects.toMatchObject({ statusCode: 503 })
    expect(fetchMock).not.toHaveBeenCalled()
    vi.setSystemTime(Date.now() + 61_000)
    await expect(request(CUIRASS)).resolves.toBeDefined()
  })

  it('limits the downloads of one client, not the pictures that are already here', async () => {
    fetchMock.mockImplementation(async () => picture())
    await request(CUIRASS)
    const paths = [...new Set(Object.values(list.uniques))].filter(path => path !== CUIRASS)
    for (const path of paths.slice(0, 399)) await request(path)
    await expect(request(paths[399])).rejects.toMatchObject({ statusCode: 429 })
    await expect(request(CUIRASS)).resolves.toBeDefined()
    await expect(request(paths[399], '10.0.0.2')).resolves.toBeDefined()
  })
})
