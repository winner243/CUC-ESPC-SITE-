import { describe, expect, it, vi } from "vitest"

import { makeFakeSupabase } from "@/lib/admin/test-utils"
import {
  createTeacherAccount,
  listUsers,
  setUserActive,
  setUserRole,
} from "@/lib/admin/users.service"

const ACTOR = "99999991-9999-4999-8999-999999999999"
const TARGET = "99999992-9999-4999-8999-999999999999"

describe("users.service — module A", () => {
  describe("listUsers", () => {
    it("refuse des filtres invalides (jamais de faux succès)", async () => {
      const fake = makeFakeSupabase({ profiles: [] })
      const result = await listUsers(fake as never, { role: "invalid" })
      expect(result.users).toHaveLength(0)
      expect(result.error).toBe("Filtres invalides.")
    })

    it("retourne les utilisateurs mappés", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          {
            data: [
              {
                id: TARGET,
                full_name: "Test",
                role: "student",
                member_code: "EC-2026-000001",
                is_active: true,
                created_at: "2026-01-01T00:00:00Z",
                auth_user: { email: "test@club.co" },
              },
            ],
            error: null,
          },
        ],
      })
      const result = await listUsers(fake as never, {})
      expect(result.error).toBeUndefined()
      expect(result.users).toHaveLength(1)
      expect(result.users[0]).toMatchObject({
        id: TARGET,
        memberCode: "EC-2026-000001",
        isActive: true,
        email: "test@club.co",
      })
    })

    it("signale une erreur de lecture sans inventer de données", async () => {
      const fake = makeFakeSupabase({
        profiles: [{ data: null, error: { message: "boom" } }],
      })
      const result = await listUsers(fake as never, {})
      expect(result.users).toHaveLength(0)
      expect(result.error).toBeTruthy()
    })
  })

  describe("setUserActive — activation/désactivation", () => {
    it("interdit l'auto-désactivation", async () => {
      const fake = makeFakeSupabase({})
      const result = await setUserActive(fake as never, ACTOR, {
        userId: ACTOR,
        active: false,
      })
      expect(result.error).toContain("propre compte")
      expect(result.success).toBeUndefined()
    })

    it("interdit de désactiver le dernier super_admin actif", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: { role: "super_admin" }, error: null }, // cible
          { data: null, error: null, count: 1 }, // comptage admins actifs
        ],
      })
      const result = await setUserActive(fake as never, ACTOR, {
        userId: TARGET,
        active: false,
      })
      expect(result.error).toContain("dernier super_admin")
    })

    it("désactive un apprenant et journalise l'audit", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: { role: "student" }, error: null }, // cible
          { data: null, error: null }, // update
          { data: null, error: null }, // insert audit
        ],
      })
      const result = await setUserActive(fake as never, ACTOR, {
        userId: TARGET,
        active: false,
      })
      expect(result.success).toContain("désactivé")
      const auditInsert = fake._log.find((c) => c.table === "audit_logs" && c.method === "insert")
      expect(auditInsert).toBeDefined()
    })

    it("réactive un compte", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: null, error: null }, // update
          { data: null, error: null }, // audit
        ],
      })
      const result = await setUserActive(fake as never, ACTOR, {
        userId: TARGET,
        active: true,
      })
      expect(result.success).toContain("activé")
    })

    it("retourne une erreur (pas de faux succès) si l'update échoue", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: { role: "student" }, error: null },
          { data: null, error: { message: "db down" } },
          { data: null, error: null },
        ],
      })
      const result = await setUserActive(fake as never, ACTOR, {
        userId: TARGET,
        active: false,
      })
      expect(result.error).toBeTruthy()
      expect(result.success).toBeUndefined()
    })
  })

  describe("setUserActive — bannissement GoTrue (E-24)", () => {
    const makeAdmin = (error: { message: string } | null = null) => {
      const updateUserById = vi.fn(async () => ({ data: null, error }))
      return { client: { auth: { admin: { updateUserById } } } as never, updateUserById }
    }

    it("désactive : bannissement AVANT la mise à jour du profil", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: { role: "student" }, error: null }, // rôle de la cible
          { data: null, error: null }, // update is_active
          { data: null, error: null }, // audit
        ],
      })
      const admin = makeAdmin()
      const result = await setUserActive(
        fake as never,
        ACTOR,
        { userId: TARGET, active: false },
        admin.client,
      )
      expect(result.success).toContain("désactivé")
      expect(admin.updateUserById).toHaveBeenCalledWith(TARGET, {
        ban_duration: "876000h",
      })
    })

    it("réactive : levée du bannissement", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: null, error: null }, // update is_active
          { data: null, error: null }, // audit
        ],
      })
      const admin = makeAdmin()
      const result = await setUserActive(
        fake as never,
        ACTOR,
        { userId: TARGET, active: true },
        admin.client,
      )
      expect(result.success).toContain("activé")
      expect(admin.updateUserById).toHaveBeenCalledWith(TARGET, {
        ban_duration: "none",
      })
    })

    it("échec du bannissement : erreur, profil JAMAIS modifié (pas de faux succès)", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: { role: "student" }, error: null }, // rôle de la cible
          { data: null, error: null }, // audit « failed »
        ],
      })
      const admin = makeAdmin({ message: "ban unavailable" })
      const result = await setUserActive(
        fake as never,
        ACTOR,
        { userId: TARGET, active: false },
        admin.client,
      )
      expect(result.error).toBeTruthy()
      expect(result.success).toBeUndefined()
      expect(
        fake._log.filter((c) => c.table === "profiles" && c.method === "update"),
      ).toHaveLength(0)
    })
  })

  describe("setUserRole — gestion des administrateurs", () => {
    it("interdit l'auto-dégradation super_admin", async () => {
      const fake = makeFakeSupabase({
        profiles: [{ data: { role: "super_admin", is_active: true }, error: null }],
      })
      const result = await setUserRole(fake as never, ACTOR, {
        userId: ACTOR,
        role: "teacher",
      })
      expect(result.error).toContain("propre rôle")
    })

    it("interdit de dégrader le dernier super_admin actif", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: { role: "super_admin", is_active: true }, error: null }, // cible
          { data: null, error: null, count: 1 }, // comptage
        ],
      })
      const result = await setUserRole(fake as never, ACTOR, {
        userId: TARGET,
        role: "teacher",
      })
      expect(result.error).toContain("dernier super_admin")
    })

    it("refuse un utilisateur introuvable", async () => {
      const fake = makeFakeSupabase({
        profiles: [{ data: null, error: null }],
      })
      const result = await setUserRole(fake as never, ACTOR, {
        userId: TARGET,
        role: "teacher",
      })
      expect(result.error).toContain("introuvable")
    })

    it("autorise une promotion teacher → super_admin avec audit", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          { data: { role: "teacher", is_active: true }, error: null }, // cible
          { data: null, error: null }, // update
          { data: null, error: null }, // audit
        ],
      })
      const result = await setUserRole(fake as never, ACTOR, {
        userId: TARGET,
        role: "super_admin",
      })
      expect(result.success).toContain("super_admin")
      const auditInsert = fake._log.find((c) => c.table === "audit_logs" && c.method === "insert")
      expect(auditInsert).toBeDefined()
    })
  })

  describe("createTeacherAccount (service_role, serveur seulement)", () => {
    it("refuse une entrée invalide sans toucher au client admin", async () => {
      const admin = makeFakeSupabase({})
      const server = makeFakeSupabase({})
      const result = await createTeacherAccount(
        admin as never,
        server as never,
        ACTOR,
        { email: "pas-un-email", fullName: "Prof" },
      )
      expect(result.error).toBeTruthy()
      expect(admin._log).toHaveLength(0)
    })

    it("crée le compte avec le rôle teacher dans app_metadata (serveur), pas user_metadata (D4)", async () => {
      const admin = makeFakeSupabase({})
      const server = makeFakeSupabase({ audit_logs: [{ data: null, error: null }] })
      const result = await createTeacherAccount(
        admin as never,
        server as never,
        ACTOR,
        { email: "prof@club.co", fullName: "Prof Test" },
      )
      expect(result.success).toBeTruthy()
      const createCall = admin._log.find((c) => c.method === "createUser")
      expect(createCall).toBeDefined()
      const attrs = createCall?.args[0] as {
        user_metadata: { role?: string }
        app_metadata: { role: string }
      }
      expect(attrs.app_metadata.role).toBe("teacher")
      expect(attrs.user_metadata.role).toBeUndefined()
    })

    it("traduit un email existant en message sûr (pas de détail technique)", async () => {
      const admin = makeFakeSupabase({
        "auth.admin": [{ data: null, error: { code: "email_exists", message: "raw pg error" } }],
      })
      const server = makeFakeSupabase({ audit_logs: [{ data: null, error: null }] })
      const result = await createTeacherAccount(
        admin as never,
        server as never,
        ACTOR,
        { email: "prof@club.co", fullName: "Prof Test" },
      )
      expect(result.error).toContain("existe déjà")
      expect(result.error).not.toContain("raw pg error")
    })
  })
})
