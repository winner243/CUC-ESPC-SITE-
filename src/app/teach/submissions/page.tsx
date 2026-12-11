import Link from "next/link"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  getSubmissionDetail,
  listSubmissionsToCorrect,
} from "@/lib/teach/teach.service"
import { correctSubmissionAction } from "@/lib/teach/actions"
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

export const metadata: Metadata = { title: "Travaux à corriger" }

/**
 * Travaux des apprenants (modules TEACHERS + SUBMISSIONS + CORRECTIONS) :
 * seules les soumissions des cours DU PROFESSEUR sont listées (RLS +
 * filtre rejoué en service). La correction note et commente le travail ;
 * le retour est ensuite visible par l'apprenant en lecture seule.
 */
export default async function TeachSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; status?: string }>
}) {
  const { userId } = await requireRole("teacher")
  const { id, status } = await searchParams
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const correctedFilter = status === "corrected" ? true : status === "pending" ? false : undefined
  const { rows, error } = await listSubmissionsToCorrect(supabase, userId, {
    corrected: correctedFilter,
  })

  const detail = id
    ? await getSubmissionDetail(supabase, userId, id)
    : null

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Travaux à corriger</h1>
        <Button asChild variant="ghost" size="sm">
          <Link href="/teach">← Mes cours</Link>
        </Button>
      </div>

      {/* Filtres statut */}
      <div className="flex gap-2">
        <Button asChild variant={correctedFilter === undefined ? "default" : "outline"} size="sm">
          <Link href="/teach/submissions">Tous</Link>
        </Button>
        <Button asChild variant={correctedFilter === false ? "default" : "outline"} size="sm">
          <Link href="/teach/submissions?status=pending">En attente</Link>
        </Button>
        <Button asChild variant={correctedFilter === true ? "default" : "outline"} size="sm">
          <Link href="/teach/submissions?status=corrected">Corrigés</Link>
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {/* Détail + correction (si ?id=) */}
      {detail?.submission ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Correction — {detail.submission.exercise?.title ?? "Exercice"}
            </CardTitle>
            <CardDescription>
              {detail.submission.student?.full_name ?? "Apprenant"} ·{" "}
              {detail.submission.student?.member_code ?? "—"} · envoyé le{" "}
              {new Date(detail.submission.submitted_at).toLocaleString("fr-FR")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Réponse de l&apos;apprenant</p>
              <pre className="overflow-x-auto rounded-md bg-muted p-2 text-sm whitespace-pre-wrap">
                {JSON.stringify(detail.submission.answer, null, 2)}
              </pre>
            </div>

            {detail.answerKey ? (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Corrigé attendu (votre réponse, jamais exposée à l&apos;apprenant)
                </p>
                <pre className="overflow-x-auto rounded-md bg-muted p-2 text-sm whitespace-pre-wrap">
                  {JSON.stringify(detail.answerKey, null, 2)}
                </pre>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Aucun corrigé enregistré pour cet exercice.
              </p>
            )}

            <AdminActionForm
              action={correctSubmissionAction}
              submitLabel="Enregistrer la correction"
              fields={[
                { name: "submissionId", type: "hidden", defaultValue: detail.submission.id },
                {
                  name: "score",
                  label: "Note (0-100)",
                  type: "number",
                  defaultValue:
                    detail.submission.score !== null
                      ? String(detail.submission.score)
                      : "",
                  required: true,
                },
                {
                  name: "feedback",
                  label: "Commentaire (retour à l'apprenant)",
                  type: "textarea",
                  defaultValue: detail.submission.feedback ?? "",
                },
              ]}
            />
          </CardContent>
        </Card>
      ) : detail?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {detail.error}
        </p>
      ) : null}

      {/* Liste des soumissions des COURS DU PROFESSEUR */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Soumissions</CardTitle>
          <CardDescription>
            {rows.length} travail(aux) de vos cours. Sélectionnez-en un pour le
            corriger.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune soumission pour l&apos;instant.
            </p>
          ) : (
            <ul className="space-y-2">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">
                      {row.exercise?.title ?? "Exercice"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.student?.full_name ?? "Apprenant"} ·{" "}
                      {row.exercise?.lesson?.course?.title ?? "Cours"} ·{" "}
                      {new Date(row.submitted_at).toLocaleString("fr-FR")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={row.corrected_at ? "secondary" : "outline"}
                    >
                      {row.corrected_at ? `${row.score}/100` : "En attente"}
                    </Badge>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/teach/submissions?id=${row.id}`}>
                        {row.corrected_at ? "Revoir" : "Corriger"}
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Vous ne voyez que les travaux de vos cours : la correction est réservée
        au professeur du cours (contrôle serveur + RLS), et l&apos;apprenant ne
        peut jamais la modifier.
      </p>
    </div>
  )
}
