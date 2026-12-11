import { Check, Users } from "lucide-react"

import { programme } from "@/content/landing"

/** SECTION 4 — Un programme adapté à votre niveau + collège des animateurs. */
export function Programme() {
  return (
    <section id="programme" className="border-b border-border bg-muted/40 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <div className="max-w-3xl">
          <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{programme.title}</h2>
          <p className="mt-4 text-base text-muted-foreground">{programme.subtitle}</p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {programme.levels.map((level) => (
            <article key={level.tag} className="flex flex-col rounded-xl border border-border bg-card p-7">
              <span className="w-fit rounded-full bg-brand-navy px-3 py-1 text-xs font-semibold uppercase tracking-wider text-brand-yellow">
                {level.tag}
              </span>
              <h3 className="mt-4 text-xl font-semibold text-brand-navy">{level.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{level.description}</p>
              <ul className="mt-5 space-y-2.5 border-t border-border pt-5">
                {level.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-sm text-foreground">
                    <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand-yellow-strong" />
                    {point}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="mt-6 flex items-start gap-4 rounded-xl border border-border bg-background p-6">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-brand-navy">{programme.animators.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{programme.animators.description}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
