import Link from "next/link"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listMySubmissions } from "@/lib/learn/learn.service"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Mes résultats" }

/**
 * Résultats de l'apprenant (modules SUBMISSIONS + CORRECTIONS) :
 * historique complet des réponses sauvegardées, statut de correction,
 * notes et commentaires du professeur. Lecture seule — un apprenant
 * ne modifie jamais une correction (aucune action d'écriture ici).
 */
export default async function LearnResultsPage() {
  const { userId } = await requireRole("student")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const { rows, error } = await listMySubmissions(supabase, userId)
  const corrected = rows.filter((r) => r.correction_status === "corrected")
  const average =
    corrected.length > 0
      ? Math.round(
          corrected.reduce((sum, r) => sum + (r.score ?? 0), 0) / corrected.length,
        )
      : null

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Mes résultats</h1>
        <Button asChild variant="ghost" size="sm">
          <Link href="/learn">← Mon parcours</Link>
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {/* Résumé : nombre de soumissions, corrigées, moyenne */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Soumissions</CardDescription>
            <CardTitle className="text-xl">{rows.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Corrigées</CardDescription>
            <CardTitle className="text-xl">{corrected.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Moyenne</CardDescription>
            <CardTitle className="text-xl">{average !== null ? `${average}/100` : "—"}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Historique</CardTitle>
          <CardDescription>
            Vos réponses sont conservées telles qu&apos;envoyées : elles ne sont
            plus modifiables après envoi (soumission unique et définitive).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune soumission pour le moment.
            </p>
          ) : (
            rows.map((row) => (
              <div key={row.id} className="rounded-md border p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">
                      {row.exercise?.title ?? "Exercice"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.course?.title ?? row.lesson?.title ?? "—"}
                      {" · "}
                      {new Date(row.submitted_at).toLocaleString("fr-FR")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        row.correction_status === "corrected" ? "secondary" : "outline"
                      }
                    >
                      {row.correction_status === "corrected"
                        ? `${row.score}/100`
                        : "En attente"}
                    </Badge>
                  </div>
                </div>

                {row.correction_status === "corrected" && row.feedback ? (
                  <p className="rounded-md bg-muted p-2 text-sm">
                    <span className="font-medium">Retour du professeur : </span>
                    {row.feedback}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {row.correction_status === "corrected"
                      ? "Corrigée sans commentaire."
                      : "Votre réponse est enregistrée, en attente de correction."}
                  </p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Vous consultez vos propres résultats : les corrections sont en lecture
        seule dans votre espace.
      </p>
    </div>
  )
}
