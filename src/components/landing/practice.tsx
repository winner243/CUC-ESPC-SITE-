import { BookOpen, Headphones, Mic, MousePointerClick, SpellCheck, Type, type LucideIcon } from "lucide-react"

import { practice } from "@/content/landing"

const ICONS: Record<string, LucideIcon> = { Mic, Type, Headphones, SpellCheck, BookOpen, MousePointerClick }

/** SECTION 6 — Apprendre en pratiquant. */
export function Practice() {
  return (
    <section id="pratique" className="border-b border-border bg-muted/40 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <div className="max-w-3xl">
          <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{practice.title}</h2>
          <p className="mt-4 text-base text-muted-foreground">{practice.subtitle}</p>
        </div>

        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {practice.activities.map((activity) => {
            const Icon = ICONS[activity.icon]
            return (
              <li key={activity.title} className="rounded-xl border border-border bg-card p-6">
                <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-navy text-brand-yellow">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-brand-navy">{activity.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{activity.description}</p>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
