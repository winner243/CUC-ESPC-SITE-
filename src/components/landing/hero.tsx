import Link from "next/link"
import { ArrowRight, MessageCircle, Sparkles, Waves } from "lucide-react"

import { Button } from "@/components/ui/button"
import { hero } from "@/content/landing"

interface HeroProps {
  title: string
  subtitle: string
  ctaPrimary: string
  ctaSecondary: string
}

/**
 * SECTION 2 — Hero (Mission 9).
 * Titre/sous-titre/CTA surchargés depuis `landing_content` si renseignés
 * (valeurs par défaut : src/content/landing.ts).
 */
export function Hero({ title, subtitle, ctaPrimary, ctaSecondary }: HeroProps) {
  return (
    <section id="accueil" className="relative overflow-hidden border-b border-border bg-background">
      {/* Composition visuelle discrète — aplats, pas de dégradé artificiel */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-yellow/15" />
      <div aria-hidden="true" className="pointer-events-none absolute -left-16 bottom-0 h-56 w-56 rounded-full bg-brand-accent/10" />

      <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-16 md:grid-cols-[1.1fr_0.9fr] md:items-center md:py-24">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-brand-yellow/60 bg-brand-yellow/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-brand-navy">
            {hero.label}
          </p>

          <h1 className="mt-6 text-4xl font-bold leading-[1.08] tracking-tight text-brand-navy sm:text-5xl lg:text-6xl">
            {title}
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">{subtitle}</p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" className="bg-brand-yellow font-semibold text-brand-navy hover:bg-brand-yellow-strong" asChild>
              <Link href="/register">
                {ctaPrimary}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" className="border-brand-navy text-brand-navy hover:bg-brand-navy hover:text-white" asChild>
              <Link href="#programme">{ctaSecondary}</Link>
            </Button>
          </div>
        </div>

        {/* Composition « conversation / apprentissage » — décorative */}
        <div aria-hidden="true" className="relative hidden md:block">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-lg">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-yellow/20 text-brand-navy">
                <MessageCircle className="h-5 w-5" />
              </span>
              <span className="rounded-full rounded-bl-sm bg-brand-navy px-4 py-2 text-sm font-medium text-white">
                Hello! How are you today?
              </span>
            </div>
            <div className="mt-4 flex justify-end">
              <span className="rounded-full rounded-br-sm bg-brand-yellow px-4 py-2 text-sm font-medium text-brand-navy">
                I&apos;m great, thank you!
              </span>
            </div>

            <div className="mt-6 flex items-end gap-1.5 border-t border-border pt-5">
              {[10, 18, 26, 14, 30, 22, 12, 26, 18, 8, 20, 28, 16].map((h, i) => (
                <span key={i} className="w-2 rounded-full bg-brand-accent/70" style={{ height: `${h}px` }} />
              ))}
              <span className="ml-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Waves className="h-4 w-4" /> Speaking practice
              </span>
            </div>

            <div className="mt-5 flex items-center justify-between rounded-lg bg-brand-yellow/10 px-4 py-3">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-brand-navy">
                <Sparkles className="h-4 w-4" /> New vocabulary
              </span>
              <span className="text-xs text-muted-foreground">opportunity · confidence · progress</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
