import Link from "next/link"

import { Button } from "@/components/ui/button"
import { contact } from "@/content/landing"

/** SECTION (Contact) — aucune adresse e-mail ni téléphone fabriqués. */
export function Contact() {
  return (
    <section id="contact" className="border-b border-border bg-background py-16 sm:py-20">
      <div className="mx-auto flex max-w-4xl flex-col items-start gap-6 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-xl">
          <h2 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{contact.title}</h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">{contact.description}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-3">
          <Button className="bg-brand-yellow font-semibold text-brand-navy hover:bg-brand-yellow-strong" asChild>
            <Link href={contact.primary.href}>{contact.primary.label}</Link>
          </Button>
          <Button variant="outline" className="border-brand-navy text-brand-navy hover:bg-brand-navy hover:text-white" asChild>
            <Link href={contact.secondary.href}>{contact.secondary.label}</Link>
          </Button>
        </div>
      </div>
    </section>
  )
}
