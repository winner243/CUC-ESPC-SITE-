import { faq } from "@/content/landing"

/**
 * SECTION 9 — FAQ.
 * `<details>` natif : fonctionne sans JavaScript, accessible au clavier
 * et par les lecteurs d'écran (aucune dépendance ajoutée).
 */
export function Faq() {
  return (
    <section id="faq" className="border-b border-border bg-muted/40 py-16 sm:py-20">
      <div className="mx-auto max-w-3xl px-4">
        <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{faq.title}</h2>

        <div className="mt-8 divide-y divide-border rounded-xl border border-border bg-card">
          {faq.items.map((item) => (
            <details key={item.q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-brand-navy sm:text-base">
                {item.q}
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-yellow/20 text-brand-navy transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
