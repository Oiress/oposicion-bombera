import { Suspense } from 'react'
import type { Metadata } from 'next'
import { AuthCallback } from './auth-callback'

export const metadata: Metadata = {
  title: 'Comprobando el enlace',
  robots: { index: false },
}

// Destino de los enlaces de los correos de Supabase Auth. Todo ocurre en el
// navegador (ver src/lib/auth/email-link.ts).
export default function AuthCallbackPage() {
  return (
    <Suspense>
      <AuthCallback />
    </Suspense>
  )
}
