import Link from "next/link"
import type { ReactNode } from "react"

import { requireAnyRole } from "@/lib/permissions"
import { logout } from "@/lib/auth/actions"
import { Button } from "@/components/ui/button"

/**
 * Layout partagé des espaces authentifiés.
 * La protection est appliquée par `requireRole` côté serveur (deny-by-default).
 */
export async function AuthedShell({
  expectedRoles,
  spaceLabel,
  children,
}: {
  expectedRoles: Array<"student" | "teacher" | "super_admin">
  spaceLabel: string
  children: ReactNode
}) {
  const { role } = await requireAnyRole(expectedRoles)

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="font-semibold">
              English Club
            </Link>
            <span className="rounded-md bg-lightprimary px-2 py-0.5 text-xs text-primary">
              {spaceLabel}
            </span>
          </div>
          <form action={logout}>
            <Button type="submit" variant="ghost" size="sm">
              Déconnexion
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t py-4 text-center text-xs text-muted-foreground">
        Rôle actif : {role}
      </footer>
    </div>
  )
}
