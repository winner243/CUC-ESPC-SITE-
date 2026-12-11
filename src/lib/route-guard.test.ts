import { describe, expect, it } from "vitest"

import { isPublicPath, requiresAuthentication } from "@/lib/route-guard"

describe("route-guard (deny-by-default)", () => {
  it("la landing est publique", () => {
    expect(isPublicPath("/")).toBe(true)
    expect(requiresAuthentication("/")).toBe(false)
  })

  it("les pages d'authentification sont publiques", () => {
    for (const p of ["/login", "/register", "/forgot-password", "/reset-password", "/auth/callback"]) {
      expect(isPublicPath(p)).toBe(true)
      expect(requiresAuthentication(p)).toBe(false)
    }
  })

  it("TOUT le reste exige une session (refus par défaut)", () => {
    for (const p of [
      "/dashboard",
      "/learn",
      "/learn/courses",
      "/teach",
      "/teach/courses",
      "/admin",
      "/admin/users",
      "/settings",
      "/unknown-route",
    ]) {
      expect(requiresAuthentication(p)).toBe(true)
    }
  })

  it("les assets statiques ne sont pas bloqués", () => {
    expect(requiresAuthentication("/logo.svg")).toBe(false)
    expect(requiresAuthentication("/favicon.ico")).toBe(false)
  })

  it("les routes Next internes ne sont pas traitées", () => {
    expect(requiresAuthentication("/_not-found")).toBe(false)
    expect(requiresAuthentication("/_next/static/chunk.js")).toBe(false)
  })
})
