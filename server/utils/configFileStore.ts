import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, chmod, chown, copyFile, open, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { AdminConfigFileStatus } from '~~/shared/types/poe'

export type ConfigFileErrorCode = 'conflict' | 'readOnly' | 'invalid' | 'unreadable' | 'writeFailed'

export class ConfigFileError extends Error {
  constructor(readonly code: ConfigFileErrorCode, options?: ErrorOptions) {
    super(`config file: ${code}`, options)
    this.name = 'ConfigFileError'
  }
}

export interface ConfigFileState {
  status: AdminConfigFileStatus
  /** Hash of the content, empty when the file cannot be read. */
  version: string
  /** Parsed root object; null unless the status is `ok` or `readOnly`. */
  data: Record<string, unknown> | null
}

interface LoadedFile extends ConfigFileState {
  /** The file itself, never a link to it: renaming over a link would replace the link. */
  target: string
  content: string
}

function parseRoot(content: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(content) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null
  } catch {
    return null
  }
}

async function isWritable(target: string): Promise<boolean> {
  try {
    await access(target, constants.W_OK)
    // The backup and the temporary file are created next to it.
    await access(dirname(target), constants.W_OK)
    return true
  } catch {
    return false
  }
}

async function loadFile(path: string): Promise<LoadedFile> {
  let target: string
  let content: string
  try {
    target = await realpath(path)
    content = await readFile(target, 'utf8')
  } catch {
    return { status: 'unreadable', version: '', data: null, target: path, content: '' }
  }
  const version = createHash('sha256').update(content).digest('base64url')
  const data = parseRoot(content)
  if (!data) return { status: 'invalid', version, data: null, target, content }
  return { status: await isWritable(target) ? 'ok' : 'readOnly', version, data, target, content }
}

export async function readConfigFile(path: string): Promise<ConfigFileState> {
  const { status, version, data } = await loadFile(path)
  return { status, version, data }
}

function serialize(data: Record<string, unknown>, previous: string): string {
  const indent = /^\{\r?\n([ \t]+)/.exec(previous)?.[1] ?? '  '
  return `${JSON.stringify(data, null, indent)}\n`
}

function errorCode(err: unknown): string | undefined {
  return (err as NodeJS.ErrnoException | null)?.code
}

/**
 * Replaces the file in one step (temporary file + rename), with a `.bak` copy of the old content. Mode and owner stay.
 * Where that is impossible, the content is written directly: a single file mounted into a container cannot be
 * replaced (`EBUSY`), and a file of another user would change its owner.
 */
async function replaceFile(target: string, content: string): Promise<void> {
  const before = await stat(target)
  const mode = before.mode & 0o777
  const backup = `${target}.bak`
  await copyFile(target, backup)
  await chmod(backup, mode)

  const temporary = `${target}.${randomUUID()}.tmp`
  try {
    const handle = await open(temporary, 'wx', 0o600)
    let sameOwner: boolean
    try {
      await handle.writeFile(content, 'utf8')
      await handle.sync()
      const created = await handle.stat()
      sameOwner = created.uid === before.uid && created.gid === before.gid
    } finally {
      await handle.close()
    }
    if (!sameOwner) sameOwner = await chown(temporary, before.uid, before.gid).then(() => true, () => false)
    if (sameOwner) {
      await chmod(temporary, mode)
      try {
        await rename(temporary, target)
        return
      } catch (err) {
        if (errorCode(err) !== 'EBUSY') throw err
      }
    }
    await writeFile(target, content, 'utf8')
  } finally {
    await rm(temporary, { force: true })
  }
}

const queues = new Map<string, Promise<unknown>>()

function enqueue<T>(path: string, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(path) ?? Promise.resolve()).then(job, job)
  const settled = run.then(() => undefined, () => undefined)
  queues.set(path, settled)
  void settled.then(() => {
    if (queues.get(path) === settled) queues.delete(path)
  })
  return run
}

/**
 * Changes a hand-editable JSON config file. `change` gets the parsed raw content, so everything it does not touch
 * stays in the file. Changes of one file run one after another; `version` must still be the current one.
 */
export async function updateConfigFile(
  path: string,
  version: string,
  change: (data: Record<string, unknown>) => Record<string, unknown>
): Promise<void> {
  await enqueue(path, async () => {
    const file = await loadFile(path)
    if (!file.data) throw new ConfigFileError(file.status === 'invalid' ? 'invalid' : 'unreadable')
    if (file.version !== version) throw new ConfigFileError('conflict')
    if (file.status !== 'ok') throw new ConfigFileError('readOnly')
    const next = change(file.data)
    try {
      await replaceFile(file.target, serialize(next, file.content))
    } catch (err) {
      throw new ConfigFileError('writeFailed', { cause: err })
    }
  })
}
