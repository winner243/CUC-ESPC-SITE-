import { createClient, type SupabaseClient } from "@supabase/supabase-js"

import { getSupabaseEnv } from "@/lib/supabase/env"

const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

/**
 * Vrai quand la clé `service_role` est disponible.
 * `service_role` contourne RLS : ce client ne doit JAMAIS être importé ni
 * invoqué par du code exposé au client (composant navigateur, Server Action
 * appelé depuis l'UI sans vérification de rôle).
 */
export function isSupabaseAdminConfigured() {
  return Boolean(serviceRoleKey)
}

/**
 * Client Supabase `service_role` (contourne RLS) — usage serveur strictement
 * réservé au Super Admin : création des comptes professeur/apprenant,
 * écritures Storage, bootstrap. Retourne `null` si non configuré
 * (mode dégradé propre, jamais de faux succès).
 */
export async function createSupabaseAdminClient(): Promise<SupabaseClient | null> {
  if (!serviceRoleKey) {
    return null
  }

  const { url } = getSupabaseEnv()

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}
