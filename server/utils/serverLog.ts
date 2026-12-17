export type ServerLogLevel = 'silent' | 'error' | 'warn' | 'info' | 'debug'

const LEVEL_WEIGHT: Record<ServerLogLevel, number> = {
  silent: -1,
  error: 0,
  warn: 1,
  info: 2,
  debug: 3
}

const ALIASES: Record<string, ServerLogLevel> = {
  silent: 'silent',
  off: 'silent',
  none: 'silent',
  error: 'error',
  warn: 'warn',
  warning: 'warn',
  info: 'info',
  debug: 'debug',
  verbose: 'debug'
}

function normalizeLevel(value: unknown): ServerLogLevel | null {
  if (typeof value !== 'string') return null
  return ALIASES[value.trim().toLowerCase()] ?? null
}

export function resolveServerLogLevel(): ServerLogLevel {
  const envValue = normalizeLevel(process.env.NUXT_SERVER_LOG_LEVEL)
  if (envValue) return envValue
  try {
    const runtimeValue = normalizeLevel(useRuntimeConfig().serverLogLevel)
    if (runtimeValue) return runtimeValue
  } catch {
    // runtime config unavailable outside Nuxt
  }
  return 'warn'
}

export function isServerLogEnabled(level: Exclude<ServerLogLevel, 'silent'>): boolean {
  return LEVEL_WEIGHT[resolveServerLogLevel()] >= LEVEL_WEIGHT[level]
}

function emit(level: Exclude<ServerLogLevel, 'silent'>, args: unknown[]): void {
  if (!isServerLogEnabled(level)) return
  if (level === 'debug') console.debug(...args)
  else if (level === 'info') console.info(...args)
  else if (level === 'warn') console.warn(...args)
  else console.error(...args)
}

export const serverLog = {
  debug: (...args: unknown[]) => emit('debug', args),
  info: (...args: unknown[]) => emit('info', args),
  warn: (...args: unknown[]) => emit('warn', args),
  error: (...args: unknown[]) => emit('error', args)
}
