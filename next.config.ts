import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // next-mdx-remote handles MDX at runtime, no webpack MDX loader needed
  serverExternalPackages: ['next-mdx-remote'],
  // Raíz explícita = carpeta del proyecto. Es lo que Next detecta por defecto
  // en un checkout normal; fijarla evita que, si hay otros lockfiles por encima
  // (p. ej. worktrees en .claude/worktrees/), tome otra carpeta como raíz.
  // Next copia este valor también a outputFileTracingRoot.
  turbopack: {
    root: __dirname,
  },
}

export default nextConfig
