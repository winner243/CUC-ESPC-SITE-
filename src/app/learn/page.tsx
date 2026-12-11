import Link from "next/link"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  getStudentProfile,
  listMyEnrollments,
  listMySubmissions,
  listPublishedCourses,
} from "@/lib/learn/learn.service"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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

export const metadata: Metadata = { title: "Mon parcours" }

const ENROLLMENT_LABEL: Record<string, string> = {
  pending: "En attente",
  active: "Active",
  completed: "Terminée",
  cancelled: "Annulée",
}

/**
 * Espace apprenant — modules STUDENTS (profil, identifiant, statut),
 * PROGRAMS (parcours inscrit), COURSES (catalogue publié), SUBMISSIONS /
 * CORRECTIONS (résultats).
 */
export default async function LearnHomePage() {
  const { userId } = await requireRole("student")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const storageConfigured = isSupabaseAdminConfigured()

  const [profile, enrollments, courses, submissions] = await Promise.all([
    getStudentProfile(supabase, userId),
    listMyEnrollments(supabase, userId),
    listPublishedCourses(supabase),
    listMySubmissions(supabase, userId),
  ])

  const corrected = submissions.rows.filter((s) => s.correction_status === "corrected")

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Mon parcours</h1>

      {/* Module STUDENTS : profil, identifiant, statut du compte */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mon profil</CardTitle>
          <CardDescription>Identifiant et statut de votre compte apprenant.</CardDescription>
        </CardHeader>
        <CardContent>
          {profile.error ? (
            <p role="alert" className="text-sm text-destructive">
              {profile.error}
            </p>
          ) : (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted-foreground">Nom</dt>
                <dd className="text-sm font-medium">
                  {profile.profile?.full_name ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Identifiant</dt>
                <dd className="font-mono text-sm">{profile.profile?.member_code ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Statut</dt>
                <dd>
                  <Badge variant={profile.profile?.is_active ? "secondary" : "destructive"}>
                    {profile.profile?.is_active ? "Actif" : "Désactivé"}
                  </Badge>
                </dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>

      {/* Module PROGRAMS : programmes/niveaux auxquels l'apprenant est inscrit */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mes inscriptions</CardTitle>
          <CardDescription>Programmes et niveaux de votre parcours.</CardDescription>
        </CardHeader>
        <CardContent>
          {enrollments.error ? (
            <p role="alert" className="text-sm text-destructive">
              {enrollments.error}
            </p>
          ) : enrollments.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune inscription pour le moment — contactez le club.
            </p>
          ) : (
            <ul className="space-y-2">
              {enrollments.rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between rounded-md border p-2"
                >
                  <span className="text-sm">
                    {row.program?.name ?? "Programme"} › {row.level?.name ?? "Niveau"}
                  </span>
                  <Badge variant="outline">
                    {ENROLLMENT_LABEL[row.status] ?? row.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Module COURSES : catalogue des cours publiés (accès par publication) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mes cours</CardTitle>
          <CardDescription>
            Les cours publiés par les professeurs du club apparaissent ici.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {courses.error ? (
            <p role="alert" className="text-sm text-destructive">
              {courses.error}
            </p>
          ) : courses.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun cours publié pour le moment.</p>
          ) : (
            <ul className="space-y-2">
              {courses.rows.map((course) => (
                <li
                  key={course.id}
                  className="flex items-center justify-between rounded-md border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{course.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {course.teacher?.full_name ?? "Professeur"}
                      {course.level ? ` › ${course.level.name}` : ""}
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/learn/courses/${course.id}`}>Ouvrir</Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Modules SUBMISSIONS / CORRECTIONS : résultats (notes + retours) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mes résultats</CardTitle>
          <CardDescription>
            {submissions.rows.length} soumission(s) — {corrected.length} corrigée(s).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {submissions.error ? (
            <p role="alert" className="text-sm text-destructive">
              {submissions.error}
            </p>
          ) : submissions.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune soumission pour le moment. Vos réponses et corrections
              apparaîtront ici.
            </p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Exercice</TableHead>
                    <TableHead>Cours</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {submissions.rows.slice(0, 10).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-sm">
                        {row.exercise?.title ?? "Exercice"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.course?.title ?? row.lesson?.title ?? "—"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={row.correction_status === "corrected" ? "secondary" : "outline"}
                        >
                          {row.correction_status === "corrected" ? "Corrigée" : "En attente"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.score !== null ? `${row.score}/100` : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="mt-3 text-xs text-muted-foreground">
                <Link className="underline" href="/learn/results">
                  Voir tous mes résultats et les commentaires du professeur
                </Link>
              </p>
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        {storageConfigured
          ? "Médias : les fichiers privés sont servis par URL signée (1 h)."
          : "Stockage non configuré : les médias privés ne seront pas signés (service_role absent)."}
      </p>
    </div>
  )
}
