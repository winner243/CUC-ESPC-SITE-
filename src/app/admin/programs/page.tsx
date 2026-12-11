import type { Metadata } from "next"

import { requireRole } from "@/lib/permissions"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { listPrograms } from "@/lib/admin/programs.service"
import {
  createLevelAction,
  createProgramAction,
  updateLevelAction,
  updateProgramAction,
} from "@/lib/admin/actions"
import { AdminActionForm, AdminEffectButton } from "@/components/admin/admin-action-form"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Programmes & niveaux" }

export default async function AdminProgramsPage() {
  await requireRole("super_admin")
  const supabase = await createSupabaseServerClient()
  if (!supabase) return <p className="text-sm text-destructive">Serveur indisponible.</p>

  const { rows, error } = await listPrograms(supabase)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Programmes &amp; niveaux</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Créer un programme</CardTitle>
          <CardDescription>Module C — organisation des programmes du club.</CardDescription>
        </CardHeader>
        <CardContent>
          <AdminActionForm
            action={createProgramAction}
            submitLabel="Créer"
            fields={[
              { name: "name", label: "Nom du programme", required: true },
              { name: "description", label: "Description", type: "textarea" },
              { name: "position", label: "Position", type: "number", defaultValue: "1" },
            ]}
          />
        </CardContent>
      </Card>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {rows.map((program) => (
        <Card key={program.id}>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              {program.name}
              <Badge variant={program.status === "active" ? "secondary" : "outline"}>
                {program.status}
              </Badge>
            </CardTitle>
            <CardDescription>{program.description ?? "Aucune description."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Modification programme */}
            <AdminActionForm
              action={updateProgramAction}
              submitLabel="Enregistrer"
              fields={[
                { name: "id", type: "hidden", defaultValue: program.id },
                { name: "name", label: "Nom", defaultValue: program.name, required: true },
                {
                  name: "description",
                  label: "Description",
                  type: "textarea",
                  defaultValue: program.description ?? "",
                },
                {
                  name: "position",
                  label: "Position",
                  type: "number",
                  defaultValue: String(program.position),
                },
                {
                  name: "status",
                  label: "Statut",
                  type: "select",
                  defaultValue: program.status,
                  options: [
                    { value: "active", label: "Actif" },
                    { value: "archived", label: "Archivé" },
                  ],
                },
              ]}
            />

            {/* Niveaux */}
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Niveaux</h3>
              <ul className="space-y-2">
                {(program.levels ?? []).map((level) => (
                  <li key={level.id} className="rounded-md border p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-sm font-medium">
                        {level.name}{" "}
                        <span className="text-xs text-muted-foreground">
                          (position {level.position})
                        </span>
                      </span>
                    </div>
                    <AdminActionForm
                      action={updateLevelAction}
                      submitLabel="Modifier"
                      fields={[
                        { name: "id", type: "hidden", defaultValue: level.id },
                        { name: "name", label: "Nom", defaultValue: level.name, required: true },
                        {
                          name: "position",
                          label: "Position",
                          type: "number",
                          defaultValue: String(level.position),
                        },
                      ]}
                    />
                  </li>
                ))}
                {(program.levels ?? []).length === 0 ? (
                  <li className="text-sm text-muted-foreground">Aucun niveau.</li>
                ) : null}
              </ul>
            </div>

            {/* Nouveau niveau */}
            <div className="rounded-md border border-dashed p-3">
              <h3 className="mb-2 text-sm font-medium">Ajouter un niveau</h3>
              <AdminActionForm
                action={createLevelAction}
                submitLabel="Créer le niveau"
                fields={[
                  { name: "programId", type: "hidden", defaultValue: program.id },
                  { name: "name", label: "Nom du niveau", required: true },
                  { name: "position", label: "Position", type: "number", defaultValue: "1" },
                ]}
              />
            </div>

            <div className="flex gap-2">
              <AdminEffectButton
                action={updateProgramAction}
                fields={{ id: program.id, status: program.status === "active" ? "archived" : "active" }}
                label={program.status === "active" ? "Archiver" : "Réactiver"}
                variant={program.status === "active" ? "destructive" : "outline"}
                pendingLabel="…"
              />
            </div>
          </CardContent>
        </Card>
      ))}

      {rows.length === 0 && !error ? (
        <p className="text-sm text-muted-foreground">Aucun programme pour le moment.</p>
      ) : null}
    </div>
  )
}
