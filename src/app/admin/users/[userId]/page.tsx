import Link from "next/link"
import { notFound } from "next/navigation"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getUserDetail } from "@/lib/admin/users.service"
import { getStudentEnrollmentHistory } from "@/lib/admin/enrollments.service"
import { setUserRoleAction } from "@/lib/admin/actions"
import { AdminEffectButton } from "@/components/admin/admin-action-form"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Profil utilisateur" }

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ userId: string }>
}) {
  await requireRole("super_admin")
  const { userId } = await params

  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const user = await getUserDetail(supabase, userId)
  if (!user) notFound()

  const history = await getStudentEnrollmentHistory(supabase, userId)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{user.fullName ?? "Profil"}</h1>
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/users">← Retour</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Informations du compte</CardTitle>
          <CardDescription>Données lues en base (table profiles).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between border-b pb-2">
            <span className="text-muted-foreground">E-mail</span>
            <span>{user.email ?? "—"}</span>
          </div>
          <div className="flex justify-between border-b pb-2">
            <span className="text-muted-foreground">Rôle</span>
            <Badge variant={user.role === "super_admin" ? "default" : "outline"}>
              {user.role}
            </Badge>
          </div>
          <div className="flex justify-between border-b pb-2">
            <span className="text-muted-foreground">Identifiant membre</span>
            <span className="font-mono">{user.memberCode ?? "—"}</span>
          </div>
          <div className="flex justify-between border-b pb-2">
            <span className="text-muted-foreground">Statut</span>
            <Badge variant={user.isActive ? "secondary" : "destructive"}>
              {user.isActive ? "actif" : "désactivé"}
            </Badge>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Inscription</span>
            <span>{new Date(user.createdAt).toLocaleString("fr-FR")}</span>
          </div>
        </CardContent>
      </Card>

      {user.role === "teacher" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Promotion administrative</CardTitle>
            <CardDescription>
              Réservée aux professeurs. Auto-dégradation et dernier super_admin refusés
              côté service.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AdminEffectButton
              action={setUserRoleAction}
              fields={{ userId: user.id, role: "super_admin" }}
              label="Promouvoir super_admin"
              variant="outline"
              pendingLabel="…"
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Historique des inscriptions</CardTitle>
          <CardDescription>
            Lignes d inscription + événements d audit associés (module B).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {history.error ? (
            <p role="alert" className="text-sm text-destructive">
              {history.error}
            </p>
          ) : history.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune inscription.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {history.rows.map((row) => (
                <li key={row.id} className="flex items-center justify-between rounded-md border p-2">
                  <span>
                    {row.program?.name ?? "—"} › {row.level?.name ?? "—"}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant="outline">{row.status}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {new Date(row.enrolled_at).toLocaleDateString("fr-FR")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {history.events.length > 0 ? (
            <div className="mt-4">
              <h3 className="mb-2 text-sm font-medium">Événements d audit</h3>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {(history.events as Array<{ action: string; status: string; created_at: string }>).map(
                  (event, index) => (
                    <li key={index} className="flex justify-between border-b pb-1">
                      <span className="font-mono">{event.action}</span>
                      <span>
                        {event.status} — {new Date(event.created_at).toLocaleString("fr-FR")}
                      </span>
                    </li>
                  ),
                )}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
