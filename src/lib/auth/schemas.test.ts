import { describe, expect, it } from "vitest"

import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signUpSchema,
} from "@/lib/auth/schemas"

describe("loginSchema", () => {
  it("accepte des identifiants valides", () => {
    const result = loginSchema.safeParse({
      email: "membre@club.co",
      password: "motdepasse",
    })
    expect(result.success).toBe(true)
  })

  it("refuse un email invalide", () => {
    expect(loginSchema.safeParse({ email: "pas-un-email", password: "x" }).success).toBe(false)
  })

  it("refuse un mot de passe vide", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false)
  })
})

describe("signUpSchema", () => {
  it("normalise l'email en minuscules", () => {
    const result = signUpSchema.safeParse({
      email: "  Membre@CLUB.co ",
      password: "motdepasse123",
      fullName: "Membre Test",
    })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.email).toBe("membre@club.co")
  })

  it("exige 8 caractères de mot de passe", () => {
    expect(
      signUpSchema.safeParse({ email: "a@b.co", password: "court", fullName: "Test" }).success
    ).toBe(false)
    expect(
      signUpSchema.safeParse({ email: "a@b.co", password: "12345678", fullName: "Test" }).success
    ).toBe(true)
  })

  it("borne le nom à 120 caractères", () => {
    expect(
      signUpSchema.safeParse({
        email: "a@b.co",
        password: "12345678",
        fullName: "x".repeat(121),
      }).success
    ).toBe(false)
  })

  it("n'accepte AUCUN champ de rôle (aucune élévation possible)", () => {
    // Le schéma est strict par défaut en Zod : un champ `role` supplémentaire
    // est ignoré côté serveur (actions.ts ne lit jamais formData.role).
    const result = signUpSchema.safeParse({
      email: "a@b.co",
      password: "12345678",
      fullName: "Test",
      role: "super_admin",
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect("role" in result.data).toBe(false)
    }
  })
})

describe("resetPasswordSchema", () => {
  it("exige la concordance des mots de passe", () => {
    expect(
      resetPasswordSchema.safeParse({ password: "12345678", confirmPassword: "12345678" }).success
    ).toBe(true)
    expect(
      resetPasswordSchema.safeParse({ password: "12345678", confirmPassword: "autre" }).success
    ).toBe(false)
  })
})

describe("forgotPasswordSchema", () => {
  it("valide l'email", () => {
    expect(forgotPasswordSchema.safeParse({ email: "a@b.co" }).success).toBe(true)
    expect(forgotPasswordSchema.safeParse({ email: "nope" }).success).toBe(false)
  })
})
