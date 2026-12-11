import type { SupabaseClient } from "@supabase/supabase-js"

import { recordAuditLog } from "@/lib/admin/audit"
import {
  correctSubmissionSchema,
  createCourseSchema,
  createExerciseSchema,
  createLessonSchema,
  updateCourseSchema,
  updateExerciseSchema,
  updateLessonSchema,
} from "@/lib/admin/validation"

/**
 * Service pédagogique (modules D & E).
 * Protection des corrigés (R2) : `answer_key` est lu/écrit UNIQUEMENT via la
 * table cloisonnée `exercise_answer_keys`, et jamais dans les sélecteurs
 * destinés aux apprenants. Les fonctions d'administration exigent le rôle
 * super_admin ou teacher vérifié en base (deny-by-default).
 */

export interface ActionResult {
  success?: string
  error?: string
}

// --- Cours (module D) ------------------------------------------------------

export interface AdminCourse {
  id: string
  title: string
  description: string | null
  status: "draft" | "published"
  teacher_id: string
  program_id: string | null
  level_id: string | null
  created_at: string
  teacher?: { full_name: string | null } | null
  program?: { name: string } | null
  level?: { name: string } | null
}

export async function listCoursesAdmin(
  supabase: SupabaseClient,
  filters: { status?: string; teacherId?: string; programId?: string } = {},
): Promise<{ rows: AdminCourse[]; error?: string }> {
  let query = supabase
    .from("courses")
    .select(
      "id, title, description, status, teacher_id, program_id, level_id, created_at, " +
        "teacher:profiles!courses_teacher_id_fkey(full_name), " +
        "program:programs(name), level:levels(name)",
    )
    .order("created_at", { ascending: false })
    .limit(200)

  if (filters.status) query = query.eq("status", filters.status)
  if (filters.teacherId) query = query.eq("teacher_id", filters.teacherId)
  if (filters.programId) query = query.eq("program_id", filters.programId)

  const { data, error } = await query
  if (error) return { rows: [], error: "Impossible de charger les cours." }
  return { rows: (data as unknown as AdminCourse[]) ?? [] }
}

/**
 * Création / mise à jour de cours par l'admin.
 * Le professeur assigné doit exister et être role = teacher (règle métier D).
 */
async function assertTeacher(
  supabase: SupabaseClient,
  teacherId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", teacherId)
    .maybeSingle()

  if (!data) return "Professeur introuvable."
  if (data.role !== "teacher") return "Cet utilisateur n'est pas un professeur."
  if (!data.is_active) return "Ce professeur est désactivé."
  return null
}

export async function createCourseAdmin(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
  // Mission 8 : l'insertion du cours est faite par le client `service_role`
  // (passé par la Server Action du Super Admin). La policy `courses_insert_teacher`
  // n'autorise QUE le professeur dont le cours est lui-même → la création
  // admin retournait 403 (prouvé en matrice SA). La validation « le destinataire
  // est bien un professeur » reste faite par assertTeacher (côté serveur).
  writeClient: SupabaseClient | null = null,
): Promise<ActionResult> {
  const parsed = createCourseSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const teacherError = await assertTeacher(supabase, parsed.data.teacherId)
  if (teacherError) return { error: teacherError }

  const client = writeClient ?? supabase
  const { data, error } = await client
    .from("courses")
    .insert({
      title: parsed.data.title,
      description: parsed.data.description || null,
      teacher_id: parsed.data.teacherId,
      program_id: parsed.data.programId ?? null,
      level_id: parsed.data.levelId ?? null,
    })
    .select("id")
    .single()

  if (error) return { error: "Création impossible." }

  await recordAuditLog(supabase, {
    actorId,
    action: "course.created",
    resourceType: "course",
    resourceId: data.id,
    metadata: { teacherId: parsed.data.teacherId },
  })

  return { success: "Cours créé." }
}

export async function updateCourseAdmin(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateCourseSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id, ...changes } = parsed.data

  if (changes.teacherId) {
    const teacherError = await assertTeacher(supabase, changes.teacherId)
    if (teacherError) return { error: teacherError }
  }

  const patch: Record<string, unknown> = {}
  if (changes.title !== undefined) patch.title = changes.title
  if (changes.description !== undefined) patch.description = changes.description
  if (changes.status !== undefined) patch.status = changes.status
  if (changes.teacherId !== undefined) {
    patch.teacher_id = changes.teacherId
  }
  if (changes.programId !== undefined) patch.program_id = changes.programId
  if (changes.levelId !== undefined) patch.level_id = changes.levelId
  if (Object.keys(patch).length === 0) return { error: "Aucune modification." }

  const { error } = await supabase.from("courses").update(patch).eq("id", id)
  if (error) return { error: "Mise à jour impossible." }

  await recordAuditLog(supabase, {
    actorId,
    action: "course.updated",
    resourceType: "course",
    resourceId: id,
    metadata: { fields: Object.keys(patch) },
  })

  return { success: "Cours mis à jour." }
}

// --- Leçons (module D) -----------------------------------------------------

export interface AdminLesson {
  id: string
  course_id: string
  title: string
  content: string | null
  position: number
  status: "draft" | "published"
}

export async function listLessonsAdmin(
  supabase: SupabaseClient,
  courseId: string,
): Promise<{ rows: AdminLesson[]; error?: string }> {
  const { data, error } = await supabase
    .from("lessons")
    .select("id, course_id, title, content, position, status")
    .eq("course_id", courseId)
    .order("position")

  if (error) return { rows: [], error: "Impossible de charger les leçons." }
  return { rows: (data as unknown as AdminLesson[]) ?? [] }
}

export async function createLessonAdmin(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = createLessonSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { error } = await supabase.from("lessons").insert({
    course_id: parsed.data.courseId,
    title: parsed.data.title,
    content: parsed.data.content || null,
    position: parsed.data.position,
    status: parsed.data.status,
  })

  if (error) {
    if (error.code === "23505") return { error: "Position déjà prise dans ce cours." }
    return { error: "Création impossible." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "lesson.created",
    resourceType: "lesson",
    metadata: { courseId: parsed.data.courseId },
  })

  return { success: "Leçon créée." }
}

export async function updateLessonAdmin(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateLessonSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id, ...changes } = parsed.data

  const patch: Record<string, unknown> = {}
  if (changes.title !== undefined) patch.title = changes.title
  if (changes.content !== undefined) patch.content = changes.content
  if (changes.position !== undefined) patch.position = changes.position
  if (changes.courseId !== undefined) patch.course_id = changes.courseId
  if (changes.status !== undefined) patch.status = changes.status
  if (Object.keys(patch).length === 0) return { error: "Aucune modification." }

  const { error } = await supabase.from("lessons").update(patch).eq("id", id)
  if (error) {
    if (error.code === "23505") return { error: "Position déjà prise dans ce cours." }
    return { error: "Mise à jour impossible." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "lesson.updated",
    resourceType: "lesson",
    resourceId: id,
  })

  return { success: "Leçon mise à jour." }
}

// --- Exercices + corrigés (module E, R2) -----------------------------------

export interface AdminExercise {
  id: string
  lesson_id: string
  title: string
  statement: Record<string, unknown>
  position: number
  question_type: "text" | "choice" | "multiple" | "true_false"
  status: "draft" | "published"
  has_answer_key: boolean
}

/**
 * Liste admin des exercices. Le corrigé n'est jamais renvoyé en clair :
 * uniquement un indicateur `has_answer_key` (le détail passe par une
 * consultation dédiée, réservée aux rôles autorisés).
 */
export async function listExercisesAdmin(
  supabase: SupabaseClient,
  lessonId: string,
): Promise<{ rows: AdminExercise[]; error?: string }> {
  const [exercises, keys] = await Promise.all([
    supabase
      .from("exercises")
      .select("id, lesson_id, title, statement, position, question_type, status")
      .eq("lesson_id", lessonId)
      .order("position"),
    supabase.from("exercise_answer_keys").select("exercise_id"),
  ])

  if (exercises.error) return { rows: [], error: "Impossible de charger les exercices." }

  const keySet = new Set((keys.data ?? []).map((k) => k.exercise_id))

  const rows = ((exercises.data as unknown as Omit<AdminExercise, "has_answer_key">[]) ?? []).map(
    (e) => ({ ...e, has_answer_key: keySet.has(e.id) }),
  )

  return { rows }
}

export async function createExerciseAdmin(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = createExerciseSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { error } = await supabase.from("exercises").insert({
    lesson_id: parsed.data.lessonId,
    title: parsed.data.title,
    statement: parsed.data.statement,
    position: parsed.data.position,
    question_type: parsed.data.questionType,
    status: parsed.data.status,
  })

  if (error) {
    if (error.code === "23505") return { error: "Position déjà prise dans cette leçon." }
    return { error: "Création impossible." }
  }

  // Corrigé : table cloisonnée (R2) — jamais dans la ligne de l'exercice.
  if (parsed.data.answerKey && Object.keys(parsed.data.answerKey).length > 0) {
    const { data: created } = await supabase
      .from("exercises")
      .select("id")
      .eq("lesson_id", parsed.data.lessonId)
      .eq("title", parsed.data.title)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (created) {
      const { error: keyError } = await supabase.from("exercise_answer_keys").upsert(
        {
          exercise_id: created.id,
          answer_key: parsed.data.answerKey,
        },
        { onConflict: "exercise_id" },
      )
      if (keyError) {
        // L'exercice existe mais le corrigé a échoué : on le signale, jamais
        // de faux succès (gestion-erreurs.md §2).
        return { error: "Exercice créé mais corrigé non enregistré. Réessayez l'édition." }
      }
    }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "exercise.created",
    resourceType: "exercise",
    metadata: { lessonId: parsed.data.lessonId },
  })

  return { success: "Exercice créé." }
}

export async function updateExerciseAdmin(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = updateExerciseSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id, answerKey, ...changes } = parsed.data

  const patch: Record<string, unknown> = {}
  if (changes.title !== undefined) patch.title = changes.title
  if (changes.statement !== undefined) patch.statement = changes.statement
  if (changes.position !== undefined) patch.position = changes.position
  if (changes.questionType !== undefined) patch.question_type = changes.questionType
  if (changes.status !== undefined) patch.status = changes.status

  if (Object.keys(patch).length > 0) {
    const { error } = await supabase.from("exercises").update(patch).eq("id", id)
    if (error) return { error: "Mise à jour impossible." }
  }

  if (answerKey !== undefined) {
    const { error } = await supabase.from("exercise_answer_keys").upsert(
      { exercise_id: id, answer_key: answerKey },
      { onConflict: "exercise_id" },
    )
    if (error) return { error: "Corrigé non enregistré. Réessayez." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "exercise.updated",
    resourceType: "exercise",
    resourceId: id,
    metadata: { fields: Object.keys(patch), answerKeyUpdated: answerKey !== undefined },
  })

  return { success: "Exercice mis à jour." }
}

// --- Soumissions & corrections (module E) ----------------------------------

export interface AdminSubmission {
  id: string
  exercise_id: string
  student_id: string
  answer: Record<string, unknown>
  submitted_at: string
  score: number | null
  feedback: string | null
  corrected_at: string | null
  exercise?: { title: string; lesson_id: string } | null
  student?: { full_name: string | null; member_code: string | null } | null
}

export async function listSubmissionsAdmin(
  supabase: SupabaseClient,
  filters: { corrected?: boolean; lessonId?: string; studentId?: string } = {},
): Promise<{ rows: AdminSubmission[]; error?: string }> {
  let query = supabase
    .from("submissions")
    .select(
      "id, exercise_id, student_id, answer, submitted_at, score, feedback, corrected_at, " +
        "exercise:exercises(title, lesson_id), " +
        "student:profiles!submissions_student_id_fkey(full_name, member_code)",
    )
    .order("submitted_at", { ascending: false })
    .limit(200)

  if (filters.corrected === true) query = query.not("corrected_at", "is", null)
  if (filters.corrected === false) query = query.is("corrected_at", null)
  if (filters.studentId) query = query.eq("student_id", filters.studentId)
  if (filters.lessonId) {
    // Filtrer par leçon via la relation exercise.
    const { data: exercises } = await supabase
      .from("exercises")
      .select("id")
      .eq("lesson_id", filters.lessonId)
    const ids = (exercises ?? []).map((e) => e.id)
    if (ids.length === 0) return { rows: [] }
    query = query.in("exercise_id", ids)
  }

  const { data, error } = await query
  if (error) return { rows: [], error: "Impossible de charger les soumissions." }
  return { rows: (data as unknown as AdminSubmission[]) ?? [] }
}

/**
 * Correction d'une soumission (module E).
 * Règles :
 *  - note 0-100 (Zod) ;
 *  - la cohérence score/correcteur/heure est garantie par contrainte SQL ;
 *  - audit systématique.
 */
export async function correctSubmission(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = correctSubmissionSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { data: before } = await supabase
    .from("submissions")
    .select("id, score")
    .eq("id", parsed.data.submissionId)
    .maybeSingle()

  if (!before) return { error: "Soumission introuvable." }

  const { error } = await supabase
    .from("submissions")
    .update({
      score: parsed.data.score,
      feedback: parsed.data.feedback || null,
      corrected_by: actorId,
      corrected_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.submissionId)

  if (error) return { error: "Correction impossible." }

  await recordAuditLog(supabase, {
    actorId,
    action: "submission.corrected",
    resourceType: "submission",
    resourceId: parsed.data.submissionId,
    metadata: { score: parsed.data.score, previousScore: before.score },
  })

  return { success: "Soumission corrigée." }
}
