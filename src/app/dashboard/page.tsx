import { redirect } from "next/navigation"

import { getCurrentUser } from "@/lib/auth/session"
import { getCurrentRole } from "@/lib/permissions"
import { homePathForRole } from "@/lib/roles"

/**
 * Route utilitaire : redirige l'utilisateur vers l'espace de SON rôle
 * (ou la landing s'il n'est pas connecté).
 */
export default async function DashboardRedirect() {
  const user = await getCurrentUser()
  if (!user) {
    redirect("/")
  }

  const role = await getCurrentRole()
  redirect(homePathForRole(role))
}
