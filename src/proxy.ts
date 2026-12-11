import { NextResponse, type NextRequest } from "next/server"
import { createServerClient } from "@supabase/ssr"

import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/env"
import { isPublicAuthPath, requiresAuthentication } from "@/lib/route-guard"

const isProduction = process.env.NODE_ENV === "production"

/**
 * Proxy Next.js 16 (convention `src/proxy.ts` — `middleware` est déprécié).
 * 1. Rafraîchit la session Supabase (cookies httpOnly) ;
 * 2. Deny-by-default : redirige vers /login si non authentifié ;
 * 3. Empêche un utilisateur connecté de rester sur les pages d'auth.
 */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  if (!isSupabaseConfigured()) {
    // Mode dégradé : sans configuration Supabase, aucune page protégée
    // n'est servie (échec tôt et clair — voir gestion-erreurs.md §6).
    if (requiresAuthentication(pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = "/login"
      url.searchParams.set("reason", "not_configured")
      return NextResponse.redirect(url)
    }
    return NextResponse.next()
  }

  const { url, publishableKey } = getSupabaseEnv()

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))

        supabaseResponse = NextResponse.next({ request })

        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, {
            ...options,
            httpOnly: true,
            secure: isProduction,
            sameSite: "lax",
            path: "/",
          }),
        )
      },
    },
  })

  // Rafraîchit la session si le token a expiré.
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const authenticated = user !== null

  // E-24 (Mission 8) : un compte désactivé possède encore un JWT valide. Les
  // pages protégées le redirigent vers /login?reason=deactivated ; sans cette
  // exception, le proxy (utilisateur « authentifié ») le renvoyait vers
  // /dashboard → boucle 307 infinie. On laisse afficher le message.
  const isDeactivatedNotice =
    pathname === "/login" &&
    request.nextUrl.searchParams.get("reason") === "deactivated"

  if (authenticated && isPublicAuthPath(pathname) && !isDeactivatedNotice) {
    const homeUrl = request.nextUrl.clone()
    homeUrl.pathname = "/dashboard"
    homeUrl.search = ""
    return NextResponse.redirect(homeUrl)
  }

  if (!authenticated && requiresAuthentication(pathname)) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = "/login"
    loginUrl.searchParams.set("reason", "unauthenticated")
    loginUrl.searchParams.set("next", pathname)
    return NextResponse.redirect(loginUrl)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js)$).*)",
  ],
}
