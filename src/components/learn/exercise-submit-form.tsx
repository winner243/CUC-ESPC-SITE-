"use client"

import { useActionState, useState } from "react"
import { useFormStatus } from "react-dom"

import { submitAnswerAction } from "@/lib/learn/actions"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"

type QuestionType = "text" | "choice" | "multiple" | "true_false"

function SubmitButton({ pending }: { pending: boolean }) {
  const { pending: formPending } = useFormStatus()
  const isPending = pending || formPending
  return (
    <Button type="submit" disabled={isPending}>
      {isPending ? "Envoi…" : "Envoyer ma réponse"}
    </Button>
  )
}

function optionsOf(statement: Record<string, unknown>): string[] {
  const options = statement.options
  if (!Array.isArray(options)) return []
  return options.filter((o): o is string => typeof o === "string")
}

/**
 * Formulaire de soumission d'un exercice (module SUBMISSIONS).
 * Types simples (décision D4) : texte libre, choix unique, choix multiples,
 * vrai/faux. La réponse est structurée en JSON côté client puis validée par
 * Zod côté serveur. Soumission unique et définitive (D2) : le formulaire
 * disparaît dès qu'une réponse existe.
 */
export function ExerciseSubmitForm({
  exerciseId,
  questionType,
  statement,
}: {
  exerciseId: string
  questionType: QuestionType
  statement: Record<string, unknown>
}) {
  const [state, formAction, pending] = useActionState(submitAnswerAction, null)
  const [text, setText] = useState("")
  const [choice, setChoice] = useState("")
  const [multiple, setMultiple] = useState<string[]>([])
  const [truth, setTruth] = useState("")

  const options = optionsOf(statement)

  function buildAnswer(): string {
    switch (questionType) {
      case "text":
        return JSON.stringify({ text })
      case "choice":
        return JSON.stringify({ choice })
      case "multiple":
        return JSON.stringify({ multiple })
      case "true_false":
        return JSON.stringify({ true_false: truth === "true" })
      default:
        return JSON.stringify({ text })
    }
  }

  const disabled =
    pending ||
    (questionType === "text" && text.trim() === "") ||
    (questionType === "choice" && choice === "") ||
    (questionType === "multiple" && multiple.length === 0) ||
    (questionType === "true_false" && truth === "")

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="exerciseId" value={exerciseId} />
      <input type="hidden" name="answer" value={buildAnswer()} />

      {questionType === "text" ? (
        <div className="space-y-1">
          <Label htmlFor={`answer-${exerciseId}`}>Votre réponse</Label>
          <textarea
            id={`answer-${exerciseId}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
            placeholder="Écrivez votre réponse…"
            className="flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs"
          />
        </div>
      ) : null}

      {questionType === "choice" ? (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Choisissez une réponse</legend>
          {options.map((opt, i) => (
            <label key={opt} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`choice-${exerciseId}`}
                value={opt}
                checked={choice === opt}
                onChange={() => setChoice(opt)}
                required={i === 0}
              />
              {opt}
            </label>
          ))}
        </fieldset>
      ) : null}

      {questionType === "multiple" ? (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Sélectionnez toutes les bonnes réponses</legend>
          {options.map((opt) => (
            <label key={opt} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                value={opt}
                checked={multiple.includes(opt)}
                onChange={(e) =>
                  setMultiple((prev) =>
                    e.target.checked ? [...prev, opt] : prev.filter((v) => v !== opt),
                  )
                }
              />
              {opt}
            </label>
          ))}
        </fieldset>
      ) : null}

      {questionType === "true_false" ? (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Vrai ou faux ?</legend>
          {[
            { value: "true", label: "Vrai" },
            { value: "false", label: "Faux" },
          ].map((opt) => (
            <label key={opt.value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`tf-${exerciseId}`}
                value={opt.value}
                checked={truth === opt.value}
                onChange={() => setTruth(opt.value)}
                required
              />
              {opt.label}
            </label>
          ))}
        </fieldset>
      ) : null}

      <SubmitButton pending={disabled} />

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
    </form>
  )
}
