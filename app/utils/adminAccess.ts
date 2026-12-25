import type { AdminErrorCode, AdminErrorData, AuthSessionResponse, AppConfigResponse, LoginFailureReason, PasswordErrorData, TrackedItemErrors } from '~~/shared/types/poe'
import { ADMIN_REQUIRED_CODE, hasRole } from '~~/shared/utils/authRole'

/** Tabs of `/admin`; the first one has no `?tab=` in the address. */
export const ADMIN_TABS = ['items', 'alerts'] as const
export type AdminTab = (typeof ADMIN_TABS)[number]

export function parseAdminTab(value: unknown): AdminTab {
  return ADMIN_TABS.find(tab => tab === value) ?? ADMIN_TABS[0]
}

const FAILURE_REASONS: readonly LoginFailureReason[] = ['expired', 'denied', 'unavailable', 'failed', 'noGroups', 'noAccess', 'forbidden']

export function parseLoginFailure(value: unknown): LoginFailureReason | null {
  return FAILURE_REASONS.find(reason => reason === value) ?? null
}

/** Whether links to the server info make sense for this visitor; the API checks the access itself. */
export function canOpenServerInfo(
  config: Pick<AppConfigResponse, 'serverInfoEnabled' | 'serverInfoAccess'>,
  session: Pick<AuthSessionResponse, 'role'>
): boolean {
  return config.serverInfoEnabled && (config.serverInfoAccess !== 'admin' || hasRole(session.role, 'admin'))
}

/** Way from a page for admins to the login; someone who is signed in without admin rights gets the reason. */
export function adminLoginRoute(session: Pick<AuthSessionResponse, 'role'>, returnTo: string) {
  return { path: '/login', query: { returnTo, ...(session.role ? { reason: 'forbidden' } : {}) } }
}

/** Signed-in visitors skip the login page; users without admin rights still see a reason on it, which also prevents a redirect loop. */
export function skipsLoginPage(session: Pick<AuthSessionResponse, 'role'>, reason: unknown): boolean {
  return session.role !== null && (hasRole(session.role, 'admin') || parseLoginFailure(reason) === null)
}

/** The session ended, was never there or lost its admin rights while a protected page is open. */
export function isLoginRequiredError(error: unknown): boolean {
  const { statusCode, data } = (error ?? {}) as { statusCode?: unknown, data?: { data?: { code?: unknown } } }
  return statusCode === 401 || (statusCode === 403 && data?.data?.code === ADMIN_REQUIRED_CODE)
}

const PASSWORD_ERROR_CODES: ReadonlyArray<PasswordErrorData['code']> = ['wrong', 'tooMany', 'insecure']

/** `origin` = the server sees another address than the browser, `failed` = anything without a known reason. */
export type PasswordFailure = PasswordErrorData['code'] | 'origin' | 'failed'

export function readPasswordFailure(error: unknown): PasswordFailure {
  const { statusCode, data } = (error ?? {}) as { statusCode?: unknown, data?: { data?: Partial<PasswordErrorData> } }
  return PASSWORD_ERROR_CODES.find(code => code === data?.data?.code) ?? (statusCode === 403 ? 'origin' : 'failed')
}

const ADMIN_ERROR_CODES: readonly AdminErrorCode[] = ['conflict', 'readOnly', 'invalid', 'unreadable', 'writeFailed', 'validation']

/** `login` = the session ended, `gone` = the entry no longer exists, `failed` = anything without a known reason. */
export type AdminFailure = AdminErrorCode | 'login' | 'gone' | 'failed'

/** Reason of a refused change from the error of `$fetch` (the response body carries `AdminErrorData` as `data`). */
export function readAdminError<Errors extends object = TrackedItemErrors>(error: unknown): { failure: AdminFailure, errors: Errors } {
  const none = {} as Errors
  if (isLoginRequiredError(error)) return { failure: 'login', errors: none }
  const details = (error as { data?: { data?: Partial<AdminErrorData> } } | null | undefined)?.data?.data
  const code = ADMIN_ERROR_CODES.find(entry => entry === details?.code)
  if (code) return { failure: code, errors: (details?.errors as Errors | undefined) ?? none }
  return { failure: (error as { statusCode?: unknown } | null | undefined)?.statusCode === 404 ? 'gone' : 'failed', errors: none }
}
