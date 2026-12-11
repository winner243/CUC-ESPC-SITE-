import { Briefcase, BookOpen, Ear, Mic, Sparkles, Users, type LucideIcon } from "lucide-react"

import { about } from "@/content/landing"

const ICONS: Record<string, LucideIcon> = { Mic, BookOpen, Sparkles, Ear, Users, Briefcase }

/** SECTION 3 — Pourquoi rejoindre (avec présentation du club = « À propos »). */
export function Benefits() {
  return (
    <section id="a-propos" className="border-b border-border bg-background py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <div className="max-w-3xl">
          <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{about.title}</h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{about.intro}</p>
        </div>

        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {about.benefits.map((benefit) => {
            const Icon = ICONS[benefit.icon]
            return (
              <li
                key={benefit.title}
                className="rounded-xl border border-border bg-card p-6 transition-shadow hover:shadow-md"
              >
                <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-yellow/15 text-brand-navy">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-brand-navy">{benefit.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{benefit.description}</p>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
