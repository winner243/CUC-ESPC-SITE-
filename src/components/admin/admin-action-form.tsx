"use client"

import { useActionState } from "react"
import { useFormStatus } from "react-dom"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export interface FormField {
  name: string
  label?: string
  type?: "text" | "email" | "password" | "number" | "textarea" | "hidden" | "select" | "file"
  defaultValue?: string
  required?: boolean
  options?: Array<{ value: string; label: string }>
  placeholder?: string
}

type ServerAction = (
  prev: { success?: string; error?: string } | null,
  formData: FormData,
) => Promise<{ success?: string; error?: string }>

function SubmitButton({ pending, label }: { pending: boolean; label: string }) {
  const { pending: formPending } = useFormStatus()
  const isPending = pending || formPending
  return (
    <Button type="submit" disabled={isPending}>
      {isPending ? "Traitement…" : label}
    </Button>
  )
}

/**
 * Formulaire générique lié à une server action administrative.
 * Affiche l'état succès/erreur retourné par l'action (jamais de faux succès).
 */
export function AdminActionForm({
  action,
  fields,
  submitLabel,
  onSuccessMessage,
  children,
}: {
  action: ServerAction
  fields: FormField[]
  submitLabel: string
  onSuccessMessage?: string
  children?: React.ReactNode
}) {
  const [state, formAction, pending] = useActionState(action, null)

  return (
    <form action={formAction} className="space-y-3">
      {fields
        .filter((f) => f.type !== "file")
        .map((field) => (
          <div key={field.name} className="space-y-1">
            {field.type === "hidden" ? (
              <input
                type="hidden"
                name={field.name}
                value={field.defaultValue ?? ""}
              />
            ) : (
              <>
                <Label htmlFor={field.name}>{field.label}</Label>
                {field.type === "textarea" ? (
              <textarea
                id={field.name}
                name={field.name}
                defaultValue={field.defaultValue ?? ""}
                required={field.required}
                placeholder={field.placeholder}
                className="flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs"
              />
                ) : field.type === "select" ? (
                  <select
                    id={field.name}
                    name={field.name}
                    defaultValue={field.defaultValue ?? ""}
                    required={field.required}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                  >
                    {(field.options ?? []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={field.name}
                    name={field.name}
                    type={field.type ?? "text"}
                    defaultValue={field.defaultValue ?? ""}
                    required={field.required}
                    placeholder={field.placeholder}
                  />
                )}
              </>
            )}
          </div>
        ))}
      {children}
      <SubmitButton pending={pending} label={submitLabel} />
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      {state?.success ? (
        <p role="status" className="text-sm text-success">
          {state.success ?? onSuccessMessage}
        </p>
      ) : null}
    </form>
  )
}

/**
 * Bouton d'effet simple (activation, changement de rôle…) soumettant
 * un formulaire minimal via la server action associée.
 */
export function AdminEffectButton({
  action,
  fields,
  label,
  variant = "outline",
  pendingLabel = "…",
}: {
  action: ServerAction
  fields: Record<string, string>
  label: string
  variant?: "outline" | "destructive" | "default" | "secondary" | "ghost"
  pendingLabel?: string
}) {
  const [state, formAction, pending] = useActionState(action, null)

  return (
    <div className="inline-flex flex-col gap-1">
      <form action={formAction}>
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Button type="submit" variant={variant} size="sm" disabled={pending}>
          {pending ? pendingLabel : label}
        </Button>
      </form>
      {state?.error ? (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      ) : null}
      {state?.success ? (
        <p role="status" className="text-xs text-success">
          {state.success}
        </p>
      ) : null}
    </div>
  )
}
