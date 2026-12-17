'use client'

import { useEffect } from 'react'

/** Referencia del error para cruzarla con los registros del servidor. */
function errorDigest(error: unknown): string | undefined {
  if (error instanceof Error && 'digest' in error && typeof error.digest === 'string') {
    return error.digest
  }
  return undefined
}

// Sustituye al layout raíz: no recibe globals.css, así que lleva estilos propios
// y sigue el modo claro/oscuro del sistema.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  const digest = errorDigest(error)

  return (
    <html lang="es" style={{ colorScheme: 'light dark' }}>
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          margin: 0,
          padding: '4rem 1rem',
          textAlign: 'center',
        }}
      >
        <title>Algo ha ido mal — CEIS Murcia</title>
        <main role="alert">
          <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.75rem' }}>Algo ha ido mal</h1>
          <p style={{ opacity: 0.75, margin: '0 0 1.5rem' }}>
            No hemos podido cargar la página. Inténtalo de nuevo en unos segundos.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ padding: '0.5rem 1.5rem', cursor: 'pointer', font: 'inherit' }}
          >
            Reintentar
          </button>
          {digest && (
            <p style={{ opacity: 0.6, fontSize: '0.75rem', marginTop: '1.5rem' }}>
              Referencia del error: <code>{digest}</code>
            </p>
          )}
        </main>
      </body>
    </html>
  )
}
