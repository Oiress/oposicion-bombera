'use client'

import { useEffect, useState } from 'react'
import { useSession } from '@/lib/auth/session'
import {
  cargarIlustracionPortada,
  ILUSTRACION_PORTADA,
  marcarIlustracionRota,
  useIlustracionPortada,
} from '@/lib/recursos-privados'
import { cn } from '@/lib/utils'
import { Emblema } from './emblema'

/**
 * Cabecera de la portada: con sesión de una cuenta (no anónima), la
 * ilustración privada del planificador; sin sesión, mientras se lee la sesión
 * o si la imagen no se puede cargar, el emblema de siempre.
 *
 * Con sesión, mientras llega la imagen se reserva su hueco con la misma
 * proporción para que no salte la maquetación.
 */
export function EmblemaPortada() {
  const { status, user } = useSession()
  const userId = status === 'signed-in' && user && !user.is_anonymous ? user.id : null
  const actual = useIlustracionPortada((s) => s.actual)
  const [cargada, setCargada] = useState<string | null>(null)

  useEffect(() => {
    if (userId) void cargarIlustracionPortada(userId)
  }, [userId])

  const entrada = userId && actual?.userId === userId ? actual : null
  if (!userId || entrada?.estado === 'sin-imagen') return <Emblema className="mb-6 h-24 w-[5.4rem]" />

  const url = entrada?.estado === 'lista' ? entrada.url : null
  const visible = url !== null && cargada === url
  return (
    <div
      className={cn(
        'relative mb-7 aspect-[900/1273] h-[13.75rem] overflow-hidden rounded-xl border-2 border-ambar bg-marino-profundo sm:h-[18.75rem]',
        'shadow-[0_14px_32px_-12px_rgb(0_0_0/0.65),0_0_0_4px_rgb(11_29_51/0.55)]',
        !visible && 'motion-safe:animate-pulse',
      )}
      aria-busy={!visible}
    >
      {url && (
        // eslint-disable-next-line @next/next/no-img-element -- imagen privada con URL firmada (sin optimizador en una web estática)
        <img
          key={url}
          src={url}
          alt={ILUSTRACION_PORTADA.alt}
          width={ILUSTRACION_PORTADA.ancho}
          height={ILUSTRACION_PORTADA.alto}
          decoding="async"
          fetchPriority="high"
          className={cn(
            'size-full object-cover transition-opacity duration-300 motion-reduce:transition-none',
            visible ? 'opacity-100' : 'opacity-0',
          )}
          onLoad={() => setCargada(url)}
          onError={() => userId && marcarIlustracionRota(userId, url)}
        />
      )}
    </div>
  )
}
