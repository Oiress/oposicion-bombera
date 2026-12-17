import { Suspense } from 'react'
import type { Metadata } from 'next'
import { LoginForm } from './login-form'

export const metadata: Metadata = {
  title: 'Iniciar sesión',
  description: 'Accede a tu cuenta para continuar estudiando el temario.',
}

export default function LoginPage() {
  // El formulario lee ?next= y ?error= de la URL, que solo existe en el navegador.
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
