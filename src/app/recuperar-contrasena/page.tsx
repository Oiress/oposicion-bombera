import type { Metadata } from 'next'
import { ForgotPasswordForm } from './forgot-password-form'

export const metadata: Metadata = {
  title: 'Recuperar contraseña',
  description: 'Recibe un enlace por correo para crear una contraseña nueva.',
}

export default function RecuperarContrasenaPage() {
  return <ForgotPasswordForm />
}
