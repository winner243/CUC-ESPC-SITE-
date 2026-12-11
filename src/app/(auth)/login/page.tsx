import type { Metadata } from "next"

import { LoginForm } from "@/components/auth/login-form"

export const metadata: Metadata = { title: "Connexion" }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>
}) {
  const params = await searchParams

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-4">
        {params.reason === "session_expired" || params.reason === "unauthenticated" ? (
          <p className="rounded-md border border-warning bg-lightwarning p-3 text-sm text-warning">
            Votre session a expiré ou vous n&apos;êtes pas connecté.
            Connectez-vous pour continuer.
          </p>
        ) : null}
        {params.reason === "password_updated" ? (
          <p className="rounded-md border border-success bg-lightsuccess p-3 text-sm text-success">
            Mot de passe mis à jour. Connectez-vous.
          </p>
        ) : null}
        {params.reason === "deactivated" ? (
          <p className="rounded-md border border-error bg-lighterror p-3 text-sm text-error">
            Ce compte a été désactivé. Contactez l&apos;administration.
          </p>
        ) : null}
        {params.reason === "not_configured" ? (
          <p className="rounded-md border border-error bg-lighterror p-3 text-sm text-error">
            Supabase n&apos;est pas configuré (voir .env.example).
          </p>
        ) : null}
        <LoginForm next={params.next} />
      </div>
    </div>
  )
}
