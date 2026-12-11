import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

export const metadata: Metadata = { title: "Journal d'activité" }

/**
 * Module I — journal d'audit (append-only).
 * RLS : lecture super_admin uniquement ; AUCUNE policy UPDATE/DELETE
 * n'existe → aucune modification/suppression possible, même en base.
 */
export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; status?: string }>
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const params = await searchParams

  let query = supabase
    .from("audit_logs")
    .select(
      "id, created_at, action, resource_type, resource_id, status, actor_id, " +
        "actor:profiles!audit_logs_actor_id_fkey(full_name, member_code)",
    )
    .order("created_at", { ascending: false })
    .limit(200)

  if (params.action) query = query.ilike("action", `%${params.action}%`)
  if (params.status) query = query.eq("status", params.status)

  const { data, error } = await query

  interface AuditLogRow {
    id: string
    created_at: string
    action: string
    resource_type: string | null
    resource_id: string | null
    status: string
    actor: { full_name: string | null; member_code: string | null } | null
  }

  const logs = (data ?? []) as unknown as AuditLogRow[]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Journal d&apos;activité</h1>
        <Badge variant="outline">append-only</Badge>
      </div>

      <p className="max-w-2xl text-sm text-muted-foreground">
        Historique des opérations administratives : auteur, action, ressource,
        date. Le journal est <strong>append-only</strong> : aucune politique
        d&apos;UPDATE/DELETE n&apos;existe en base, la suppression ou la
        modification d&apos;un événement est impossible même pour un
        super_admin.
      </p>

      {/* Filtres */}
      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="action" className="text-sm font-medium">
            Action
          </label>
          <input
            id="action"
            name="action"
            defaultValue={params.action ?? ""}
            placeholder="user., enrollment., course…"
            className="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
          />
        </div>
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
            <option value="success">Succès</option>
            <option value="failed">Échec</option>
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
          Impossible de charger le journal.
        </p>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Auteur</TableHead>
            <TableHead>Action</TableHead>
            <TableHead>Ressource</TableHead>
            <TableHead>Statut</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {logs.map((log) => (
            <TableRow key={log.id}>
              <TableCell className="text-xs">
                {new Date(log.created_at).toLocaleString("fr-FR")}
              </TableCell>
              <TableCell className="text-xs">
                {log.actor?.full_name ?? "Système"}
                <span className="block font-mono text-muted-foreground">
                  {log.actor?.member_code ?? ""}
                </span>
              </TableCell>
              <TableCell className="font-mono text-xs">{log.action}</TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {log.resource_type ?? "—"}
                {log.resource_id ? ` · ${log.resource_id.slice(0, 8)}…` : ""}
              </TableCell>
              <TableCell>
                <Badge variant={log.status === "success" ? "secondary" : "destructive"}>
                  {log.status}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
          {logs.length === 0 && !error ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                Aucun événement.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  )
}
