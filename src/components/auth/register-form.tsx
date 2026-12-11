"use client"

import { useActionState } from "react"
import Link from "next/link"

import { signUp } from "@/lib/auth/actions"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/**
 * Inscription apprenant UNIQUEMENT.
 * Aucun champ de rôle n'existe ici : le rôle est imposé en base (student).
 */
export function RegisterForm() {
  const [state, formAction, pending] = useActionState(signUp, null)

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Inscription apprenant</CardTitle>
        <CardDescription>
          Votre identifiant member vous sera attribué automatiquement.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fullName">Nom complet</Label>
            <Input id="fullName" name="fullName" required autoComplete="name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Adresse e-mail</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Mot de passe</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
            />
          </div>
          {state?.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          {state?.success ? (
            <p role="status" className="text-sm text-success">
              {state.success}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Création…" : "Créer mon compte"}
          </Button>
        </form>
        <p className="mt-4 text-sm">
          Déjà membre ?{" "}
          <Link href="/login" className="text-primary hover:underline">
            Connexion
          </Link>
        </p>
      </CardContent>
    </Card>
  )
}
