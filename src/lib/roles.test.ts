import { describe, expect, it } from "vitest"

import { homePathForRole, isRole } from "@/lib/roles"

describe("roles", () => {
  it("accepte les 3 rôles du club", () => {
    expect(isRole("student")).toBe(true)
    expect(isRole("teacher")).toBe(true)
    expect(isRole("super_admin")).toBe(true)
  })

  it("refuse tout autre rôle (anti élévation)", () => {
    expect(isRole("admin")).toBe(false)
    expect(isRole("owner")).toBe(false)
    expect(isRole("")).toBe(false)
    expect(isRole(null)).toBe(false)
    expect(isRole(undefined)).toBe(false)
    expect(isRole(42)).toBe(false)
    expect(isRole({ role: "super_admin" })).toBe(false)
  })

  it("route chaque rôle vers son espace", () => {
    expect(homePathForRole("student")).toBe("/learn")
    expect(homePathForRole("teacher")).toBe("/teach")
    expect(homePathForRole("super_admin")).toBe("/admin")
    expect(homePathForRole(null)).toBe("/dashboard")
  })
})
