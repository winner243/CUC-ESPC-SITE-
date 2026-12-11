import type { SupabaseClient } from "@supabase/supabase-js"

import { recordAuditLog } from "@/lib/admin/audit"
import {
  createLevelSchema,
  createProgramSchema,
  updateLevelSchema,
  updateProgramSchema,
} from "@/lib/admin/validation"

/** Service programmes & niveaux (module C). */

export interface ActionResult {
  success?: string
  error?: string
}

export interface ProgramRow {
  id: string
  name: string
  description: string | null
  status: "active" | "archived"
  position: number
  levels?: LevelRow[] | null
}

export interface LevelRow {
  id: string
  program_id: string
  name: string
  description: string | null
  position: number
}

/** Liste des programmes avec leurs niveaux triés. */
export async function listPrograms(
  supabase: SupabaseClient,
): Promise<{ rows: ProgramRow[]; error?: string }> {
  const [programs, levels] = await Promise.all([
    supabase
      .from("programs")
      .select("id, name, description, status, position")
      .order("position")
      .order("name"),
    supabase
      .from("levels")
      .select("id, program_id, name, description, position")
      .order("position"),
  ])

  if (programs.error) return { rows: [], error: "Impossible de charger les programmes." }

  const levelsByProgram = new Map<string, LevelRow[]>()
  for (const level of (levels.data as unknown as LevelRow[]) ?? []) {
    const list = levelsByProgram.get(level.program_id) ?? []
    list.push(level)
    levelsByProgram.set(level.program_id, list)
  }

  const rows = ((programs.data as unknown as ProgramRow[]) ?? []).map((p) => ({
    ...p,
    levels: levelsByProgram.get(p.id) ?? [],
  }))

  return { rows }
}

export async function createProgram(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = createProgramSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { error } = await supabase.from("programs").insert({
    name: parsed.data.name,
    description: parsed.data.description || null,
    position: parsed.data.position,
  })

  if (error) {
    if (error.code === "23505") return { error: "Ce programme existe déjà." }
    return { error: "Création impossible." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "program.created",
    resourceType: "program",
    metadata: { name: parsed.data.name },
  })

  return { success: "Programme créé." }
}

export async function updateProgram(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateProgramSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id, ...changes } = parsed.data

  const patch: Record<string, unknown> = {}
  if (changes.name !== undefined) patch.name = changes.name
  if (changes.description !== undefined) patch.description = changes.description || null
  if (changes.position !== undefined) patch.position = changes.position
  if (changes.status !== undefined) patch.status = changes.status
  if (Object.keys(patch).length === 0) return { error: "Aucune modification." }

  const { error } = await supabase.from("programs").update(patch).eq("id", id)
  if (error) return { error: "Mise à jour impossible." }

  await recordAuditLog(supabase, {
    actorId,
    action: "program.updated",
    resourceType: "program",
    resourceId: id,
    metadata: { fields: Object.keys(patch) },
  })

  return { success: "Programme mis à jour." }
}

export async function createLevel(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = createLevelSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { error } = await supabase.from("levels").insert({
    program_id: parsed.data.programId,
    name: parsed.data.name,
    description: parsed.data.description || null,
    position: parsed.data.position,
  })

  if (error) {
    if (error.code === "23505") return { error: "Position déjà prise dans ce programme." }
    return { error: "Création impossible." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "level.created",
    resourceType: "level",
    metadata: { programId: parsed.data.programId, name: parsed.data.name },
  })

  return { success: "Niveau créé." }
}

export async function updateLevel(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateLevelSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id, ...changes } = parsed.data

  const patch: Record<string, unknown> = {}
  if (changes.name !== undefined) patch.name = changes.name
  if (changes.description !== undefined) patch.description = changes.description || null
  if (changes.position !== undefined) patch.position = changes.position
  if (changes.programId !== undefined) patch.program_id = changes.programId
  if (Object.keys(patch).length === 0) return { error: "Aucune modification." }

  const { error } = await supabase.from("levels").update(patch).eq("id", id)
  if (error) {
    if (error.code === "23505") return { error: "Position déjà prise dans ce programme." }
    return { error: "Mise à jour impossible." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "level.updated",
    resourceType: "level",
    resourceId: id,
    metadata: { fields: Object.keys(patch) },
  })

  return { success: "Niveau mis à jour." }
}
