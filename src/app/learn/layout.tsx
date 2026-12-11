import type { ReactNode } from "react"

import { AuthedShell } from "@/components/layout/authed-shell"

export default async function LearnLayout({ children }: { children: ReactNode }) {
  return (
    <AuthedShell expectedRoles={["student"]} spaceLabel="Espace apprenant">
      {children}
    </AuthedShell>
  )
}
