import { Award, Check } from "lucide-react"

import { certification } from "@/content/landing"

/** SECTION 7 — Certification et opportunités (bande bleu foncé). */
export function Certification() {
  return (
    <section id="certification" className="border-b border-border bg-brand-navy py-16 text-white sm:py-20">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 md:grid-cols-[0.9fr_1.1fr] md:items-center">
        <div>
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-lg bg-brand-yellow text-brand-navy">
            <Award className="h-6 w-6" />
          </span>
          <h2 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">{certification.title}</h2>
          <p className="mt-4 text-sm leading-relaxed text-white/75 sm:text-base">{certification.description}</p>
        </div>

        <ul className="grid gap-4">
          {certification.points.map((point) => (
            <li key={point} className="flex items-start gap-3 rounded-xl bg-white/5 p-5">
              <Check aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-brand-yellow" />
              <span className="text-sm leading-relaxed text-white/90 sm:text-base">{point}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
