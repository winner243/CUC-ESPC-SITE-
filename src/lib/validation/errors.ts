/**
 * Gestion des erreurs — règles RESSOURCES (`00-CORE/gestion-erreurs.md`) :
 * messages utiles côté utilisateur, jamais de détails techniques sensibles,
 * aucun catch silencieux sans commentaire justifiant l'ignorance volontaire.
 */

/** Premier message d'erreur d'un résultat Zod (sans exposer le détail technique). */
export function getFirstErrorMessage(result: {
  success: true
} | {
  success: false
  error: { issues: Array<{ message: string }> }
}): string | null {
  if (result.success) return null
  return result.error.issues[0]?.message ?? "Données invalides."
}

/**
 * Traduit une erreur Supabase Auth en message utilisateur sûr
 * (aucune fuite de détail interne — messages génériques côté client).
 */
export function describeAuthError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : undefined

  switch (code) {
    case "invalid_credentials":
      return "Identifiants incorrects."
    case "email_not_confirmed":
      return "Adresse e-mail non confirmée. Vérifiez votre boîte de réception."
    case "user_already_exists":
      return "Un compte existe déjà avec cette adresse e-mail."
    case "over_email_send_rate_limit":
    case "rate_limit_exceeded":
      return "Trop de demandes. Réessayez plus tard."
    case "weak_password":
      return "Le mot de passe est trop faible."
    case "signup_disabled":
      return "L'inscription est actuellement désactivée."
    default:
      return "Une erreur est survenue. Réessayez plus tard."
  }
}
