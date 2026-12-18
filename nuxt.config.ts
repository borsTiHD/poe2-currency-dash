// https://nuxt.com/docs/api/configuration/nuxt-config
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const packageInfo = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version?: string }
// Static demo SPA (e.g. GitHub Pages): no server, /api/* is answered in the browser from app/demo/fixture.
const demoBuild = ['1', 'true'].includes(process.env.NUXT_DEMO_BUILD?.trim().toLowerCase() ?? '')

export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    '@nuxtjs/i18n'
  ],

  plugins: demoBuild ? ['~/demo/demoApi.client.ts'] : [],

  ssr: !demoBuild,

  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css'],

  ui: {
    eslint: {
      rules: {
        'no-unknown-classes': 'error',
        'no-conflicting-classes': 'error',
        'no-palette-colors': 'error'
      }
    }
  },

  runtimeConfig: {
    public: {
      appVersion: packageInfo.version ?? '0.0.0',
      demoBuild,
      repositoryUrl: ''
    },
    // Server-only config. Override via env:
    // NUXT_EXCHANGE_PROVIDER="poe.ninja" | "poe2scout"
    // NUXT_SNAPSHOT_LEAGUES="Conquerors of Wraeclast" (empty = current league)
    // NUXT_SNAPSHOT_TYPES="Currency"
    // NUXT_SNAPSHOT_INTERVAL_MINUTES=60 (default 60; e.g. 30 for half-hourly)
    // NUXT_SNAPSHOT_RETENTION_DAYS=125 (default 125; e.g. 90)
    // NUXT_DEMO_ENABLED=false (default true; show/hide the synthetic demo history toggle)
    // NUXT_TRADE_ENABLED=true | false
    // NUXT_TRADE_SEARCH_ENABLED=true | false
    // NUXT_TRADE_ITEM_INTERVAL_MINUTES=120
    // NUXT_TRADE_PRICE_SAMPLE_SIZE=20 (1-50 cheapest listings per price estimate; every 10 cost one fetch request)
    // NUXT_TRADE_PRICE_METHOD=trimmed | median | min (default trimmed = mean of the middle 50%)
    // NUXT_TRADE_ITEMS_CONFIG=/data/tracked-items.json (default: tracked-items.json next to the SQLite DB)
    // NUXT_SERVER_LOG_LEVEL=silent | error | warn | info | debug (default: warn)
    // NUXT_TRUST_PROXY=false | true | <hops> (default false; true = 1 reverse proxy; trusted X-Forwarded-For hops for client IPs)
    // NUXT_SECURITY_FRAME_ANCESTORS="self" (default self; CSP frame-ancestors: none, *, or space-separated origins)
    // NUXT_SERVER_INFO_ENABLED=true | false (default true; /server-info page + /api/server-info)
    // NUXT_UPSTREAM_INTERACTIVE_REQUEST_LIMIT=8 (user-triggered exchange API requests per host in any 5-minute window; rest reserved for the scheduler; 0 = scheduler only)
    // NUXT_UPSTREAM_INTERACTIVE_MAX_WAIT_SECONDS=30 (max queue time of a user-triggered upstream request before 503)
    exchangeProvider: 'poe.ninja',
    serverLogLevel: 'warn',
    trustProxy: false,
    security: {
      frameAncestors: ''
    },
    serverInfo: {
      enabled: true
    },
    demo: {
      enabled: true
    },
    trade: {
      enabled: true,
      searchEnabled: true,
      itemIntervalMinutes: 120,
      priceSampleSize: 20,
      priceMethod: 'trimmed',
      itemsConfig: '',
      userAgent: `poe2-currency-dash/${packageInfo.version ?? '0.0.0'} (self-hosted dashboard)`
    },
    upstream: {
      interactiveRequestLimit: 8,
      interactiveMaxWaitSeconds: 30
    },
    snapshot: {
      leagues: '',
      types: 'Currency',
      intervalMinutes: 60,
      retentionDays: 125
    }
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    // The demo build is a static SPA: no API routes, server plugins or tasks (they would
    // otherwise start schedulers/upstream calls while prerendering).
    ...(demoBuild ? { preset: 'github_pages', ignore: ['api/**', 'plugins/**', 'tasks/**', 'middleware/**'] } : {}),
    // Enable Nitro tasks. Snapshot cadence is scheduled at runtime in
    // server/plugins/snapshotScheduler.ts via NUXT_SNAPSHOT_INTERVAL_MINUTES.
    // Keep cadence conservative: each run makes (leagues * types) upstream calls.
    experimental: {
      tasks: true
    },
    typescript: {
      tsConfig: {
        // Type-check server-side Vitest files with the server context (`pnpm typecheck`).
        include: ['../tests/**/*.ts'],
        exclude: ['../tests/app/**']
      }
    }
  },

  vite: {
    optimizeDeps: {
      exclude: ['@tanstack/vue-table']
    }
  },

  typescript: {
    tsConfig: {
      // Type-check Vitest files for app code (tests/app) with the app context (`pnpm typecheck`).
      include: ['../tests/app/**/*.ts']
    }
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  fonts: {
    defaults: {
      weights: [400, 500, 600, 700],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext']
    }
  },

  i18n: {
    locales: [
      { code: 'en', language: 'en-GB', name: 'English', file: 'en.json' },
      { code: 'de', language: 'de-DE', name: 'Deutsch', file: 'de.json' }
    ],
    defaultLocale: 'en',
    strategy: 'no_prefix',
    langDir: 'locales',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'poe2-dashboard:locale',
      alwaysRedirect: false,
      fallbackLocale: 'en',
      redirectOn: 'root'
    }
  }
})
