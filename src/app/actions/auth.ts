'use server'

import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { loginSchema, registerSchema } from '@/lib/schemas'
import { forgotPasswordSchema, resetPasswordSchema } from '@/app/auth/schemas'
import { safeNextPath } from '@/app/auth/redirect'
import { getSiteOrigin } from '@/app/auth/site-url'

export type AuthActionResult = { error: string } | { message: string } | undefined

const RESET_PASSWORD_PATH = '/restablecer-contrasena'

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value : ''
}

function firstIssue(issues: { message: string }[]): string {
  return issues[0]?.message ?? 'Datos inválidos'
}

async function callbackUrl(next: string): Promise<string> {
  const origin = await getSiteOrigin()
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`
}

export async function loginAction(formData: FormData): Promise<AuthActionResult> {
  const result = loginSchema.safeParse({
    email: field(formData, 'email'),
    password: field(formData, 'password'),
  })
  if (!result.success) {
    return { error: firstIssue(result.error.issues) }
  }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: result.data.email,
    password: result.data.password,
  })

  if (error) {
    if (error.code === 'email_not_confirmed') {
      return {
        error: 'Aún no has confirmado tu correo. Revisa tu bandeja de entrada y abre el enlace que te enviamos.',
      }
    }
    return { error: 'Correo o contraseña incorrectos. Inténtalo de nuevo.' }
  }

  redirect(safeNextPath(field(formData, 'next')))
}

export async function registerAction(formData: FormData): Promise<AuthActionResult> {
  const result = registerSchema.safeParse({
    email: field(formData, 'email'),
    password: field(formData, 'password'),
    confirmPassword: field(formData, 'confirmPassword'),
  })
  if (!result.success) {
    return { error: firstIssue(result.error.issues) }
  }

  const next = safeNextPath(field(formData, 'next'))
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.signUp({
    email: result.data.email,
    password: result.data.password,
    options: {
      emailRedirectTo: await callbackUrl(next),
    },
  })

  if (error) {
    if (error.code === 'user_already_exists' || error.message.toLowerCase().includes('already registered')) {
      return { error: 'Este correo ya está registrado. Prueba a iniciar sesión.' }
    }
    if (error.code === 'weak_password') {
      return { error: 'La contraseña es demasiado débil. Prueba con otra más larga.' }
    }
    if (error.status === 429) {
      return { error: 'Demasiados intentos. Espera unos minutos y vuelve a probar.' }
    }
    return { error: 'Error al crear la cuenta. Inténtalo de nuevo.' }
  }

  // Con la confirmación de correo activada, signUp no abre sesión: el usuario
  // tiene que abrir el enlace del correo (que pasa por /auth/callback).
  // Supabase devuelve lo mismo si el correo ya existía, para no revelarlo.
  if (!data.session) {
    return {
      message: `Te hemos enviado un correo a ${result.data.email}. Abre el enlace que contiene para confirmar tu cuenta y empezar a estudiar.`,
    }
  }

  redirect(next)
}

export async function forgotPasswordAction(formData: FormData): Promise<AuthActionResult> {
  const result = forgotPasswordSchema.safeParse({ email: field(formData, 'email') })
  if (!result.success) {
    return { error: firstIssue(result.error.issues) }
  }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.auth.resetPasswordForEmail(result.data.email, {
    redirectTo: await callbackUrl(RESET_PASSWORD_PATH),
  })

  if (error?.status === 429) {
    return { error: 'Has pedido demasiados enlaces. Espera unos minutos y vuelve a probar.' }
  }

  // Mismo mensaje exista o no la cuenta, para no revelar qué correos están registrados.
  return {
    message: `Si existe una cuenta con ${result.data.email}, recibirás un correo con un enlace para crear una contraseña nueva. Ábrelo en este mismo navegador.`,
  }
}

export async function resetPasswordAction(formData: FormData): Promise<AuthActionResult> {
  const result = resetPasswordSchema.safeParse({
    password: field(formData, 'password'),
    confirmPassword: field(formData, 'confirmPassword'),
  })
  if (!result.success) {
    return { error: firstIssue(result.error.issues) }
  }

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'Tu enlace ha caducado. Pide uno nuevo desde "¿Has olvidado tu contraseña?".' }
  }

  const { error } = await supabase.auth.updateUser({ password: result.data.password })
  if (error) {
    if (error.code === 'same_password') {
      return { error: 'La nueva contraseña debe ser distinta de la anterior.' }
    }
    if (error.code === 'weak_password') {
      return { error: 'La contraseña es demasiado débil. Prueba con otra más larga.' }
    }
    return { error: 'No se ha podido cambiar la contraseña. Inténtalo de nuevo.' }
  }

  redirect('/temas')
}

export async function logoutAction() {
  const supabase = await createSupabaseServerClient()
  await supabase.auth.signOut()
  redirect('/login')
}
