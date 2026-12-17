import type { Metadata } from 'next'
import { safeNextPath } from '@/app/auth/redirect'
import { RegisterForm } from './register-form'

export const metadata: Metadata = {
  title: 'Crear cuenta — CEIS Murcia',
  description: 'Regístrate gratis y empieza a estudiar el temario de bombero del CEIS Murcia.',
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { next } = await searchParams

  return <RegisterForm next={safeNextPath(next)} />
}
