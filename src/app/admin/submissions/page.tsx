import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listSubmissionsAdmin } from "@/lib/admin/pedagogy.service"
import { correctSubmissionAction } from "@/lib/admin/actions"
import { AdminActionForm } from "@/components/admin/admin-action-form"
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

export const metadata: Metadata = { title: "Corrections" }

/**
 * Module E : consultation des soumissions et suivi des corrections.
 * Les corrigés attendus (exercise_answer_keys) sont protégés par RLS :
 * cette page ne les affiche pas — leur consultation dédiée est réservée
 * aux rôles autorisés (voir section « corrigés » ci-dessous, lecture
 * super_admin uniquement via policy answer_keys_select_teacher).
 */
export default async function AdminSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ corrected?: string }>
}) {
  const { role } = await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const params = await searchParams
  const correctedFilter =
    params.corrected === "true" ? true : params.corrected === "false" ? false : undefined

  const { rows, error } = await listSubmissionsAdmin(supabase, { corrected: correctedFilter })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Soumissions &amp; corrections</h1>
        <Badge variant="default">{role}</Badge>
      </div>

      {/* Filtres */}
      <form method="get" className="flex items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="corrected" className="text-sm font-medium">
            État
          </label>
          <select
            id="corrected"
            name="corrected"
            defaultValue={params.corrected ?? ""}
            className="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
          >
            <option value="">Toutes</option>
            <option value="false">À corriger</option>
            <option value="true">Corrigées</option>
          </select>
        </div>
        <button
          type="submit"
          className="h-9 rounded-md bg-secondary px-4 text-sm text-secondary-foreground hover:bg-secondary/80"
        >
          Filtrer
        </button>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Apprenant</TableHead>
            <TableHead>Exercice</TableHead>
            <TableHead>Réponse</TableHead>
            <TableHead>Soumis le</TableHead>
            <TableHead>Note</TableHead>
            <TableHead>Correction</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((submission) => (
            <TableRow key={submission.id}>
              <TableCell>
                <span className="text-sm">{submission.student?.full_name ?? "—"}</span>
                <span className="block font-mono text-xs text-muted-foreground">
                  {submission.student?.member_code ?? ""}
                </span>
              </TableCell>
              <TableCell className="text-sm">{submission.exercise?.title ?? "—"}</TableCell>
              <TableCell className="max-w-48">
                <span className="block truncate text-xs text-muted-foreground">
                  {JSON.stringify(submission.answer)}
                </span>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(submission.submitted_at).toLocaleString("fr-FR")}
              </TableCell>
              <TableCell>
                {submission.score !== null ? (
                  <Badge variant="secondary">{submission.score}/100</Badge>
                ) : (
                  <Badge variant="outline">—</Badge>
                )}
              </TableCell>
              <TableCell>
                <AdminActionForm
                  action={correctSubmissionAction}
                  submitLabel={submission.score !== null ? "Recorriger" : "Corriger"}
                  fields={[
                    { name: "submissionId", type: "hidden", defaultValue: submission.id },
                    {
                      name: "score",
                      label: "Note (0-100)",
                      type: "number",
                      required: true,
                      defaultValue: submission.score !== null ? String(submission.score) : "",
                    },
                    {
                      name: "feedback",
                      label: "Commentaire",
                      type: "textarea",
                      defaultValue: submission.feedback ?? "",
                    },
                  ]}
                />
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                Aucune soumission.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>

      {/* Protection des corrigés (R2) — rappel de comportement documenté */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Protection des corrigés (R2)</CardTitle>
          <CardDescription>
            Comportement vérifié dans les tests SQL et unitaires.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <ul className="list-inside list-disc space-y-1">
            <li>
              Table <code>exercise_answer_keys</code> séparée des exercices — jamais de
              colonne de corrigé dans <code>exercises</code>.
            </li>
            <li>
              Aucune policy de lecture pour le rôle <code>student</code> : une requête
              directe sur la table renvoie zéro ligne (test RLS n°5).
            </li>
            <li>
              Les sélecteurs d exercices côté apprenant n exposent que{" "}
              <code>has_answer_key</code>, jamais le contenu.
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
