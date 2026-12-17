'use client'

import { useEffect } from 'react'
import { create } from 'zustand'
import type { Session, User } from '@supabase/supabase-js'
import { getSupabase, setKeepaliveAccessToken } from '@/lib/supabase/client'
import type { UserRole } from '@/types/database'

/**
 * Sesión del usuario en el navegador. La web es estática: no hay servidor que
 * sepa quién eres, así que toda la interfaz que depende de la sesión se pinta
 * en el cliente a partir de este estado.
 *
 * - 'loading': aún no se ha leído la sesión guardada (HTML estático inicial).
 * - 'unconfigured': faltan las variables de Supabase (la web avisa).
 * - 'signed-out' / 'signed-in'.
 */
export type AuthStatus = 'loading' | 'unconfigured' | 'signed-out' | 'signed-in'

/** Rol del perfil: null mientras se lee; si la lectura falla, 'error'. */
export type RoleState = UserRole | 'error' | null

interface SessionState {
  status: AuthStatus
  user: User | null
  role: RoleState
}

export const useSessionStore = create<SessionState>(() => ({
  status: 'loading',
  user: null,
  role: null,
}))

/** Lee el rol del perfil (profiles es de solo lectura para el usuario). */
async function loadRole(userId: string) {
  const supabase = getSupabase()
  if (!supabase) return
  const { data, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle()
  // Si entretanto ha cambiado la sesión, este resultado ya no vale.
  if (useSessionStore.getState().user?.id !== userId) return
  if (error) {
    useSessionStore.setState({ role: 'error' })
    return
  }
  useSessionStore.setState({ role: data?.role === 'premium' ? 'premium' : 'free' })
}

function applySession(session: Session | null) {
  setKeepaliveAccessToken(session?.access_token ?? null)
  const previous = useSessionStore.getState()
  const user = session?.user ?? null
  if (!user) {
    useSessionStore.setState({ status: 'signed-out', user: null, role: null })
    return
  }
  const sameUser = previous.user?.id === user.id
  useSessionStore.setState({
    status: 'signed-in',
    user,
    role: sameUser ? previous.role : null,
  })
  if (!sameUser || previous.role === 'error') {
    // Fuera del callback de onAuthStateChange: llamar a Supabase desde dentro
    // puede bloquearse esperando al propio cambio de sesión.
    setTimeout(() => void loadRole(user.id), 0)
  }
}

let started = false

/**
 * Arranca la escucha de la sesión (una vez por pestaña). La monta
 * <SessionListener /> en el layout raíz.
 */
function startSessionListener(): void {
  if (started) return
  started = true
  const supabase = getSupabase()
  if (!supabase) {
    useSessionStore.setState({ status: 'unconfigured', user: null, role: null })
    return
  }
  // INITIAL_SESSION llega con la sesión guardada (o null) y, después, cada
  // inicio o cierre de sesión, refresco del token o cambio de usuario.
  supabase.auth.onAuthStateChange((_event, session) => applySession(session))
}

/** Componente sin interfaz que arranca la escucha de la sesión. */
export function SessionListener() {
  useEffect(() => {
    startSessionListener()
  }, [])
  return null
}

/** Estado de la sesión (para componentes). */
export function useSession(): SessionState {
  const status = useSessionStore((s) => s.status)
  const user = useSessionStore((s) => s.user)
  const role = useSessionStore((s) => s.role)
  return { status, user, role }
}

/** id del usuario con sesión, o lanza si no hay (para las escrituras). */
export function requireUserId(): string {
  const id = useSessionStore.getState().user?.id
  if (!id) throw Object.assign(new Error('Sin sesión'), { code: 'PGRST302' })
  return id
}
