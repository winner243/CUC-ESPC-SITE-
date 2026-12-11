"use server"

import { redirect } from "next/navigation"

import { isSupabaseConfigured } from "@/lib/supabase/env"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { createRateLimiter, AUTH_RATE_LIMIT_CONFIG } from "@/lib/rate-limit"
import { resolveSafeRedirect } from "@/lib/safe-redirect"
import { getClientIpKey } from "@/lib/request-ip"
import { describeAuthError, getFirstErrorMessage } from "@/lib/validation/errors"
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signUpSchema,
} from "@/lib/auth/schemas"
import { homePathForRole } from "@/lib/roles"
import { getProfileAccess, getProfileRole } from "@/lib/permissions"

export type AuthResult = {
  error?: string
  success?: string
}

export type AuthState = AuthResult | null

const authRateLimiter = createRateLimiter<`auth-${string}`>(AUTH_RATE_LIMIT_CONFIG)

/**
 * Rate limiting par IP sur les actions auth (brute force).
 * Retourne un résultat d'erreur utilisateur si la limite est dépassée.
 */
async function applyAuthRateLimit(action: string): Promise<AuthResult | null> {
  const ipKey = await getClientIpKey(action)
  const result = authRateLimiter.check(`auth-${ipKey}` as `auth-${string}`)
  if (!result.allowed) {
    return { error: "Trop de tentatives. Réessayez plus tard." }
  }
  return null
}

async function getServerClient() {
  if (!isSupabaseConfigured()) {
    return null
  }
  return createSupabaseServerClient()
}

/**
 * Connexion. Le redirect est piloté par le rôle lu en base (deny-by-default).
 */
export async function login(
  _prevState: AuthState,
  formData: FormData
): Promise<AuthResult> {
  const parsed = loginSchema.safeParse({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  })

  if (!parsed.success) {
    return { error: getFirstErrorMessage(parsed) ?? "Données invalides." }
  }

  const limited = await applyAuthRateLimit("login")
  if (limited) return limited

  const supabase = await getServerClient()
  if (!supabase) {
    return { error: "Supabase n'est pas configuré sur ce projet." }
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })

  if (error || !data.user) {
    // Message générique côté client (règle : jamais de détail sensible).
    return { error: describeAuthError(error) }
  }

  // Compte désactivé par le super_admin : on referme la session immédiatement.
  const access = await getProfileAccess(data.user.id)
  if (!access?.isActive) {
    await supabase.auth.signOut()
    return { error: "Ce compte a été désactivé. Contactez l'administration." }
  }

  authRateLimiter.reset(`auth-${await getClientIpKey("login")}` as `auth-${string}`)

  const next = String(formData.get("next") ?? "")
  const role = await getProfileRole(data.user.id)
  const target = resolveSafeRedirect(next, homePathForRole(role))
  redirect(target)
}

/**
 * Inscription apprenant (immédiatement active).
 * AUCUN rôle n'est accepté depuis le formulaire : le rôle est imposé en base
 * (`student` par défaut via trigger) — aucune élévation de privilèges possible.
 */
export async function signUp(
  _prevState: AuthState,
  formData: FormData
): Promise<AuthResult> {
  // Champs parasites ignorés volontairement : un champ `role` soumis par un
  // client malveillant ne doit JAMAIS être lu (décision : pas de rôle public).
  const parsed = signUpSchema.safeParse({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    fullName: String(formData.get("fullName") ?? ""),
  })

  if (!parsed.success) {
    return { error: getFirstErrorMessage(parsed) ?? "Données invalides." }
  }

  const limited = await applyAuthRateLimit("signup")
  if (limited) return limited

  const supabase = await getServerClient()
  if (!supabase) {
    return { error: "Supabase n'est pas configuré sur ce projet." }
  }

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: buildEmailRedirectTo(),
    },
  })

  if (error) {
    return { error: describeAuthError(error) }
  }

  if (data.session) {
    // Inscription confirmée immédiatement (confirmation email désactivée).
    return { success: "Votre compte a été créé. Bienvenue !" }
  }

  return {
    success: "Votre compte a été créé. Vérifiez votre boîte de réception pour confirmer votre adresse.",
  }
}

export async function logout(): Promise<void> {
  const supabase = await getServerClient()
  if (supabase) {
    const { error } = await supabase.auth.signOut()
    if (error) {
      // Dégradation maîtrisée : on redirige quand même (session potentiellement
      // expire côté serveur). Aucun secret loggé.
      console.error("signOut a échoué :", error.message)
    }
  }
  redirect("/login")
}

export async function forgotPassword(
  _prevState: AuthState,
  formData: FormData
): Promise<AuthResult> {
  const parsed = forgotPasswordSchema.safeParse({
    email: String(formData.get("email") ?? ""),
  })

  if (!parsed.success) {
    return { error: getFirstErrorMessage(parsed) ?? "Données invalides." }
  }

  const limited = await applyAuthRateLimit("forgot")
  if (limited) return limited

  const supabase = await getServerClient()
  if (!supabase) {
    return { error: "Supabase n'est pas configuré sur ce projet." }
  }

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: buildEmailRedirectTo("/reset-password"),
  })

  if (error) {
    return { error: describeAuthError(error) }
  }

  // Réponse volontairement identique que l'email existe ou non (anti-enum).
  return {
    success: "Si un compte existe avec cette adresse, un e-mail de réinitialisation a été envoyé.",
  }
}

export async function resetPassword(
  _prevState: AuthState,
  formData: FormData
): Promise<AuthResult> {
  const parsed = resetPasswordSchema.safeParse({
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  })

  if (!parsed.success) {
    return { error: getFirstErrorMessage(parsed) ?? "Données invalides." }
  }

  const supabase = await getServerClient()
  if (!supabase) {
    return { error: "Supabase n'est pas configuré sur ce projet." }
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  })

  if (error) {
    return { error: describeAuthError(error) }
  }

  redirect("/login?reason=password_updated")
}

function buildEmailRedirectTo(path = "/auth/callback"): string {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "")
  if (baseUrl) return `${baseUrl}${path}`
  // Fallback déterministe (le host réel est injecté par Supabase en dev).
  return path
}
