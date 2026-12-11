import Link from "next/link"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listCoursesAdmin, listExercisesAdmin, listLessonsAdmin } from "@/lib/admin/pedagogy.service"
import { createExerciseAction, updateExerciseAction } from "@/lib/admin/actions"
import { AdminActionForm } from "@/components/admin/admin-action-form"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Exercices" }

/**
 * Module E — gestion des exercices.
 * Navigation par niveau : cours → leçons → exercices.
 * Le corrigé (answer_key) est saisi ici mais stocké dans la table
 * cloisonnée exercise_answer_keys ; il n'est jamais renvoyé en clair
 * dans les listes (seul `has_answer_key` est exposé).
 */
export default async function AdminExercisesPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string; lessonId?: string }>
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const params = await searchParams

  if (!params.courseId) {
    const { rows, error } = await listCoursesAdmin(supabase)
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Exercices — choisir un cours</h1>
        {error ? (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        ) : null}
        <ul className="space-y-2">
          {rows.map((course) => (
            <li key={course.id}>
              <Button asChild variant="outline">
                <Link href={`/admin/exercises?courseId=${course.id}`}>{course.title}</Link>
              </Button>
            </li>
          ))}
          {rows.length === 0 && !error ? (
            <li className="text-sm text-muted-foreground">Aucun cours.</li>
          ) : null}
        </ul>
      </div>
    )
  }

  if (!params.lessonId) {
    const lessons = await listLessonsAdmin(supabase, params.courseId)
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Exercices — choisir une leçon</h1>
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/exercises">← Changer de cours</Link>
        </Button>
        <ul className="space-y-2">
          {lessons.rows.map((lesson) => (
            <li key={lesson.id}>
              <Button asChild variant="outline">
                <Link href={`/admin/exercises?courseId=${params.courseId}&lessonId=${lesson.id}`}>
                  {lesson.title}
                </Link>
              </Button>
            </li>
          ))}
          {lessons.rows.length === 0 && !lessons.error ? (
            <li className="text-sm text-muted-foreground">
              Aucune leçon — créez-en une depuis la page Cours.
            </li>
          ) : null}
        </ul>
        {lessons.error ? (
          <p role="alert" className="text-sm text-destructive">{lessons.error}</p>
        ) : null}
      </div>
    )
  }

  const exercises = await listExercisesAdmin(supabase, params.lessonId)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Exercices de la leçon</h1>
        <Button asChild variant="ghost" size="sm">
          <Link href={`/admin/exercises?courseId=${params.courseId}`}>← Leçons</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Créer un exercice</CardTitle>
          <CardDescription>
            Le corrigé est écrit dans <code>exercise_answer_keys</code> (table
            séparée, invisible des apprenants — protection R2).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminActionForm
            action={createExerciseAction}
            submitLabel="Créer l'exercice"
            fields={[
              { name: "lessonId", type: "hidden", defaultValue: params.lessonId },
              { name: "title", label: "Titre", required: true },
              {
                name: "statement",
                label: "Énoncé (JSON)",
                type: "textarea",
                placeholder: '{"question": "..."}',
              },
              {
                name: "answerKey",
                label: "Corrigé (JSON, visible seulement professeur/super_admin)",
                type: "textarea",
                placeholder: '{"answer": "..."}',
              },
              { name: "position", label: "Position", type: "number", defaultValue: "1" },
            ]}
          />
        </CardContent>
      </Card>

      {exercises.error ? (
        <p role="alert" className="text-sm text-destructive">{exercises.error}</p>
      ) : null}

      <div className="space-y-4">
        {exercises.rows.map((exercise) => (
          <Card key={exercise.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                {exercise.title}
                <span className="flex gap-2">
                  <Badge variant="outline">position {exercise.position}</Badge>
                  <Badge variant={exercise.has_answer_key ? "secondary" : "destructive"}>
                    {exercise.has_answer_key ? "corrigé présent" : "sans corrigé"}
                  </Badge>
                </span>
              </CardTitle>
              <CardDescription>
                Énoncé : <code className="text-xs">{JSON.stringify(exercise.statement)}</code>
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AdminActionForm
                action={updateExerciseAction}
                submitLabel="Mettre à jour"
                fields={[
                  { name: "id", type: "hidden", defaultValue: exercise.id },
                  { name: "title", label: "Titre", defaultValue: exercise.title, required: true },
                  {
                    name: "statement",
                    label: "Énoncé (JSON)",
                    type: "textarea",
                    defaultValue: JSON.stringify(exercise.statement),
                  },
                  {
                    name: "answerKey",
                    label: "Corrigé (JSON) — laisser vide pour ne pas changer",
                    type: "textarea",
                    placeholder: '{"answer": "..."}',
                  },
                  {
                    name: "position",
                    label: "Position",
                    type: "number",
                    defaultValue: String(exercise.position),
                  },
                ]}
              />
            </CardContent>
          </Card>
        ))}
        {exercises.rows.length === 0 && !exercises.error ? (
          <p className="text-sm text-muted-foreground">Aucun exercice.</p>
        ) : null}
      </div>
    </div>
  )
}
