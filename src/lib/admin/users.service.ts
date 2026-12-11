import type { SupabaseClient } from "@supabase/supabase-js"

import { recordAuditLog } from "@/lib/admin/audit"
import type { Role } from "@/lib/roles"
import {
  createTeacherSchema,
  searchUsersSchema,
  setRoleSchema,
  setUserActiveSchema,
} from "@/lib/admin/validation"

/**
 * Service de gestion des utilisateurs (module A).
 * Toutes les opérations sont exécutées avec le client serveur de
 * l'utilisateur connecté (RLS appliquée) OU le client service_role
 * (création de comptes uniquement, jamais exposé au client).
 */

export interface AdminUser {
  id: string
  fullName: string | null
  email: string | null
  role: Role
  memberCode: string | null
  isActive: boolean
  createdAt: string
}

export interface UserFilters {
  search?: string
  role?: Role
  status?: "active" | "inactive"
}

export interface UserListResult {
  users: AdminUser[]
  error?: string
}

const USER_SELECT = "id, full_name, role, member_code, is_active, created_at, auth_user:users(email)"

interface ProfileRow {
  id: string
  full_name: string | null
  role: Role
  member_code: string | null
  is_active: boolean
  created_at: string
  auth_user: { email: string } | { email: string }[] | null
}

function mapUser(row: ProfileRow): AdminUser {
  const auth = Array.isArray(row.auth_user) ? row.auth_user[0] : row.auth_user
  return {
    id: row.id,
    fullName: row.full_name,
    email: auth?.email ?? null,
    role: row.role,
    memberCode: row.member_code,
    isActive: row.is_active,
    createdAt: row.created_at,
  }
}

/** Liste filtrée des utilisateurs (recherche par nom/email, rôle, statut). */
export async function listUsers(
  supabase: SupabaseClient,
  rawFilters: unknown,
): Promise<UserListResult> {
  const parsed = searchUsersSchema.safeParse(rawFilters ?? {})
  if (!parsed.success) {
    return { users: [], error: "Filtres invalides." }
  }
  const { search, role, status } = parsed.data

  let query = supabase
    .from("profiles")
    .select(USER_SELECT)
    .order("created_at", { ascending: false })
    .limit(200)

  if (role) {
    query = query.eq("role", role)
  }
  if (status) {
    query = query.eq("is_active", status === "active")
  }
  if (search) {
    // Recherche par nom ou email (email via relation auth.users).
    query = query.or(`full_name.ilike.%${search}%,member_code.ilike.%${search}%`)
  }

  const { data, error } = await query
  if (error) {
    return { users: [], error: "Impossible de charger les utilisateurs." }
  }

  return { users: (data as unknown as ProfileRow[]).map(mapUser) }
}

/** Détail d'un profil (consultation module A). */
export async function getUserDetail(
  supabase: SupabaseClient,
  userId: string,
): Promise<AdminUser | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select(USER_SELECT)
    .eq("id", userId)
    .maybeSingle()

  if (error || !data) return null
  return mapUser(data as unknown as ProfileRow)
}

export interface ActionResult {
  success?: string
  error?: string
}

/**
 * Activation / désactivation d'un compte (module A).
 * Règles métier :
 *  - impossible de se désactiver soi-même ;
 *  - impossible de désactiver le dernier super_admin actif ;
 *  - l'action est journalisée (audit_logs).
 */
export async function setUserActive(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
  adminClient: SupabaseClient | null = null,
): Promise<ActionResult> {
  const parsed = setUserActiveSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { userId, active } = parsed.data

  if (userId === actorId && !active) {
    return { error: "Vous ne pouvez pas désactiver votre propre compte." }
  }

  // Règle : toujours au moins un super_admin actif.
  if (!active) {
    const { data: target } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle()

    if (target?.role === "super_admin") {
      const { count } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "super_admin")
        .eq("is_active", true)

      if ((count ?? 0) <= 1) {
        return { error: "Impossible de désactiver le dernier super_admin actif." }
      }
    }
  }

  // E-24 (Mission 8) : la désactivation doit aussi s'appliquer côté GoTrue,
  // sinon le compte désactivé conserve la possibilité de s'authentifier (le
  // token reste accepté par PostgREST jusqu'à expiration — risque résiduel
  // documenté). Le bannissement est appliqué AVANT la mise à jour du profil ;
  // en cas d'échec, aucune modification métier n'est faite (pas de faux succès).
  if (adminClient) {
    const { error: authError } = await adminClient.auth.admin.updateUserById(userId, {
      ban_duration: active ? "none" : "876000h",
    })
    if (authError) {
      await recordAuditLog(supabase, {
        actorId,
        action: active ? "user.activated" : "user.deactivated",
        resourceType: "profile",
        resourceId: userId,
        status: "failed",
        metadata: { reason: "auth_ban_failed" },
      })
      return { error: "Mise à jour du compte d'authentification impossible. Réessayez." }
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({ is_active: active })
    .eq("id", userId)

  if (error) {
    // Compensation : si le bannissement a réussi mais le profil a échoué, on
    // remet l'état d'authentification cohérent (best-effort, journalisé).
    if (adminClient && !active) {
      await adminClient.auth.admin.updateUserById(userId, { ban_duration: "none" })
    }
    await recordAuditLog(supabase, {
      actorId,
      action: active ? "user.activated" : "user.deactivated",
      resourceType: "profile",
      resourceId: userId,
      status: "failed",
    })
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: active ? "user.activated" : "user.deactivated",
    resourceType: "profile",
    resourceId: userId,
  })

  return { success: active ? "Compte activé." : "Compte désactivé." }
}

/**
 * Changement de rôle (module A — gestion des administrateurs autorisés).
 * Règles :
 *  - dégradation interdite de soi-même (anti-lockout) ;
 *  - toujours au moins un super_admin actif ;
 *  - audit systématique.
 */
export async function setUserRole(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = setRoleSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { userId, role } = parsed.data

  const { data: target } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", userId)
    .maybeSingle()

  if (!target) {
    return { error: "Utilisateur introuvable." }
  }

  if (target.role === "super_admin" && role !== "super_admin") {
    if (userId === actorId) {
      return { error: "Vous ne pouvez pas retirer votre propre rôle super_admin." }
    }
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "super_admin")
      .eq("is_active", true)
    if ((count ?? 0) <= 1) {
      return { error: "Impossible de dégrader le dernier super_admin actif." }
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({ role })
    .eq("id", userId)

  if (error) {
    return { error: "Changement de rôle impossible." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "user.role_changed",
    resourceType: "profile",
    resourceId: userId,
    metadata: { from: target.role, to: role },
  })

  return { success: `Rôle mis à jour : ${role}.` }
}

/**
 * Création d'un compte professeur (module A) — via service_role.
 * Le trigger `handle_new_user` génère le code ECT- (J-3) et impose le rôle
 * teacher (aucune élévation possible). La clé service_role reste serveur.
 */
export async function createTeacherAccount(
  adminClient: SupabaseClient,
  serverClient: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult & { userId?: string }> {
  const parsed = createTeacherSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  // L'unicité d'email est garantie par auth.users (contrainte native).
  // D4 (Mission 8) : le rôle professeur est porté par `app_metadata`, une
  // métadonnée serveur que le client ne peut pas modifier (contrairement à
  // `user_metadata`). Le trigger handle_new_user ne lit QUE app_metadata.
  const { data, error } = await adminClient.auth.admin.createUser({
    email: parsed.data.email,
    password: crypto.randomUUID(),
    email_confirm: true,
    user_metadata: { full_name: parsed.data.fullName },
    app_metadata: { role: "teacher" },
  })

  if (error || !data.user) {
    const message =
      error?.code === "email_exists"
        ? "Un compte existe déjà avec cette adresse e-mail."
        : "Création impossible. Réessayez plus tard."
    await recordAuditLog(serverClient, {
      actorId,
      action: "user.teacher_created",
      resourceType: "profile",
      resourceId: parsed.data.email,
      status: "failed",
    })
    return { error: message }
  }

  await recordAuditLog(serverClient, {
    actorId,
    action: "user.teacher_created",
    resourceType: "profile",
    resourceId: data.user.id,
  })

  return { success: "Compte professeur créé.", userId: data.user.id }
}
