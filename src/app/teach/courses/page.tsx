import Link from "next/link"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listMyCourses } from "@/lib/teach/teach.service"
import { createCourseAction } from "@/lib/teach/actions"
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

export const metadata: Metadata = { title: "Mes cours" }

/**
 * Liste et création des cours du professeur (module COURSES : création,
 * modification, publication, brouillons). L'attribution d'un cours à un
 * autre professeur reste un acte du super admin — ici, `teacher_id` est
 * toujours forcé à l'acteur côté serveur.
 */
export default async function TeachCoursesPage() {
  const { userId } = await requireRole("teacher")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const courses = await listMyCourses(supabase, userId)
  const published = courses.rows.filter((c) => c.status === "published")

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Mes cours</h1>
        <Button asChild variant="ghost" size="sm">
          <Link href="/teach">← Espace professeur</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cours</CardTitle>
          <CardDescription>
            {courses.rows.length} cours — dont {published.length} publié(s). Un
            cours en brouillon reste invisible des apprenants jusqu&apos;à sa
            publication.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {courses.error ? (
            <p role="alert" className="text-sm text-destructive">
              {courses.error}
            </p>
          ) : courses.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun cours pour le moment.</p>
          ) : (
            <ul className="space-y-2">
              {courses.rows.map((course) => (
                <li
                  key={course.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{course.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {course.level?.name ?? "Niveau non associé"}
                      {course.program ? ` › ${course.program.name}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={course.status === "published" ? "secondary" : "outline"}>
                      {course.status === "published" ? "Publié" : "Brouillon"}
                    </Badge>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/teach/courses/${course.id}`}>Gérer</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t pt-4">
            <p className="mb-2 text-sm font-medium">Créer un cours</p>
            <AdminActionForm
              action={createCourseAction}
              submitLabel="Créer le cours"
              fields={[
                { name: "title", label: "Titre", type: "text", required: true },
                {
                  name: "description",
                  label: "Description",
                  type: "textarea",
                  placeholder: "Objectifs et contenu du cours…",
                },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Vos cours sont créés avec vous comme professeur responsable : vous ne
        pouvez ni les réassigner ni modifier les comptes depuis cet espace.
      </p>
    </div>
  )
}
