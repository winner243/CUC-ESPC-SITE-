import type { SupabaseClient } from "@supabase/supabase-js"

import { createSupabaseAdminClient } from "@/lib/supabase/admin"

/**
 * Écriture best-effort d'un événement d'audit (append-only).
 * Mission 8 : l'écriture passe par le client `service_role` (serveur
 * uniquement) — la policy d'insertion client a été retirée (migration 0011)
 * afin qu'un utilisateur authentifié ne puisse pas forger de faux journaux.
 * `actorId` provient TOUJOURS d'une session serveur vérifiée.
 * Une erreur d'écriture d'audit ne fait pas échouer l'action métier :
 * elle est journalisée en log serveur (aucun secret, aucun PII).
 */

export interface AuditInput {
  actorId: string
  /** Format : domaine.action (contrainte SQL check). */
  action: string
  resourceType?: string
  resourceId?: string
  status?: "success" | "failed"
  metadata?: Record<string, unknown>
}

/** Actions autorisées (liste blanche — alignée sur la contrainte SQL). */
export const AUDIT_ACTIONS = [
  "user.teacher_created",
  "user.role_changed",
  "user.activated",
  "user.deactivated",
  "enrollment.created",
  "enrollment.status_changed",
  "program.created",
  "program.updated",
  "level.created",
  "level.updated",
  "course.created",
  "course.updated",
  "course.assigned",
  "lesson.created",
  "lesson.updated",
  "lesson.deleted",
  "exercise.created",
  "exercise.updated",
  "exercise.deleted",
  "submission.corrected",
  "media.uploaded",
  "media.deleted",
  "landing.updated",
  "settings.updated",
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

export function isValidAuditAction(action: string): action is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(action)
}

export async function recordAuditLog(
  supabase: SupabaseClient,
  input: AuditInput,
): Promise<void> {
  if (!input.actorId) return

  if (!isValidAuditAction(input.action)) {
    // Fail fast en dev : une action non listée ne doit jamais atteindre la DB.
    console.error(`Action d'audit inconnue refusée : ${input.action}`)
    return
  }

  try {
    // Mission 8 : écriture serveur (service_role) uniquement. En l'absence de
    // configuration, on retombe sur le client fourni (dev/tests) sans échouer.
    const adminClient = await createSupabaseAdminClient()
    const client = adminClient ?? supabase
    const { error } = await client.from("audit_logs").insert({
      actor_id: input.actorId,
      action: input.action,
      resource_type: input.resourceType ?? null,
      resource_id: input.resourceId ?? null,
      status: input.status ?? "success",
      metadata: input.metadata ?? {},
    })
    if (error) {
      console.error("Écriture d'audit échouée :", error.message)
    }
  } catch (error) {
    console.error(
      "Écriture d'audit exception :",
      error instanceof Error ? error.message : "inconnue",
    )
  }
}
