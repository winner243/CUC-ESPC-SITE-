import Link from "next/link"
import type { ReactNode } from "react"

import { requireAnyRole } from "@/lib/permissions"
import { logout } from "@/lib/auth/actions"
import { Button } from "@/components/ui/button"

const ADMIN_NAV = [
  { href: "/admin", label: "Tableau de bord" },
  { href: "/admin/users", label: "Utilisateurs" },
  { href: "/admin/enrollments", label: "Inscriptions" },
  { href: "/admin/programs", label: "Programmes" },
  { href: "/admin/courses", label: "Cours" },
  { href: "/admin/exercises", label: "Exercices" },
  { href: "/admin/submissions", label: "Corrections" },
  { href: "/admin/media", label: "Médias" },
  { href: "/admin/landing", label: "Landing" },
  { href: "/admin/settings", label: "Paramètres" },
  { href: "/admin/audit", label: "Audit" },
  { href: "/admin/roles", label: "Rôles" },
] as const

/**
 * Layout de l'espace Super Admin (module PROMPT 3).
 * La protection est appliquée par `requireAnyRole` côté serveur
 * (deny-by-default) — la navigation n'est qu'une aide, pas une sécurité.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { role } = await requireAnyRole(["super_admin"])

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="font-semibold">
              English Club
            </Link>
            <span className="rounded-md bg-lightprimary px-2 py-0.5 text-xs text-primary">
              Super Admin
            </span>
          </div>
          <form action={logout}>
            <Button type="submit" variant="ghost" size="sm">
              Déconnexion
            </Button>
          </form>
        </div>
        <nav className="mx-auto max-w-7xl overflow-x-auto px-4 pb-2">
          <ul className="flex gap-1 text-sm">
            {ADMIN_NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="block whitespace-nowrap rounded-md px-3 py-1.5 text-muted-foreground hover:bg-lightsecondary hover:text-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t py-4 text-center text-xs text-muted-foreground">
        Rôle actif : {role} — contrôles serveur actifs sur chaque opération
      </footer>
    </div>
  )
}
