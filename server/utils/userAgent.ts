export function resolveAppUserAgent(): string {
  const version = useRuntimeConfig().public?.appVersion
  return `poe2-currency-dash/${typeof version === 'string' && version ? version : '0.0.0'} (self-hosted dashboard)`
}
