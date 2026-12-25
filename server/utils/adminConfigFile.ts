import { adminError } from '~~/server/utils/adminRequest'
import { ConfigFileError, updateConfigFile } from '~~/server/utils/configFileStore'
import { serverLog } from '~~/server/utils/serverLog'

/** `updateConfigFile` with the version of a request and the error responses of the admin area. */
export async function changeAdminConfigFile(
  path: string,
  version: unknown,
  change: (data: Record<string, unknown>) => Record<string, unknown>
): Promise<void> {
  if (typeof version !== 'string' || !version) throw createError({ statusCode: 400, statusMessage: 'Missing version' })
  try {
    await updateConfigFile(path, version, change)
  } catch (err) {
    if (!(err instanceof ConfigFileError)) throw err
    if (err.code === 'writeFailed') serverLog.error(`[admin] ${path} could not be written`, err.cause)
    throw adminError(err.code === 'writeFailed' ? 500 : 409, 'Config file not changed', { code: err.code })
  }
}

export function hasEntryId(entry: unknown, id: string): boolean {
  const value = (entry as { id?: unknown } | null)?.id
  return typeof value === 'string' && value.trim() === id
}
