import { afterEach } from 'vitest'

/**
 * Keeps tests away from everything real. Requests to other computers fail, also when the tested code catches the
 * error. A database needs `useTempDatabase`: without it the path below cannot be opened, so no test reaches the
 * database of the developer, and `vitest.config.ts` recognizes the tests that have to run on PostgreSQL, too.
 */
process.env.NUXT_DATABASE_PATH = '/dev/null/use-useTempDatabase/snapshots.sqlite'

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']
const refused: string[] = []
const realFetch = globalThis.fetch

// `pnpm test:alerts` sends real messages on purpose.
if (!process.env.TEST_ALERTS_CONFIG) {
  globalThis.fetch = (input, init) => {
    const { hostname, href } = new URL(input instanceof Request ? input.url : String(input), 'http://localhost')
    if (LOCAL_HOSTS.includes(hostname)) return realFetch(input, init)
    refused.push(href)
    return Promise.reject(new Error(`Tests must not send real requests: ${href}`))
  }
}

afterEach(() => {
  const requests = refused.splice(0)
  if (requests.length) throw new Error(`Tests must not send real requests, mock them: ${requests.join(', ')}`)
})
