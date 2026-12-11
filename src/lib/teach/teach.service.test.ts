import { describe, expect, it } from "vitest"

import { makeFakeSupabase } from "@/lib/admin/test-utils"
import {
  correctSubmissionAsTeacher,
  createMyCourse,
  createMyLesson,
  getSubmissionDetail,
  listSubmissionsToCorrect,
  updateMyCourse,
  uploadMediaForTeacher,
} from "@/lib/teach/teach.service"

const TEACHER = "22222222-2222-4222-8222-222222222222"
const OTHER_TEACHER = "33333333-3333-4333-8333-333333333333"
const COURSE_ID = "55555555-5555-4555-8555-555555555555"
const SUBMISSION_ID = "77777777-7777-4777-8777-777777777777"

describe("teach.service — espace professeur", () => {
  describe("createMyCourse (module COURSES)", () => {
    it("FORCE teacher_id à l'acteur, quel que soit le champ reçu", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: null, error: null }],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await createMyCourse(fake as never, TEACHER, {
        title: "Anglais A2",
        teacherId: OTHER_TEACHER, // tentative d'attribution à autrui : ignorée
      })
      expect(result.success).toBeTruthy()

      const insert = fake._log.find(
        (c) => c.table === "courses" && c.method === "insert",
      )
      const row = insert?.args[0] as Record<string, unknown>
      expect(row.teacher_id).toBe(TEACHER)
      expect(row.teacher_id).not.toBe(OTHER_TEACHER)
    })

    it("refuse un titre invalide (Zod) sans requête", async () => {
      const fake = makeFakeSupabase({})
      const result = await createMyCourse(fake as never, TEACHER, { title: "A" })
      expect(result.error).toBeTruthy()
      expect(fake._log).toHaveLength(0)
    })
  })

  describe("updateMyCourse — jamais de faux succès", () => {
    it("signale un échec quand 0 ligne est mise à jour (RLS silencieuse)", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: [], error: null }], // 0 ligne : cours d'autrui
      })
      const result = await updateMyCourse(fake as never, TEACHER, {
        id: COURSE_ID,
        title: "Titre usurpé",
      })
      expect(result.error).toContain("ne vous appartenant pas")
      expect(result.success).toBeUndefined()
      // Aucune écriture d'audit sur un échec.
      expect(fake._log.some((c) => c.table === "audit_logs")).toBe(false)
    })

    it("journalise l'audit quand la mise à jour touche le bon cours", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: [{ id: COURSE_ID }], error: null }],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await updateMyCourse(fake as never, TEACHER, {
        id: COURSE_ID,
        status: "published",
      })
      expect(result.success).toContain("publié")

      const audit = fake._log.find((c) => c.table === "audit_logs")
      expect(audit).toBeDefined()
    })

    it("exige l'appartenance (eq teacher_id = acteur) dans l'UPDATE", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: [{ id: COURSE_ID }], error: null }],
        audit_logs: [{ data: null, error: null }],
      })
      await updateMyCourse(fake as never, TEACHER, { id: COURSE_ID, title: "Nouveau titre" })
      const eqCalls = fake._log
        .filter((c) => c.table === "courses" && c.method === "eq")
        .map((c) => c.args)
      expect(eqCalls).toContainEqual(["teacher_id", TEACHER])
    })
  })

  describe("createMyLesson (module LESSONS)", () => {
    it("refuse la création sur un cours qui n'est pas le sien", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: null, error: null }], // ownership : introuvable
      })
      const result = await createMyLesson(fake as never, TEACHER, {
        courseId: COURSE_ID,
        title: "Leçon 1",
      })
      expect(result.error).toContain("ne vous appartenant pas")
      expect(fake._log.some((c) => c.table === "lessons" && c.method === "insert")).toBe(
        false,
      )
    })

    it("crée la leçon sur son propre cours", async () => {
      const fake = makeFakeSupabase({
        courses: [{ data: { id: COURSE_ID }, error: null }],
        lessons: [{ data: null, error: null }],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await createMyLesson(fake as never, TEACHER, {
        courseId: COURSE_ID,
        title: "Leçon 1",
        position: 1,
      })
      expect(result.success).toBeTruthy()

      const insert = fake._log.find(
        (c) => c.table === "lessons" && c.method === "insert",
      )
      const row = insert?.args[0] as Record<string, unknown>
      expect(row.status).toBe("draft") // publication délibérée (D)
    })
  })

  describe("correctSubmissionAsTeacher (module CORRECTIONS)", () => {
    it("refuse de corriger le travail d'un autre professeur", async () => {
      const fake = makeFakeSupabase({
        submissions: [
          {
            data: {
              id: SUBMISSION_ID,
              score: null,
              exercise: { lesson: { course: { teacher_id: OTHER_TEACHER } } },
            },
            error: null,
          },
        ],
      })
      const result = await correctSubmissionAsTeacher(fake as never, TEACHER, {
        submissionId: SUBMISSION_ID,
        score: 90,
      })
      expect(result.error).toContain("ne vous appartenant pas")
      expect(
        fake._log.some((c) => c.table === "submissions" && c.method === "update"),
      ).toBe(false)
    })

    it("écrit la correction et journalise submission.corrected", async () => {
      const fake = makeFakeSupabase({
        submissions: [
          {
            data: {
              id: SUBMISSION_ID,
              score: 40,
              exercise: { lesson: { course: { teacher_id: TEACHER } } },
            },
            error: null,
          },
          { data: null, error: null }, // update
        ],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await correctSubmissionAsTeacher(fake as never, TEACHER, {
        submissionId: SUBMISSION_ID,
        score: 90,
        feedback: "Bon travail",
      })
      expect(result.success).toBeTruthy()

      const update = fake._log.find(
        (c) => c.table === "submissions" && c.method === "update",
      )
      const row = update?.args[0] as Record<string, unknown>
      expect(row.score).toBe(90)
      expect(row.corrected_by).toBe(TEACHER)
      expect(row.corrected_at).toBeTruthy()

      const audit = fake._log.find((c) => c.table === "audit_logs")
      const auditRow = audit?.args[0] as Record<string, unknown>
      expect(auditRow.action).toBe("submission.corrected")
    })

    it("refuse une note hors bornes (Zod) sans requête", async () => {
      const fake = makeFakeSupabase({})
      const result = await correctSubmissionAsTeacher(fake as never, TEACHER, {
        submissionId: SUBMISSION_ID,
        score: 150,
      })
      expect(result.error).toBeTruthy()
      expect(fake._log).toHaveLength(0)
    })
  })

  describe("listSubmissionsToCorrect (module TEACHERS)", () => {
    it("ne garde que les soumissions des cours du professeur (filtre rejoué)", async () => {
      const fake = makeFakeSupabase({
        submissions: [
          {
            data: [
              {
                id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                exercise_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
                student_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                answer: { text: "a" },
                submitted_at: "2026-01-01T00:00:00Z",
                score: null,
                feedback: null,
                corrected_at: null,
                exercise: {
                  title: "Exo",
                  question_type: "text",
                  statement: { question: "Q" },
                  lesson: { title: "L", course: { title: "Mien", teacher_id: TEACHER } },
                },
                student: { full_name: "Amina", member_code: "EC-2026-000001" },
              },
              {
                id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                exercise_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
                student_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
                answer: { text: "b" },
                submitted_at: "2026-01-02T00:00:00Z",
                score: null,
                feedback: null,
                corrected_at: null,
                exercise: {
                  title: "Exo 2",
                  question_type: "text",
                  statement: { question: "Q2" },
                  lesson: {
                    title: "L2",
                    course: { title: "D'autrui", teacher_id: OTHER_TEACHER },
                  },
                },
                student: { full_name: "Bruno", member_code: "EC-2026-000002" },
              },
            ],
            error: null,
          },
        ],
      })
      const { rows } = await listSubmissionsToCorrect(fake as never, TEACHER)
      expect(rows).toHaveLength(1)
      expect(rows[0].id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
    })
  })

  describe("getSubmissionDetail (module CORRECTIONS)", () => {
    it("répond « introuvable » pour une soumission d'autrui (sans corrigé)", async () => {
      const fake = makeFakeSupabase({
        submissions: [
          {
            data: {
              id: SUBMISSION_ID,
              exercise_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              exercise: {
                lesson: { course: { teacher_id: OTHER_TEACHER } },
              },
            },
            error: null,
          },
        ],
      })
      const { submission, answerKey, error } = await getSubmissionDetail(
        fake as never,
        TEACHER,
        SUBMISSION_ID,
      )
      expect(submission).toBeNull()
      expect(answerKey).toBeNull()
      expect(error).toContain("introuvable")
      // Le corrigé n'est même pas interrogé.
      expect(fake._log.some((c) => c.table === "exercise_answer_keys")).toBe(false)
    })

    it("renvoie la soumission ET le corrigé attendu pour son propre cours", async () => {
      const fake = makeFakeSupabase({
        submissions: [
          {
            data: {
              id: SUBMISSION_ID,
              exercise_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              answer: { text: "réponse" },
              exercise: { lesson: { course: { teacher_id: TEACHER } } },
            },
            error: null,
          },
        ],
        exercise_answer_keys: [
          { data: { answer_key: { answer: "solution" } }, error: null },
        ],
      })
      const { submission, answerKey, error } = await getSubmissionDetail(
        fake as never,
        TEACHER,
        SUBMISSION_ID,
      )
      expect(error).toBeUndefined()
      expect(submission?.id).toBe(SUBMISSION_ID)
      expect(answerKey).toEqual({ answer: "solution" })
    })
  })

  describe("uploadMediaForTeacher (module MEDIA — décision D3)", () => {
    it("refuse l'envoi rattaché au cours d'un autre professeur", async () => {
      const serverFake = makeFakeSupabase({
        courses: [{ data: null, error: null }], // ownership : introuvable
      })
      const adminFake = makeFakeSupabase({})
      const file = new File(["x"], "doc.pdf", { type: "application/pdf" })

      const result = await uploadMediaForTeacher(
        adminFake as never,
        serverFake as never,
        TEACHER,
        file,
        { courseId: COURSE_ID, kind: "document" },
      )
      expect(result.error).toContain("ne vous appartenant pas")
      // Aucune écriture storage côté service_role.
      expect(adminFake._log).toHaveLength(0)
    })

    it("exige un rattachement (cours OU leçon) avant tout envoi", async () => {
      const serverFake = makeFakeSupabase({})
      const adminFake = makeFakeSupabase({})
      const file = new File(["x"], "doc.pdf", { type: "application/pdf" })

      const result = await uploadMediaForTeacher(
        adminFake as never,
        serverFake as never,
        TEACHER,
        file,
        { kind: "document" },
      )
      expect(result.error).toBeTruthy()
      expect(adminFake._log).toHaveLength(0)
    })
  })
})
