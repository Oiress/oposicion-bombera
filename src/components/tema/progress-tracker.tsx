'use client'

import { useEffect } from 'react'
import { getSupabase } from '@/lib/supabase/client'
import { registerUnloadSave, UNLOAD_PRIORITY, type PendingSave } from './unload-saver'
import { progressSave } from './viewer-data'

/** Id del contenedor con scroll del visor (lo pone components/tema/tema-page.tsx). */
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

/** Fila de progreso para `snapshot`, o null si ya no hay sesión. */
function progressRow(temaId: number, snapshot: ProgressSnapshot): PendingSave | null {
  try {
    return progressSave(temaId, snapshot.scrollPercent, snapshot.lastPid)
  } catch {
    return null
  }
}

function sendProgress(temaId: number, snapshot: ProgressSnapshot): void {
  const save = progressRow(temaId, snapshot)
  const supabase = getSupabase()
  if (!save || save.table !== 'progress' || !supabase) return
  // El progreso es best-effort: si falla, se reintenta en el siguiente intervalo.
  void Promise.resolve(supabase.from('progress').upsert(save.row)).catch(() => {})
}

function sameSnapshot(a: ProgressSnapshot, b: ProgressSnapshot) {
  return a.scrollPercent === b.scrollPercent && a.lastPid === b.lastPid
}

function scrollTopOf(container: HTMLElement | null): number {
  return container ? container.scrollTop : window.scrollY
}

interface UseProgressTrackerOptions {
  temaId: number
  /**
   * Solo se mide y guarda cuando es true: usuario con sesión, contenido listo
   * y progreso guardado ya leído (si la lectura falla, no se activa, para no
   * pisar lo guardado con un 0 %).
   */
  enabled: boolean
}

/**
 * Registra el avance de lectura midiendo el contenedor con scroll del visor.
 * No guarda nada hasta que el usuario se mueve de la posición inicial; desde
 * entonces guarda cada 5 s si ha cambiado, al salir del tema y al ocultar o
 * cerrar la página. No provoca renders: todo el estado vive en refs.
 */
export function useProgressTracker({ temaId, enabled }: UseProgressTrackerOptions): void {
  useEffect(() => {
    if (!enabled) return

    const container = getScrollContainer()
    const target: HTMLElement | Window = container ?? window
    const initialTop = scrollTopOf(container)
    let current: ProgressSnapshot = measure(container)
    let moved = false
    let lastSaved: ProgressSnapshot | null = null
    let frame = 0

    const update = () => {
      frame = 0
      if (Math.abs(scrollTopOf(container) - initialTop) >= 1) moved = true
      current = measure(container)
    }

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    /** Lo que falta por guardar, o null si no hay nada nuevo. */
    const pendingSnapshot = (): ProgressSnapshot | null => {
      if (!moved) return null
      if (lastSaved && sameSnapshot(lastSaved, current)) return null
      return current
    }

    const save = () => {
      const snapshot = pendingSnapshot()
      if (!snapshot) return
      lastSaved = snapshot
      sendProgress(temaId, snapshot)
    }

    target.addEventListener('scroll', onScroll, { passive: true })
    const unregister = registerUnloadSave({
      priority: UNLOAD_PRIORITY.progress,
      peek: () => {
        const snapshot = pendingSnapshot()
        return snapshot ? progressRow(temaId, snapshot) : null
      },
      markSent: () => {
        lastSaved = current
      },
    })
    const interval = window.setInterval(save, 5000)

    return () => {
      target.removeEventListener('scroll', onScroll)
      unregister()
      window.clearInterval(interval)
      // Sin medir aquí: al desmontar, el DOM del tema puede haber desaparecido.
      if (frame) cancelAnimationFrame(frame)
      // Guarda lo último al salir del tema (solo si el usuario se ha movido).
      save()
    }
  }, [temaId, enabled])
}
