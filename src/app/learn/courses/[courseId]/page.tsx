import Link from "next/link"
import { notFound } from "next/navigation"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  isEnrolledInCourse,
  listAccessibleMedia,
  listPublishedLessons,
} from "@/lib/learn/learn.service"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Cours" }

const KIND_LABEL: Record<string, string> = {
  video: "Vidéo",
  audio: "Audio",
  image: "Image",
  document: "Document",
}

/**
 * Détail d'un cours publié : leçons (module LESSONS) + médias du cours
 * (module MEDIA, URL signée). L'accès non publié est refusé par la RLS et
 * re-vérifié ici (défense en profondeur) ; le contenu pédagogique exige
 * en plus une inscription valide au parcours (F2, migration 0010).
 */
export default async function LearnCoursePage({
  params,
}: {
  params: Promise<{ courseId: string }>
}) {
  const { userId } = await requireRole("student")
  const { courseId } = await params
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const { data: course } = await supabase
    .from("courses")
    .select("id, title, description, status, teacher:profiles!courses_teacher_id_fkey(full_name)")
    .eq("id", courseId)
    .eq("status", "published")
    .maybeSingle()

  if (!course) notFound()

  const typedCourse = course as unknown as {
    id: string
    title: string
    description: string | null
    teacher?: { full_name: string | null } | null
  }

  // F2 : les infos catalogue restent visibles (cohérent avec le bouton
  // « Ouvrir » de /learn), mais leçons et médias sont réservés aux
  // apprenants inscrits au parcours de ce cours.
  const enrolled = await isEnrolledInCourse(supabase, userId, courseId)
  if (!enrolled) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">{typedCourse.title}</h1>
            <p className="text-sm text-muted-foreground">
              {typedCourse.teacher?.full_name ?? "Professeur"}
            </p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/learn">← Mes cours</Link>
          </Button>
        </div>

        {typedCourse.description ? (
          <p className="text-sm text-muted-foreground">{typedCourse.description}</p>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contenu réservé aux inscrits</CardTitle>
            <CardDescription>
              Les leçons et ressources de ce cours sont accessibles aux
              apprenants inscrits à ce parcours.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Demandez votre inscription au programme pour obtenir
              l&apos;accès au contenu pédagogique.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const adminClient = await createSupabaseAdminClient()
  const [lessons, media] = await Promise.all([
    listPublishedLessons(supabase, courseId),
    listAccessibleMedia(supabase, adminClient, { courseId }),
  ])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{typedCourse.title}</h1>
          <p className="text-sm text-muted-foreground">
            {typedCourse.teacher?.full_name ?? "Professeur"}
          </p>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/learn">← Mes cours</Link>
        </Button>
      </div>

      {typedCourse.description ? (
        <p className="text-sm text-muted-foreground">{typedCourse.description}</p>
      ) : null}

      {/* Leçons publiées */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Leçons</CardTitle>
          <CardDescription>
            {lessons.rows.length} leçon(s) publiée(s), dans l&apos;ordre du cours.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {lessons.error ? (
            <p role="alert" className="text-sm text-destructive">
              {lessons.error}
            </p>
          ) : lessons.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune leçon publiée pour l&apos;instant.
            </p>
          ) : (
            <ul className="space-y-2">
              {lessons.rows.map((lesson, index) => (
                <li
                  key={lesson.id}
                  className="flex items-center justify-between rounded-md border p-3"
                >
                  <span className="text-sm">
                    <span className="mr-2 text-xs text-muted-foreground">
                      #{index + 1}
                    </span>
                    {lesson.title}
                  </span>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/learn/lessons/${lesson.id}`}>Étudier</Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Médias du cours (URLs signées) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ressources du cours</CardTitle>
          <CardDescription>
            Vidéos, audios, images et documents mis à disposition.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {media.error ? (
            <p role="alert" className="text-sm text-destructive">
              {media.error}
            </p>
          ) : media.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune ressource.</p>
          ) : (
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
                    <a
                      href={m.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs underline"
                    >
                      Ouvrir
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Indisponible (stockage non configuré)
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Vous ne voyez que le contenu publié : les brouillons des professeurs
        restent invisibles (contrôle serveur + RLS).
      </p>
    </div>
  )
}
