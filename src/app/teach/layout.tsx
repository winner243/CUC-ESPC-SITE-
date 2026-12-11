import type { ReactNode } from "react"

import { AuthedShell } from "@/components/layout/authed-shell"

export default async function TeachLayout({ children }: { children: ReactNode }) {
  return (
    <AuthedShell expectedRoles={["teacher"]} spaceLabel="Espace professeur">
      {children}
    </AuthedShell>
  )
}
