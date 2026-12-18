import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

type Globals = Record<string, unknown>

export interface TestError extends Error {
  statusCode?: number
  statusMessage?: string
  data?: unknown
}

export function createTestError(input: Record<string, unknown>): TestError {
  return Object.assign(new Error(String(input.statusMessage ?? 'error')), input) as TestError
}

/**
 * Installs the Nitro/H3 auto-imports used by server code as plain globals so
 * handlers, tasks and utils can be imported and called directly in Vitest.
 */
export function installNitroGlobals(runtime: Record<string, unknown>, query: () => Record<string, unknown> = () => ({})) {
  const globals = globalThis as unknown as Globals
  globals.useRuntimeConfig = () => runtime
  globals.createError = createTestError
  globals.defineEventHandler = (handler: unknown) => handler
  globals.defineCachedEventHandler = (handler: unknown) => handler
  globals.defineCachedFunction = (fn: unknown) => fn
  globals.defineTask = (definition: unknown) => definition
  globals.getQuery = () => query()
  globals.useStorage = () => testStorage
  installRequestGlobals()
}

const testStorageItems = new Map<string, unknown>()

/** In-memory stand-in for Nitro's `useStorage()` (installed by `installNitroGlobals`). */
export const testStorage = {
  items: testStorageItems,
  async getItem(key: string) {
    return testStorageItems.get(key) ?? null
  },
  async setItem(key: string, value: unknown) {
    testStorageItems.set(key, value)
  },
  async removeItem(key: string) {
    testStorageItems.delete(key)
  }
}

interface TestRequestEvent {
  ip?: string
  requestHeaders?: Record<string, string>
  headers?: Record<string, unknown>
}

/** Minimal H3 request helpers for handlers called with plain objects as events. */
export function installRequestGlobals() {
  const globals = globalThis as unknown as Globals
  globals.getRequestIP = (event?: TestRequestEvent) => event?.ip ?? '127.0.0.1'
  globals.getRequestHeader = (event: TestRequestEvent | undefined, name: string) => event?.requestHeaders?.[name.toLowerCase()]
  globals.setResponseHeader = (event: TestRequestEvent | undefined, name: string, value: unknown) => {
    if (!event) return
    event.headers ??= {}
    event.headers[name] = value
  }
}

export function useTempDatabase(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), `poe2-${prefix}-`))
  const original = process.env.NUXT_DATABASE_PATH
  process.env.NUXT_DATABASE_PATH = join(dir, 'snapshots.sqlite')
  return {
    dir,
    cleanup() {
      if (original === undefined) Reflect.deleteProperty(process.env, 'NUXT_DATABASE_PATH')
      else process.env.NUXT_DATABASE_PATH = original
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

export function jsonResponse(body: unknown, init: { status?: number, headers?: Record<string, string> } = {}): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) }
  })
}

/** Advances fake timers until the promise settles (for code that sleeps between requests). */
export async function settleWithTimers<T>(promise: Promise<T>, vi: { advanceTimersByTimeAsync: (ms: number) => Promise<unknown> }, stepMs = 250, maxSteps = 2000): Promise<T> {
  let settled = false
  const tracked = promise.finally(() => {
    settled = true
  })
  tracked.catch(() => {})
  for (let i = 0; i < maxSteps && !settled; i++) {
    await vi.advanceTimersByTimeAsync(stepMs)
  }
  return tracked
}
