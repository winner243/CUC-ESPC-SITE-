import { describe, expect, it } from "vitest"

import {
  getStudentProfile,
  getPublishedLesson,
  hasValidEnrollment,
  isEnrolledInCourse,
  listMySubmissions,
  listPublishedCourses,
  listPublishedExercises,
  submitAnswer,
} from "@/lib/learn/learn.service"
import { makeFakeSupabase } from "@/lib/admin/test-utils"

const ACTOR = "11111111-1111-4111-8111-111111111111"
const EXERCISE_ID = "44444444-4444-4444-8444-444444444444"

describe("learn.service — espace apprenant", () => {
  describe("getStudentProfile (module STUDENTS)", () => {
    it("renvoie le profil avec l'identifiant membre", async () => {
      const fake = makeFakeSupabase({
        profiles: [
          {
            data: {
              id: ACTOR,
              full_name: "Amina",
              member_code: "EC-2026-000001",
              role: "student",
              is_active: true,
              created_at: "2026-01-01T00:00:00Z",
            },
            error: null,
          },
        ],
      })
      const { profile, error } = await getStudentProfile(fake as never, ACTOR)
      expect(error).toBeUndefined()
      expect(profile?.member_code).toBe("EC-2026-000001")
      expect(profile?.is_active).toBe(true)
    })

    it("signale un échec de chargement (pas de faux profil)", async () => {
      const fake = makeFakeSupabase({
        profiles: [{ data: null, error: { message: "boom" } }],
      })
      const { profile, error } = await getStudentProfile(fake as never, ACTOR)
      expect(profile).toBeNull()
      expect(error).toBeTruthy()
    })
  })

  describe("listPublishedCourses (module COURSES)", () => {
    it("filtre explicitement status = published (défense en profondeur)", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: [], error: null }],
      })
      await listPublishedCourses(fake as never)
      const eqCall = fake._log.find((c) => c.table === "courses" && c.method === "eq")
      expect(eqCall?.args).toEqual(["status", "published"])
    })
  })

  describe("listPublishedExercises (module EXERCICES — R2)", () => {
    it("ne joint JAMAIS la table des corrigés", async () => {
      const fake = makeFakeSupabase({
        exercises: [{ data: [], error: null }],
      })
      await listPublishedExercises(fake as never, EXERCISE_ID)
      const tables = fake._log.map((c) => c.table)
      expect(tables).not.toContain("exercise_answer_keys")
      // Sélecteur sans aucune colonne de corrigé.
      const select = fake._log.find((c) => c.method === "select")
      expect(String(select?.args[0])).not.toContain("answer_key")
    })

    it("filtre status = published", async () => {
      const fake = makeFakeSupabase({
        exercises: [{ data: [], error: null }],
      })
      await listPublishedExercises(fake as never, EXERCISE_ID)
      const statuses = fake._log
        .filter((c) => c.method === "eq")
        .map((c) => c.args)
      expect(statuses).toContainEqual(["status", "published"])
    })
  })

  describe("getPublishedLesson (module LESSONS)", () => {
    it("refuse une leçon non trouvée (brouillon filtré par la RLS/filtres)", async () => {
      const fake = makeFakeSupabase({
        lessons: [{ data: null, error: null }],
      })
      const { lesson } = await getPublishedLesson(fake as never, EXERCISE_ID)
      expect(lesson).toBeNull()
    })

    it("refuse une leçon publiée d'un cours en brouillon", async () => {
      const fake = makeFakeSupabase({
        lessons: [
          {
            data: {
              id: EXERCISE_ID,
              title: "L",
              content: null,
              position: 1,
              course_id: "55555555-5555-4555-8555-555555555555",
              course: { title: "Cours", status: "draft" },
            },
            error: null,
          },
        ],
      })
      const { lesson } = await getPublishedLesson(fake as never, EXERCISE_ID)
      expect(lesson).toBeNull()
    })
  })

  describe("submitAnswer (module SUBMISSIONS — D2)", () => {
    it("refuse une entrée vide (Zod) sans requête", async () => {
      const fake = makeFakeSupabase({})
      const result = await submitAnswer(fake as never, ACTOR, {
        exerciseId: EXERCISE_ID,
        answer: {},
      })
      expect(result.error).toBeTruthy()
      expect(fake._log).toHaveLength(0)
    })

    it("refuse un exercice non publié (contenu non accessible)", async () => {
      const fake = makeFakeSupabase({
        exercises: [{ data: null, error: null }],
      })
      const result = await submitAnswer(fake as never, ACTOR, {
        exerciseId: EXERCISE_ID,
        answer: { text: "bonjour" },
      })
      expect(result.error).toContain("pas disponible")
      expect(fake._log.some((c) => c.table === "submissions")).toBe(false)
    })

    it("insère la soumission pour l'apprenant connecté (jamais un autre)", async () => {
      // Adaptation F2 (7.4) : le portail d'inscription exige désormais une
      // inscription valide — mock de la chaîne cours + inscription active.
      const fake = makeFakeSupabase({
        exercises: [
          {
            data: {
              id: EXERCISE_ID,
              status: "published",
              lessons: {
                status: "published",
                courses: {
                  status: "published",
                  program_id: "22222222-4444-4444-8444-444444444444",
                  level_id: "33333333-4444-4444-8444-444444444444",
                },
              },
            },
            error: null,
          },
        ],
        enrollments: [
          { data: [{ id: "66666666-4444-4444-8444-444444444444" }], error: null },
        ],
        submissions: [{ data: null, error: null }],
      })
      const result = await submitAnswer(fake as never, ACTOR, {
        exerciseId: EXERCISE_ID,
        answer: { text: "bonjour" },
      })
      expect(result.success).toBeTruthy()

      const insert = fake._log.find(
        (c) => c.table === "submissions" && c.method === "insert",
      )
      const row = insert?.args[0] as Record<string, unknown>
      expect(row.student_id).toBe(ACTOR)
      expect(row.exercise_id).toBe(EXERCISE_ID)
      // Aucune colonne de correction injectable par l'apprenant.
      expect(row).not.toHaveProperty("score")
      expect(row).not.toHaveProperty("feedback")
      expect(row).not.toHaveProperty("corrected_at")
      expect(row).not.toHaveProperty("corrected_by")
    })

    it("traduit un doublon (23505) en message de soumission unique définitive", async () => {
      // Adaptation F2 (7.4) : inscription valide mockée (portail d'inscription).
      const fake = makeFakeSupabase({
        exercises: [
          {
            data: {
              id: EXERCISE_ID,
              status: "published",
              lessons: {
                status: "published",
                courses: {
                  status: "published",
                  program_id: "22222222-4444-4444-8444-444444444444",
                  level_id: "33333333-4444-4444-8444-444444444444",
                },
              },
            },
            error: null,
          },
        ],
        enrollments: [
          { data: [{ id: "66666666-4444-4444-8444-444444444444" }], error: null },
        ],
        submissions: [
          { data: null, error: { code: "23505", message: "duplicate key" } },
        ],
      })
      const result = await submitAnswer(fake as never, ACTOR, {
        exerciseId: EXERCISE_ID,
        answer: { text: "bonjour" },
      })
      expect(result.error).toContain("unique et définitive")
      expect(result.success).toBeUndefined()
    })

    it("traduit un refus RLS (42501) en message d'accès refusé", async () => {
      // Adaptation F2 (7.4) : inscription valide mockée (portail d'inscription).
      const fake = makeFakeSupabase({
        exercises: [
          {
            data: {
              id: EXERCISE_ID,
              status: "published",
              lessons: {
                status: "published",
                courses: {
                  status: "published",
                  program_id: "22222222-4444-4444-8444-444444444444",
                  level_id: "33333333-4444-4444-8444-444444444444",
                },
              },
            },
            error: null,
          },
        ],
        enrollments: [
          { data: [{ id: "66666666-4444-4444-8444-444444444444" }], error: null },
        ],
        submissions: [
          { data: null, error: { code: "42501", message: "rls deny" } },
        ],
      })
      const result = await submitAnswer(fake as never, ACTOR, {
        exerciseId: EXERCISE_ID,
        answer: { text: "bonjour" },
      })
      expect(result.error).toContain("Accès refusé")
    })

    it("refuse la soumission sans inscription valide (F2, échec fermé)", async () => {
      // Nouveau test 7.4 : publication OK mais aucune inscription → refus,
      // AUCUNE insertion n'est tentée.
      const fake = makeFakeSupabase({
        exercises: [
          {
            data: {
              id: EXERCISE_ID,
              status: "published",
              lessons: {
                status: "published",
                courses: {
                  status: "published",
                  program_id: "22222222-4444-4444-8444-444444444444",
                  level_id: "33333333-4444-4444-8444-444444444444",
                },
              },
            },
            error: null,
          },
        ],
        enrollments: [{ data: [], error: null }],
      })
      const result = await submitAnswer(fake as never, ACTOR, {
        exerciseId: EXERCISE_ID,
        answer: { text: "bonjour" },
      })
      expect(result.error).toContain("Inscription requise")
      expect(fake._log.some((c) => c.table === "submissions")).toBe(false)
    })
  })

  describe("hasValidEnrollment / isEnrolledInCourse (F2)", () => {
    it("échec fermé : sans programme ou niveau, aucun accès (aucune requête)", async () => {
      const fake = makeFakeSupabase({})
      expect(await hasValidEnrollment(fake as never, ACTOR, null, null)).toBe(false)
      expect(await hasValidEnrollment(fake as never, ACTOR, "p1", null)).toBe(false)
      expect(fake._log).toHaveLength(0)
    })

    it("ne retient que les inscriptions active/completed de l'apprenant", async () => {
      const fake = makeFakeSupabase({
        enrollments: [{ data: [{ id: "e1" }], error: null }],
      })
      expect(await hasValidEnrollment(fake as never, ACTOR, "p1", "l1")).toBe(true)
      const eqs = fake._log.filter((c) => c.method === "eq").map((c) => c.args)
      expect(eqs).toContainEqual(["student_id", ACTOR])
      expect(eqs).toContainEqual(["program_id", "p1"])
      expect(eqs).toContainEqual(["level_id", "l1"])
      const inCall = fake._log.find((c) => c.method === "in")
      expect(inCall?.args).toEqual(["status", ["active", "completed"]])
    })

    it("cours sans programme/niveau : refus sans même interroger les inscriptions", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: { program_id: null, level_id: null }, error: null }],
      })
      expect(await isEnrolledInCourse(fake as never, ACTOR, "c1")).toBe(false)
      expect(fake._log.some((c) => c.table === "enrollments")).toBe(false)
    })

    it("erreur sur les inscriptions : refus (jamais d'accès par défaut)", async () => {
      const fake = makeFakeSupabase({
        courses: [
          { data: { program_id: "p1", level_id: "l1" }, error: null },
        ],
        enrollments: [{ data: null, error: { message: "boom" } }],
      })
      expect(await isEnrolledInCourse(fake as never, ACTOR, "c1")).toBe(false)
    })
  })

  describe("listMySubmissions (modules SUBMISSIONS / CORRECTIONS)", () => {
    it("dérive le statut de correction depuis corrected_at", async () => {
      const fake = makeFakeSupabase({
        submissions: [
          {
            data: [
              {
                id: "66666666-6666-4666-8666-666666666666",
                exercise_id: EXERCISE_ID,
                answer: { text: "a" },
                submitted_at: "2026-01-02T00:00:00Z",
                score: 80,
                feedback: "Bien",
                corrected_at: "2026-01-03T00:00:00Z",
              },
              {
                id: "77777777-7777-4777-8777-777777777777",
                exercise_id: EXERCISE_ID,
                answer: { text: "b" },
                submitted_at: "2026-01-04T00:00:00Z",
                score: null,
                feedback: null,
                corrected_at: null,
              },
            ],
            error: null,
          },
        ],
      })
      const { rows } = await listMySubmissions(fake as never, ACTOR)
      expect(rows[0].correction_status).toBe("corrected")
      expect(rows[1].correction_status).toBe("pending")
    })

    it("ne liste que les soumissions de l'apprenant", async () => {
      const fake = makeFakeSupabase({
        submissions: [{ data: [], error: null }],
      })
      await listMySubmissions(fake as never, ACTOR)
      const eq = fake._log.find(
        (c) => c.table === "submissions" && c.method === "eq",
      )
      expect(eq?.args).toEqual(["student_id", ACTOR])
    })
  })
})
