'use client'

import { useEffect } from 'react'

/** Id del contenedor con scroll del visor (definido en app/temas/[slug]/page.tsx). */
export const SCROLL_CONTAINER_ID = 'content-scroll-container'

/**
 * Devuelve el contenedor que hace scroll en el visor. Si no existe (otra
 * maqueta), se usa el documento.
 */
export function getScrollContainer(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  return document.getElementById(SCROLL_CONTAINER_ID)
}

interface ProgressSnapshot {
  scrollPercent: number
  lastPid: string | null
}

function measure(container: HTMLElement | null): ProgressSnapshot {
  let scrollPercent = 0
  let viewTop = 0
  let viewBottom = window.innerHeight
  let root: ParentNode = document

  if (container) {
    const max = container.scrollHeight - container.clientHeight
    scrollPercent = max > 0 ? (container.scrollTop / max) * 100 : 0
    const rect = container.getBoundingClientRect()
    viewTop = rect.top
    viewBottom = rect.bottom
    root = container
  } else {
    const max = document.documentElement.scrollHeight - window.innerHeight
    scrollPercent = max > 0 ? (window.scrollY / max) * 100 : 0
  }

  // Párrafo más cercano al centro de la zona visible
  const mid = (viewTop + viewBottom) / 2
  let lastPid: string | null = null
  let bestDist = Infinity
  root.querySelectorAll<HTMLElement>('[data-pid]').forEach((el) => {
    const rect = el.getBoundingClientRect()
    if (rect.bottom < viewTop || rect.top > viewBottom) return
    const dist = Math.abs(rect.top + rect.height / 2 - mid)
    if (dist < bestDist) {
      bestDist = dist
      lastPid = el.dataset.pid ?? null
    }
  })

  return {
    scrollPercent: Math.round(Math.min(100, Math.max(0, scrollPercent))),
    lastPid,
  }
}

function sendProgress(temaId: number, snapshot: ProgressSnapshot) {
  return fetch(`/api/progress/${temaId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scroll_percent: snapshot.scrollPercent,
      last_paragraph_id: snapshot.lastPid,
    }),
    keepalive: true,
  }).catch(() => {
    // El progreso es best-effort: se reintenta en el siguiente intervalo.
  })
}

interface UseProgressTrackerOptions {
  temaId: number
  /** Solo se mide y guarda cuando es true (usuario con sesión y contenido listo). */
  enabled: boolean
}

/**
 * Registra el avance de lectura midiendo el contenedor con scroll del visor.
 * Guarda cada 5 s si ha cambiado, y al salir del tema o cerrar la pestaña.
 * No provoca renders: todo el estado vive en refs.
 */
export function useProgressTracker({ temaId, enabled }: UseProgressTrackerOptions): void {
  useEffect(() => {
    if (!enabled) return

    const container = getScrollContainer()
    const target: HTMLElement | Window = container ?? window
    let current: ProgressSnapshot = measure(container)
    const initial = current
    let lastSaved: ProgressSnapshot | null = null
    let frame = 0

    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        current = measure(container)
      })
    }

    const save = () => {
      if (
        lastSaved &&
        lastSaved.scrollPercent === current.scrollPercent &&
        lastSaved.lastPid === current.lastPid
      ) {
        return
      }
      lastSaved = current
      void sendProgress(temaId, current)
    }

    target.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', save)
    const interval = window.setInterval(save, 5000)

    return () => {
      target.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', save)
      window.clearInterval(interval)
      if (frame) cancelAnimationFrame(frame)
      // Guarda lo último al salir del tema si algo ha cambiado desde que se entró.
      const moved =
        current.scrollPercent !== initial.scrollPercent || current.lastPid !== initial.lastPid
      if (lastSaved || moved) save()
    }
  }, [temaId, enabled])
}
