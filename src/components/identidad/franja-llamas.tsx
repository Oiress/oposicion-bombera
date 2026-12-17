import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * Franja de llamas sobre el pie (dibujo propio, generado con curvas). Tres
 * capas: rojo detrás, naranja en medio y ámbar delante. Decorativa.
 */
const ANCHO = 1200
const BASE = 140

function lenguas(semilla: number, cantidad: number, alturaMax: number, alturaMin: number): string {
  const paso = ANCHO / cantidad
  let d = `M0 ${BASE}`
  for (let i = 0; i < cantidad; i++) {
    // Pseudoaleatorio fijo (igual en servidor y navegador)
    const r = (Math.sin((i + 1) * 12.9898 + semilla * 78.233) * 43758.5453) % 1
    const azar = Math.abs(r)
    const h = alturaMin + azar * (alturaMax - alturaMin)
    const x0 = i * paso
    const x1 = x0 + paso
    const punta = x0 + paso * (0.35 + azar * 0.3)
    d += ` C${(x0 + paso * 0.1).toFixed(1)} ${(BASE - h * 0.45).toFixed(1)} ${(punta - paso * 0.25).toFixed(1)} ${(BASE - h * 0.7).toFixed(1)} ${punta.toFixed(1)} ${(BASE - h).toFixed(1)}`
    d += ` C${(punta + paso * 0.05).toFixed(1)} ${(BASE - h * 0.6).toFixed(1)} ${(x1 - paso * 0.1).toFixed(1)} ${(BASE - h * 0.4).toFixed(1)} ${x1.toFixed(1)} ${(BASE - h * 0.15).toFixed(1)}`
  }
  return `${d} L${ANCHO} ${BASE} Z`
}

const CAPAS = [
  { d: lenguas(1, 22, 130, 60), fill: '#c4301a' },
  { d: lenguas(2, 28, 95, 40), fill: '#f77f00' },
  { d: lenguas(3, 34, 55, 18), fill: '#fcbf49' },
]

export function FranjaLlamas({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg
      viewBox={`0 0 ${ANCHO} ${BASE}`}
      preserveAspectRatio="none"
      className={cn('block h-16 w-full sm:h-24', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-brillo`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0" />
          <stop offset="100%" stopColor="#fff3c4" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      {CAPAS.map((capa) => (
        <path key={capa.fill} d={capa.d} fill={capa.fill} />
      ))}
      <rect x="0" y={BASE - 30} width={ANCHO} height="30" fill={`url(#${id}-brillo)`} />
    </svg>
  )
}
