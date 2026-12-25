// https://nuxt.com/docs/api/configuration/nuxt-config
import './scripts/env-alias.mjs'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const packageInfo = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version?: string, repository?: string | { url?: string } }
const repositoryUrl = (typeof packageInfo.repository === 'string' ? packageInfo.repository : packageInfo.repository?.url ?? '')
  .replace(/^git\+/, '')
  .replace(/\.git$/, '')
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
      repositoryUrl
    },
    // Server-only config. Override via env:
    // POE2_EXCHANGE_PROVIDER="poe.ninja" | "poe2scout"
    // POE2_SNAPSHOT_LEAGUES="Conquerors of Wraeclast" (empty = current league)
    // POE2_SNAPSHOT_TYPES="Currency"
    // POE2_SNAPSHOT_INTERVAL_MINUTES=60 (default 60; e.g. 30 for half-hourly)
    // POE2_SNAPSHOT_RETENTION_DAYS=125 (default 125; e.g. 90)
    // POE2_DEMO_ENABLED=false (default true; show/hide the synthetic demo history toggle)
    // POE2_TRADE_ENABLED=true | false
    // POE2_TRADE_SEARCH_ENABLED=true | false
    // POE2_TRADE_ITEM_INTERVAL_MINUTES=120
    // POE2_TRADE_PRICE_SAMPLE_SIZE=20 (1-50 cheapest listings per price estimate; every 10 cost one fetch request)
    // POE2_TRADE_PRICE_METHOD=trimmed | median | min (default trimmed = mean of the middle 50%)
    // POE2_TRADE_MIN_LISTING_AGE_SECONDS=30 (listings indexed more recently are ignored; 0 = off)
    // POE2_TRADE_ITEMS_CONFIG=/data/tracked-items.json (default: tracked-items.json next to the SQLite DB)
    // POE2_CONTACT= (recommended: mail address, URL or name of the operator, sent in the User-Agent to the data providers and GGG)
    // POE2_SERVER_LOG_LEVEL=silent | error | warn | info | debug (default: warn)
    // POE2_TRUST_PROXY=false | true | <hops> (default false; true = 1 reverse proxy; trusted X-Forwarded-For hops for client IPs)
    // POE2_SECURITY_FRAME_ANCESTORS="self" (default self; CSP frame-ancestors: none, *, or space-separated origins)
    // POE2_SERVER_INFO_ENABLED=true | false (default true; /server-info page + /api/server-info)
    // POE2_SERVER_INFO_ACCESS=public | admin (default public; admin = only for signed-in admins)
    // POE2_OIDC_ISSUER / _CLIENT_ID / _CLIENT_SECRET / _REDIRECT_URL / _ADMIN_GROUP / _SESSION_SECRET (all six = login on)
    // POE2_OIDC_USER_GROUP (members may sign in without admin rights, empty = admins only)
    // POE2_OIDC_SCOPES="openid profile groups", POE2_OIDC_GROUPS_CLAIM=groups, POE2_OIDC_SESSION_HOURS=8 (docs/authentication.md)
    // POE2_ADMIN_PASSWORD (login without OIDC for private use, at least 12 characters), POE2_ADMIN_SESSION_HOURS=168
    // POE2_METRICS_ENABLED=true | false (default false; Prometheus text format at /metrics)
    // POE2_METRICS_TOKEN=<secret> (optional; requires Authorization: Bearer <secret>)
    // Limits (defaults below; explanations in .env.example, resolved in server/utils/limits.ts):
    // POE2_UPSTREAM_* (exchange provider requests), POE2_CACHE_* (server response caches),
    // POE2_HISTORY_RATE_LIMIT_PER_MINUTE, POE2_TRADE_REQUEST_* / POE2_TRADE_SEARCH_* (GGG Trade), POE2_TRADE_MAX_TRACKED_ITEMS,
    // POE2_SCHEDULER_RETRY_* (scheduler retry queue), POE2_ALERTS_MAX_RULES / POE2_ALERTS_NOTIFY_TIMEOUT_MS
    // POE2_ALERTS_ENABLED=true | false (default true; price alerts from alerts.json, see docs/alerts.md)
    // POE2_ALERTS_CONFIG= (default: alerts.json next to POE2_DATABASE_PATH)
    // POE2_ALERTS_LINK_BASE_URL= (public dashboard URL for links in alert messages, e.g. https://poe2.example.com)
    // POE2_GGG_EXCHANGE_ENABLED=true | false (default true; hourly pair data from the public GGG Currency Exchange)
    // POE2_GGG_EXCHANGE_PAIRS=reference | traded | all (default reference; which pairs are stored)
    // POE2_GGG_EXCHANGE_BACKFILL=true | false (default true; load the recorded league's history from its start)
    // POE2_GGG_EXCHANGE_FILL_SNAPSHOTS=true | false (default true; calculate missing snapshots from the GGG hours, poe.ninja only)
    contact: '',
    exchangeProvider: 'poe.ninja',
    serverLogLevel: 'warn',
    trustProxy: false,
    security: {
      frameAncestors: ''
    },
    serverInfo: {
      enabled: true,
      access: 'public'
    },
    oidc: {
      issuer: '',
      clientId: '',
      clientSecret: '',
      redirectUrl: '',
      adminGroup: '',
      userGroup: '',
      sessionSecret: '',
      scopes: 'openid profile groups',
      groupsClaim: 'groups',
      sessionHours: 8
    },
    admin: {
      password: '',
      sessionHours: 168
    },
    metrics: {
      enabled: false,
      token: ''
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
      minListingAgeSeconds: 30,
      itemsConfig: '',
      requestSpacingMs: 750,
      requestTimeoutMs: 15000,
      searchCooldownSeconds: 10,
      searchMaxConcurrent: 2,
      searchMaxPerMinute: 5,
      searchCacheMinutes: 10,
      searchEmptyCacheMinutes: 2,
      searchCacheMaxEntries: 500,
      maxTrackedItems: 30
    },
    upstream: {
      minIntervalMs: 5000,
      timeoutMs: 15000,
      maxRetries: 3,
      interactiveRequestLimit: 8,
      interactiveWindowMinutes: 5,
      interactiveMaxWaitSeconds: 30
    },
    cache: {
      exchangeMinutes: 10,
      leaguesMinutes: 360
    },
    history: {
      rateLimitPerMinute: 120
    },
    alerts: {
      enabled: true,
      config: '',
      linkBaseUrl: '',
      maxRules: 100,
      notifyTimeoutMs: 10000
    },
    gggExchange: {
      enabled: true,
      pairs: 'reference',
      backfill: true,
      fillSnapshots: true,
      maxHoursPerRun: 24,
      requestTimeoutMs: 60000,
      availabilityDelayMinutes: 5
    },
    scheduler: {
      retryMaxAttempts: 4,
      retryBaseDelaySeconds: 15,
      retryRateLimitDelaySeconds: 60,
      retryMaxDelaySeconds: 300,
      retryPollSeconds: 15
    },
    snapshot: {
      leagues: '',
      types: 'Currency',
      intervalMinutes: 60,
      retentionDays: 125
    }
  },

  routeRules: {
    '/item-search': { redirect: { to: '/price-check', statusCode: 301 } }
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    // The demo build is a static SPA: no API routes, server plugins or tasks (they would
    // otherwise start schedulers/upstream calls while prerendering).
    ...(demoBuild ? { preset: 'github_pages', ignore: ['api/**', 'routes/**', 'plugins/**', 'tasks/**', 'middleware/**'] } : {}),
    // Enable Nitro tasks. Snapshot cadence is scheduled at runtime in
    // server/plugins/snapshotScheduler.ts via POE2_SNAPSHOT_INTERVAL_MINUTES.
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
