import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listSettings } from "@/lib/admin/content-settings.service"
import { upsertSettingAction } from "@/lib/admin/actions"
import { AdminActionForm } from "@/components/admin/admin-action-form"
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

export const metadata: Metadata = { title: "Paramètres" }

/**
 * Module H — paramètres généraux du club.
 * Lecture : rôles autorisés (RLS settings_select_authenticated).
 * Écriture : super_admin uniquement (requireRole + RLS + audit + Zod JSON).
 */
export default async function AdminSettingsPage() {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const { rows, error } = await listSettings(supabase)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Paramètres du club</h1>

      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Paramètres généraux</CardTitle>
          <CardDescription>
            Paramètres clé/valeur (JSON validé). Seul un super_admin peut écrire.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="mb-4 text-sm text-muted-foreground">
              Aucun paramètre enregistré.
            </p>
          ) : (
            <Table className="mb-6">
              <TableHeader>
                <TableRow>
                  <TableHead>Clé</TableHead>
                  <TableHead>Valeur</TableHead>
                  <TableHead>Mis à jour</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((setting) => (
                  <TableRow key={setting.key}>
                    <TableCell className="font-mono text-xs">{setting.key}</TableCell>
                    <TableCell className="max-w-64 truncate text-xs">
                      {JSON.stringify(setting.value)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(setting.updated_at).toLocaleString("fr-FR")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="rounded-md border border-dashed p-3">
            <h3 className="mb-2 text-sm font-medium">
              Créer ou modifier un paramètre
            </h3>
            <AdminActionForm
              action={upsertSettingAction}
              submitLabel="Enregistrer"
              fields={[
                {
                  name: "key",
                  label: "Clé (minuscules, chiffres, _)",
                  required: true,
                  placeholder: "club_name",
                },
                {
                  name: "value",
                  label: "Valeur JSON",
                  type: "textarea",
                  required: true,
                  placeholder: '"English Club"',
                },
              ]}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
