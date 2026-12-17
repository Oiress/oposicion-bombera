// Esqueleto del listado de temas mientras llega la consulta a Supabase.
export default function TemasLoading() {
  return (
    <div className="container mx-auto max-w-5xl px-4 py-12" aria-busy="true">
      <span className="sr-only" role="status">
        Cargando el temario…
      </span>
      <div aria-hidden="true" className="animate-pulse">
        <div className="mb-3 h-9 w-64 rounded-md bg-muted" />
        <div className="mb-10 h-5 w-full max-w-lg rounded-md bg-muted" />
        {[6, 6].map((count, section) => (
          <div key={section} className="mb-12">
            <div className="mb-6 h-7 w-48 rounded-md bg-muted" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: count }, (_, i) => (
                <div key={i} className="h-32 rounded-xl border bg-muted/40" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
