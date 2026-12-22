export const APP_REPOSITORY_URL = 'https://github.com/borsTiHD/poe2-currency-dash'
export const MAX_CONTACT_LENGTH = 100

/** Printable ASCII without the characters that would end or escape the comment part of the header. */
const CONTACT_PATTERN = /^[\x20-\x7e]+$/
const CONTACT_FORBIDDEN = /[()\\]/

export type ContactStatus = 'set' | 'missing' | 'invalid'

/** Checks an operator contact (mail address, URL or name); only a valid one may be sent. */
export function parseContact(value: unknown): { status: ContactStatus, contact: string | null } {
  const contact = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
  if (!contact) return { status: 'missing', contact: null }
  if (contact.length > MAX_CONTACT_LENGTH || !CONTACT_PATTERN.test(contact) || CONTACT_FORBIDDEN.test(contact)) return { status: 'invalid', contact: null }
  return { status: 'set', contact }
}

/** The one User-Agent of the app and its scripts; `contact` must come from `parseContact`. */
export function buildUserAgent(options: { version?: unknown, contact?: string | null }): string {
  const version = typeof options.version === 'string' && options.version ? options.version : '0.0.0'
  const details = ['self-hosted dashboard', `+${APP_REPOSITORY_URL}`, ...(options.contact ? [`contact: ${options.contact}`] : [])]
  return `poe2-currency-dash/${version} (${details.join('; ')})`
}
