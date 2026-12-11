import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Card className="max-w-md text-center">
        <CardHeader>
          <CardTitle>403 — Accès refusé</CardTitle>
          <CardDescription>
            Votre compte ne dispose pas des permissions nécessaires pour
            accéder à cette page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link href="/dashboard">Retour à mon espace</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
