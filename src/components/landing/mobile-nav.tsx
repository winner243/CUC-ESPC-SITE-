"use client"

import Link from "next/link"
import { Menu, X } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { navLinks } from "@/content/landing"

/**
 * Menu mobile de la landing (Mission 9).
 * Accessible : bouton avec aria-expanded / aria-controls, fermeture au
 * clavier (Échap) et au clic sur un lien, cible tactile ≥ 44 px.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false)

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="landing-mobile-menu"
        aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-background text-foreground"
      >
        {open ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
      </button>

      {open ? (
        <div
          id="landing-mobile-menu"
          className="absolute inset-x-0 top-full border-b border-border bg-background shadow-md"
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false)
          }}
        >
          <nav aria-label="Navigation mobile" className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-3 text-base font-medium text-foreground hover:bg-accent"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-2 flex flex-col gap-2 border-t border-border pt-4">
              <Button variant="outline" asChild>
                <Link href="/login" onClick={() => setOpen(false)}>
                  Connexion
                </Link>
              </Button>
              <Button className="bg-brand-yellow font-semibold text-brand-navy hover:bg-brand-yellow-strong" asChild>
                <Link href="/register" onClick={() => setOpen(false)}>
                  Rejoindre le club
                </Link>
              </Button>
            </div>
          </nav>
        </div>
      ) : null}
    </div>
  )
}
