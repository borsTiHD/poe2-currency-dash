/** Of someone who is signed in; visitors have none. */
export type AuthRole = 'user' | 'admin'

/** How to sign in to this server; there is only one way at a time. */
export type LoginMethod = 'oidc' | 'password'

/** `method` is null while no login is configured; `role` and `name` only for someone who is signed in. */
export interface AuthSessionResponse {
  method: LoginMethod | null
  role: AuthRole | null
  name: string | null
}

/** Body of a refused password login. */
export interface PasswordErrorData {
  code: 'wrong' | 'tooMany' | 'insecure'
}

/** Why a login ended on the login page without a session. */
export type LoginFailureReason = 'expired' | 'denied' | 'unavailable' | 'failed' | 'noGroups' | 'noAccess' | 'forbidden'
