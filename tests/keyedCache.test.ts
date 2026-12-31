import { describe, expect, it, vi } from 'vitest'
import { createKeyedCache } from '~~/server/utils/keyedCache'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

describe('createKeyedCache', () => {
  it('calculates a value once per key and version, also for requests that come in meanwhile', async () => {
    const cache = createKeyedCache<string>({ max: 5 })
    const work = deferred<string>()
    const load = vi.fn(() => work.promise)
    const both = Promise.all([cache.read('a', load, { version: 1 }), cache.read('a', load, { version: 1 })])
    work.resolve('one')
    expect(await both).toEqual(['one', 'one'])
    expect(await cache.read('a', load, { version: 1 })).toBe('one')
    expect(load).toHaveBeenCalledTimes(1)

    expect(await cache.read('a', async () => 'two', { version: 2 })).toBe('two')
    expect(await cache.read('b', async () => 'other', { version: 2 })).toBe('other')
    expect(await cache.read('a', load, { version: 2 })).toBe('two')
  })

  it('keeps neither failures nor empty results', async () => {
    const cache = createKeyedCache<string>({ max: 5 })
    const work = deferred<string>()
    const both = Promise.allSettled([cache.read('a', () => work.promise), cache.read('a', () => work.promise)])
    work.reject(new Error('locked'))
    expect((await both).map(result => result.status)).toEqual(['rejected', 'rejected'])
    expect(await cache.read('a', async () => null)).toBeNull()
    expect(await cache.read('a', async () => 'one')).toBe('one')
  })

  it('does not let a late failure of an old version remove the new value', async () => {
    const cache = createKeyedCache<string>({ max: 5 })
    const old = deferred<string>()
    const failing = cache.read('a', () => old.promise, { version: 1 }).catch(() => 'failed')
    await cache.read('a', async () => 'new', { version: 2 })
    old.reject(new Error('late'))
    expect(await failing).toBe('failed')
    const load = vi.fn(async () => 'again')
    expect(await cache.read('a', load, { version: 2 })).toBe('new')
    expect(load).not.toHaveBeenCalled()
  })

  it('drops the oldest key over the limit and values older than the time limit', async () => {
    const cache = createKeyedCache<string>({ max: 2, ttlMs: 100 })
    for (const key of ['a', 'b', 'c']) await cache.read(key, async () => key, { now: 0 })
    const load = vi.fn(async () => 'fresh')
    expect(await cache.read('b', load, { now: 99 })).toBe('b')
    expect(await cache.read('a', load, { now: 99 })).toBe('fresh')
    expect(await cache.read('c', load, { now: 100 })).toBe('fresh')
    cache.clear()
    await cache.read('c', load, { now: 100 })
    expect(load).toHaveBeenCalledTimes(3)
  })
})
