import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

// Proxy : comportement de redirection (Mission 8 / E-24 — boucle deactivated).
let currentUser: { id: string } | null = null

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: currentUser } })),
    },
  }),
}))

vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseEnv: () => ({
    url: "https://example.supabase.co",
    publishableKey: "pk",
  }),
}))

import { proxy } from "@/proxy"

function req(path: string): NextRequest {
  return new NextRequest(`http://localhost${path}`)
}

describe("proxy (redirections)", () => {
  beforeEach(() => {
    currentUser = null
  })

  it("route protégée + sans session → /login?reason=unauthenticated", async () => {
    const res = await proxy(req("/dashboard"))
    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(res.headers.get("location")).toContain("/login?reason=unauthenticated")
  })

  it("authentifié + /login → /dashboard (page d'auth bloquée)", async () => {
    currentUser = { id: "u-1" }
    const res = await proxy(req("/login"))
    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(res.headers.get("location")).toContain("/dashboard")
  })

  it("E-24 : authentifié + /login?reason=deactivated → AUCUNE boucle vers /dashboard", async () => {
    currentUser = { id: "u-1" }
    const res = await proxy(req("/login?reason=deactivated"))
    // Sans exception, le proxy renvoyait vers /dashboard → aller-retour infini
    // avec les pages protégées (redirection constante établie en Mission 8).
    const location = res.headers.get("location")
    expect(location === null || !location.includes("/dashboard")).toBe(true)
  })

  it("authentifié + /auth/callback → /dashboard", async () => {
    currentUser = { id: "u-1" }
    const res = await proxy(req("/auth/callback"))
    expect(res.headers.get("location")).toContain("/dashboard")
  })
})
