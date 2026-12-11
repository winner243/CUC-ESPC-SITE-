import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { finalCta } from "@/content/landing"

/** SECTION 10 — CTA final. */
export function FinalCta() {
  return (
    <section className="bg-brand-yellow py-16 sm:py-20">
      <div className="mx-auto flex max-w-3xl flex-col items-center px-4 text-center">
        <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{finalCta.title}</h2>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-brand-navy/80 sm:text-base">{finalCta.description}</p>
        <Button size="lg" className="mt-8 bg-brand-navy font-semibold text-white hover:bg-brand-navy-soft" asChild>
          <Link href="/register">
            {finalCta.button}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </section>
  )
}
