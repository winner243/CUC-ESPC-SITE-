import type { SupabaseClient } from "@supabase/supabase-js"

import { recordAuditLog } from "@/lib/admin/audit"
import {
  uploadMedia,
  type ActionResult,
} from "@/lib/admin/media.service"
import {
  createCourseSchema,
  createExerciseSchema,
  createLessonSchema,
  correctSubmissionSchema,
  updateCourseSchema,
  updateExerciseSchema,
  updateLessonSchema,
} from "@/lib/admin/validation"

/**
 * Service de l'espace professeur (MISSION 4 — modules TEACHERS, COURSES,
 * LESSONS, MEDIA, EXERCISES, SUBMISSIONS, CORRECTIONS).
 *
 * Règles métier appliquées (défense en profondeur, en plus de la RLS) :
 *  - le professeur ne crée/modifie que SES cours : `teacher_id` est FORCÉ à
 *    l'acteur (jamais pris dans l'entrée utilisateur) ;
 *  - chaque écriture vérifie l'appartenance avant UPDATE : la RLS renvoie
 *    0 ligne sans erreur, ce qui produirait un faux succès sans ce contrôle ;
 *  - il ne change jamais les rôles : aucune fonction d'écriture sur
 *    `profiles.role` n'existe ici ;
 *  - il ne corrige que les travaux de SES cours : la RLS filtre les
 *    soumissions et la vérification d'appartenance est rejouée ici ;
 *  - le corrigé reste cloisonné (R2) : lecture via `exercise_answer_keys`
 *    uniquement dans les sélecteurs de correction.
 */

export interface ActionResultOut {
  success?: string
  error?: string
}

// --- Module TEACHERS : profil -----------------------------------------------

export interface TeacherProfile {
  id: string
  full_name: string | null
  member_code: string | null
  role: string
  is_active: boolean
  created_at: string
}

/** Profil du professeur : identifiant (ECT-AAAA-NNNNNN), nom, statut. */
export async function getTeacherProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ profile: TeacherProfile | null; error?: string }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, member_code, role, is_active, created_at")
    .eq("id", userId)
    .maybeSingle()

  if (error) return { profile: null, error: "Impossible de charger le profil." }
  return { profile: (data as unknown as TeacherProfile) ?? null }
}

// --- Module COURSES : mes cours ----------------------------------------------

export interface TeachCourse {
  id: string
  title: string
  description: string | null
  status: "draft" | "published"
  teacher_id: string
  program_id: string | null
  level_id: string | null
  created_at: string
  program?: { name: string } | null
  level?: { name: string } | null
  lessons_count?: number
}

/** Cours du professeur (tous statuts — brouillons inclus). */
export async function listMyCourses(
  supabase: SupabaseClient,
  teacherId: string,
): Promise<{ rows: TeachCourse[]; error?: string }> {
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, title, description, status, teacher_id, program_id, level_id, created_at, " +
        "program:programs(name), level:levels(name)",
    )
    .eq("teacher_id", teacherId)
    .order("created_at", { ascending: false })
    .limit(200)

  if (error) return { rows: [], error: "Impossible de charger vos cours." }
  return { rows: (data as unknown as TeachCourse[]) ?? [] }
}

/**
 * Création d'un cours PAR LE PROFESSEUR.
 * `teacherId` de l'entrée est ignoré : le cours est toujours créé pour
 * l'acteur (règle « gestion des cours attribués »).
 */
export async function createMyCourse(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResultOut> {
  const parsed = createCourseSchema.safeParse({
    ...(rawInput as Record<string, unknown>),
    teacherId: actorId, // forcé — jamais l'entrée utilisateur
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { error } = await supabase.from("courses").insert({
    title: parsed.data.title,
    description: parsed.data.description || null,
    teacher_id: actorId,
    program_id: parsed.data.programId ?? null,
    level_id: parsed.data.levelId ?? null,
  })

  if (error) return { error: "Création impossible. Réessayez plus tard." }

  await recordAuditLog(supabase, {
    actorId,
    action: "course.created",
    resourceType: "course",
    metadata: { self: true },
  })

  return { success: "Cours créé." }
}

/**
 * Mise à jour d'un cours (titre, description, publication).
 * L'appartenance est vérifiée par le nombre de lignes mises à jour :
 * 0 ligne = cours introuvable OU ne vous appartenant pas (jamais de faux
 * succès sur une RLS silencieuse).
 */
export async function updateMyCourse(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResultOut> {
  const parsed = updateCourseSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id } = parsed.data

  const patch: Record<string, unknown> = {}
  if (parsed.data.title !== undefined) patch.title = parsed.data.title
  if (parsed.data.description !== undefined) patch.description = parsed.data.description
  if (parsed.data.status !== undefined) patch.status = parsed.data.status
  if (Object.keys(patch).length === 0) return { error: "Aucune modification." }

  const { data, error } = await supabase
    .from("courses")
    .update(patch)
    .eq("id", id)
    .eq("teacher_id", actorId) // appartenance (défense en profondeur)
    .select("id")

  if (error) return { error: "Mise à jour impossible. Réessayez plus tard." }
  if (!data || data.length === 0) {
    return { error: "Cours introuvable ou ne vous appartenant pas." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "course.updated",
    resourceType: "course",
    resourceId: id,
    metadata: { fields: Object.keys(patch) },
  })

  return { success: parsed.data.status === "published" ? "Cours publié." : "Cours mis à jour." }
}

// --- Module LESSONS : leçons de mes cours -----------------------------------

export interface TeachLesson {
  id: string
  course_id: string
  title: string
  content: string | null
  position: number
  status: "draft" | "published"
}

/** Vérifie qu'un cours appartient au professeur (sinon null). */
async function assertMyCourse(
  supabase: SupabaseClient,
  teacherId: string,
  courseId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("courses")
    .select("id")
    .eq("id", courseId)
    .eq("teacher_id", teacherId)
    .maybeSingle()
  return Boolean(data)
}

/** Leçons d'un cours (tous statuts) — ownership vérifié d'abord. */
export async function listMyLessons(
  supabase: SupabaseClient,
  teacherId: string,
  courseId: string,
): Promise<{ rows: TeachLesson[]; error?: string }> {
  if (!(await assertMyCourse(supabase, teacherId, courseId))) {
    return { rows: [], error: "Cours introuvable ou ne vous appartenant pas." }
  }

  const { data, error } = await supabase
    .from("lessons")
    .select("id, course_id, title, content, position, status")
    .eq("course_id", courseId)
    .order("position")

  if (error) return { rows: [], error: "Impossible de charger les leçons." }
  return { rows: (data as unknown as TeachLesson[]) ?? [] }
}

export async function createMyLesson(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResultOut> {
  const parsed = createLessonSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  if (!(await assertMyCourse(supabase, actorId, parsed.data.courseId))) {
    return { error: "Cours introuvable ou ne vous appartenant pas." }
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
    return { error: "Création impossible. Réessayez plus tard." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "lesson.created",
    resourceType: "lesson",
    metadata: { courseId: parsed.data.courseId },
  })

  return { success: "Leçon créée." }
}

export async function updateMyLesson(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResultOut> {
  const parsed = updateLessonSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id } = parsed.data

  // Appartenance : la leçon doit appartenir à un cours du professeur.
  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, course_id")
    .eq("id", id)
    .maybeSingle()
  if (!lesson || !(await assertMyCourse(supabase, actorId, lesson.course_id))) {
    return { error: "Leçon introuvable ou ne vous appartenant pas." }
  }

  const patch: Record<string, unknown> = {}
  if (parsed.data.title !== undefined) patch.title = parsed.data.title
  if (parsed.data.content !== undefined) patch.content = parsed.data.content
  if (parsed.data.position !== undefined) patch.position = parsed.data.position
  if (parsed.data.status !== undefined) patch.status = parsed.data.status
  if (Object.keys(patch).length === 0) return { error: "Aucune modification." }

  const { error } = await supabase.from("lessons").update(patch).eq("id", id)
  if (error) {
    if (error.code === "23505") return { error: "Position déjà prise dans ce cours." }
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }

  await recordAuditLog(supabase, {
    actorId,
    action: "lesson.updated",
    resourceType: "lesson",
    resourceId: id,
    metadata: { fields: Object.keys(patch) },
  })

  return { success: "Leçon mise à jour." }
}

// --- Module EXERCICES : mes exercices ----------------------------------------

export interface TeachExercise {
  id: string
  lesson_id: string
  title: string
  statement: Record<string, unknown>
  position: number
  question_type: "text" | "choice" | "multiple" | "true_false"
  status: "draft" | "published"
  has_answer_key: boolean
}

/** Vérifie qu'une leçon appartient au professeur (sinon null). */
async function assertMyLesson(
  supabase: SupabaseClient,
  teacherId: string,
  lessonId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("lessons")
    .select("id, course_id, courses!inner(teacher_id)")
    .eq("id", lessonId)
    .maybeSingle()

  if (!data) return null
  const course = data as unknown as { course_id: string; courses: { teacher_id: string } | null }
  if (course.courses?.teacher_id !== teacherId) return null
  return course.course_id
}

/** Exercices d'une leçon (corrigé réduit à `has_answer_key`). */
export async function listMyExercises(
  supabase: SupabaseClient,
  teacherId: string,
  lessonId: string,
): Promise<{ rows: TeachExercise[]; error?: string }> {
  if (!(await assertMyLesson(supabase, teacherId, lessonId))) {
    return { rows: [], error: "Leçon introuvable ou ne vous appartenant pas." }
  }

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
  const rows = (
    (exercises.data as unknown as Omit<TeachExercise, "has_answer_key">[]) ?? []
  ).map((e) => ({ ...e, has_answer_key: keySet.has(e.id) }))

  return { rows }
}

export async function createMyExercise(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResultOut> {
  const parsed = createExerciseSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  if (!(await assertMyLesson(supabase, actorId, parsed.data.lessonId))) {
    return { error: "Leçon introuvable ou ne vous appartenant pas." }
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
    return { error: "Création impossible. Réessayez plus tard." }
  }

  // Corrigé : table cloisonnée (R2), après récupération de l'identifiant.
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
        { exercise_id: created.id, answer_key: parsed.data.answerKey },
        { onConflict: "exercise_id" },
      )
      if (keyError) {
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

export async function updateMyExercise(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResultOut> {
  const parsed = updateExerciseSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { id, answerKey, ...changes } = parsed.data

  // Appartenance via la leçon → cours.
  const { data: exercise } = await supabase
    .from("exercises")
    .select("id, lesson_id")
    .eq("id", id)
    .maybeSingle()
  if (
    !exercise ||
    !(await assertMyLesson(supabase, actorId, (exercise as { lesson_id: string }).lesson_id))
  ) {
    return { error: "Exercice introuvable ou ne vous appartenant pas." }
  }

  const patch: Record<string, unknown> = {}
  if (changes.title !== undefined) patch.title = changes.title
  if (changes.statement !== undefined) patch.statement = changes.statement
  if (changes.position !== undefined) patch.position = changes.position
  if (changes.questionType !== undefined) patch.question_type = changes.questionType
  if (changes.status !== undefined) patch.status = changes.status

  if (Object.keys(patch).length > 0) {
    const { error } = await supabase.from("exercises").update(patch).eq("id", id)
    if (error) return { error: "Mise à jour impossible. Réessayez plus tard." }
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

// --- Module MEDIA : envoi par le professeur (décision D3) --------------------

/**
 * Envoi d'un média rattaché à UN DE SES cours ou leçons.
 * Vérification d'appartenance AVANT l'écriture service_role (le service
 * `uploadMedia` contourne la RLS : ce contrôle est donc indispensable).
 */
export async function uploadMediaForTeacher(
  adminClient: SupabaseClient,
  serverClient: SupabaseClient,
  actorId: string,
  file: File,
  rawInput: unknown,
): Promise<ActionResult> {
  const input = (rawInput ?? {}) as { lessonId?: string; courseId?: string }

  if (input.lessonId) {
    if (!(await assertMyLesson(serverClient, actorId, input.lessonId))) {
      return { error: "Leçon introuvable ou ne vous appartenant pas." }
    }
  } else if (input.courseId) {
    if (!(await assertMyCourse(serverClient, actorId, input.courseId))) {
      return { error: "Cours introuvable ou ne vous appartenant pas." }
    }
  } else {
    return { error: "Rattachez le média à l'une de vos leçons ou à votre cours." }
  }

  return uploadMedia(adminClient, serverClient, actorId, file, rawInput)
}

// --- Modules SUBMISSIONS / CORRECTIONS : travaux à corriger ------------------

export interface SubmissionToCorrect {
  id: string
  exercise_id: string
  student_id: string
  answer: Record<string, unknown>
  submitted_at: string
  score: number | null
  feedback: string | null
  corrected_at: string | null
  exercise?: {
    title: string
    question_type: string
    statement: Record<string, unknown>
    lesson?: { title: string; course?: { title: string; teacher_id: string } | null } | null
  } | null
  student?: { full_name: string | null; member_code: string | null } | null
}

/**
 * Travaux soumis aux cours DU PROFESSEUR (module TEACHERS : « accès aux
 * travaux des apprenants concernés »).
 * La RLS `submissions_select_teacher` filtre déjà ; le filtre est rejoué en
 * TypeScript sur `teacher_id` (défense en profondeur).
 */
export async function listSubmissionsToCorrect(
  supabase: SupabaseClient,
  teacherId: string,
  filters: { corrected?: boolean } = {},
): Promise<{ rows: SubmissionToCorrect[]; error?: string }> {
  let query = supabase
    .from("submissions")
    .select(
      "id, exercise_id, student_id, answer, submitted_at, score, feedback, corrected_at, " +
        "exercise:exercises(title, question_type, statement, " +
        "lesson:lessons(title, course:courses(title, teacher_id))), " +
        "student:profiles!submissions_student_id_fkey(full_name, member_code)",
    )
    .order("submitted_at", { ascending: false })
    .limit(200)

  if (filters.corrected === true) query = query.not("corrected_at", "is", null)
  if (filters.corrected === false) query = query.is("corrected_at", null)

  const { data, error } = await query
  if (error) return { rows: [], error: "Impossible de charger les travaux." }

  const rows = ((data as unknown as SubmissionToCorrect[]) ?? []).filter(
    (row) => row.exercise?.lesson?.course?.teacher_id === teacherId,
  )
  return { rows }
}

/** Détail d'une soumission pour correction (réponse + énoncé + corrigé attendu). */
export async function getSubmissionDetail(
  supabase: SupabaseClient,
  teacherId: string,
  submissionId: string,
): Promise<{
  submission: SubmissionToCorrect | null
  answerKey: Record<string, unknown> | null
  error?: string
}> {
  const { data, error } = await supabase
    .from("submissions")
    .select(
      "id, exercise_id, student_id, answer, submitted_at, score, feedback, corrected_at, " +
        "exercise:exercises(title, question_type, statement, " +
        "lesson:lessons(title, course:courses(title, teacher_id))), " +
        "student:profiles!submissions_student_id_fkey(full_name, member_code)",
    )
    .eq("id", submissionId)
    .maybeSingle()

  if (error) return { submission: null, answerKey: null, error: "Chargement impossible." }
  const submission = data as unknown as SubmissionToCorrect | null
  if (!submission) return { submission: null, answerKey: null, error: "Soumission introuvable." }
  if (submission.exercise?.lesson?.course?.teacher_id !== teacherId) {
    // RLS déjà bloquante : message identique pour ne pas révéler l'existence.
    return { submission: null, answerKey: null, error: "Soumission introuvable." }
  }

  // Corrigé attendu (R2) : table cloisonnée, RLS teacher-only.
  const { data: key } = await supabase
    .from("exercise_answer_keys")
    .select("answer_key")
    .eq("exercise_id", submission.exercise_id)
    .maybeSingle()

  return {
    submission,
    answerKey: (key as { answer_key: Record<string, unknown> } | null)?.answer_key ?? null,
  }
}

/**
 * Correction d'un travail par le professeur (module CORRECTIONS).
 * Règles :
 *  - l'appartenance est VÉRIFIÉE avant écriture (la RLS renvoie 0 ligne
 *    sans erreur sur un UPDATE, ce qui produirait un faux succès) ;
 *  - note 0-100 (Zod, schéma partagé correctSubmissionSchema) ;
 *  - l'apprenant ne pourra jamais modifier cette correction : aucune
 *    policy UPDATE student n'existe (décision D2 + migration 0007).
 */
export async function correctSubmissionAsTeacher(
  supabase: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResultOut> {
  const parsed = correctSubmissionSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { data: submission } = await supabase
    .from("submissions")
    .select(
      "id, score, exercise:exercises(lesson:lessons(course:courses(teacher_id)))",
    )
    .eq("id", parsed.data.submissionId)
    .maybeSingle()

  const row = submission as
    | {
        score: number | null
        exercise?: { lesson?: { course?: { teacher_id: string } | null } | null } | null
      }
    | null

  if (!row || row.exercise?.lesson?.course?.teacher_id !== actorId) {
    return { error: "Soumission introuvable ou ne vous appartenant pas." }
  }

  const { error } = await supabase
    .from("submissions")
    .update({
      score: parsed.data.score,
      feedback: parsed.data.feedback || null,
      corrected_by: actorId,
      corrected_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.submissionId)

  if (error) return { error: "Correction impossible. Réessayez plus tard." }

  await recordAuditLog(supabase, {
    actorId,
    action: "submission.corrected",
    resourceType: "submission",
    resourceId: parsed.data.submissionId,
    metadata: { score: parsed.data.score, previousScore: row.score, by: "teacher" },
  })

  return { success: "Travail corrigé : le retour est visible par l'apprenant." }
}
