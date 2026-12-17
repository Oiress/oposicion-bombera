'use client'

import { useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { completeEmailLink } from '@/lib/auth/email-link'
import { safeNextPath } from '@/lib/auth/redirect'

/**
 * Termina el intercambio PKCE (o el token_hash) del enlace del correo y vuelve
 * a ?next= (solo rutas relativas de esta web). Si falla, a /login/ con un
 * código de error fijo.
 */
export function AuthCallback() {
  const searchParams = useSearchParams()
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams(searchParams.toString())
    const next = safeNextPath(params.get('next'))
    void completeEmailLink(params).then((result) => {
      if (cancelled) return
      if (result.ok) router.replace(next)
      else router.replace(`/login/?error=${result.code}`)
    })
    return () => {
      cancelled = true
    }
  }, [searchParams, router])

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <p className="text-muted-foreground" role="status">
        Comprobando el enlace…
      </p>
    </div>
  )
}
