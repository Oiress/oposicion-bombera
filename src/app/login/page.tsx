import type { Metadata } from 'next'
import { safeNextPath } from '@/app/auth/redirect'
import { authErrorMessage } from '@/app/auth/messages'
import { LoginForm } from './login-form'

export const metadata: Metadata = {
  title: 'Iniciar sesión — CEIS Murcia',
  description: 'Accede a tu cuenta para continuar estudiando el temario de bombero del CEIS Murcia.',
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { next, error } = await searchParams

  return <LoginForm next={safeNextPath(next)} initialError={authErrorMessage(error)} />
}
