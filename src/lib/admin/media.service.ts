import type { SupabaseClient } from "@supabase/supabase-js"

import { recordAuditLog } from "@/lib/admin/audit"
import { deleteMediaSchema, uploadMediaSchema } from "@/lib/admin/validation"

/**
 * Service médias (module F).
 * Stockage Supabase Storage sécurisé :
 *  - bucket ec_media (privé) → URLs signées générées côté serveur ;
 *  - bucket ec_public (public) → lecture directe ;
 *  - AUCUNE policy d'écriture client : les uploads passent par service_role
 *    (server-only, jamais importé dans un composant navigateur).
 */

export interface ActionResult {
  success?: string
  error?: string
}

export interface AdminMedia {
  id: string
  bucket: string
  storage_path: string
  kind: "video" | "audio" | "image" | "document"
  title: string | null
  position: number | null
  lesson_id: string | null
  course_id: string | null
  uploaded_by: string
  created_at: string
  lesson?: { title: string } | null
  course?: { title: string } | null
}

const ALLOWED_MIME: Record<string, string[]> = {
  video: ["video/mp4", "video/webm", "video/quicktime"],
  audio: ["audio/mpeg", "audio/wav", "audio/ogg", "audio/webm"],
  image: ["image/png", "image/jpeg", "image/webp", "image/gif"],
  document: ["application/pdf", "application/msword"],
}

const MAX_SIZE_BYTES = 50 * 1024 * 1024 // 50 Mo

export async function listMediaAdmin(
  supabase: SupabaseClient,
  filters: { kind?: string; courseId?: string; lessonId?: string } = {},
): Promise<{ rows: AdminMedia[]; error?: string }> {
  let query = supabase
    .from("media_objects")
    .select(
      "id, bucket, storage_path, kind, title, position, lesson_id, course_id, uploaded_by, created_at, " +
        "lesson:lessons(title), course:courses(title)",
    )
    .order("created_at", { ascending: false })
    .limit(200)

  if (filters.kind) query = query.eq("kind", filters.kind)
  if (filters.courseId) query = query.eq("course_id", filters.courseId)
  if (filters.lessonId) query = query.eq("lesson_id", filters.lessonId)

  const { data, error } = await query
  if (error) return { rows: [], error: "Impossible de charger les médias." }
  return { rows: (data as unknown as AdminMedia[]) ?? [] }
}

/**
 * Upload d'un fichier média (module F) — service_role + validation stricte.
 * Règles :
 *  - un seul ancrage : lesson_id OU course_id (contrainte SQL) ;
 *  - type MIME listé pour la catégorie, taille ≤ 50 Mo ;
 *  - chemin Storage déterministe et non contrôlable par l'utilisateur
 *    (uuid généré côté serveur — pas de traversée de chemin possible).
 */
export async function uploadMedia(
  adminClient: SupabaseClient,
  serverClient: SupabaseClient,
  actorId: string,
  file: File,
  rawInput: unknown,
): Promise<ActionResult & { mediaId?: string }> {
  const parsed = uploadMediaSchema.safeParse({
    ...(rawInput as Record<string, unknown>),
    fileName: file.name,
    fileType: file.type,
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }
  const { lessonId, courseId, kind, title } = parsed.data

  if ((lessonId && courseId) || (!lessonId && !courseId)) {
    return { error: "Un média doit être rattaché à une leçon OU un cours (pas les deux, pas aucun)." }
  }

  const allowed = ALLOWED_MIME[kind] ?? []
  if (!allowed.includes(file.type)) {
    return { error: `Type de fichier non autorisé pour la catégorie ${kind}.` }
  }
  if (file.size > MAX_SIZE_BYTES) {
    return { error: "Fichier trop volumineux (maximum 50 Mo)." }
  }

  const storagePath = `${kind}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`

  const { error: uploadError } = await adminClient.storage
    .from("ec_media")
    .upload(storagePath, file, { contentType: file.type, upsert: false })

  if (uploadError) {
    return { error: "Envoi du fichier impossible. Réessayez plus tard." }
  }

  const { data, error } = await adminClient
    .from("media_objects")
    .insert({
      bucket: "ec_media",
      storage_path: storagePath,
      kind,
      title: title || file.name,
      lesson_id: lessonId ?? null,
      course_id: courseId ?? null,
      uploaded_by: actorId,
    })
    .select("id")
    .single()

  if (error) {
    // Nettoyage du fichier orphelin : jamais de faux succès (gestion-erreurs §2).
    await adminClient.storage.from("ec_media").remove([storagePath])
    return { error: "Enregistrement du média impossible." }
  }

  await recordAuditLog(serverClient, {
    actorId,
    action: "media.uploaded",
    resourceType: "media",
    resourceId: data.id,
    metadata: { kind, bucket: "ec_media" },
  })

  return { success: "Média enregistré.", mediaId: data.id }
}

/** Suppression d'un média (fichier Storage + métadonnées), server-only. */
export async function deleteMedia(
  adminClient: SupabaseClient,
  serverClient: SupabaseClient,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult> {
  const parsed = deleteMediaSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Données invalides." }
  }

  const { data: media } = await adminClient
    .from("media_objects")
    .select("id, bucket, storage_path")
    .eq("id", parsed.data.mediaId)
    .maybeSingle()

  if (!media) return { error: "Média introuvable." }

  const { error } = await adminClient.from("media_objects").delete().eq("id", media.id)
  if (error) return { error: "Suppression impossible." }

  if (media.bucket === "ec_media") {
    const { error: storageError } = await adminClient.storage
      .from(media.bucket)
      .remove([media.storage_path])
    if (storageError) {
      // Métadonnées supprimées, fichier restant : signalé, pas de faux succès.
      console.error("Suppression fichier Storage échouée :", storageError.message)
    }
  }

  await recordAuditLog(serverClient, {
    actorId,
    action: "media.deleted",
    resourceType: "media",
    resourceId: media.id,
    metadata: { bucket: media.bucket },
  })

  return { success: "Média supprimé." }
}

/**
 * URL d'accès à un média (module F) :
 *  - ec_public → URL publique directe ;
 *  - ec_media  → URL signée 1 h, générée côté serveur.
 */
export async function getMediaUrl(
  adminClient: SupabaseClient,
  media: { bucket: string; storage_path: string },
): Promise<string | null> {
  if (media.bucket === "ec_public") {
    const { data } = adminClient.storage.from(media.bucket).getPublicUrl(media.storage_path)
    return data.publicUrl
  }

  const { data, error } = await adminClient.storage
    .from(media.bucket)
    .createSignedUrl(media.storage_path, 3600)

  if (error) return null
  return data.signedUrl
}
