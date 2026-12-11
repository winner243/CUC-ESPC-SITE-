import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getLandingContent } from "@/lib/admin/content-settings.service"
import { updateLandingAction } from "@/lib/admin/actions"
import { AdminActionForm } from "@/components/admin/admin-action-form"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Contenu landing" }

const LANDING_FIELDS = [
  { key: "hero_title", label: "Titre principal" },
  { key: "hero_subtitle", label: "Sous-titre" },
  { key: "hero_cta_primary", label: "Bouton principal (CTA)" },
  { key: "hero_cta_secondary", label: "Bouton secondaire" },
  { key: "footer_text", label: "Texte de pied de page" },
] as const

/**
 * Module G — contenu de la page publique.
 * Séparation claire : la page publique lit `landing_content` (RLS lecture
 * publique), seuls les super_admin peuvent écrire (RLS + requireRole + audit).
 */
export default async function AdminLandingPage() {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const { entries, error } = await getLandingContent(supabase)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Contenu de la landing page</h1>
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="text-sm text-primary hover:underline"
        >
          Voir la page publique ↗
        </a>
      </div>

      <p className="max-w-2xl text-sm text-muted-foreground">
        Ces contenus alimentent directement la page d&apos;accueil publique.
        Lecture : visiteurs et membres. Écriture : super_admin uniquement
        (contrôlée côté serveur, journalisée dans l&apos;audit).
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {LANDING_FIELDS.map((field) => (
          <Card key={field.key}>
            <CardHeader>
              <CardTitle className="text-base">{field.label}</CardTitle>
              <CardDescription className="font-mono text-xs">{field.key}</CardDescription>
            </CardHeader>
            <CardContent>
              <AdminActionForm
                action={updateLandingAction}
                submitLabel="Enregistrer"
                fields={[
                  { name: "key", type: "hidden", defaultValue: field.key },
                  {
                    name: "value",
                    label: "Contenu",
                    type: "textarea",
                    defaultValue: entries[field.key] ?? "",
                    required: true,
                  },
                ]}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
