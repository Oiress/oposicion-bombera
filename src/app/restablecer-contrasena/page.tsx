import { Suspense } from 'react'
import type { Metadata } from 'next'
import { ResetPassword } from './reset-password'

export const metadata: Metadata = {
  title: 'Nueva contraseña',
  robots: { index: false },
}

// Se llega aquí desde el enlace del correo de recuperación (?code=…). Todo
// ocurre en el navegador: se canjea el enlace, se comprueba que la sesión es
// de recuperación y reciente, y se guarda la contraseña con updateUser.
export default function RestablecerContrasenaPage() {
  return (
    <Suspense>
      <ResetPassword />
    </Suspense>
  )
}
