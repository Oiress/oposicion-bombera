import type { NextConfig } from 'next'

/**
 * Subcarpeta donde se publica la web. En GitHub Pages (proyecto) es
 * "/oposicion-bombera"; en local, vacía. Se fija al compilar: si cambia, hay
 * que volver a compilar. Sin barra final.
 */
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '')

const nextConfig: NextConfig = {
  // Exportación estática: `next build` deja la web en out/ (solo HTML, CSS y
  // JS). No hay servidor: nada de proxy, Route Handlers, Server Actions ni
  // cookies() / headers(). Todo lo que depende del usuario va en el navegador.
  output: 'export',
  // /consorcio → /consorcio/index.html: es lo que sirve GitHub Pages sin
  // reglas de reescritura.
  trailingSlash: true,
  // Sin servidor no hay optimizador de imágenes.
  images: { unoptimized: true },
  basePath,
  // Raíz explícita = carpeta del proyecto. Es lo que Next detecta por defecto
  // en un checkout normal; fijarla evita que, si hay otros lockfiles por encima
  // (p. ej. worktrees en .claude/worktrees/), tome otra carpeta como raíz.
  turbopack: {
    root: __dirname,
  },
}

export default nextConfig
