import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Aviso } from '@/components/aviso'
import { buttonVariants } from '@/components/ui/button'
import { REGISTRO_ABIERTO } from '@/lib/site'
import { RegisterForm } from './register-form'

export const metadata: Metadata = {
  title: 'Crear cuenta',
  robots: { index: false },
}

// Hoy el registro está cerrado: solo hay una cuenta, creada a mano en
// Supabase (donde el registro también está desactivado). Para abrirlo más
// adelante: NEXT_PUBLIC_REGISTRO_ABIERTO=true, activar el registro en Supabase
// Auth y volver a publicar.
export default function RegisterPage() {
  if (!REGISTRO_ABIERTO) {
    return (
      <Aviso
        titulo="Registro cerrado"
        acciones={
          <Link href="/login/" className={buttonVariants({ variant: 'outline' })}>
            Iniciar sesión
          </Link>
        }
      >
        <p>Ahora mismo no se pueden crear cuentas nuevas.</p>
      </Aviso>
    )
  }
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  )
}
