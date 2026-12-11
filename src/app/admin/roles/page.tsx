import { requireRole } from "@/lib/permissions"
import { ROLES } from "@/lib/roles"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export const metadata = { title: "Rôles" }

const roleDescriptions: Record<(typeof ROLES)[number], string> = {
  student:
    "Apprenant. Inscription publique immédiate. Identifiant EC-AAAA-NNNNNN automatique.",
  teacher:
    "Professeur. Créé uniquement par le super_admin. Identifiant ECT-AAAA-NNNNNN automatique.",
  super_admin:
    "Administrateur global. Créé uniquement par le script bootstrap. Aucun identifiant membre.",
}

export default async function AdminRolesPage() {
  await requireRole("super_admin")

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Rôles</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {ROLES.map((role) => (
          <Card key={role}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                {role}
                <Badge variant={role === "super_admin" ? "default" : "outline"}>
                  CHECK
                </Badge>
              </CardTitle>
              <CardDescription>{roleDescriptions[role]}</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Contrainte SQL : <code>role in (&apos;student&apos;, &apos;teacher&apos;, &apos;super_admin&apos;)</code>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
