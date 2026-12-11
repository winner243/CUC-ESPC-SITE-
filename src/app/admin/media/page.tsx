import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listMediaAdmin } from "@/lib/admin/media.service"
import { deleteMediaAction, uploadMediaAction } from "@/lib/admin/actions"
import { AdminActionForm, AdminEffectButton } from "@/components/admin/admin-action-form"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

export const metadata: Metadata = { title: "Médias" }

const KIND_LABEL: Record<string, string> = {
  video: "Vidéo",
  audio: "Audio",
  image: "Image",
  document: "Document",
}

export default async function AdminMediaPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>
}) {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const params = await searchParams
  const { rows, error } = await listMediaAdmin(supabase, { kind: params.kind })

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Médias</h1>

      {/* Filtre par type */}
      <form method="get" className="flex items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="kind" className="text-sm font-medium">
            Type
          </label>
          <select
            id="kind"
            name="kind"
            defaultValue={params.kind ?? ""}
            className="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
          >
            <option value="">Tous</option>
            <option value="video">Vidéo</option>
            <option value="audio">Audio</option>
            <option value="image">Image</option>
            <option value="document">Document</option>
          </select>
        </div>
        <button
          type="submit"
          className="h-9 rounded-md bg-secondary px-4 text-sm text-secondary-foreground hover:bg-secondary/80"
        >
          Filtrer
        </button>
      </form>

      {/* Upload (service_role serveur, validation MIME + taille) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Envoyer un média</CardTitle>
          <CardDescription>
            Stockage <code>ec_media</code> (privé) — écriture via service_role
            côté serveur uniquement, MIME et taille validés (50 Mo max).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminActionForm
            action={uploadMediaAction}
            submitLabel="Envoyer"
            fields={[
              {
                name: "kind",
                label: "Catégorie",
                type: "select",
                required: true,
                options: [
                  { value: "image", label: "Image" },
                  { value: "video", label: "Vidéo" },
                  { value: "audio", label: "Audio" },
                  { value: "document", label: "Document" },
                ],
              },
              { name: "title", label: "Titre (optionnel)" },
              { name: "courseId", label: "ID cours (optionnel)", placeholder: "uuid" },
              { name: "lessonId", label: "ID leçon (optionnel)", placeholder: "uuid" },
            ]}
          >
            <div className="space-y-1">
              <label htmlFor="file" className="text-sm font-medium">
                Fichier
              </label>
              <input
                id="file"
                name="file"
                type="file"
                required
                className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-secondary file:px-3 file:py-1 file:text-sm"
              />
            </div>
          </AdminActionForm>
          <p className="mt-2 text-xs text-muted-foreground">
            Un média doit être rattaché à une leçon <strong>ou</strong> un cours
            (contrainte SQL), saisissez l&apos;un des deux identifiants.
          </p>
        </CardContent>
      </Card>

      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Titre</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Rattachement</TableHead>
            <TableHead>Chemin</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((media) => (
            <TableRow key={media.id}>
              <TableCell className="text-sm">{media.title ?? media.storage_path}</TableCell>
              <TableCell>
                <Badge variant="outline">{KIND_LABEL[media.kind] ?? media.kind}</Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {media.lesson?.title
                  ? `Leçon : ${media.lesson.title}`
                  : media.course?.title
                    ? `Cours : ${media.course.title}`
                    : "—"}
              </TableCell>
              <TableCell className="max-w-48 truncate font-mono text-xs">
                {media.bucket}/{media.storage_path}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(media.created_at).toLocaleDateString("fr-FR")}
              </TableCell>
              <TableCell>
                <AdminEffectButton
                  action={deleteMediaAction}
                  fields={{ mediaId: media.id }}
                  label="Supprimer"
                  variant="destructive"
                  pendingLabel="…"
                />
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                Aucun média.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>

      <p className="text-xs text-muted-foreground">
        URLs signées : la consultation des fichiers privés passe par des URLs
        générées côté serveur (1 h), jamais exposées en base.
      </p>
    </div>
  )
}
