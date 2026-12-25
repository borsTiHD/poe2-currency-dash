export const MAX_CONFIG_ID_LENGTH = 80

const ID_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/

/** Format of ids given out in the admin area; ids written by hand may look different. */
export function isConfigEntryId(value: string): boolean {
  return ID_PATTERN.test(value)
}

export function slug(value: string): string {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}|['’]/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** `base-suffix` within the length limit, with a number when it is already taken; empty without a base. */
export function suggestConfigEntryId(base: string, suffix: string, taken: readonly string[]): string {
  const name = slug(base)
  if (!name) return ''
  // Leaves room for the suffix and a number.
  const start = name.slice(0, MAX_CONFIG_ID_LENGTH - suffix.length - 5).replace(/-+$/, '')
  const id = `${start}-${suffix}`
  if (!taken.includes(id)) return id
  let number = 2
  while (taken.includes(`${id}-${number}`)) number++
  return `${id}-${number}`
}
