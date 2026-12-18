import { createDemoSeed } from '~~/shared/utils/demoHistory'
import { DemoApiError, handleDemoApiRequest } from '~/demo/demoApi'

const TRADE_SEARCH_DELAY_MS = 700

/**
 * Demo build only (NUXT_DEMO_BUILD=true, static SPA without a server; registered in
 * nuxt.config.ts): answers same-origin /api/* requests in the browser from the
 * bundled fixture + client-side demo data.
 */
export default defineNuxtPlugin({
  name: 'demo-api',
  enforce: 'pre',
  setup() {
    const seed = useState<number>('poe2-dashboard:demo-seed', () => createDemoSeed() || 1)
    const appVersion = String(useRuntimeConfig().public.appVersion ?? '')
    const nativeFetch = globalThis.fetch.bind(globalThis)

    const demoFetch: typeof fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href)
      const match = url.origin === window.location.origin ? /\/api\/(.+)$/.exec(url.pathname) : null
      if (!match) return nativeFetch(input, init)
      try {
        if (match[1] === 'trade/search') await new Promise(resolve => setTimeout(resolve, TRADE_SEARCH_DELAY_MS))
        const body = await handleDemoApiRequest(match[1]!, url.searchParams, { seed: seed.value, appVersion })
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
      } catch (err) {
        const statusCode = err instanceof DemoApiError ? err.statusCode : 500
        const message = err instanceof Error ? err.message : 'Demo API error'
        return new Response(JSON.stringify({ statusCode, statusMessage: message, message }), {
          status: statusCode,
          statusText: message,
          headers: { 'content-type': 'application/json' }
        })
      }
    }

    // Patch the global fetch (not $fetch): app code imports a module-scoped $fetch
    // instance, but every ofetch instance calls globalThis.fetch lazily.
    globalThis.fetch = demoFetch
  }
})
