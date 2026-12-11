export const AUTH_PATHS = ["/login", "/register", "/forgot-password", "/reset-password", "/auth/callback"]

export function isPublicAuthPath(pathname: string): boolean {
  return AUTH_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  )
}

export function isPublicPath(pathname: string): boolean {
  // Landing page publique + assets + chemins d'authentification.
  if (pathname === "/" || pathname === "/_not-found") return true
  if (pathname.startsWith("/_next")) return false
  if (/^\/.*\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|css|js)$/i.test(pathname)) return true
  return isPublicAuthPath(pathname)
}

/**
 * Deny-by-default : toute route qui n'est pas explicitement publique exige
 * une session authentifiée (décision J-2 + règle RESSOURCES : refus par défaut).
 */
export function requiresAuthentication(pathname: string): boolean {
  if (pathname === "/_not-found" || pathname.startsWith("/_next")) return false
  return !isPublicPath(pathname)
}
