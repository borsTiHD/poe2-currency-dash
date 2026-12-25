import type { AuthRole } from '~~/shared/types/poe'

/** From the fewest to the most rights; every role includes the ones before it. */
const AUTH_ROLES: readonly AuthRole[] = ['user', 'admin']

/** Error code of a refused request of someone who is signed in, but not as admin. */
export const ADMIN_REQUIRED_CODE = 'adminRequired'

export function parseAuthRole(value: unknown): AuthRole | null {
  return AUTH_ROLES.find(role => role === value) ?? null
}

export function hasRole(role: AuthRole | null, required: AuthRole): boolean {
  return role !== null && AUTH_ROLES.indexOf(role) >= AUTH_ROLES.indexOf(required)
}
