import type { Metadata } from "next"

import "./css/globals.css"

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default:
      "CUC-ESPC — Catholic University of the Congo English Specific Club",
    template: "%s | CUC-ESPC",
  },
  description:
    "CUC-ESPC : le club d'anglais de l'Université Catholique du Congo à Kinshasa. Encadrement progressif, pratique régulière et communauté universitaire pour améliorer votre anglais.",
  keywords: [
    "club d'anglais",
    "CUC-ESPC",
    "Université Catholique du Congo",
    "apprendre l'anglais",
    "Kinshasa",
    "étudiants RDC",
  ],
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "CUC-ESPC — English Specific Club",
    title: "CUC-ESPC — Speak English. Build Confidence. Unlock Opportunities.",
    description:
      "Le club d'anglais de l'Université Catholique du Congo : encadrement progressif, pratique régulière et communauté universitaire engagée.",
    url: APP_URL,
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fr">
      <body className="antialiased">{children}</body>
    </html>
  )
}
