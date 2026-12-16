// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui'
  ],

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
    // Server-only config. Override via env:
    // NUXT_EXCHANGE_PROVIDER="poe.ninja" | "poe2scout"
    // NUXT_SNAPSHOT_LEAGUES="Conquerors of Wraeclast" (empty = current league)
    // NUXT_SNAPSHOT_TYPES="Currency"
    exchangeProvider: 'poe.ninja',
    snapshot: {
      leagues: '',
      types: 'Currency'
    }
  },

  routeRules: {
    '/': { ssr: true }
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    // Enable Nitro tasks + a 30-min snapshot schedule.
    // Keep cadence conservative: each run makes (leagues * types) upstream calls.
    experimental: {
      tasks: true
    },
    scheduledTasks: {
      // every 30 minutes; mind the 12 req / 5 min rate limit.
      '*/30 * * * *': ['snapshot:exchange']
    }
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  }
})
