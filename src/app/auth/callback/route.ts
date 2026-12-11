import { NextResponse, type NextRequest } from "next/server"

/**
 * Callback d'authentification Supabase (email confirmation / OAuth).
 * Échange le code contre une session puis redirige vers l'espace du rôle.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")
  const next = searchParams.get("next") ?? "/dashboard"

  if (code) {
    const { createServerClient } = await import("@supabase/ssr")
    const { getSupabaseEnv, isSupabaseConfigured } = await import("@/lib/supabase/env")
    const { cookies } = await import("next/headers")

    if (isSupabaseConfigured()) {
      const { url, publishableKey } = getSupabaseEnv()
      const cookieStore = await cookies()

      const supabase = createServerClient(url, publishableKey, {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          },
        },
      })

      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (!error) {
        // next est validé côté proxy (refus des redirections externes).
        const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard"
        return NextResponse.redirect(`${origin}${safeNext}`)
      }
      // Échec d'échange : message d'erreur utilisateur, pas de détail technique.
      return NextResponse.redirect(`${origin}/login?reason=session_expired`)
    }
  }

  return NextResponse.redirect(`${origin}/login`)
}
