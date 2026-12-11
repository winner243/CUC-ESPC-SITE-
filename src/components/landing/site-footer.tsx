import Link from "next/link"

import { club, navLinks } from "@/content/landing"

interface SiteFooterProps {
  footerText: string
}

/** SECTION 11 — Footer. Aucun contact fabriqué : uniquement l'identité et les routes réelles. */
export function SiteFooter({ footerText }: SiteFooterProps) {
  return (
    <footer className="bg-brand-navy py-12 text-white">
      <div className="mx-auto max-w-6xl px-4">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-yellow text-sm font-bold text-brand-navy"
              >
                CE
              </span>
              <span className="text-sm font-bold tracking-tight">{club.shortName}</span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-white/75">{club.fullName}</p>
            <p className="mt-2 text-sm text-white/60">
              {club.university}
              <br />
              {club.location}
            </p>
          </div>

          <nav aria-label="Navigation de pied de page">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-yellow">Navigation</h2>
            <ul className="mt-4 space-y-2.5">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-white/75 underline-offset-4 hover:text-white hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-yellow">Membres</h2>
            <ul className="mt-4 space-y-2.5">
              <li>
                <Link href="/login" className="text-sm text-white/75 underline-offset-4 hover:text-white hover:underline">
                  Accès membre
                </Link>
              </li>
              <li>
                <Link href="/register" className="text-sm text-white/75 underline-offset-4 hover:text-white hover:underline">
                  Créer un compte
                </Link>
              </li>
              <li>
                <Link href="/forgot-password" className="text-sm text-white/75 underline-offset-4 hover:text-white hover:underline">
                  Mot de passe oublié
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-white/15 pt-6 text-xs text-white/55 sm:flex-row sm:items-center sm:justify-between">
          <p>{footerText}</p>
          <p>© {new Date().getFullYear()} {club.shortName} — {club.university}</p>
        </div>
      </div>
    </footer>
  )
}
