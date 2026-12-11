import { getLandingContent } from "@/lib/admin/content-settings.service"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { SiteHeader } from "@/components/landing/site-header"
import { Hero } from "@/components/landing/hero"
import { Benefits } from "@/components/landing/benefits"
import { Programme } from "@/components/landing/programme"
import { Approach } from "@/components/landing/approach"
import { Practice } from "@/components/landing/practice"
import { Certification } from "@/components/landing/certification"
import { JoinSteps } from "@/components/landing/join-steps"
import { Faq } from "@/components/landing/faq"
import { Contact } from "@/components/landing/contact"
import { FinalCta } from "@/components/landing/final-cta"
import { SiteFooter } from "@/components/landing/site-footer"
import { hero as heroDefaults } from "@/content/landing"

/**
 * Landing publique CUC-ESPC (Mission 9).
 * Contenus structurés : src/content/landing.ts (source de vérité).
 * Surcharges administrables : table `landing_content` (hero + footer),
 * mécanisme module G existant — si la table est vide ou inaccessible,
 * le contenu par défaut est explicitement signalé (jamais présenté comme
 * personnalisé).
 */
export default async function LandingPage() {
  const supabase = await createSupabaseServerClient()
  const { entries } = supabase
    ? await getLandingContent(supabase)
    : { entries: {} as Record<string, string> }

  const isDefault = Object.keys(entries).length === 0

  return (
    <div className="landing-scope flex min-h-screen flex-col bg-background">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-navy focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Aller au contenu
      </a>

      <SiteHeader />

      <main id="contenu" className="flex-1">
        <Hero
          title={entries.hero_title ?? heroDefaults.title}
          subtitle={entries.hero_subtitle ?? heroDefaults.subtitle}
          ctaPrimary={entries.hero_cta_primary ?? heroDefaults.ctaPrimary}
          ctaSecondary={entries.hero_cta_secondary ?? heroDefaults.ctaSecondary}
        />
        <Benefits />
        <Programme />
        <Approach />
        <Practice />
        <Certification />
        <JoinSteps />
        <Faq />
        <Contact />
        <FinalCta />

        {isDefault ? (
          <p className="mx-auto max-w-6xl px-4 py-4 text-center text-xs text-muted-foreground">
            Contenu par défaut — non personnalisé (module landing non encore renseigné depuis l&apos;administration).
          </p>
        ) : null}
      </main>

      <SiteFooter footerText={entries.footer_text ?? "CUC-ESPC — Catholic University of the Congo English Specific Club"} />
    </div>
  )
}
