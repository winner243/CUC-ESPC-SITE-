import Link from "next/link"

import { Button } from "@/components/ui/button"
import { MobileNav } from "@/components/landing/mobile-nav"
import { club, navLinks } from "@/content/landing"

/** Navigation publique de la landing (desktop + mobile). */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="#accueil" className="flex items-center gap-2.5" aria-label={`${club.shortName} — accueil`}>
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-navy text-sm font-bold text-brand-yellow"
          >
            CE
          </span>
          <span className="flex flex-col leading-tight">
            <span className="whitespace-nowrap text-sm font-bold tracking-tight text-brand-navy">CUC-ESPC</span>
            {/* Masqué sous lg : évite le débordement du header entre 768 et 1024 px */}
            <span className="hidden text-xs text-muted-foreground lg:block">English Specific Club</span>
          </span>
        </Link>

        <nav aria-label="Navigation principale" className="hidden items-center gap-1 lg:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="whitespace-nowrap rounded-md px-2 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-accent hover:text-foreground lg:px-3"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <Button variant="ghost" asChild>
            <Link href="/login">Connexion</Link>
          </Button>
          <Button className="bg-brand-yellow font-semibold text-brand-navy hover:bg-brand-yellow-strong" asChild>
            <Link href="/register">Rejoindre le club</Link>
          </Button>
        </div>

        <MobileNav />
      </div>
    </header>
  )
}
