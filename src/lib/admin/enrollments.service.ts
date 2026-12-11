import type { SupabaseClient } from "@supabase/supabase-js"

import { recordAuditLog } from "@/lib/admin/audit"
import {
  createEnrollmentSchema,
  updateEnrollmentStatusSchema,
} from "@/lib/admin/validation"

/** Service des inscriptions (module B). */

export interface EnrollmentRow {
  id: string
  student_id: string
  program_id: string
  level_id: string
  status: "pending" | "active" | "completed" | "cancelled"
  enrolled_at: string
  student?: { full_name: string | null; member_code: string | null } | null
  program?: { name: string } | null
  level?: { name: string } | null
}

export interface ActionResult {
  success?: string
  error?: string
}

const ENROLLMENT_SELECT =
  "id, student_id, program_id, level_id, status, enrolled_at, " +
  "student:profiles!enrollments_student_id_fkey(full_name, member_code), " +
  "program:programs(name), level:levels(name)"

/** Liste des inscriptions (filtres : apprenant, programme, statut). */
export async function listEnrollments(
  supabase: SupabaseClient,
  filters: { studentId?: string; programId?: string; status?: string } = {},
): Promise<{ rows: EnrollmentRow[]; error?: string }> {
  let query = supabase
    .from("enrollments")
    .select(ENROLLMENT_SELECT)
    .order("enrolled_at", { ascending: false })
    .limit(200)

  if (filters.studentId) query = query.eq("student_id", filters.studentId)
  if (filters.programId) query = query.eq("program_id", filters.programId)
  if (filters.status) query = query.eq("status", filters.status)

  const { data, error } = await query
  if (error) return { rows: [], error: "Impossible de charger les inscriptions." }
  return { rows: (data as unknown as EnrollmentRow[]) ?? [] }
}

/**
 * Historique des inscriptions d'un apprenant (module B).
 * L'historique = les lignes d'inscription + les événements audit liés.
 */
export async function getStudentEnrollmentHistory(
  supabase: SupabaseClient,
  studentId: string,
): Promise<{ rows: EnrollmentRow[]; events: unknown[]; error?: string }> {
  const [enrollments, audit] = await Promise.all([
    supabase
      .from("enrollments")
      .select(ENROLLMENT_SELECT)
      .eq("student_id", studentId)
      .order("enrolled_at", { ascending: false }),
    supabase
      .from("audit_logs")
      .select("action, status, created_at, resource_type, resource_id")
      .eq("resource_type", "enrollment")
      .order("created_at", { ascending: false })
      .limit(100),
  ])

  if (enrollments.error) {
    return { rows: [], events: [], error: "Impossible de charger l'historique." }
  }

  return {
    rows: (enrollments.data as unknown as EnrollmentRow[]) ?? [],
    events: audit.data ?? [],
  }
}

/**
 * Création d'une inscription (module B).
 * Règles :
 *  - l'utilisateur cible doit être un apprenant (role = student) ;
 *  - le niveau doit appartenir au programme (vérifié service + trigger SQL) ;
 *  - une seule inscription par (apprenant, niveau) — contrainte unique.
 */
export async function createEnrollment(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = createEnrollmentSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { studentId, programId, levelId, status } = parsed.data

  const { data: student } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", studentId)
    .maybeSingle()

  if (!student) return { error: "Apprenant introuvable." }
  if (student.role !== "student") {
    return { error: "Seuls les apprenants peuvent être inscrits." }
  }

  const { data: level } = await supabase
    .from("levels")
    .select("program_id")
    .eq("id", levelId)
    .maybeSingle()

  if (!level) return { error: "Niveau introuvable." }
  if (level.program_id !== programId) {
    return { error: "Ce niveau n'appartient pas à ce programme." }
  }

  const { error } = await supabase.from("enrollments").insert({
    student_id: studentId,
    program_id: programId,
    level_id: levelId,
    status,
  })

  if (error) {
    if (error.code === "23505") {
      return { error: "Cet apprenant est déjà inscrit à ce niveau." }
    }
    return { error: "Création impossible. Réessayez plus tard." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "enrollment.created",
    resourceType: "enrollment",
    resourceId: `${studentId}:${levelId}`,
    metadata: { programId, levelId, status },
  })

  return { success: "Inscription créée." }
}

/** Changement de statut d'une inscription (module B). */
export async function updateEnrollmentStatus(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateEnrollmentStatusSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { enrollmentId, status } = parsed.data

  const { data: before } = await supabase
    .from("enrollments")
    .select("status")
    .eq("id", enrollmentId)
    .maybeSingle()

  if (!before) return { error: "Inscription introuvable." }

  const { error } = await supabase
    .from("enrollments")
    .update({ status })
    .eq("id", enrollmentId)

  if (error) return { error: "Mise à jour impossible." }

  await recordAuditLog(supabase, {
    actorId,
    action: "enrollment.status_changed",
    resourceType: "enrollment",
    resourceId: enrollmentId,
    metadata: { from: before.status, to: status },
  })

  return { success: `Statut mis à jour : ${status}.` }
}
