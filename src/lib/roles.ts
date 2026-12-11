/**
 * Types des rôles du club (décision J-2 : colonne `role` avec CHECK simple,
 * pas de catalogue de permissions).
 */
export const ROLES = ["student", "teacher", "super_admin"] as const
export type Role = (typeof ROLES)[number]

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value)
}

/** Redirection post-authentification selon le rôle. */
export function homePathForRole(role: Role | null): string {
  switch (role) {
    case "super_admin":
      return "/admin"
    case "teacher":
      return "/teach"
    case "student":
      return "/learn"
    default:
      return "/dashboard"
  }
}
