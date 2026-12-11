import Link from "next/link"
import { notFound } from "next/navigation"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  listMyCourses,
  listMyLessons,
  listMyExercises,
} from "@/lib/teach/teach.service"
import {
  createExerciseAction,
  createLessonAction,
  updateCourseAction,
  updateExerciseAction,
  updateLessonAction,
  uploadMediaAction,
} from "@/lib/teach/actions"
import { AdminActionForm, AdminEffectButton } from "@/components/admin/admin-action-form"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Gestion du cours" }

const QUESTION_TYPE_OPTIONS = [
  { value: "text", label: "Texte libre" },
  { value: "choice", label: "Choix unique" },
  { value: "multiple", label: "Choix multiples" },
  { value: "true_false", label: "Vrai / Faux" },
]

/**
 * Gestion d'un cours du professeur (modules COURSES, LESSONS, EXERCICES,
 * MEDIA) : publication, leçons ordonnées, exercices avec corrigé cloisonné,
 * envoi de médias. Chaque écriture passe par `requireRole("teacher")` puis
 * une vérification d'appartenance dans le service (jamais le cours d'autrui).
 */
export default async function TeachCoursePage({
  params,
}: {
  params: Promise<{ courseId: string }>
}) {
  const { userId } = await requireRole("teacher")
  const { courseId } = await params
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const courses = await listMyCourses(supabase, userId)
  const course = courses.rows.find((c) => c.id === courseId)
  if (!course) notFound()

  const lessons = await listMyLessons(supabase, userId, courseId)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground">
            <Link className="underline" href="/teach">
              Mes cours
            </Link>
          </p>
          <h1 className="text-2xl font-semibold">{course.title}</h1>
        </div>
        <Badge variant={course.status === "published" ? "secondary" : "outline"}>
          {course.status === "published" ? "Publié" : "Brouillon"}
        </Badge>
      </div>

      {/* Module COURSES : modification + publication */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cours</CardTitle>
          <CardDescription>
            Brouillon : invisible des apprenants. Publié : visible dans leur
            catalogue.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AdminActionForm
            action={updateCourseAction}
            submitLabel="Enregistrer"
            fields={[
              { name: "id", type: "hidden", defaultValue: course.id },
              { name: "title", label: "Titre", defaultValue: course.title, required: true },
              {
                name: "description",
                label: "Description",
                type: "textarea",
                defaultValue: course.description ?? "",
              },
            ]}
          />
          <AdminEffectButton
            action={updateCourseAction}
            fields={{
              id: course.id,
              status: course.status === "published" ? "draft" : "published",
            }}
            label={
              course.status === "published" ? "Repasser en brouillon" : "Publier le cours"
            }
            variant={course.status === "published" ? "outline" : "default"}
          />
        </CardContent>
      </Card>

      {/* Module LESSONS : leçons ordonnées + publication */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Leçons</CardTitle>
          <CardDescription>
            {lessons.rows.length} leçon(s), classées par position. Les leçons en
            brouillon restent invisibles des apprenants.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {lessons.error ? (
            <p role="alert" className="text-sm text-destructive">
              {lessons.error}
            </p>
          ) : null}

          <ul className="space-y-3">
            {lessons.rows.map((lesson) => (
              <li key={lesson.id} className="rounded-md border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium">
                    #{lesson.position} · {lesson.title}
                  </span>
                  <Badge variant={lesson.status === "published" ? "secondary" : "outline"}>
                    {lesson.status === "published" ? "Publiée" : "Brouillon"}
                  </Badge>
                </div>

                <AdminActionForm
                  action={updateLessonAction}
                  submitLabel="Modifier"
                  fields={[
                    { name: "id", type: "hidden", defaultValue: lesson.id },
                    {
                      name: "title",
                      label: "Titre",
                      defaultValue: lesson.title,
                      required: true,
                    },
                    {
                      name: "content",
                      label: "Contenu",
                      type: "textarea",
                      defaultValue: lesson.content ?? "",
                    },
                    {
                      name: "position",
                      label: "Position",
                      type: "number",
                      defaultValue: String(lesson.position),
                    },
                    {
                      name: "status",
                      label: "Publication",
                      type: "select",
                      defaultValue: lesson.status,
                      options: [
                        { value: "draft", label: "Brouillon" },
                        { value: "published", label: "Publiée" },
                      ],
                    },
                  ]}
                />

                <div className="mt-2">
                  <AdminEffectButton
                    action={updateLessonAction}
                    fields={{
                      id: lesson.id,
                      status: lesson.status === "published" ? "draft" : "published",
                    }}
                    label={
                      lesson.status === "published"
                        ? "Repasser en brouillon"
                        : "Publier la leçon"
                    }
                    variant="ghost"
                  />
                </div>

                {/* Module EXERCICES : exercices de la leçon */}
                <LessonExercises lessonId={lesson.id} userId={userId} />
              </li>
            ))}
          </ul>

          <div className="border-t pt-4">
            <p className="mb-2 text-sm font-medium">Ajouter une leçon</p>
            <AdminActionForm
              action={createLessonAction}
              submitLabel="Créer la leçon"
              fields={[
                { name: "courseId", type: "hidden", defaultValue: course.id },
                { name: "title", label: "Titre", required: true },
                { name: "content", label: "Contenu", type: "textarea" },
                { name: "position", label: "Position", type: "number", defaultValue: "1" },
                {
                  name: "status",
                  label: "Publication",
                  type: "select",
                  defaultValue: "draft",
                  options: [
                    { value: "draft", label: "Brouillon" },
                    { value: "published", label: "Publiée" },
                  ],
                },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Module MEDIA : envoi rattaché au cours (décision D3) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ressources du cours</CardTitle>
          <CardDescription>
            Vidéos, audios, images et documents — écriture via service_role côté
            serveur (MIME et 50 Mo validés).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminActionForm
            action={uploadMediaAction}
            submitLabel="Envoyer"
            fields={[
              { name: "courseId", type: "hidden", defaultValue: course.id },
              {
                name: "kind",
                label: "Catégorie",
                type: "select",
                required: true,
                options: [
                  { value: "image", label: "Image" },
                  { value: "video", label: "Vidéo" },
                  { value: "audio", label: "Audio" },
                  { value: "document", label: "Document" },
                ],
              },
              { name: "title", label: "Titre (optionnel)" },
            ]}
          >
            <div className="space-y-1">
              <label htmlFor="file" className="text-sm font-medium">
                Fichier
              </label>
              <input
                id="file"
                name="file"
                type="file"
                required
                className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-secondary file:px-3 file:py-1 file:text-sm"
              />
            </div>
          </AdminActionForm>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Vous ne modifiez que vos propres cours : chaque écriture vérifie
        l&apos;appartenance côté serveur, en plus de la RLS.
      </p>
    </div>
  )
}

/** Exercices d'une leçon + formulaire de création (corrigé cloisonné R2). */
async function LessonExercises({ lessonId, userId }: { lessonId: string; userId: string }) {
  const supabase = await createSupabaseServerClient()
  if (!supabase) return null

  const { rows, error } = await listMyExercises(supabase, userId, lessonId)

  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      <p className="text-xs font-medium text-muted-foreground">
        Exercices ({rows.length})
      </p>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <ul className="space-y-2">
        {rows.map((exercise) => (
          <li key={exercise.id} className="rounded-md bg-muted/50 p-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium">
                #{exercise.position} · {exercise.title}
              </span>
              <span className="flex items-center gap-1">
                <Badge variant="outline">{exercise.question_type}</Badge>
                <Badge variant={exercise.status === "published" ? "secondary" : "outline"}>
                  {exercise.status === "published" ? "Publié" : "Brouillon"}
                </Badge>
                {exercise.has_answer_key ? (
                  <Badge variant="outline">Corrigé</Badge>
                ) : null}
              </span>
            </div>

            <AdminActionForm
              action={updateExerciseAction}
              submitLabel="Modifier"
              fields={[
                { name: "id", type: "hidden", defaultValue: exercise.id },
                {
                  name: "title",
                  label: "Titre",
                  defaultValue: exercise.title,
                  required: true,
                },
                {
                  name: "questionType",
                  label: "Type de question",
                  type: "select",
                  defaultValue: exercise.question_type,
                  options: QUESTION_TYPE_OPTIONS,
                },
                {
                  name: "statement",
                  label: "Énoncé JSON (question + options)",
                  type: "textarea",
                  defaultValue: JSON.stringify(exercise.statement, null, 2),
                },
                {
                  name: "answerKey",
                  label: "Corrigé JSON (laisser vide pour ne pas changer)",
                  type: "textarea",
                  placeholder: '{"answer": "…"}',
                },
                {
                  name: "position",
                  label: "Position",
                  type: "number",
                  defaultValue: String(exercise.position),
                },
                {
                  name: "status",
                  label: "Publication",
                  type: "select",
                  defaultValue: exercise.status,
                  options: [
                    { value: "draft", label: "Brouillon" },
                    { value: "published", label: "Publié" },
                  ],
                },
              ]}
            />
          </li>
        ))}
      </ul>

      <div className="rounded-md border p-2">
        <p className="mb-2 text-xs font-medium">Ajouter un exercice</p>
        <AdminActionForm
          action={createExerciseAction}
          submitLabel="Créer l'exercice"
          fields={[
            { name: "lessonId", type: "hidden", defaultValue: lessonId },
            { name: "title", label: "Titre", required: true },
            {
              name: "questionType",
              label: "Type de question",
              type: "select",
              defaultValue: "text",
              options: QUESTION_TYPE_OPTIONS,
            },
            {
              name: "statement",
              label: 'Énoncé JSON (ex. {"question": "…", "options": ["A", "B"]})',
              type: "textarea",
              required: true,
            },
            {
              name: "answerKey",
              label: "Corrigé JSON (optionnel)",
              type: "textarea",
              placeholder: '{"answer": "…"}',
            },
            { name: "position", label: "Position", type: "number", defaultValue: "1" },
            {
              name: "status",
              label: "Publication",
              type: "select",
              defaultValue: "draft",
              options: [
                { value: "draft", label: "Brouillon" },
                { value: "published", label: "Publié" },
              ],
            },
          ]}
        />
      </div>
    </div>
  )
}
