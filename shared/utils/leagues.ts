export function isHardcoreLeague(name: string): boolean {
  return /^hc\b|^hardcore\b/i.test(name)
}
