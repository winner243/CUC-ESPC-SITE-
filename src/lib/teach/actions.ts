"use server"

import { revalidatePath } from "next/cache"

import { requireRole } from "@/lib/permissions"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  correctSubmissionAsTeacher,
  createMyCourse,
  createMyExercise,
  createMyLesson,
  updateMyCourse,
  updateMyExercise,
  updateMyLesson,
  uploadMediaForTeacher,
} from "@/lib/teach/teach.service"

/**
 * Server actions de l'espace professeur (MISSION 4).
 * Chaque action commence par `requireRole("teacher")` : contrôle serveur
 * deny-by-default. Le service rejoue l'appartenance (cours/leçon/soumission
 * du professeur) avant toute écriture. Aucune action ne touche aux rôles :
 * `profiles` n'est jamais écrit depuis ce module (règle métier).
 */

export interface ActionState {
  success?: string
  error?: string
}

async function requireTeacherServer() {
  const session = await requireRole("teacher")
  const supabase = await createSupabaseServerClient()
  if (!supabase) {
    throw new Error("Serveur Supabase indisponible.")
  }
  return { session, supabase }
}

function revalidateTeach() {
  revalidatePath("/teach", "layout")
}

// --- Cours (module COURSES) --------------------------------------------------

export async function createCourseAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireTeacherServer()
    const result = await createMyCourse(supabase, session.userId, {
      title: String(formData.get("title") ?? ""),
      description: String(formData.get("description") ?? ""),
      programId: formData.get("programId") ? String(formData.get("programId")) : undefined,
      levelId: formData.get("levelId") ? String(formData.get("levelId")) : undefined,
    })
    revalidateTeach()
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
    const { session, supabase } = await requireTeacherServer()
    const result = await updateMyCourse(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      title: formData.get("title") ? String(formData.get("title")) : undefined,
      description: formData.has("description")
        ? String(formData.get("description") ?? "")
        : undefined,
      status: formData.get("status") ? String(formData.get("status")) : undefined,
    })
    revalidateTeach()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

// --- Leçons (module LESSONS) -------------------------------------------------

export async function createLessonAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireTeacherServer()
    const result = await createMyLesson(supabase, session.userId, {
      courseId: String(formData.get("courseId") ?? ""),
      title: String(formData.get("title") ?? ""),
      content: String(formData.get("content") ?? ""),
      position: formData.get("position"),
      status: formData.get("status") ? String(formData.get("status")) : undefined,
    })
    revalidateTeach()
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
    const { session, supabase } = await requireTeacherServer()
    const result = await updateMyLesson(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      title: formData.get("title") ? String(formData.get("title")) : undefined,
      content: formData.has("content") ? String(formData.get("content") ?? "") : undefined,
      position: formData.get("position") ? formData.get("position") : undefined,
      status: formData.get("status") ? String(formData.get("status")) : undefined,
    })
    revalidateTeach()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

// --- Exercices (module EXERCICES) --------------------------------------------

export async function createExerciseAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireTeacherServer()
    const result = await createMyExercise(supabase, session.userId, {
      lessonId: String(formData.get("lessonId") ?? ""),
      title: String(formData.get("title") ?? ""),
      statement: parseJsonObject(formData.get("statement")),
      answerKey: formData.get("answerKey")
        ? parseJsonObject(formData.get("answerKey"))
        : undefined,
      position: formData.get("position"),
      questionType: formData.get("questionType")
        ? String(formData.get("questionType"))
        : undefined,
      status: formData.get("status") ? String(formData.get("status")) : undefined,
    })
    revalidateTeach()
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
    const { session, supabase } = await requireTeacherServer()
    const result = await updateMyExercise(supabase, session.userId, {
      id: String(formData.get("id") ?? ""),
      title: formData.get("title") ? String(formData.get("title")) : undefined,
      statement: formData.has("statement")
        ? parseJsonObject(formData.get("statement"))
        : undefined,
      answerKey: formData.has("answerKey")
        ? parseJsonObject(formData.get("answerKey"))
        : undefined,
      position: formData.get("position") ? formData.get("position") : undefined,
      questionType: formData.get("questionType")
        ? String(formData.get("questionType"))
        : undefined,
      status: formData.get("status") ? String(formData.get("status")) : undefined,
    })
    revalidateTeach()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Mise à jour impossible. Réessayez plus tard." }
  }
}

// --- Médias (module MEDIA, décision D3) --------------------------------------

export async function uploadMediaAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireTeacherServer()
    const adminClient = await createSupabaseAdminClient()
    if (!adminClient) {
      return { error: "Stockage non configuré (service_role absent)." }
    }
    const file = formData.get("file")
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Fichier requis." }
    }
    const result = await uploadMediaForTeacher(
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
    revalidateTeach()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Envoi impossible. Réessayez plus tard." }
  }
}

// --- Corrections (module CORRECTIONS) ----------------------------------------

export async function correctSubmissionAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireTeacherServer()
    const result = await correctSubmissionAsTeacher(supabase, session.userId, {
      submissionId: String(formData.get("submissionId") ?? ""),
      score: String(formData.get("score") ?? ""),
      feedback: String(formData.get("feedback") ?? ""),
    })
    revalidateTeach()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Correction impossible. Réessayez plus tard." }
  }
}

// --- Utilitaires -------------------------------------------------------------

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
