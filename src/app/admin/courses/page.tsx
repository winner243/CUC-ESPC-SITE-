import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listCoursesAdmin } from "@/lib/admin/pedagogy.service"
import { listPrograms } from "@/lib/admin/programs.service"
import { listUsers } from "@/lib/admin/users.service"
import {
  createCourseAction,
  createLessonAction,
  listLessonsAdminAction,
  updateCourseAction,
  updateLessonAction,
} from "@/lib/admin/actions"
import { AdminActionForm, AdminEffectButton } from "@/components/admin/admin-action-form"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

export const metadata: Metadata = { title: "Cours" }

export default async function AdminCoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const params = await searchParams
  const [courses, teachers, programs] = await Promise.all([
    listCoursesAdmin(supabase, { status: params.status }),
    listUsers(supabase, { role: "teacher" }),
    listPrograms(supabase),
  ])

  const teacherRows = teachers.users ?? []
  const programRows = programs.rows ?? []
  const courseRows = courses.rows ?? []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Gestion pédagogique — Cours</h1>

      {/* Filtre statut */}
      <form method="get" className="flex items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="status" className="text-sm font-medium">
            Statut
          </label>
          <select
            id="status"
            name="status"
            defaultValue={params.status ?? ""}
            className="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
          >
            <option value="">Tous</option>
            <option value="draft">Brouillons</option>
            <option value="published">Publiés</option>
          </select>
        </div>
        <button
          type="submit"
          className="h-9 rounded-md bg-secondary px-4 text-sm text-secondary-foreground hover:bg-secondary/80"
        >
          Filtrer
        </button>
      </form>

      {/* Création de cours */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Créer un cours</CardTitle>
          <CardDescription>
            Le professeur assigné doit être un compte professeur actif (règle
            métier vérifiée en service).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {teacherRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun professeur : créez d&apos;abord un compte professeur.
            </p>
          ) : (
            <AdminActionForm
              action={createCourseAction}
              submitLabel="Créer le cours"
              fields={[
                { name: "title", label: "Titre", required: true },
                { name: "description", label: "Description", type: "textarea" },
                {
                  name: "teacherId",
                  label: "Professeur",
                  type: "select",
                  required: true,
                  options: teacherRows.map((t) => ({
                    value: t.id,
                    label: `${t.fullName ?? t.email ?? t.id} ${t.memberCode ?? ""}`.trim(),
                  })),
                },
                {
                  name: "programId",
                  label: "Programme (optionnel)",
                  type: "select",
                  options: [
                    { value: "", label: "— Aucun —" },
                    ...programRows.map((p) => ({ value: p.id, label: p.name })),
                  ],
                },
                {
                  name: "levelId",
                  label: "Niveau (optionnel)",
                  type: "select",
                  options: [
                    { value: "", label: "— Aucun —" },
                    ...programRows.flatMap((p) =>
                      (p.levels ?? []).map((l) => ({
                        value: l.id,
                        label: `${p.name} › ${l.name}`,
                      })),
                    ),
                  ],
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      {courses.error ? (
        <p role="alert" className="text-sm text-destructive">
          {courses.error}
        </p>
      ) : null}

      {/* Liste des cours */}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Titre</TableHead>
            <TableHead>Professeur</TableHead>
            <TableHead>Programme / Niveau</TableHead>
            <TableHead>Statut</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {courseRows.map((course) => (
            <TableRow key={course.id}>
              <TableCell>
                <span className="font-medium">{course.title}</span>
                {course.description ? (
                  <span className="block max-w-64 truncate text-xs text-muted-foreground">
                    {course.description}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="text-sm">{course.teacher?.full_name ?? "—"}</TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {course.program?.name ?? "—"} › {course.level?.name ?? "—"}
              </TableCell>
              <TableCell>
                <Badge variant={course.status === "published" ? "secondary" : "outline"}>
                  {course.status}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-2">
                  <AdminEffectButton
                    action={updateCourseAction}
                    fields={{
                      id: course.id,
                      status: course.status === "published" ? "draft" : "published",
                    }}
                    label={course.status === "published" ? "Dépublier" : "Publier"}
                    variant="outline"
                    pendingLabel="…"
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
          {courseRows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                Aucun cours.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>

      {/* Leçons par cours (module D) */}
      <h2 className="text-xl font-semibold">Leçons</h2>
      {courseRows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Créez un cours pour gérer ses leçons.</p>
      ) : (
        <div className="space-y-4">
          {courseRows.map((course) => (
            <CourseLessons key={course.id} courseId={course.id} courseTitle={course.title} />
          ))}
        </div>
      )}
    </div>
  )
}

async function CourseLessons({
  courseId,
  courseTitle,
}: {
  courseId: string
  courseTitle: string
}) {
  const lessons = await listLessonsAdminAction(courseId)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{courseTitle}</CardTitle>
        <CardDescription>
          {lessons.rows.length} leçon(s) — module D (organisation du contenu).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {lessons.error ? (
          <p role="alert" className="text-sm text-destructive">
            {lessons.error}
          </p>
        ) : null}

        <ul className="space-y-2">
          {lessons.rows.map((lesson) => (
            <li key={lesson.id} className="flex items-center justify-between rounded-md border p-2">
              <span className="text-sm">
                <span className="mr-2 text-xs text-muted-foreground">#{lesson.position}</span>
                {lesson.title}
              </span>
              <AdminActionForm
                action={updateLessonAction}
                submitLabel="Renommer"
                fields={[
                  { name: "id", type: "hidden", defaultValue: lesson.id },
                  { name: "title", label: "Nouveau titre", defaultValue: lesson.title, required: true },
                ]}
              />
            </li>
          ))}
          {lessons.rows.length === 0 ? (
            <li className="text-sm text-muted-foreground">Aucune leçon.</li>
          ) : null}
        </ul>

        <div className="rounded-md border border-dashed p-3">
          <h4 className="mb-2 text-sm font-medium">Ajouter une leçon</h4>
          <AdminActionForm
            action={createLessonAction}
            submitLabel="Créer la leçon"
            fields={[
              { name: "courseId", type: "hidden", defaultValue: courseId },
              { name: "title", label: "Titre", required: true },
              { name: "content", label: "Contenu", type: "textarea" },
              { name: "position", label: "Position", type: "number", defaultValue: "1" },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  )
}
