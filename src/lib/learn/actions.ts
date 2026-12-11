"use server"

import { revalidatePath } from "next/cache"

import { submitAnswer } from "@/lib/learn/learn.service"
import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"

/**
 * Server actions de l'espace apprenant (MISSION 4).
 * Chaque action commence par `requireRole("student")` : contrôle serveur
 * deny-by-default, indépendant de la visibilité des formulaires.
 * L'apprenant ne dispose QUE de l'écriture `submitAnswer` : aucune action
 * d'édition de correction n'existe de son côté (règle métier).
 */

export interface ActionState {
  success?: string
  error?: string
}

async function requireStudentServer() {
  const session = await requireRole("student")
  const supabase = await createSupabaseServerClient()
  if (!supabase) {
    throw new Error("Serveur Supabase indisponible.")
  }
  return { session, supabase }
}

function revalidateLearn() {
  revalidatePath("/learn", "layout")
}

/** Soumission d'une réponse à un exercice publié (unique et définitive). */
export async function submitAnswerAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { session, supabase } = await requireStudentServer()
    const rawAnswer = formData.get("answer")
    let answer: Record<string, unknown> = {}

    if (typeof rawAnswer === "string" && rawAnswer.trim() !== "") {
      try {
        const parsed: unknown = JSON.parse(rawAnswer)
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          answer = parsed as Record<string, unknown>
        }
      } catch {
        // Réponse libre simple : stockée telle quelle sous `text`.
        answer = { text: rawAnswer.trim() }
      }
    }

    const result = await submitAnswer(supabase, session.userId, {
      exerciseId: String(formData.get("exerciseId") ?? ""),
      answer,
    })
    revalidateLearn()
    return result
  } catch (error) {
    if (isRedirectError(error)) throw error
    return { error: "Enregistrement impossible. Réessayez plus tard." }
  }
}

/** Détecte les redirections Next.js (redirect/forbidden) pour ne pas les masquer. */
function isRedirectError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  const message = "message" in error ? String(error.message) : ""
  return message.includes("NEXT_REDIRECT") || message.includes("NEXT_NOT_FOUND")
}
