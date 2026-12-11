import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { joinSteps } from "@/content/landing"

/** SECTION 8 — Comment rejoindre le club ? (3 étapes, vraies routes). */
export function JoinSteps() {
  return (
    <section id="rejoindre" className="border-b border-border bg-background py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <div className="max-w-3xl">
          <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{joinSteps.title}</h2>
          <p className="mt-4 text-base text-muted-foreground">{joinSteps.subtitle}</p>
        </div>

        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {joinSteps.steps.map((step) => (
            <li key={step.step} className="flex flex-col rounded-xl border border-border bg-card p-7">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-yellow text-lg font-bold text-brand-navy"
              >
                {step.step}
              </span>
              <h3 className="mt-4 text-lg font-semibold text-brand-navy">{step.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
              <Link
                href={step.action.href}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-accent underline-offset-4 hover:underline"
              >
                {step.action.label}
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
