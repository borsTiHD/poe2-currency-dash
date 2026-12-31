/** Date and time in the short form of the locale. Only for times that are not part of the server render, see `useLocalDateTime`. */
export function formatShortDateTime(ts: number, locale: string): string {
  return new Date(ts).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })
}
