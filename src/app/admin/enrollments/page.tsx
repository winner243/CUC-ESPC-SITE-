import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listEnrollments } from "@/lib/admin/enrollments.service"
import { listPrograms } from "@/lib/admin/programs.service"
import { listUsers } from "@/lib/admin/users.service"
import {
  createEnrollmentAction,
  updateEnrollmentStatusAction,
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

export const metadata: Metadata = { title: "Inscriptions" }

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "default" | "destructive"> = {
  pending: "outline",
  active: "secondary",
  completed: "default",
  cancelled: "destructive",
}

export default async function AdminEnrollmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; programId?: string }>
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const params = await searchParams
  const [enrollments, programs, students] = await Promise.all([
    listEnrollments(supabase, { status: params.status, programId: params.programId }),
    listPrograms(supabase),
    listUsers(supabase, { role: "student" }),
  ])

  const programRows = programs.rows ?? []
  const studentRows = students.users ?? []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Inscriptions</h1>

      {/* Filtres */}
      <form method="get" className="flex flex-wrap items-end gap-3">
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
            <option value="pending">En attente</option>
            <option value="active">Active</option>
            <option value="completed">Terminée</option>
            <option value="cancelled">Annulée</option>
          </select>
        </div>
        <button
          type="submit"
          className="h-9 rounded-md bg-secondary px-4 text-sm text-secondary-foreground hover:bg-secondary/80"
        >
          Filtrer
        </button>
      </form>

      {/* Nouvelle inscription */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nouvelle inscription</CardTitle>
          <CardDescription>
            Associer un apprenant à un programme et un niveau. Le niveau doit
            appartenir au programme (vérifié service + trigger SQL).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {studentRows.length === 0 || programRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Il faut au moins un apprenant et un programme avec un niveau pour
              inscrire quelqu&apos;un.
            </p>
          ) : (
            <AdminActionForm
              action={createEnrollmentAction}
              submitLabel="Inscrire"
              fields={[
                {
                  name: "studentId",
                  label: "Apprenant",
                  type: "select",
                  required: true,
                  options: studentRows.map((s) => ({
                    value: s.id,
                    label: `${s.fullName ?? s.email ?? s.id} ${s.memberCode ?? ""}`.trim(),
                  })),
                },
                {
                  name: "programId",
                  label: "Programme",
                  type: "select",
                  required: true,
                  options: programRows.map((p) => ({ value: p.id, label: p.name })),
                },
                {
                  name: "levelId",
                  label: "Niveau",
                  type: "select",
                  required: true,
                  options: programRows.flatMap((p) =>
                    (p.levels ?? []).map((l) => ({
                      value: l.id,
                      label: `${p.name} › ${l.name}`,
                    })),
                  ),
                },
                {
                  name: "status",
                  label: "Statut initial",
                  type: "select",
                  defaultValue: "pending",
                  options: [
                    { value: "pending", label: "En attente" },
                    { value: "active", label: "Active" },
                  ],
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      {/* Liste */}
      {enrollments.error ? (
        <p role="alert" className="text-sm text-destructive">
          {enrollments.error}
        </p>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Apprenant</TableHead>
            <TableHead>Identifiant</TableHead>
            <TableHead>Programme</TableHead>
            <TableHead>Niveau</TableHead>
            <TableHead>Statut</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {enrollments.rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.student?.full_name ?? "—"}</TableCell>
              <TableCell className="font-mono text-xs">
                {row.student?.member_code ?? "—"}
              </TableCell>
              <TableCell>{row.program?.name ?? "—"}</TableCell>
              <TableCell>{row.level?.name ?? "—"}</TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[row.status] ?? "outline"}>{row.status}</Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(row.enrolled_at).toLocaleDateString("fr-FR")}
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-2">
                  {row.status !== "active" && row.status !== "completed" ? (
                    <AdminEffectButton
                      action={updateEnrollmentStatusAction}
                      fields={{ enrollmentId: row.id, status: "active" }}
                      label="Activer"
                      variant="outline"
                      pendingLabel="…"
                    />
                  ) : null}
                  {row.status !== "cancelled" && row.status !== "completed" ? (
                    <AdminEffectButton
                      action={updateEnrollmentStatusAction}
                      fields={{ enrollmentId: row.id, status: "cancelled" }}
                      label="Annuler"
                      variant="destructive"
                      pendingLabel="…"
                    />
                  ) : null}
                  {row.status !== "completed" ? (
                    <AdminEffectButton
                      action={updateEnrollmentStatusAction}
                      fields={{ enrollmentId: row.id, status: "completed" }}
                      label="Terminer"
                      variant="ghost"
                      pendingLabel="…"
                    />
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {enrollments.rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">
                Aucune inscription.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  )
}
