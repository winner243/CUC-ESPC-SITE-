import Link from "next/link"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listUsers } from "@/lib/admin/users.service"
import {
  createTeacherAction,
  setUserActiveAction,
  setUserRoleAction,
} from "@/lib/admin/actions"
import { AdminActionForm, AdminEffectButton } from "@/components/admin/admin-action-form"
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

export const metadata: Metadata = { title: "Utilisateurs" }

const ROLE_BADGE: Record<string, "default" | "secondary" | "outline"> = {
  super_admin: "default",
  teacher: "secondary",
  student: "outline",
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; status?: string }>
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) {
    return <p className="text-sm text-destructive">Serveur indisponible.</p>
  }

  const params = await searchParams
  const { users, error } = await listUsers(supabase, {
    search: params.q ?? "",
    role: params.role,
    status: params.status,
  })

  const teachers = await listUsers(supabase, { role: "teacher" })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Utilisateurs</h1>
        <span className="text-sm text-muted-foreground">{users.length} résultat(s)</span>
      </div>

      {/* Filtres (GET — lisibles via l'URL) */}
      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="q" className="text-sm font-medium">
            Recherche
          </label>
          <input
            id="q"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Nom ou identifiant EC-…"
            className="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="role" className="text-sm font-medium">
            Rôle
          </label>
          <select
            id="role"
            name="role"
            defaultValue={params.role ?? ""}
            className="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
          >
            <option value="">Tous</option>
            <option value="student">Apprenants</option>
            <option value="teacher">Professeurs</option>
            <option value="super_admin">Super Admin</option>
          </select>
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
            <option value="active">Actifs</option>
            <option value="inactive">Désactivés</option>
          </select>
        </div>
        <Button type="submit" variant="secondary" size="sm">
          Filtrer
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/users">Réinitialiser</Link>
        </Button>
      </form>

      {/* Création d'un compte professeur (module A) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Créer un compte professeur</CardTitle>
          <CardDescription>
            Le rôle et l&apos;identifiant ECT- sont générés automatiquement en base.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminActionForm
            action={createTeacherAction}
            submitLabel="Créer le professeur"
            fields={[
              { name: "email", label: "Adresse e-mail", type: "email", required: true },
              { name: "fullName", label: "Nom complet", type: "text", required: true },
            ]}
          />
        </CardContent>
      </Card>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nom</TableHead>
            <TableHead>E-mail</TableHead>
            <TableHead>Rôle</TableHead>
            <TableHead>Identifiant</TableHead>
            <TableHead>Statut</TableHead>
            <TableHead>Inscription</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.id}>
              <TableCell>
                <Link href={`/admin/users/${user.id}`} className="text-primary hover:underline">
                  {user.fullName ?? "—"}
                </Link>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">{user.email ?? "—"}</TableCell>
              <TableCell>
                <Badge variant={ROLE_BADGE[user.role] ?? "outline"}>{user.role}</Badge>
              </TableCell>
              <TableCell className="font-mono text-xs">{user.memberCode ?? "—"}</TableCell>
              <TableCell>
                <Badge variant={user.isActive ? "secondary" : "destructive"}>
                  {user.isActive ? "actif" : "désactivé"}
                </Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(user.createdAt).toLocaleDateString("fr-FR")}
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-2">
                  <AdminEffectButton
                    action={setUserActiveAction}
                    fields={{ userId: user.id, active: String(!user.isActive) }}
                    label={user.isActive ? "Désactiver" : "Activer"}
                    variant={user.isActive ? "destructive" : "outline"}
                    pendingLabel="…"
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
          {users.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">
                Aucun utilisateur ne correspond aux filtres.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>

      {/* Changement de rôle : uniquement professeurs → super_admin autorisé
          depuis l'interface (les apprenants ne deviennent pas admin d'un clic). */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Gestion des administrateurs</CardTitle>
          <CardDescription>
            Promotion en super_admin réservée aux professeurs actifs. Les dégradations
            sont protégées (dernier super_admin et auto-désactivation refusés en service).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(teachers.users ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun professeur disponible.</p>
          ) : (
            <ul className="space-y-3">
              {(teachers.users ?? []).map((t) => (
                <li key={t.id} className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <span className="text-sm font-medium">{t.fullName ?? t.email}</span>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">
                      {t.memberCode}
                    </span>
                  </div>
                  <AdminEffectButton
                    action={setUserRoleAction}
                    fields={{ userId: t.id, role: "super_admin" }}
                    label="Promouvoir super_admin"
                    variant="outline"
                    pendingLabel="…"
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
