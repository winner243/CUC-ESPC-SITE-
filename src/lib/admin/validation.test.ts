import { describe, expect, it } from "vitest"

import {
  correctSubmissionSchema,
  createEnrollmentSchema,
  createExerciseSchema,
  createLessonSchema,
  createTeacherSchema,
  LANDING_KEYS,
  searchUsersSchema,
  submitAnswerSchema,
  updateExerciseSchema,
  updateLandingSchema,
  updateSettingSchema,
} from "@/lib/admin/validation"

describe("validation admin (Zod)", () => {
  describe("searchUsersSchema", () => {
    it("accepte des filtres vides (défauts)", () => {
      const result = searchUsersSchema.safeParse({})
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.search).toBe("")
    })

    it("refuse un rôle hors catalogue", () => {
      expect(searchUsersSchema.safeParse({ role: "hacker" }).success).toBe(false)
    })

    it("refuse un statut invalide", () => {
      expect(searchUsersSchema.safeParse({ status: "zombie" }).success).toBe(false)
    })
  })

  describe("createEnrollmentSchema", () => {
    it("accepte une inscription valide", () => {
      const result = createEnrollmentSchema.safeParse({
        studentId: "22222222-2222-4222-8222-222222222222",
        programId: "33333333-3333-4333-8333-333333333333",
        levelId: "44444444-4444-4444-8444-444444444444",
      })
      expect(result.success).toBe(true)
    })

    it("refuse un statut hors liste", () => {
      const result = createEnrollmentSchema.safeParse({
        studentId: "22222222-2222-4222-8222-222222222222",
        programId: "33333333-3333-4333-8333-333333333333",
        levelId: "44444444-4444-4444-8444-444444444444",
        status: "expired",
      })
      expect(result.success).toBe(false)
    })

    it("refuse des UUID invalides", () => {
      expect(
        createEnrollmentSchema.safeParse({
          studentId: "pas-un-uuid",
          programId: "33333333-3333-4333-8333-333333333333",
          levelId: "44444444-4444-4444-8444-444444444444",
        }).success,
      ).toBe(false)
    })
  })

  describe("correctSubmissionSchema (protection corrigés)", () => {
    it("accepte une note de 0 à 100", () => {
      expect(
        correctSubmissionSchema.safeParse({
          submissionId: "55555555-5555-4555-8555-555555555555",
          score: 0,
        }).success,
      ).toBe(true)
      expect(
        correctSubmissionSchema.safeParse({
          submissionId: "55555555-5555-4555-8555-555555555555",
          score: 100,
        }).success,
      ).toBe(true)
    })

    it("refuse une note hors bornes", () => {
      expect(
        correctSubmissionSchema.safeParse({
          submissionId: "55555555-5555-4555-8555-555555555555",
          score: -1,
        }).success,
      ).toBe(false)
      expect(
        correctSubmissionSchema.safeParse({
          submissionId: "55555555-5555-4555-8555-555555555555",
          score: 101,
        }).success,
      ).toBe(false)
    })

    it("refuse une note non numérique", () => {
      expect(
        correctSubmissionSchema.safeParse({
          submissionId: "55555555-5555-4555-8555-555555555555",
          score: "abc",
        }).success,
      ).toBe(false)
    })
  })

  describe("createTeacherSchema", () => {
    it("normalise l'email et valide le nom", () => {
      const result = createTeacherSchema.safeParse({
        email: "  Prof@CLUB.co ",
        fullName: "Prof Test",
      })
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.email).toBe("prof@club.co")
    })

    it("refuse un nom trop court", () => {
      expect(
        createTeacherSchema.safeParse({ email: "a@b.co", fullName: "X" }).success,
      ).toBe(false)
    })
  })

  describe("updateLandingSchema (module G)", () => {
    it("accepte une clé de la liste blanche", () => {
      expect(updateLandingSchema.safeParse({ key: "hero_title", value: "Bonjour" }).success).toBe(
        true,
      )
    })

    it("refuse une clé hors liste blanche (écriture libre interdite)", () => {
      expect(
        updateLandingSchema.safeParse({ key: "malicious_key", value: "x" }).success,
      ).toBe(false)
      expect(
        updateLandingSchema.safeParse({ key: "__proto__", value: "x" }).success,
      ).toBe(false)
    })

    it("liste blanche non vide", () => {
      expect(LANDING_KEYS.length).toBeGreaterThan(0)
    })
  })

  describe("updateSettingSchema (module H)", () => {
    it("accepte une valeur JSON valide", () => {
      expect(
        updateSettingSchema.safeParse({ key: "club_name", value: '"English Club"' }).success,
      ).toBe(true)
      expect(updateSettingSchema.safeParse({ key: "flags", value: '{"a":1}' }).success).toBe(true)
    })

    it("refuse une valeur non JSON", () => {
      expect(
        updateSettingSchema.safeParse({ key: "club_name", value: "{pas json" }).success,
      ).toBe(false)
    })

    it("refuse une clé avec caractères spéciaux", () => {
      expect(updateSettingSchema.safeParse({ key: "bad key!", value: "1" }).success).toBe(false)
    })
  })

  // --- PROMPT 4 : publication + types de questions + soumission -------------

  describe("createLessonSchema (module LESSONS — publication)", () => {
    it("crée en brouillon par défaut (publication délibérée)", () => {
      const result = createLessonSchema.safeParse({
        courseId: "55555555-5555-4555-8555-555555555555",
        title: "Leçon 1",
      })
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.status).toBe("draft")
    })

    it("accepte une publication explicite", () => {
      const result = createLessonSchema.safeParse({
        courseId: "55555555-5555-4555-8555-555555555555",
        title: "Leçon 1",
        status: "published",
      })
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.status).toBe("published")
    })

    it("refuse un statut hors catalogue", () => {
      expect(
        createLessonSchema.safeParse({
          courseId: "55555555-5555-4555-8555-555555555555",
          title: "Leçon 1",
          status: "archived",
        }).success,
      ).toBe(false)
    })
  })

  describe("createExerciseSchema (module EXERCICES — D4)", () => {
    const base = {
      lessonId: "66666666-6666-4666-8666-666666666666",
      title: "Exercice 1",
    }

    it("exige une question dans l'énoncé", () => {
      expect(createExerciseSchema.safeParse({ ...base, statement: {} }).success).toBe(false)
      expect(
        createExerciseSchema.safeParse({
          ...base,
          statement: { question: "Quelle est la réponse ?" },
        }).success,
      ).toBe(true)
    })

    it("exige au moins 2 options pour un choix unique", () => {
      expect(
        createExerciseSchema.safeParse({
          ...base,
          questionType: "choice",
          statement: { question: "Q", options: ["A"] },
        }).success,
      ).toBe(false)
      expect(
        createExerciseSchema.safeParse({
          ...base,
          questionType: "choice",
          statement: { question: "Q", options: ["A", "B"] },
        }).success,
      ).toBe(true)
    })

    it("exige des options pour les choix multiples", () => {
      expect(
        createExerciseSchema.safeParse({
          ...base,
          questionType: "multiple",
          statement: { question: "Q" },
        }).success,
      ).toBe(false)
    })

    it("n'exige pas d'options pour vrai/faux ni texte libre", () => {
      expect(
        createExerciseSchema.safeParse({
          ...base,
          questionType: "true_false",
          statement: { question: "Q" },
        }).success,
      ).toBe(true)
      expect(
        createExerciseSchema.safeParse({
          ...base,
          questionType: "text",
          statement: { question: "Q" },
        }).success,
      ).toBe(true)
    })

    it("refuse un type de question hors des 4 types simples", () => {
      expect(
        createExerciseSchema.safeParse({
          ...base,
          questionType: "essay",
          statement: { question: "Q" },
        }).success,
      ).toBe(false)
    })

    it("crée en brouillon par défaut", () => {
      const result = createExerciseSchema.safeParse({
        ...base,
        statement: { question: "Q" },
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.status).toBe("draft")
        expect(result.data.questionType).toBe("text")
      }
    })
  })

  describe("updateExerciseSchema (mise à jour partielle)", () => {
    it("accepte une mise à jour sans énoncé (titre seul)", () => {
      expect(
        updateExerciseSchema.safeParse({
          id: "44444444-4444-4444-8444-444444444444",
          title: "Nouveau titre",
        }).success,
      ).toBe(true)
    })

    it("valide la structure si l'énoncé est renvoyé", () => {
      expect(
        updateExerciseSchema.safeParse({
          id: "44444444-4444-4444-8444-444444444444",
          statement: {},
        }).success,
      ).toBe(false)
    })
  })

  describe("submitAnswerSchema (module SUBMISSIONS — D2)", () => {
    it("accepte une réponse structurée non vide", () => {
      expect(
        submitAnswerSchema.safeParse({
          exerciseId: "44444444-4444-4444-8444-444444444444",
          answer: { text: "bonjour" },
        }).success,
      ).toBe(true)
    })

    it("refuse une réponse vide", () => {
      expect(
        submitAnswerSchema.safeParse({
          exerciseId: "44444444-4444-4444-8444-444444444444",
          answer: {},
        }).success,
      ).toBe(false)
    })

    it("refuse un identifiant d'exercice invalide", () => {
      expect(
        submitAnswerSchema.safeParse({
          exerciseId: "pas-un-uuid",
          answer: { text: "x" },
        }).success,
      ).toBe(false)
    })

    it("n'accepte aucune colonne de correction dans l'entrée", () => {
      const result = submitAnswerSchema.safeParse({
        exerciseId: "44444444-4444-4444-8444-444444444444",
        answer: { text: "x" },
        score: 100,
        feedback: "auto-note",
      })
      // Zod : clés supplémentaires retirées (pas d'erreur, jamais transmises).
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data).not.toHaveProperty("score")
        expect(result.data).not.toHaveProperty("feedback")
      }
    })
  })
})
