import type { AdminSessionResponse, AppConfigResponse, LoginFailureReason } from '~~/shared/types/poe'

const FAILURE_REASONS: readonly LoginFailureReason[] = ['expired', 'denied', 'unavailable', 'failed', 'noGroups', 'forbidden']

export function parseLoginFailure(value: unknown): LoginFailureReason | null {
  return FAILURE_REASONS.find(reason => reason === value) ?? null
}

/** Whether links to the server info make sense for this visitor; the API checks the access itself. */
export function canOpenServerInfo(
  config: Pick<AppConfigResponse, 'serverInfoEnabled' | 'serverInfoAccess'>,
  session: Pick<AdminSessionResponse, 'admin'>
): boolean {
  return config.serverInfoEnabled && (config.serverInfoAccess !== 'admin' || session.admin)
}

/** The session ended (or was never there) while a protected page is open. */
export function isLoginRequiredError(error: unknown): boolean {
  return (error as { statusCode?: unknown } | null | undefined)?.statusCode === 401
}
