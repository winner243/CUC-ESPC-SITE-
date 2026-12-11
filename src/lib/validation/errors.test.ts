import { describe, expect, it } from "vitest"

import { describeAuthError, getFirstErrorMessage } from "@/lib/validation/errors"

describe("getFirstErrorMessage", () => {
  it("retourne null sur un résultat valide", () => {
    expect(getFirstErrorMessage({ success: true })).toBe(null)
  })

  it("retourne le premier message d'erreur Zod", () => {
    const result = {
      success: false as const,
      error: { issues: [{ message: "Email invalide." }, { message: "Autre." }] },
    }
    expect(getFirstErrorMessage(result)).toBe("Email invalide.")
  })

  it("retourne un message générique si aucune issue", () => {
    const result = { success: false as const, error: { issues: [] } }
    expect(getFirstErrorMessage(result)).toBe("Données invalides.")
  })
})

describe("describeAuthError", () => {
  it("mappe les codes connus vers des messages sûrs", () => {
    expect(describeAuthError({ code: "invalid_credentials" })).toBe("Identifiants incorrects.")
    expect(describeAuthError({ code: "user_already_exists" })).toContain("existe déjà")
    expect(describeAuthError({ code: "email_not_confirmed" })).toContain("non confirmée")
  })

  it("retourne un message générique pour tout code inconnu (aucune fuite)", () => {
    expect(describeAuthError({ code: "some_internal_detail" })).toBe(
      "Une erreur est survenue. Réessayez plus tard."
    )
    expect(describeAuthError(null)).toBe("Une erreur est survenue. Réessayez plus tard.")
    expect(describeAuthError(new Error("stack trace interne"))).toBe(
      "Une erreur est survenue. Réessayez plus tard."
    )
  })
})
