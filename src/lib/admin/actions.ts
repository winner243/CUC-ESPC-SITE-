"use server"

import { revalidatePath } from "next/cache"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import {
  createEnrollment,
  listEnrollments,
  updateEnrollmentStatus,
} from "@/lib/admin/enrollments.service"
import {
  createLevel,
  createProgram,
  listPrograms,
  updateLevel,
  updateProgram,
} from "@/lib/admin/programs.service"
import {
  correctSubmission,
  createCourseAdmin,
  createExerciseAdmin,
  createLessonAdmin,
  listCoursesAdmin,
  listExercisesAdmin,
  listLessonsAdmin,
  listSubmissionsAdmin,
  updateCourseAdmin,
  updateExerciseAdmin,
  updateLessonAdmin,
} from "@/lib/admin/pedagogy.service"
import {
  deleteMedia,
  listMediaAdmin,
  uploadMedia,
} from "@/lib/admin/media.service"
import {
  getLandingContent,
  listSettings,
  updateLandingEntry,
  upsertSetting,
} from "@/lib/admin/content-settings.service"
import {
  createTeacherAccount,
  listUsers,
  setUserActive,
  setUserRole,
} from "@/lib/admin/users.service"

/**
 * Server actions administratives (PROMPT 3).
 * Chaque action sensible commence par `requireRole("super_admin")` :
 * contrôle serveur deny-by-default, indépendant de la visibilité des boutons.
 * Aucun client service_role n'est exposé : il n'est utilisé que dans ces
 * fonctions, après vérification du rôle.
 */

export interface ActionState {
  success?: string
  error?: string
}

async function requireAdminServer() {
  const session = await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) {
    throw new Error("Serveur Supabase indisponible.")
  }
  return { session, supabase }
}

async function requireAdminWithServiceRole() {
  const { session, supabase } = await requireAdminServer()
  const adminClient = await createSupabaseAdminClient()
  if (!adminClient) {
    return { session, supabase, adminClient: null }
  }
  return { session, supabase, adminClient }
}

function revalidateAdmin() {
  revalidatePath("/admin", "layout")
}

// --- Module A : utilisateurs ------------------------------------------------

export async function listUsersAction(filters: unknown) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { users: [], error: "Serveur indisponible." }
  return listUsers(supabase, filters)
}

export async function setUserActiveAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase, adminClient } = await requireAdminWithServiceRole()
    const result = await setUserActive(
      supabase,
      session.userId,
      {
        userId: String(formData.get("userId") ?? ""),
        active: String(formData.get("active")) === "true",
      },
      adminClient,
    )
    revalidateAdmin()
    return result
  } catch (error) {
    // redirect() lance une exception Next : on la laisse passer.
    if (isRedirectError(error)) throw error
    return { error: "Opération impossible. Réessayez plus tard." }
  }
}

export async function setUserRoleAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await setUserRole(supabase, session.userId, {
      userId: String(formData.get("userId") ?? ""),
      role: String(formData.get("role") ?? ""),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Opération impossible. Réessayez plus tard." }
  }
}

export async function createTeacherAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase, adminClient } = await requireAdminWithServiceRole()
    if (!adminClient) {
      return { error: "Service d'administration non configuré (service_role absent)." }
    }
    const result = await createTeacherAccount(adminClient, supabase, session.userId, {
      email: String(formData.get("email") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Création impossible. Réessayez plus tard." }
  }
}

// --- Module B : inscriptions ------------------------------------------------

export async function listEnrollmentsAction(filters: {
  studentId?: string
  programId?: string
  status?: string
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listEnrollments(supabase, filters)
}

export async function createEnrollmentAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await createEnrollment(supabase, session.userId, {
      studentId: String(formData.get("studentId") ?? ""),
      programId: String(formData.get("programId") ?? ""),
      levelId: String(formData.get("levelId") ?? ""),
      status: String(formData.get("status") ?? "pending") || undefined,
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Inscription impossible. Réessayez plus tard." }
  }
}

export async function updateEnrollmentStatusAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await updateEnrollmentStatus(supabase, session.userId, {
      enrollmentId: String(formData.get("enrollmentId") ?? ""),
      status: String(formData.get("status") ?? ""),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

// --- Module C : programmes & niveaux ---------------------------------------

export async function listProgramsAction() {
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listPrograms(supabase)
}

export async function createProgramAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await createProgram(supabase, session.userId, {
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
      position: formData.get("position"),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Création impossible. Réessayez plus tard." }
  }
}

export async function updateProgramAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await updateProgram(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      name: formData.get("name") ? String(formData.get("name")) : undefined,
      description: formData.get("description") ? String(formData.get("description")) : undefined,
      position: formData.get("position"),
      status: formData.get("status") ? String(formData.get("status")) : undefined,
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

export async function createLevelAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await createLevel(supabase, session.userId, {
      programId: String(formData.get("programId") ?? ""),
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
      position: formData.get("position"),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Création impossible. Réessayez plus tard." }
  }
}

export async function updateLevelAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await updateLevel(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      name: formData.get("name") ? String(formData.get("name")) : undefined,
      description: formData.get("description") ? String(formData.get("description")) : undefined,
      position: formData.get("position"),
      programId: formData.get("programId") ? String(formData.get("programId")) : undefined,
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

// --- Modules D & E : pédagogie ---------------------------------------------

export async function listCoursesAdminAction(filters: {
  status?: string
  teacherId?: string
  programId?: string
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listCoursesAdmin(supabase, filters)
}

export async function createCourseAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase, adminClient } = await requireAdminWithServiceRole()
    const result = await createCourseAdmin(
      supabase,
      session.userId,
      {
        title: String(formData.get("title") ?? ""),
        description: String(formData.get("description") ?? ""),
        teacherId: String(formData.get("teacherId") ?? ""),
        programId: formData.get("programId") ? String(formData.get("programId")) : undefined,
        levelId: formData.get("levelId") ? String(formData.get("levelId")) : undefined,
      },
      adminClient,
    )
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Création impossible. Réessayez plus tard." }
  }
}

export async function updateCourseAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await updateCourseAdmin(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      title: formData.get("title") ? String(formData.get("title")) : undefined,
      description: formData.get("description") ? String(formData.get("description")) : undefined,
      status: formData.get("status") ? String(formData.get("status")) : undefined,
      teacherId: formData.get("teacherId") ? String(formData.get("teacherId")) : undefined,
      programId: formData.has("programId") ? (String(formData.get("programId")) || null) : undefined,
      levelId: formData.has("levelId") ? (String(formData.get("levelId")) || null) : undefined,
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

export async function listLessonsAdminAction(courseId: string) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listLessonsAdmin(supabase, courseId)
}

export async function createLessonAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await createLessonAdmin(supabase, session.userId, {
      courseId: String(formData.get("courseId") ?? ""),
      title: String(formData.get("title") ?? ""),
      content: String(formData.get("content") ?? ""),
      position: formData.get("position"),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Création impossible. Réessayez plus tard." }
  }
}

export async function updateLessonAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await updateLessonAdmin(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      title: formData.get("title") ? String(formData.get("title")) : undefined,
      content: formData.get("content") ? String(formData.get("content")) : undefined,
      position: formData.get("position"),
      courseId: formData.get("courseId") ? String(formData.get("courseId")) : undefined,
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

export async function listExercisesAdminAction(lessonId: string) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listExercisesAdmin(supabase, lessonId)
}

export async function createExerciseAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await createExerciseAdmin(supabase, session.userId, {
      lessonId: String(formData.get("lessonId") ?? ""),
      title: String(formData.get("title") ?? ""),
      statement: parseJsonObject(formData.get("statement")),
      answerKey: formData.get("answerKey")
        ? parseJsonObject(formData.get("answerKey"))
        : undefined,
      position: formData.get("position"),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Création impossible. Réessayez plus tard." }
  }
}

export async function updateExerciseAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await updateExerciseAdmin(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      title: formData.get("title") ? String(formData.get("title")) : undefined,
      statement: formData.has("statement") ? parseJsonObject(formData.get("statement")) : undefined,
      answerKey: formData.has("answerKey")
        ? parseJsonObject(formData.get("answerKey"))
        : undefined,
      position: formData.get("position"),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

export async function listSubmissionsAdminAction(filters: {
  corrected?: boolean
  lessonId?: string
  studentId?: string
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listSubmissionsAdmin(supabase, filters)
}

export async function correctSubmissionAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await correctSubmission(supabase, session.userId, {
      submissionId: String(formData.get("submissionId") ?? ""),
      score: String(formData.get("score") ?? ""),
      feedback: String(formData.get("feedback") ?? ""),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Correction impossible. Réessayez plus tard." }
  }
}

// --- Module F : médias ------------------------------------------------------

export async function listMediaAdminAction(filters: {
  kind?: string
  courseId?: string
  lessonId?: string
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listMediaAdmin(supabase, filters)
}

export async function uploadMediaAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase, adminClient } = await requireAdminWithServiceRole()
    if (!adminClient) {
      return { error: "Stockage non configuré (service_role absent)." }
    }
    const file = formData.get("file")
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Fichier requis." }
    }
    const result = await uploadMedia(
      adminClient,
      supabase,
      session.userId,
      file,
      {
        lessonId: formData.get("lessonId") ? String(formData.get("lessonId")) : undefined,
        courseId: formData.get("courseId") ? String(formData.get("courseId")) : undefined,
        title: String(formData.get("title") ?? ""),
        kind: String(formData.get("kind") ?? ""),
      },
    )
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Envoi impossible. Réessayez plus tard." }
  }
}

export async function deleteMediaAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase, adminClient } = await requireAdminWithServiceRole()
    if (!adminClient) {
      return { error: "Stockage non configuré (service_role absent)." }
    }
    const result = await deleteMedia(adminClient, supabase, session.userId, {
      mediaId: String(formData.get("mediaId") ?? ""),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Suppression impossible. Réessayez plus tard." }
  }
}

// --- Modules G & H : landing & paramètres ----------------------------------

export async function getLandingContentAction() {
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { entries: {}, error: "Serveur indisponible." }
  return getLandingContent(supabase)
}

export async function updateLandingAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await updateLandingEntry(supabase, session.userId, {
      key: String(formData.get("key") ?? ""),
      value: String(formData.get("value") ?? ""),
    })
    revalidatePath("/")
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

export async function listSettingsAction() {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { rows: [], error: "Serveur indisponible." }
  return listSettings(supabase)
}

export async function upsertSettingAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireAdminServer()
    const result = await upsertSetting(supabase, session.userId, {
      key: String(formData.get("key") ?? ""),
      value: String(formData.get("value") ?? ""),
    })
    revalidateAdmin()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Enregistrement impossible. Réessayez plus tard." }
  }
}

// --- Utilitaires ------------------------------------------------------------

function parseJsonObject(raw: FormDataEntryValue | null): Record<string, unknown> {
  if (typeof raw !== "string" || raw.trim() === "") return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // Retourner un objet vide : le schéma Zod signalera l'invalidité.
  }
  return {}
}

/** Détecte les redirections Next.js (redirect/forbidden) pour ne pas les masquer. */
function isRedirectError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  const message = "message" in error ? String(error.message) : ""
  return message.includes("NEXT_REDIRECT") || message.includes("NEXT_NOT_FOUND")
}
