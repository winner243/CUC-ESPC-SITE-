import { describe, expect, it } from "vitest"

import { makeFakeSupabase } from "@/lib/admin/test-utils"
import {
  getLandingContent,
  updateLandingEntry,
  upsertSetting,
} from "@/lib/admin/content-settings.service"
import { AUDIT_ACTIONS, isValidAuditAction, recordAuditLog } from "@/lib/admin/audit"

const ACTOR = "99999991-9999-4999-8999-999999999999"

describe("landing & settings — modules G/H", () => {
  describe("getLandingContent", () => {
    it("décode les valeurs JSON stockées", async () => {
      const fake = makeFakeSupabase({
        landing_content: [
          {
            data: [
              { key: "hero_title", value: '"Bonjour"' },
              { key: "footer_text", value: '"Pied"' },
            ],
            error: null,
          },
        ],
      })
      const result = await getLandingContent(fake as never)
      expect(result.entries.hero_title).toBe("Bonjour")
      expect(result.entries.footer_text).toBe("Pied")
    })

    it("retourne une erreur explicite (pas de contenu inventé) en cas d'échec", async () => {
      const fake = makeFakeSupabase({
        landing_content: [{ data: null, error: { message: "down" } }],
      })
      const result = await getLandingContent(fake as never)
      expect(result.entries).toEqual({})
      expect(result.error).toBeTruthy()
    })
  })

  describe("updateLandingEntry", () => {
    it("refuse une clé hors liste blanche", async () => {
      const fake = makeFakeSupabase({})
      const result = await updateLandingEntry(fake as never, ACTOR, {
        key: "evil_key",
        value: "x",
      })
      expect(result.error).toBeTruthy()
      expect(fake._log).toHaveLength(0)
    })

    it("enregistre une clé valide avec audit", async () => {
      const fake = makeFakeSupabase({
        landing_content: [{ data: null, error: null }, { data: null, error: null }],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await updateLandingEntry(fake as never, ACTOR, {
        key: "hero_title",
        value: "Nouveau titre",
      })
      expect(result.success).toBeTruthy()
      expect(
        fake._log.some((c) => c.table === "landing_content" && c.method === "upsert"),
      ).toBe(true)
      expect(
        fake._log.some((c) => c.table === "audit_logs" && c.method === "insert"),
      ).toBe(true)
    })
  })

  describe("upsertSetting", () => {
    it("refuse une valeur non JSON (aucune écriture)", async () => {
      const fake = makeFakeSupabase({})
      const result = await upsertSetting(fake as never, ACTOR, {
        key: "club_name",
        value: "{pas json",
      })
      expect(result.error).toContain("JSON")
      expect(fake._log).toHaveLength(0)
    })

    it("enregistre un paramètre JSON avec audit", async () => {
      const fake = makeFakeSupabase({
        settings: [{ data: null, error: null }, { data: null, error: null }],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await upsertSetting(fake as never, ACTOR, {
        key: "club_name",
        value: '"English Club"',
      })
      expect(result.success).toBeTruthy()
      const upsert = fake._log.find((c) => c.table === "settings" && c.method === "upsert")
      expect(upsert).toBeDefined()
      // La valeur est parsée (JSON) avant écriture.
      expect((upsert?.args[0] as { value: unknown }).value).toBe("English Club")
    })
  })
})

describe("audit (module I)", () => {
  it("liste blanche des actions : format domaine.action (soulignements OK)", () => {
    for (const action of AUDIT_ACTIONS) {
      expect(action).toMatch(/^[a-z0-9]+(\.[a-z0-9_]+)+$/)
    }
  })

  it("refuse une action inconnue (pas d'insertion fantôme)", async () => {
    const fake = makeFakeSupabase({ audit_logs: [{ data: null, error: null }] })
    await recordAuditLog(fake as never, {
      actorId: ACTOR,
      action: "not.an.allowed.action",
    })
    expect(fake._log).toHaveLength(0)
  })

  it("écrit une action valide", async () => {
    const fake = makeFakeSupabase({ audit_logs: [{ data: null, error: null }] })
    await recordAuditLog(fake as never, {
      actorId: ACTOR,
      action: "user.activated",
      resourceType: "profile",
      resourceId: ACTOR,
    })
    expect(
      fake._log.some((c) => c.table === "audit_logs" && c.method === "insert"),
    ).toBe(true)
  })

  it("ne journalise rien sans acteur (pas de fausse trace)", async () => {
    const fake = makeFakeSupabase({ audit_logs: [{ data: null, error: null }] })
    await recordAuditLog(fake as never, { actorId: "", action: "user.activated" })
    expect(fake._log).toHaveLength(0)
  })

  it("isValidAuditAction discrimine correctement", () => {
    expect(isValidAuditAction("course.created")).toBe(true)
    expect(isValidAuditAction("DROP TABLE")).toBe(false)
  })
})
