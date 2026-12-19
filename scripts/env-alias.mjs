export const ENV_ALIAS_PREFIX = 'POE2_'
export const ENV_TARGET_PREFIX = 'NUXT_'

export function applyEnvAliases(env = process.env) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || !key.startsWith(ENV_ALIAS_PREFIX) || key.length === ENV_ALIAS_PREFIX.length) continue
    env[ENV_TARGET_PREFIX + key.slice(ENV_ALIAS_PREFIX.length)] = value
  }
  return env
}

applyEnvAliases()
