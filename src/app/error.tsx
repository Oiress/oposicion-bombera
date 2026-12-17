'use client'

import { useEffect } from 'react'
import { Button } from '@/components/ui/button'

/** Referencia del error para cruzarla con los registros del servidor. */
function errorDigest(error: unknown): string | undefined {
  if (error instanceof Error && 'digest' in error && typeof error.digest === 'string') {
    return error.digest
  }
  return undefined
}

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  const digest = errorDigest(error)

  return (
    <div className="container mx-auto max-w-xl px-4 py-16 text-center" role="alert">
      <h1 className="mb-3 text-2xl font-bold tracking-tight">Algo ha ido mal</h1>
      <p className="mb-6 text-muted-foreground">
        No hemos podido cargar esta página. Inténtalo de nuevo en unos segundos.
      </p>
      <Button onClick={() => retry()}>Reintentar</Button>
      {digest && (
        <p className="mt-6 text-xs text-muted-foreground">
          Referencia del error: <code>{digest}</code>
        </p>
      )}
    </div>
  )
}
