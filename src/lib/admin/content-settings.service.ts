import type { SupabaseClient } from "@supabase/supabase-js"

import { recordAuditLog } from "@/lib/admin/audit"
import { updateLandingSchema, updateSettingSchema } from "@/lib/admin/validation"

/**
 * Services landing (module G) & paramètres (module H).
 * Lecture landing : publique (RLS anon+authenticated).
 * Écriture : super_admin uniquement (RLS), validation Zod, audit.
 */

export interface ActionResult {
  success?: string
  error?: string
}

export interface LandingEntry {
  key: string
  value: unknown
  updated_at: string
}

/** Lecture du contenu landing (page publique + admin). */
export async function getLandingContent(
  supabase: SupabaseClient,
): Promise<{ entries: Record<string, string>; error?: string }> {
  const { data, error } = await supabase
    .from("landing_content")
    .select("key, value")

  if (error) return { entries: {}, error: "Contenu indisponible." }

  const entries: Record<string, string> = {}
  for (const row of (data as { key: string; value: unknown }[]) ?? []) {
    entries[row.key] = typeof row.value === "string" ? row.value : JSON.stringify(row.value)
    // Les valeurs sont stockées en JSON stringifié ("texte") → unquote.
    if (entries[row.key].startsWith('"') && entries[row.key].endsWith('"')) {
      try {
        entries[row.key] = JSON.parse(entries[row.key]) as string
      } catch {
        // Valeur non JSON : conservée telle quelle.
      }
    }
  }

  return { entries }
}

/** Mise à jour d'une entrée de contenu landing (clé en liste blanche). */
export async function updateLandingEntry(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateLandingSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { error } = await supabase
    .from("landing_content")
    .upsert(
      { key: parsed.data.key, value: JSON.stringify(parsed.data.value) },
      { onConflict: "key" },
    )

  if (error) return { error: "Mise à jour impossible." }

  await recordAuditLog(supabase, {
    actorId,
    action: "landing.updated",
    resourceType: "landing_content",
    resourceId: parsed.data.key,
  })

  return { success: "Contenu mis à jour." }
}

// --- Paramètres (module H) -------------------------------------------------

export interface SettingEntry {
  key: string
  value: unknown
  updated_at: string
}

export async function listSettings(
  supabase: SupabaseClient,
): Promise<{ rows: SettingEntry[]; error?: string }> {
  const { data, error } = await supabase
    .from("settings")
    .select("key, value, updated_at")
    .order("key")

  if (error) return { rows: [], error: "Impossible de charger les paramètres." }
  return { rows: (data as unknown as SettingEntry[]) ?? [] }
}

/** Mise à jour d'un paramètre (valeur JSON validée, audit). */
export async function upsertSetting(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateSettingSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  let value: unknown
  try {
    value = JSON.parse(parsed.data.value)
  } catch {
    return { error: "Valeur JSON invalide." }
  }

  const { error } = await supabase
    .from("settings")
    .upsert({ key: parsed.data.key, value }, { onConflict: "key" })

  if (error) return { error: "Mise à jour impossible." }

  await recordAuditLog(supabase, {
    actorId,
    action: "settings.updated",
    resourceType: "settings",
    resourceId: parsed.data.key,
  })

  return { success: "Paramètre enregistré." }
}
