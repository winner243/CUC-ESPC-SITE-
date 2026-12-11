import { z } from "zod"

/**
 * Validation Zod des opérations administratives (PROMPT 3).
 * Toute entrée utilisateur d'une server action passe par l'un de ces schémas.
 */

// --- Utilisateurs (module A) ----------------------------------------------

export const searchUsersSchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  role: z.enum(["student", "teacher", "super_admin"]).optional(),
  status: z.enum(["active", "inactive"]).optional(),
})

export const setUserActiveSchema = z.object({
  userId: z.string().uuid("Identifiant invalide."),
  active: z.boolean(),
  // Garde-fous anti auto-désactivation / dernier admin (vérifiés en service).
  expectedLastAdmin: z.boolean().optional(),
})

export const setRoleSchema = z.object({
  userId: z.string().uuid("Identifiant invalide."),
  role: z.enum(["student", "teacher", "super_admin"]),
})

export const createTeacherSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
  fullName: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères.")
    .max(120, "Le nom ne doit pas dépasser 120 caractères."),
})

// --- Inscriptions (module B) ----------------------------------------------

export const enrollmentStatusEnum = z.enum([
  "pending",
  "active",
  "completed",
  "cancelled",
])

export const createEnrollmentSchema = z.object({
  studentId: z.string().uuid("Apprenant invalide."),
  programId: z.string().uuid("Programme invalide."),
  levelId: z.string().uuid("Niveau invalide."),
  status: enrollmentStatusEnum.optional().default("pending"),
})

export const updateEnrollmentStatusSchema = z.object({
  enrollmentId: z.string().uuid("Inscription invalide."),
  status: enrollmentStatusEnum,
})

// --- Programmes & niveaux (module C) ---------------------------------------

export const createProgramSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères.")
    .max(120, "Le nom ne doit pas dépasser 120 caractères."),
  description: z.string().trim().max(2000).optional().default(""),
  position: z.coerce.number().int().min(1).max(9999).optional().default(1),
})

export const updateProgramSchema = createProgramSchema.partial().extend({
  id: z.string().uuid("Programme invalide."),
  status: z.enum(["active", "archived"]).optional(),
})

export const createLevelSchema = z.object({
  programId: z.string().uuid("Programme invalide."),
  name: z
    .string()
    .trim()
    .min(1, "Le nom est requis.")
    .max(120, "Le nom ne doit pas dépasser 120 caractères."),
  description: z.string().trim().max(2000).optional().default(""),
  position: z.coerce.number().int().min(1).max(9999).optional().default(1),
})

export const updateLevelSchema = createLevelSchema.partial().extend({
  id: z.string().uuid("Niveau invalide."),
})

// --- Cours / leçons / exercices (module D/E) -------------------------------

export const createCourseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Le titre doit contenir au moins 2 caractères.")
    .max(200, "Le titre ne doit pas dépasser 200 caractères."),
  description: z.string().trim().max(5000).optional().default(""),
  teacherId: z.string().uuid("Professeur invalide."),
  programId: z.string().uuid().optional(),
  levelId: z.string().uuid().optional(),
})

export const updateCourseSchema = z.object({
  id: z.string().uuid("Cours invalide."),
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  status: z.enum(["draft", "published"]).optional(),
  teacherId: z.string().uuid().optional(),
  programId: z.string().uuid().nullable().optional(),
  levelId: z.string().uuid().nullable().optional(),
})

/** Statuts de publication (cours, leçons, exercices — migration 0007). */
export const publicationStatusSchema = z.enum(["draft", "published"])

/** Types de questions simples (décision D4). */
export const QUESTION_TYPES = ["text", "choice", "multiple", "true_false"] as const
export const questionTypeSchema = z.enum(QUESTION_TYPES)

export const createLessonSchema = z.object({
  courseId: z.string().uuid("Cours invalide."),
  title: z
    .string()
    .trim()
    .min(2, "Le titre doit contenir au moins 2 caractères.")
    .max(200, "Le titre ne doit pas dépasser 200 caractères."),
  content: z.string().trim().max(50000).optional().default(""),
  position: z.coerce.number().int().min(1).max(9999).optional().default(1),
  // Publication délibérée : défaut brouillon (aligné sur la migration 0007).
  status: publicationStatusSchema.optional().default("draft"),
})

export const updateLessonSchema = createLessonSchema.partial().extend({
  id: z.string().uuid("Leçon invalide."),
})

const createExerciseObjectSchema = z.object({
  lessonId: z.string().uuid("Leçon invalide."),
  title: z
    .string()
    .trim()
    .min(2, "Le titre doit contenir au moins 2 caractères.")
    .max(200, "Le titre ne doit pas dépasser 200 caractères."),
  statement: z.record(z.string(), z.unknown()).optional(),
  // Corrigé : écrit uniquement dans exercise_answer_keys (table cloisonnée).
  answerKey: z.record(z.string(), z.unknown()).optional(),
  position: z.coerce.number().int().min(1).max(9999).optional().default(1),
  questionType: questionTypeSchema.optional().default("text"),
  status: publicationStatusSchema.optional().default("draft"),
})

/**
 * Structure minimale de l'énoncé selon le type de question (décision D4) :
 *  - toujours une question (statement.question) ;
 *  - choice / multiple : au moins 2 options (statement.options).
 */
function refineExerciseStatement(
  data: { statement?: Record<string, unknown>; questionType?: "text" | "choice" | "multiple" | "true_false" },
  ctx: { addIssue: (issue: { code: "custom"; path: PropertyKey[]; message: string }) => void },
  { requireQuestion }: { requireQuestion: boolean },
) {
  const statement = data.statement ?? {}
  const question = statement.question
  if (requireQuestion && (typeof question !== "string" || question.trim() === "")) {
    ctx.addIssue({
      code: "custom",
      path: ["statement", "question"],
      message: "L'énoncé doit contenir une question (statement.question).",
    })
  }
  if (data.questionType === "choice" || data.questionType === "multiple") {
    const options = statement.options
    const ok =
      Array.isArray(options) &&
      options.length >= 2 &&
      options.every((o) => typeof o === "string" && o.trim() !== "")
    if (!ok) {
      ctx.addIssue({
        code: "custom",
        path: ["statement", "options"],
        message: "Les questions à choix exigent au moins 2 options (statement.options).",
      })
    }
  }
}

export const createExerciseSchema = createExerciseObjectSchema.superRefine((data, ctx) =>
  refineExerciseStatement(data, ctx, { requireQuestion: true }),
)

export const updateExerciseSchema = createExerciseObjectSchema
  .partial()
  .extend({ id: z.string().uuid("Exercice invalide.") })
  .superRefine((data, ctx) => {
    // En mise à jour, la question n'est exigée que si l'énoncé est renvoyé.
    refineExerciseStatement(data, ctx, { requireQuestion: data.statement !== undefined })
  })

export const correctSubmissionSchema = z.object({
  submissionId: z.string().uuid("Soumission invalide."),
  score: z.coerce.number().min(0, "Note minimale : 0.").max(100, "Note maximale : 100."),
  feedback: z.string().trim().max(5000).optional().default(""),
})

// --- Soumissions apprenant (module 8) ---------------------------------------

export const submitAnswerSchema = z.object({
  exerciseId: z.string().uuid("Exercice invalide."),
  // Réponse structurée : le client n'envoie QUE sa réponse, jamais de note.
  answer: z
    .record(z.string(), z.unknown())
    .refine((v) => Object.keys(v).length > 0, {
      message: "La réponse est vide.",
    }),
})

// --- Médias (module F) ------------------------------------------------------

export const uploadMediaSchema = z.object({
  lessonId: z.string().uuid().optional(),
  courseId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200).optional().default(""),
  kind: z.enum(["video", "audio", "image", "document"]),
  fileName: z.string().min(1, "Fichier requis.").max(255),
  fileType: z.string().min(1).max(150),
})

export const deleteMediaSchema = z.object({
  mediaId: z.string().uuid("Média invalide."),
})

// --- Landing / paramètres (modules G/H) ------------------------------------

/** Clés de contenu landing autorisées (liste blanche — jamais d'écriture libre). */
export const LANDING_KEYS = [
  "hero_title",
  "hero_subtitle",
  "hero_cta_primary",
  "hero_cta_secondary",
  "footer_text",
] as const

export const landingKeySchema = z.enum(LANDING_KEYS)

export const updateLandingSchema = z.object({
  key: landingKeySchema,
  value: z.string().trim().min(1, "Le contenu est requis.").max(2000, "Contenu trop long."),
})

export const updateSettingSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]+$/, "Clé invalide (minuscules, chiffres, tirets bas)."),
  value: z.string().refine(
    (v) => {
      try {
        JSON.parse(v)
        return true
      } catch {
        return false
      }
    },
    { message: "Valeur JSON invalide." },
  ),
})
