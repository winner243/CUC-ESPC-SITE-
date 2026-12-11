import Link from "next/link"
import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  getTeacherProfile,
  listSubmissionsToCorrect,
} from "@/lib/teach/teach.service"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Espace professeur" }

/**
 * Espace professeur — modules TEACHERS (profil, identifiant, statut, accès
 * aux travaux des apprenants concernés). La gestion des cours vit sur
 * `/teach/courses` (module COURSES). Le professeur ne change jamais les
 * rôles : aucune écriture sur `profiles` n'est exposée (règle métier).
 */
export default async function TeachHomePage() {
  const { userId } = await requireRole("teacher")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const [profile, pending] = await Promise.all([
    getTeacherProfile(supabase, userId),
    listSubmissionsToCorrect(supabase, userId, { corrected: false }),
  ])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Espace professeur</h1>
        <Button asChild variant="outline" size="sm">
          <Link href="/teach/submissions">
            Travaux à corriger ({pending.rows.length})
          </Link>
        </Button>
      </div>

      {/* Module TEACHERS : profil, identifiant, statut */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mon profil</CardTitle>
          <CardDescription>Identifiant et statut de votre compte professeur.</CardDescription>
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
                <dd className="text-sm font-medium">{profile.profile?.full_name ?? "—"}</dd>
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

      {/* Accès rapide : gestion des cours (module COURSES) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mes cours</CardTitle>
          <CardDescription>
            Création, modification, brouillons et publication de vos cours, de
            leurs leçons et exercices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link href="/teach/courses">Gérer mes cours</Link>
          </Button>
        </CardContent>
      </Card>

      {/* Module TEACHERS : travaux des apprenants concernés */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Travaux des apprenants</CardTitle>
          <CardDescription>
            Consultation des réponses soumises à vos cours et saisie des
            corrections (notes et commentaires).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm">
            {pending.rows.length} travail(aux) en attente de correction.
          </p>
          <Button asChild variant="outline">
            <Link href="/teach/submissions">Ouvrir la correction</Link>
          </Button>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Vous ne voyez et ne modifiez que vos propres cours : l&apos;attribution
        des autres cours relève du super admin, et les rôles ne sont jamais
        modifiables depuis cet espace.
      </p>
    </div>
  )
}
