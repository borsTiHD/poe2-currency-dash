import { buildUserAgent, parseContact, type ContactStatus } from '~~/shared/utils/userAgent'
import { serverLog } from '~~/server/utils/serverLog'

/** User-Agent for the data providers and GGG; `contact: false` for services that do not need the operator's contact. */
export function resolveAppUserAgent(options: { contact?: boolean } = {}): string {
  const config = useRuntimeConfig()
  return buildUserAgent({
    version: config.public?.appVersion,
    contact: options.contact === false ? null : parseContact(config.contact).contact
  })
}

/** Whether a usable contact is configured. Never expose or log the value itself. */
export function resolveContactStatus(): ContactStatus {
  return parseContact(useRuntimeConfig().contact).status
}

/** Settings of the former server side price check; the page opens the search on GGG Trade instead. */
export function warnAboutRemovedSettings(): void {
  const removed = Object.keys(process.env).filter(name => name.startsWith('NUXT_TRADE_SEARCH_'))
  if (!removed.length) return
  serverLog.warn(`[config] no longer used and can be removed: ${removed.map(name => name.replace('NUXT_', 'POE2_')).sort().join(', ')}`)
}

export function warnAboutContact(): void {
  const status = resolveContactStatus()
  if (process.env.NUXT_TRADE_USER_AGENT?.trim()) {
    serverLog.warn('[config] POE2_TRADE_USER_AGENT is no longer used, set POE2_CONTACT instead')
  }
  if (status === 'missing') {
    serverLog.warn('[config] POE2_CONTACT is not set: poe.ninja, poe2scout and GGG cannot reach you about problems with your requests (see docs/configuration.md#contact)')
  } else if (status === 'invalid') {
    serverLog.warn('[config] POE2_CONTACT is ignored: use up to 100 plain ASCII characters without parentheses or backslashes')
  }
}
