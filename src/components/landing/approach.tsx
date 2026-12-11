import { approach } from "@/content/landing"

/** SECTION 5 — Notre approche pédagogique (« Fonctionnement »). */
export function Approach() {
  return (
    <section id="fonctionnement" className="border-b border-border bg-background py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <div className="max-w-3xl">
          <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{approach.title}</h2>
          <p className="mt-4 text-base text-muted-foreground">{approach.subtitle}</p>
        </div>

        <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {approach.steps.map((step, index) => (
            <li key={step.title} className="relative rounded-xl border border-border bg-card p-6">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-yellow text-sm font-bold text-brand-navy"
              >
                {index + 1}
              </span>
              <h3 className="mt-4 text-base font-semibold text-brand-navy">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
