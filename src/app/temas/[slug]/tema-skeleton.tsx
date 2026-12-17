// Esqueleto del visor de un tema mientras se resuelven la sesión y el rol del
// usuario. Imita la columna central de /temas/[slug]/page.tsx.
//
// No es un loading.tsx a propósito: un loading.tsx empieza el streaming (y fija
// el código 200) antes de que la página sepa si el tema existe, así que
// notFound() ya no podía devolver un 404 de verdad. La página lo usa como
// fallback de un <Suspense> que abre DESPUÉS de comprobar el tema.
const LINE_WIDTHS = ['w-full', 'w-11/12', 'w-full', 'w-10/12', 'w-full', 'w-9/12']

export function TemaSkeleton() {
  return (
    <div
      className="flex h-[calc(100vh-var(--nav-height,4rem))] overflow-hidden"
      aria-busy="true"
    >
      <span className="sr-only" role="status">
        Cargando el tema…
      </span>
      <div className="flex-1 overflow-hidden" aria-hidden="true">
        <div className="mx-auto max-w-3xl animate-pulse px-4 py-10">
          <div className="mb-3 h-5 w-32 rounded-md bg-muted" />
          <div className="mb-10 h-9 w-3/4 rounded-md bg-muted" />
          {[0, 1, 2].map((block) => (
            <div key={block} className="mb-8 space-y-3">
              <div className="mb-4 h-6 w-1/2 rounded-md bg-muted" />
              {LINE_WIDTHS.map((width, i) => (
                <div key={i} className={`h-4 rounded bg-muted ${width}`} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
