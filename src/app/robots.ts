import type { MetadataRoute } from "next"

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"

/** robots.txt — pages d'application authentifiées exclues du crawl. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/dashboard", "/learn", "/teach", "/auth", "/api"],
      },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
  }
}
