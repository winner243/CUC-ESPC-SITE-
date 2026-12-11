import Link from "next/link"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

/**
 * Tableau de bord admin — compteurs issus de la base réelle.
 * Aucune donnée fictive : si la lecture échoue, l'erreur est affichée.
 */
export default async function AdminHomePage() {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()

  const counts: Array<{ key: string; label: string; href: string }> = [
    { key: "students", label: "Apprenants", href: "/admin/users?role=student" },
    { key: "teachers", label: "Professeurs", href: "/admin/users?role=teacher" },
    { key: "enrollments", label: "Inscriptions", href: "/admin/enrollments" },
    { key: "programs", label: "Programmes", href: "/admin/programs" },
    { key: "courses", label: "Cours", href: "/admin/courses" },
    { key: "submissions_todo", label: "À corriger", href: "/admin/submissions?corrected=false" },
    { key: "media", label: "Médias", href: "/admin/media" },
    { key: "audit", label: "Événements audit", href: "/admin/audit" },
  ]

  const values: Record<string, string | null> = {}

  if (supabase) {
    const queries = [
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student"),
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "teacher"),
      supabase.from("enrollments").select("id", { count: "exact", head: true }),
      supabase.from("programs").select("id", { count: "exact", head: true }),
      supabase.from("courses").select("id", { count: "exact", head: true }),
      supabase.from("submissions").select("id", { count: "exact", head: true }).is("corrected_at", null),
      supabase.from("media_objects").select("id", { count: "exact", head: true }),
      supabase.from("audit_logs").select("id", { count: "exact", head: true }),
    ]

    const results = await Promise.all(queries)
    results.forEach((result, index) => {
      const key = counts[index]?.key
      if (!key) return
      values[key] = result.error ? null : String(result.count ?? 0)
    })
  }

  const hasError = Object.values(values).some((v) => v === null)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Administration du club</h1>

      {!supabase || hasError ? (
        <p role="alert" className="text-sm text-destructive">
          Certains compteurs sont indisponibles (lecture base échouée). Les
          modules restent accessibles.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {counts.map((item) => (
          <Card key={item.key}>
            <CardHeader>
              <CardDescription>{item.label}</CardDescription>
              <CardTitle className="text-3xl">
                {values[item.key] ?? "—"}
              </CardTitle>
              <Link href={item.href} className="text-sm text-primary hover:underline">
                Ouvrir →
              </Link>
            </CardHeader>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Gestion pédagogique</CardTitle>
            <CardDescription>
              Cours, leçons et exercices (modules D &amp; E).
            </CardDescription>
            <Link href="/admin/courses" className="text-sm text-primary hover:underline">
              Cours et leçons →
            </Link>
            <Link href="/admin/exercises" className="text-sm text-primary hover:underline">
              Exercices →
            </Link>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Publication</CardTitle>
            <CardDescription>
              Contenu de la page publique et paramètres (modules G &amp; H).
            </CardDescription>
            <Link href="/admin/landing" className="text-sm text-primary hover:underline">
              Landing page →
            </Link>
            <Link href="/admin/settings" className="text-sm text-primary hover:underline">
              Paramètres →
            </Link>
          </CardHeader>
        </Card>
      </div>
    </div>
  )
}
