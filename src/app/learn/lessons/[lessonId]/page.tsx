import Link from "next/link"
import { notFound } from "next/navigation"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  getMySubmissionForExercise,
  getPublishedLesson,
  isEnrolledInCourse,
  listAccessibleMedia,
  listPublishedExercises,
} from "@/lib/learn/learn.service"
import { ExerciseSubmitForm } from "@/components/learn/exercise-submit-form"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Leçon" }

const KIND_LABEL: Record<string, string> = {
  video: "Vidéo",
  audio: "Audio",
  image: "Image",
  document: "Document",
}

const TYPE_LABEL: Record<string, string> = {
  text: "Réponse libre",
  choice: "Choix unique",
  multiple: "Choix multiples",
  true_false: "Vrai / Faux",
}

/**
 * Leçon pour l'apprenant (modules LESSONS, MEDIA, EXERCICES, SUBMISSIONS) :
 * contenu publié, ressources signées, exercices publiés et formulaire de
 * soumission (unique et définitive — le formulaire disparaît après envoi).
 * Le corrigé n'est jamais chargé côté client (R2).
 */
export default async function LearnLessonPage({
  params,
}: {
  params: Promise<{ lessonId: string }>
}) {
  const { userId } = await requireRole("student")
  const { lessonId } = await params
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const { lesson, error: lessonError } = await getPublishedLesson(supabase, lessonId)
  if (!lesson) notFound()

  // F2 : le corps d'une leçon est réservé aux apprenants inscrits au cours
  // (défense en profondeur en plus de la RLS 0010) — refus strict, aucun
  // contenu rendu, même en accès direct par identifiant.
  const enrolled = await isEnrolledInCourse(supabase, userId, lesson.course_id)
  if (!enrolled) notFound()

  const adminClient = await createSupabaseAdminClient()
  const [exercises, media] = await Promise.all([
    listPublishedExercises(supabase, lessonId),
    listAccessibleMedia(supabase, adminClient, { lessonId }),
  ])

  const submissions = await Promise.all(
    exercises.rows.map((ex) => getMySubmissionForExercise(supabase, userId, ex.id)),
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground">
            <Link className="underline" href={`/learn/courses/${lesson.course_id}`}>
              {lesson.course?.title ?? "Cours"}
            </Link>
          </p>
          <h1 className="text-2xl font-semibold">{lesson.title}</h1>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link href={`/learn/courses/${lesson.course_id}`}>← Retour au cours</Link>
        </Button>
      </div>

      {lessonError ? (
        <p role="alert" className="text-sm text-destructive">
          {lessonError}
        </p>
      ) : null}

      {/* Contenu pédagogique */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contenu</CardTitle>
        </CardHeader>
        <CardContent>
          {lesson.content ? (
            <p className="whitespace-pre-wrap text-sm">{lesson.content}</p>
          ) : (
            <p className="text-sm text-muted-foreground">Aucun contenu rédigé.</p>
          )}
        </CardContent>
      </Card>

      {/* Médias de la leçon */}
      {media.rows.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ressources</CardTitle>
            <CardDescription>
              Fichiers de la leçon (URLs signées, valables 1 heure).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {media.rows.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded-md border p-2"
                >
                  <span className="flex items-center gap-2 text-sm">
                    <Badge variant="outline">{KIND_LABEL[m.kind] ?? m.kind}</Badge>
                    {m.title ?? m.storage_path}
                  </span>
                  {m.url ? (
                    <a href={m.url} target="_blank" rel="noreferrer" className="text-xs underline">
                      Ouvrir
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">Indisponible</span>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* Exercices publiés + soumission */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Exercices</CardTitle>
          <CardDescription>
            {exercises.rows.length} exercice(s) — vos réponses sont définitives
            après envoi (soumission unique).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {exercises.error ? (
            <p role="alert" className="text-sm text-destructive">
              {exercises.error}
            </p>
          ) : exercises.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun exercice publié.</p>
          ) : (
            exercises.rows.map((exercise, index) => {
              const existing = submissions[index]?.submission ?? null
              return (
                <div key={exercise.id} className="rounded-md border p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-medium">
                      {index + 1}. {exercise.title}
                    </span>
                    <Badge variant="outline">
                      {TYPE_LABEL[exercise.question_type] ?? exercise.question_type}
                    </Badge>
                  </div>

                  {typeof exercise.statement.question === "string" ? (
                    <p className="mb-2 text-sm text-muted-foreground">
                      {exercise.statement.question}
                    </p>
                  ) : null}

                  {existing ? (
                    <div className="space-y-1">
                      <Badge
                        variant={
                          existing.correction_status === "corrected" ? "secondary" : "outline"
                        }
                      >
                        {existing.correction_status === "corrected"
                          ? `Corrigée — ${existing.score}/100`
                          : "Réponse envoyée — en attente de correction"}
                      </Badge>
                      {existing.correction_status === "corrected" && existing.feedback ? (
                        <p className="rounded-md bg-muted p-2 text-sm">
                          <span className="font-medium">Retour du professeur : </span>
                          {existing.feedback}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <ExerciseSubmitForm
                      exerciseId={exercise.id}
                      questionType={exercise.question_type}
                      statement={exercise.statement}
                    />
                  )}
                </div>
              )
            })
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Rappel : un apprenant ne modifie jamais une correction — seul le
        professeur du cours peut noter et commenter votre travail.
      </p>
    </div>
  )
}
