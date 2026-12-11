import { redirect } from "next/navigation"

import { getCurrentUser } from "@/lib/auth/session"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { homePathForRole, type Role } from "@/lib/roles"

/**
 * Autorisation serveur DENY-BY-DEFAULT (décision J-2) :
 * - non connecté → redirection /login (401 équivalent) ;
 * - compte désactivé (is_active = false) → /login?reason=deactivated ;
 * - connecté sans rôle attendu → redirection /forbidden (403 équivalent) ;
 * - le rôle est lu en base (table profiles), jamais depuis le client.
 */

export interface ProfileAccess {
  role: Role | null
  isActive: boolean
}

/** Rôle + activation du compte, lus en base (une seule requête). */
export async function getProfileAccess(userId: string): Promise<ProfileAccess | null> {
  const supabase = await createSupabaseServerClient()
  if (!supabase) return null

  const { data, error } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", userId)
    .maybeSingle()

  if (error || !data) return null
  return {
    role: (data.role as Role | null) ?? null,
    isActive: data.is_active === true,
  }
}

/** Rôle de l'utilisateur courant (null si non connecté, profil absent ou désactivé). */
export async function getProfileRole(userId: string): Promise<Role | null> {
  const access = await getProfileAccess(userId)
  if (!access || !access.isActive) return null
  return access.role
}

/** Rôle de l'utilisateur courant (null si non connecté). */
export async function getCurrentRole(): Promise<Role | null> {
  const user = await getCurrentUser()
  if (!user) return null
  return getProfileRole(user.id)
}

/**
 * Exige un rôle précis. Lance `redirect` (jamais de faux succès) :
 * - non connecté → /login ;
 * - compte désactivé → /login?reason=deactivated ;
 * - rôle différent → /forbidden.
 */
export async function requireRole(expected: Role): Promise<{ userId: string; role: Role }> {
  const user = await getCurrentUser()
  if (!user) {
    redirect("/login?reason=unauthenticated")
  }

  const access = await getProfileAccess(user.id)
  if (!access || !access.isActive) {
    redirect("/login?reason=deactivated")
  }
  if (access.role !== expected) {
    redirect("/forbidden")
  }

  return { userId: user.id, role: access.role }
}

/**
 * Exige l'un des rôles listés (utile pour les pages partagées).
 */
export async function requireAnyRole(expected: Role[]): Promise<{ userId: string; role: Role }> {
  const user = await getCurrentUser()
  if (!user) {
    redirect("/login?reason=unauthenticated")
  }

  const access = await getProfileAccess(user.id)
  if (!access || !access.isActive) {
    redirect("/login?reason=deactivated")
  }
  if (!access.role || !expected.includes(access.role)) {
    redirect("/forbidden")
  }

  return { userId: user.id, role: access.role }
}

/** Chemin d'accueil du rôle courant (utilisé après login). */
export async function redirectHomeForRole(): Promise<never> {
  const role = await getCurrentRole()
  redirect(homePathForRole(role))
}
