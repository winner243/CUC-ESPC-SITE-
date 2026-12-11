import { describe, expect, it } from "vitest"

import { makeFakeSupabase } from "@/lib/admin/test-utils"
import {
  createEnrollment,
  updateEnrollmentStatus,
} from "@/lib/admin/enrollments.service"
import {
  createCourseAdmin,
  createExerciseAdmin,
  correctSubmission,
  listExercisesAdmin,
} from "@/lib/admin/pedagogy.service"
import { deleteMedia, uploadMedia } from "@/lib/admin/media.service"

const ACTOR = "99999991-9999-4999-8999-999999999999"
const STUDENT = "22222222-2222-4222-8222-222222222222"
const PROGRAM = "33333333-3333-4333-8333-333333333333"
const LEVEL = "44444444-4444-4444-8444-444444444444"
const TEACHER = "66666666-6666-4666-8666-666666666666"

describe("enrollments.service — module B", () => {
  const validInput = {
    studentId: STUDENT,
    programId: PROGRAM,
    levelId: LEVEL,
    status: "pending",
  }

  it("refuse un utilisateur qui n'est pas apprenant", async () => {
    const fake = makeFakeSupabase({
      profiles: [{ data: { role: "teacher", is_active: true }, error: null }],
    })
    const result = await createEnrollment(fake as never, ACTOR, validInput)
    expect(result.error).toContain("apprenants")
  })

  it("refuse un niveau qui n'appartient pas au programme", async () => {
    const fake = makeFakeSupabase({
      profiles: [{ data: { role: "student", is_active: true }, error: null }],
      levels: [{ data: { program_id: "autre-programme" }, error: null }],
    })
    const result = await createEnrollment(fake as never, ACTOR, validInput)
    expect(result.error).toContain("n'appartient pas")
  })

  it("crée l'inscription et journalise l'audit", async () => {
    const fake = makeFakeSupabase({
      profiles: [{ data: { role: "student", is_active: true }, error: null }],
      levels: [{ data: { program_id: PROGRAM }, error: null }],
      enrollments: [{ data: null, error: null }, { data: null, error: null }],
      audit_logs: [{ data: null, error: null }],
    })
    const result = await createEnrollment(fake as never, ACTOR, validInput)
    expect(result.success).toBeTruthy()
    expect(
      fake._log.some((c) => c.table === "enrollments" && c.method === "insert"),
    ).toBe(true)
  })

  it("traduit un doublon (23505) en message métier", async () => {
    const fake = makeFakeSupabase({
      profiles: [{ data: { role: "student", is_active: true }, error: null }],
      levels: [{ data: { program_id: PROGRAM }, error: null }],
      enrollments: [{ data: null, error: { code: "23505", message: "dup" } }],
    })
    const result = await createEnrollment(fake as never, ACTOR, validInput)
    expect(result.error).toContain("déjà inscrit")
  })

  it("refuse une entrée invalide (Zod)", async () => {
    const fake = makeFakeSupabase({})
    const result = await createEnrollment(fake as never, ACTOR, { studentId: "xxx" })
    expect(result.error).toBeTruthy()
    expect(fake._log).toHaveLength(0)
  })

  it("met à jour le statut avec audit (from/to)", async () => {
    const fake = makeFakeSupabase({
      enrollments: [
        { data: { status: "pending" }, error: null }, // avant
        { data: null, error: null }, // update
        { data: null, error: null }, // audit
      ],
    })
    const result = await updateEnrollmentStatus(fake as never, ACTOR, {
      enrollmentId: "55555555-5555-4555-8555-555555555555",
      status: "active",
    })
    expect(result.success).toContain("active")
    const audit = fake._log.find((c) => c.table === "audit_logs" && c.method === "insert")
    expect(audit).toBeDefined()
  })

  it("signale une inscription introuvable", async () => {
    const fake = makeFakeSupabase({
      enrollments: [{ data: null, error: null }],
    })
    const result = await updateEnrollmentStatus(fake as never, ACTOR, {
      enrollmentId: "55555555-5555-4555-8555-555555555555",
      status: "active",
    })
    expect(result.error).toContain("introuvable")
  })
})

describe("pedagogy.service — modules D/E", () => {
  describe("createCourseAdmin", () => {
    it("refuse un assigné qui n'est pas professeur", async () => {
      const fake = makeFakeSupabase({
        profiles: [{ data: { role: "student", is_active: true }, error: null }],
      })
      const result = await createCourseAdmin(fake as never, ACTOR, {
        title: "Cours A1",
        teacherId: STUDENT,
      })
      expect(result.error).toContain("pas un professeur")
    })

    it("refuse un professeur désactivé", async () => {
      const fake = makeFakeSupabase({
        profiles: [{ data: { role: "teacher", is_active: false }, error: null }],
      })
      const result = await createCourseAdmin(fake as never, ACTOR, {
        title: "Cours A1",
        teacherId: TEACHER,
      })
      expect(result.error).toContain("désactivé")
    })

    it("crée le cours pour un professeur valide", async () => {
      const fake = makeFakeSupabase({
        profiles: [{ data: { role: "teacher", is_active: true }, error: null }],
        courses: [{ data: { id: "course-1" }, error: null }], // insert+select+single (1 requête)
        audit_logs: [{ data: null, error: null }],
      })
      const result = await createCourseAdmin(fake as never, ACTOR, {
        title: "Cours A1",
        teacherId: TEACHER,
      })
      expect(result.success).toBeTruthy()
    })

    it("Mission 8 : l'écriture passe par le client service_role (création Super Admin)", async () => {
      const userClient = makeFakeSupabase({
        profiles: [{ data: { role: "teacher", is_active: true }, error: null }],
        audit_logs: [{ data: null, error: null }],
      })
      const writeClient = makeFakeSupabase({
        courses: [{ data: { id: "course-2" }, error: null }],
      })
      const result = await createCourseAdmin(
        userClient as never,
        ACTOR,
        { title: "Cours SA", teacherId: TEACHER },
        writeClient as never,
      )
      expect(result.success).toBeTruthy()
      expect(
        writeClient._log.some((c) => c.table === "courses" && c.method === "insert"),
      ).toBe(true)
      expect(userClient._log.some((c) => c.table === "courses")).toBe(false)
    })
  })

  describe("corrigés (R2) — exercise_answer_keys cloisonnée", () => {
    it("listExercisesAdmin n'expose JAMAIS le contenu du corrigé", async () => {
      const fake = makeFakeSupabase({
        exercises: [
          {
            data: [
              { id: "ex-1", lesson_id: "l1", title: "Exo 1", statement: { q: 1 }, position: 1 },
            ],
            error: null,
          },
        ],
        exercise_answer_keys: [{ data: [{ exercise_id: "ex-1" }], error: null }],
      })
      const result = await listExercisesAdmin(fake as never, "44444444-4444-4444-8444-444444444444")
      expect(result.rows).toHaveLength(1)
      const row = result.rows[0] as unknown as Record<string, unknown>
      // L'indicateur existe…
      expect(row.has_answer_key).toBe(true)
      // …mais aucune clé de corrigé n'apparaît dans la ligne.
      expect(row).not.toHaveProperty("answer_key")
      expect(row).not.toHaveProperty("answerKey")
      expect(JSON.stringify(row)).not.toContain('"answer')
    })

    it("createExerciseAdmin écrit le corrigé dans la table séparée, jamais dans exercises", async () => {
      const fake = makeFakeSupabase({
        exercises: [
          { data: null, error: null }, // insert exercice
          { data: { id: "ex-new" }, error: null }, // récupération id
        ],
        exercise_answer_keys: [{ data: null, error: null }], // upsert corrigé
        audit_logs: [{ data: null, error: null }],
      })
      const result = await createExerciseAdmin(fake as never, ACTOR, {
        lessonId: "44444444-4444-4444-8444-444444444444",
        title: "Exo",
        statement: { question: "Q?" },
        answerKey: { answer: "R" },
        position: 1,
      })
      expect(result.success).toBeTruthy()

      const exerciseInsert = fake._log.find(
        (c) => c.table === "exercises" && c.method === "insert",
      )
      expect(exerciseInsert).toBeDefined()
      // La ligne exercises ne contient PAS de answer_key.
      const insertArgs = exerciseInsert?.args[0] as Record<string, unknown>
      expect(insertArgs).not.toHaveProperty("answer_key")

      const keyUpsert = fake._log.find(
        (c) => c.table === "exercise_answer_keys" && c.method === "upsert",
      )
      expect(keyUpsert).toBeDefined()
    })

    it("signale un échec d'enregistrement du corrigé (pas de faux succès)", async () => {
      const fake = makeFakeSupabase({
        exercises: [
          { data: null, error: null },
          { data: { id: "ex-new" }, error: null },
        ],
        exercise_answer_keys: [
          { data: null, error: { message: "rls deny" } },
        ],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await createExerciseAdmin(fake as never, ACTOR, {
        lessonId: "44444444-4444-4444-8444-444444444444",
        title: "Exo",
        statement: { question: "Q?" },
        answerKey: { answer: "R" },
        position: 1,
      })
      expect(result.error).toContain("corrigé non enregistré")
      expect(result.success).toBeUndefined()
    })
  })

  describe("correctSubmission", () => {
    it("refuse une note hors bornes sans requête", async () => {
      const fake = makeFakeSupabase({})
      const result = await correctSubmission(fake as never, ACTOR, {
        submissionId: "55555555-5555-4555-8555-555555555555",
        score: 500,
      })
      expect(result.error).toBeTruthy()
      expect(fake._log).toHaveLength(0)
    })

    it("corrige et journalise (score + previousScore)", async () => {
      const fake = makeFakeSupabase({
        submissions: [
          { data: { id: "s1", score: null }, error: null }, // avant
          { data: null, error: null }, // update
          { data: null, error: null }, // audit
        ],
        audit_logs: [{ data: null, error: null }],
      })
      const result = await correctSubmission(fake as never, ACTOR, {
        submissionId: "55555555-5555-4555-8555-555555555555",
        score: 85,
        feedback: "Bien",
      })
      expect(result.success).toBeTruthy()
      const audit = fake._log.find((c) => c.table === "audit_logs" && c.method === "insert")
      expect(audit).toBeDefined()
    })

    it("signale une soumission introuvable", async () => {
      const fake = makeFakeSupabase({
        submissions: [{ data: null, error: null }],
      })
      const result = await correctSubmission(fake as never, ACTOR, {
        submissionId: "55555555-5555-4555-8555-555555555555",
        score: 85,
      })
      expect(result.error).toContain("introuvable")
    })
  })
})

describe("media.service — module F", () => {
  const validFile = new File(["contenu"], "photo.png", { type: "image/png" })

  it("refuse un rattachement double (leçon ET cours)", async () => {
    const admin = makeFakeSupabase({})
    const server = makeFakeSupabase({})
    const result = await uploadMedia(
      admin as never,
      server as never,
      ACTOR,
      validFile,
      { kind: "image", lessonId: STUDENT, courseId: PROGRAM },
    )
    expect(result.error).toContain("une leçon OU un cours")
  })

  it("refuse un rattachement nul", async () => {
    const admin = makeFakeSupabase({})
    const server = makeFakeSupabase({})
    const result = await uploadMedia(admin as never, server as never, ACTOR, validFile, {
      kind: "image",
    })
    expect(result.error).toContain("une leçon OU un cours")
  })

  it("refuse un MIME interdit pour la catégorie", async () => {
    const admin = makeFakeSupabase({})
    const server = makeFakeSupabase({})
    const badFile = new File(["x"], "script.png", { type: "text/html" })
    const result = await uploadMedia(
      admin as never,
      server as never,
      ACTOR,
      badFile,
      { kind: "image", lessonId: LEVEL },
    )
    expect(result.error).toContain("non autorisé")
    expect(admin._log).toHaveLength(0)
  })

  it("accepte un fichier valide et génère un chemin serveur (non contrôlable)", async () => {
    const admin = makeFakeSupabase({
      media_objects: [{ data: { id: "m1" }, error: null }], // insert+select+single
    })
    const server = makeFakeSupabase({ audit_logs: [{ data: null, error: null }] })
    const result = await uploadMedia(
      admin as never,
      server as never,
      ACTOR,
      validFile,
      { kind: "image", lessonId: LEVEL },
    )
    expect(result.success).toBeTruthy()
    const uploadCall = admin._log.find((c) => c.method === "upload")
    expect(uploadCall).toBeDefined()
    const path = String(uploadCall?.args[0])
    expect(path.startsWith("image/")).toBe(true)
    expect(path).not.toContain("..")
  })

  it("supprime le média et journalise", async () => {
    const admin = makeFakeSupabase({
      media_objects: [
        { data: { id: "m1", bucket: "ec_media", storage_path: "image/x.png" }, error: null },
        { data: null, error: null }, // delete
      ],
    })
    const server = makeFakeSupabase({ audit_logs: [{ data: null, error: null }] })
    const result = await deleteMedia(admin as never, server as never, ACTOR, {
      mediaId: "55555555-5555-4555-8555-555555555555",
    })
    expect(result.success).toBeTruthy()
    expect(admin._log.some((c) => c.method === "remove")).toBe(true)
  })

  it("signale un média introuvable", async () => {
    const admin = makeFakeSupabase({ media_objects: [{ data: null, error: null }] })
    const server = makeFakeSupabase({})
    const result = await deleteMedia(admin as never, server as never, ACTOR, {
      mediaId: "55555555-5555-4555-8555-555555555555",
    })
    expect(result.error).toContain("introuvable")
  })
})
