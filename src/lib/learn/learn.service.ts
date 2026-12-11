import type { SupabaseClient } from "@supabase/supabase-js"

import { getMediaUrl } from "@/lib/admin/media.service"
import { submitAnswerSchema } from "@/lib/admin/validation"

/**
 * Service de l'espace apprenant (MISSION 4 — modules STUDENTS, PROGRAMS,
 * COURSES, LESSONS, MEDIA, EXERCISES, SUBMISSIONS, CORRECTIONS).
 *
 * Règles métier appliquées (défense en profondeur, en plus de la RLS) :
 *  - un apprenant ne consulte que le contenu PUBLIÉ de bout en bout
 *    (cours → leçon → exercice) : vérifié ici même si la RLS change ;
 *  - le corrigé (answer_key) n'apparaît JAMAIS dans ces sélecteurs ;
 *  - l'apprenant ne modifie jamais une correction : aucune fonction
 *    d'écriture sur les colonnes score/feedback/corrected_* n'existe ici ;
 *  - soumission unique définitive (décision D2) : une seule ligne par
 *    (exercice, apprenant), la contrainte unique sert de filet.
 */

export interface ActionResult {
  success?: string
  error?: string
}

// --- Module STUDENTS : profil apprenant ------------------------------------

export interface StudentProfile {
  id: string
  full_name: string | null
  member_code: string | null
  role: string
  is_active: boolean
  created_at: string
}

/** Profil de l'apprenant : identifiant (EC-AAAA-NNNNNN), nom, statut. */
export async function getStudentProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ profile: StudentProfile | null; error?: string }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, member_code, role, is_active, created_at")
    .eq("id", userId)
    .maybeSingle()

  if (error) return { profile: null, error: "Impossible de charger le profil." }
  return { profile: (data as unknown as StudentProfile) ?? null }
}

// --- Module PROGRAMS : parcours (inscriptions) ------------------------------

export interface StudentEnrollment {
  id: string
  status: string
  enrolled_at: string
  program?: { name: string } | null
  level?: { name: string } | null
}

/** Inscriptions de l'apprenant (programme › niveau) — module PROGRAMS. */
export async function listMyEnrollments(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ rows: StudentEnrollment[]; error?: string }> {
  const { data, error } = await supabase
    .from("enrollments")
    .select("id, status, enrolled_at, program:programs(name), level:levels(name)")
    .eq("student_id", userId)
    .order("enrolled_at", { ascending: false })

  if (error) return { rows: [], error: "Impossible de charger le parcours." }
  return { rows: (data as unknown as StudentEnrollment[]) ?? [] }
}

// --- Modules COURSES / LESSONS : contenu publié ------------------------------

export interface StudentCourse {
  id: string
  title: string
  description: string | null
  status: string
  created_at: string
  teacher?: { full_name: string | null } | null
  program?: { name: string } | null
  level?: { name: string } | null
}

/**
 * Catalogue des cours PUBLIÉS (module COURSES).
 * Double filtre : `status = 'published'` ici + RLS côté base.
 */
export async function listPublishedCourses(
  supabase: SupabaseClient,
): Promise<{ rows: StudentCourse[]; error?: string }> {
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, title, description, status, created_at, " +
        "teacher:profiles!courses_teacher_id_fkey(full_name), " +
        "program:programs(name), level:levels(name)",
    )
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(200)

  if (error) return { rows: [], error: "Impossible de charger les cours." }
  return { rows: (data as unknown as StudentCourse[]) ?? [] }
}

// --- F2 : accès au contenu conditionné par une inscription valide -----------
//
// La publication d'un cours ne donne jamais accès au contenu pédagogique :
// il faut une inscription valide au PROGRAMME + NIVEAU du cours (modèle
// 0004 : `enrollments` n'a pas de colonne course_id) dont le statut ouvre
// l'accès : 'active' ou 'completed'. Défense en profondeur en plus de la
// RLS (migration 0010). Échec fermé : erreur ou cours sans programme/niveau
// = jamais d'accès.

/** Statuts d'inscription ouvrant l'accès au contenu (arbitrage 7.4). */
const ENROLLMENT_ACCESS_STATUSES = ["active", "completed"] as const

/** Inscription valide au couple (programme, niveau) pour l'apprenant ? */
export async function hasValidEnrollment(
  supabase: SupabaseClient,
  userId: string,
  programId: string | null | undefined,
  levelId: string | null | undefined,
): Promise<boolean> {
  if (!programId || !levelId) return false
  const { data, error } = await supabase
    .from("enrollments")
    .select("id")
    .eq("student_id", userId)
    .eq("program_id", programId)
    .eq("level_id", levelId)
    .in("status", [...ENROLLMENT_ACCESS_STATUSES])
    .limit(1)
  if (error) return false
  return (data ?? []).length > 0
}

/** L'apprenant est-il inscrit (statut valide) au cours indiqué ? */
export async function isEnrolledInCourse(
  supabase: SupabaseClient,
  userId: string,
  courseId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("courses")
    .select("program_id, level_id")
    .eq("id", courseId)
    .maybeSingle()
  if (error || !data) return false
  const course = data as { program_id: string | null; level_id: string | null }
  return hasValidEnrollment(supabase, userId, course.program_id, course.level_id)
}

export interface StudentLesson {
  id: string
  title: string
  content: string | null
  position: number
}

/** Détail d'une leçon PUBLIÉE avec son cours parent (filouts de bout en bout). */
export async function getPublishedLesson(
  supabase: SupabaseClient,
  lessonId: string,
): Promise<{
  lesson:
    | (StudentLesson & { course_id: string; course?: { title: string } | null })
    | null
  error?: string
}> {
  const { data, error } = await supabase
    .from("lessons")
    .select("id, title, content, position, course_id, course:courses(title, status)")
    .eq("id", lessonId)
    .eq("status", "published")
    .maybeSingle()

  if (error) return { lesson: null, error: "Impossible de charger la leçon." }
  const row = data as unknown as
    | (StudentLesson & { course_id: string; course?: { title: string; status?: string } | null })
    | null
  if (!row) return { lesson: null }
  if (row.course?.status !== "published") return { lesson: null }
  return { lesson: row }
}

/** Leçons PUBLIÉES d'un cours (module LESSONS). */
export async function listPublishedLessons(
  supabase: SupabaseClient,
  courseId: string,
): Promise<{ rows: StudentLesson[]; error?: string }> {
  const { data, error } = await supabase
    .from("lessons")
    .select("id, title, content, position")
    .eq("course_id", courseId)
    .eq("status", "published")
    .order("position")

  if (error) return { rows: [], error: "Impossible de charger les leçons." }
  return { rows: (data as unknown as StudentLesson[]) ?? [] }
}

export interface StudentExercise {
  id: string
  title: string
  statement: Record<string, unknown>
  position: number
  question_type: "text" | "choice" | "multiple" | "true_false"
}

/**
 * Exercices PUBLIÉS d'une leçon (module EXERCICES).
 * Jamais de corrigé ici : la table `exercise_answer_keys` n'est pas jointe.
 */
export async function listPublishedExercises(
  supabase: SupabaseClient,
  lessonId: string,
): Promise<{ rows: StudentExercise[]; error?: string }> {
  const { data, error } = await supabase
    .from("exercises")
    .select("id, title, statement, position, question_type")
    .eq("lesson_id", lessonId)
    .eq("status", "published")
    .order("position")

  if (error) return { rows: [], error: "Impossible de charger les exercices." }
  return { rows: (data as unknown as StudentExercise[]) ?? [] }
}

// --- Module MEDIA : consultation sécurisée ----------------------------------

export interface StudentMedia {
  id: string
  bucket: string
  storage_path: string
  kind: "video" | "audio" | "image" | "document"
  title: string | null
  url: string | null
}

/**
 * Médias accessibles (leçon OU cours), avec URL signée 1 h.
 *  - l'accès est filtré par la RLS `media_select` (contenu publié uniquement) ;
 *  - la signature passe par service_role côté serveur, après ce filtrage ;
 *  - sans service_role : les lignes sont renvoyées sans URL (mode dégradé,
 *    jamais de fausse URL).
 */
export async function listAccessibleMedia(
  supabase: SupabaseClient,
  adminClient: SupabaseClient | null,
  filters: { lessonId?: string; courseId?: string },
): Promise<{ rows: StudentMedia[]; error?: string }> {
  let query = supabase
    .from("media_objects")
    .select("id, bucket, storage_path, kind, title")

  if (filters.lessonId) query = query.eq("lesson_id", filters.lessonId)
  if (filters.courseId) query = query.eq("course_id", filters.courseId)
  query = query.order("created_at", { ascending: false }).limit(100)

  const { data, error } = await query
  if (error) return { rows: [], error: "Impossible de charger les médias." }

  const rows = (data as unknown as Omit<StudentMedia, "url">[]) ?? []
  if (!adminClient) return { rows: rows.map((m) => ({ ...m, url: null })) }

  const withUrls = await Promise.all(
    rows.map(async (m) => ({
      ...m,
      url: await getMediaUrl(adminClient, {
        bucket: m.bucket,
        storage_path: m.storage_path,
      }),
    })),
  )
  return { rows: withUrls }
}

// --- Module SUBMISSIONS : soumission unique définitive ----------------------

/**
 * Soumission d'une réponse (module SUBMISSIONS).
 * Règles :
 *  - l'apprenant ne peut soumettre que sur un exercice ENTIERMENT publié
 *    (cours + leçon + exercice) — vérifié ici et par la RLS ;
 *  - soumission unique définitive (D2) : un doublon (23505) est traduit en
 *    message métier, jamais relancé ;
 *  - AUCUNE colonne de correction n'est écrite depuis ici.
 */
export async function submitAnswer(
  supabase: SupabaseClient,
  userId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = submitAnswerSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  // Contrôle serveur : publication complète de bout en bout.
  const { data: exercise, error: exerciseError } = await supabase
    .from("exercises")
    .select(
      "id, status, lessons!inner(status, courses!inner(status, program_id, level_id))",
    )
    .eq("id", parsed.data.exerciseId)
    .eq("status", "published")
    .eq("lessons.status", "published")
    .eq("lessons.courses.status", "published")
    .maybeSingle()

  if (exerciseError) return { error: "Vérification impossible. Réessayez." }
  if (!exercise) {
    return { error: "Cet exercice n'est pas disponible (contenu non publié)." }
  }

  // F2 : la publication ne suffit pas — une inscription valide au cours est
  // exigée (défense en profondeur en plus de la RLS 0010).
  const joinedCourse = (
    exercise as unknown as {
      lessons?: {
        courses?: { program_id?: string | null; level_id?: string | null } | null
      } | null
    }
  ).lessons?.courses
  const enrolled = await hasValidEnrollment(
    supabase,
    userId,
    joinedCourse?.program_id ?? null,
    joinedCourse?.level_id ?? null,
  )
  if (!enrolled) {
    return { error: "Inscription requise pour répondre à cet exercice." }
  }

  const { error } = await supabase.from("submissions").insert({
    exercise_id: parsed.data.exerciseId,
    student_id: userId,
    answer: parsed.data.answer,
  })

  if (error) {
    if (error.code === "23505") {
      return {
        error: "Vous avez déjà répondu à cet exercice : la soumission est unique et définitive.",
      }
    }
    if (error.code === "42501") {
      return { error: "Accès refusé à cet exercice." }
    }
    return { error: "Enregistrement impossible. Réessayez plus tard." }
  }

  return { success: "Réponse enregistrée." }
}

// --- Modules SUBMISSIONS / CORRECTIONS : historique et résultats ------------

export interface StudentSubmission {
  id: string
  exercise_id: string
  answer: Record<string, unknown>
  submitted_at: string
  score: number | null
  feedback: string | null
  corrected_at: string | null
  /** Statut dérivé : la correction est portée par corrected_at (pas de colonne). */
  correction_status: "pending" | "corrected"
  exercise?: { title: string; question_type: string } | null
  lesson?: { title: string } | null
  course?: { title: string } | null
}

const MY_SUBMISSIONS_SELECT =
  "id, exercise_id, answer, submitted_at, score, feedback, corrected_at, " +
  "exercise:exercises(title, question_type, lesson:lessons(title, course:courses(title)))"

/**
 * Historique des soumissions de l'apprenant : réponses sauvegardées,
 * statut de correction, notes et commentaires (modules SUBMISSIONS +
 * CORRECTIONS — « retour à l'apprenant »).
 */
export async function listMySubmissions(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ rows: StudentSubmission[]; error?: string }> {
  const { data, error } = await supabase
    .from("submissions")
    .select(MY_SUBMISSIONS_SELECT)
    .eq("student_id", userId)
    .order("submitted_at", { ascending: false })
    .limit(200)

  if (error) return { rows: [], error: "Impossible de charger l'historique." }

  const rows = ((data as unknown as Omit<StudentSubmission, "correction_status">[]) ?? []).map(
    (row) => ({
      ...row,
      correction_status: row.corrected_at ? ("corrected" as const) : ("pending" as const),
    }),
  )
  return { rows }
}

/** Déjà répondu à un exercice ? (affichage du formulaire de soumission) */
export async function getMySubmissionForExercise(
  supabase: SupabaseClient,
  userId: string,
  exerciseId: string,
): Promise<{ submission: StudentSubmission | null; error?: string }> {
  const { data, error } = await supabase
    .from("submissions")
    .select(MY_SUBMISSIONS_SELECT)
    .eq("student_id", userId)
    .eq("exercise_id", exerciseId)
    .maybeSingle()

  if (error) return { submission: null, error: "Impossible de vérifier la soumission." }
  const row = data as unknown as Omit<StudentSubmission, "correction_status"> | null
  if (!row) return { submission: null }
  return {
    submission: {
      ...row,
      correction_status: row.corrected_at ? "corrected" : "pending",
    },
  }
}
