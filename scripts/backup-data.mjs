// Sauvegarde des données (staging) via l'API PostgREST — aucune clé imprimée.
// Usage : node scripts/backup-data.mjs
// Sortie : backups/data-<ISO>/*.json + manifest.json (sha256 par fichier)
// Non destructif : lecture seule (GET).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = readFileSync(join(ROOT, ".env.local"), "utf8");
const g = (n) => (env.match(new RegExp("^\\s*" + n + "\\s*=\\s*(.+?)\\s*$", "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");

const URL_ = g("NEXT_PUBLIC_SUPABASE_URL");
// Clé service (serveur uniquement) : nécessaire car les lectures REST sont
// fermées par RLS pour la clé publishable. Jamais imprimée ni exportée.
const KEY = g("SUPABASE_SERVICE_ROLE_KEY") || g("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
if (!URL_ || !KEY) { console.error("ENV manquant"); process.exit(1); }

const H = { apikey: KEY, Authorization: "Bearer " + KEY };

// 1. Liste des tables via le schéma OpenAPI de PostgREST
const spec = await (await fetch(URL_ + "/rest/v1/", { headers: { ...H, Accept: "application/openapi+json" } })).json();
const tables = Object.keys(spec.paths || {})
  .filter((p) => p.startsWith("/") && !p.includes("{") && !p.slice(1).includes("/") && p !== "/")
  .map((p) => p.slice(1));
console.log("Tables détectées:", tables.length);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dir = join(ROOT, "backups", `data-${stamp}`);
mkdirSync(dir, { recursive: true });

const manifest = { createdAt: new Date().toISOString(), source: "staging (PostgREST, lecture seule, clé service côté serveur)", tables: {} };
let total = 0;

for (const t of tables) {
  const rows = [];
  let from = 0;
  const pageSize = 1000;
  for (;;) {
    const r = await fetch(`${URL_}/rest/v1/${encodeURIComponent(t)}?select=*&limit=${pageSize}`, {
      headers: { ...H, Range: `${from}-${from + pageSize - 1}`, "Range-Unit": "items" },
    });
    if (!r.ok) { console.log(`  ${t}: HTTP ${r.status} (ignoré)`); break; }
    const batch = await r.json();
    rows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  const file = `${t}.json`;
  writeFileSync(join(dir, file), JSON.stringify(rows, null, 1));
  manifest.tables[t] = {
    rows: rows.length,
    sha256: createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
  };
  total += rows.length;
  console.log(`  ${t}: ${rows.length} ligne(s)`);
}

writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
const files = readdirSync(dir).length;
console.log(`\nSauvegarde créée: backups/data-${stamp} (${files} fichiers, ${total} lignes)`);
console.log("Contrôle d'intégrité: manifest.json contient sha256 par table.");
