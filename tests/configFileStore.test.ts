import { chmodSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import type * as FsPromises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readConfigFile, updateConfigFile } from '~~/server/utils/configFileStore'

const failures = vi.hoisted(() => ({ rename: null as string | null }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>()
  return {
    ...actual,
    rename: (from: string, to: string) => failures.rename
      ? Promise.reject(Object.assign(new Error('rename failed'), { code: failures.rename }))
      : actual.rename(from, to)
  }
})

let dir: string
let path: string
const read = (file = path) => readFileSync(file, 'utf8')
const version = async () => (await readConfigFile(path)).version
const addItem = (id: string) => (data: Record<string, unknown>) => ({ ...data, items: [...data.items as string[], id] })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'poe2-config-store-'))
  path = join(dir, 'config.json')
  writeFileSync(path, '{\n    "note": "mine",\n    "items": ["a"]\n}\n')
  failures.rename = null
})

afterEach(() => {
  chmodSync(dir, 0o755)
  rmSync(dir, { recursive: true, force: true })
})

describe('config file store', () => {
  it('replaces the file, keeps indentation, mode and unknown fields and leaves a backup', async () => {
    chmodSync(path, 0o640)
    const before = read()
    await updateConfigFile(path, await version(), addItem('b'))
    expect(read()).toBe(`${JSON.stringify({ note: 'mine', items: ['a', 'b'] }, null, 4)}\n`)
    expect(read(`${path}.bak`)).toBe(before)
    expect(statSync(path).mode & 0o777).toBe(0o640)
    expect(statSync(`${path}.bak`).mode & 0o777).toBe(0o640)
    expect(readdirSync(dir).sort()).toEqual(['config.json', 'config.json.bak'])
  })

  it('refuses an outdated version', async () => {
    const old = await version()
    writeFileSync(path, '{"items":["by hand"]}')
    await expect(updateConfigFile(path, old, addItem('b'))).rejects.toMatchObject({ code: 'conflict' })
    expect(read()).toBe('{"items":["by hand"]}')
  })

  it('runs changes one after another: of two with the same version only the first is stored', async () => {
    const current = await version()
    const results = await Promise.allSettled([updateConfigFile(path, current, addItem('b')), updateConfigFile(path, current, addItem('c'))])
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected'])
    expect(JSON.parse(read())).toMatchObject({ items: ['a', 'b'] })
    await updateConfigFile(path, await version(), addItem('c'))
    expect(JSON.parse(read())).toMatchObject({ items: ['a', 'b', 'c'] })
  })

  it('never overwrites a damaged file or another structure', async () => {
    for (const content of ['{ "items": [', '[]', '"text"', 'null']) {
      writeFileSync(path, content)
      expect(await readConfigFile(path)).toMatchObject({ status: 'invalid', data: null })
      await expect(updateConfigFile(path, await version(), data => data)).rejects.toMatchObject({ code: 'invalid' })
      expect(read()).toBe(content)
    }
  })

  it('reports a missing file', async () => {
    rmSync(path)
    expect(await readConfigFile(path)).toEqual({ status: 'unreadable', version: '', data: null })
    await expect(updateConfigFile(path, 'x', data => data)).rejects.toMatchObject({ code: 'unreadable' })
  })

  it.skipIf(process.getuid?.() === 0)('reports a read-only file and a read-only folder', async () => {
    chmodSync(path, 0o444)
    expect((await readConfigFile(path)).status).toBe('readOnly')
    await expect(updateConfigFile(path, await version(), addItem('b'))).rejects.toMatchObject({ code: 'readOnly' })
    chmodSync(path, 0o644)
    chmodSync(dir, 0o555)
    expect((await readConfigFile(path)).status).toBe('readOnly')
  })

  it('writes directly when the file cannot be replaced (single file mounted into a container)', async () => {
    failures.rename = 'EBUSY'
    await updateConfigFile(path, await version(), addItem('b'))
    expect(JSON.parse(read())).toMatchObject({ items: ['a', 'b'] })
    expect(readdirSync(dir).sort()).toEqual(['config.json', 'config.json.bak'])
  })

  it('leaves the file alone and cleans up when writing fails', async () => {
    const before = read()
    failures.rename = 'EIO'
    await expect(updateConfigFile(path, await version(), addItem('b'))).rejects.toMatchObject({ code: 'writeFailed' })
    expect(read()).toBe(before)
    expect(readdirSync(dir).some(name => name.endsWith('.tmp'))).toBe(false)
  })

  it('keeps a link and changes the file behind it', async () => {
    const link = join(dir, 'link.json')
    symlinkSync(path, link)
    await updateConfigFile(link, (await readConfigFile(link)).version, addItem('b'))
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(JSON.parse(read())).toMatchObject({ items: ['a', 'b'] })
  })
})
