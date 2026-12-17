import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { supabaseUnavailableUnlessConfigured } from '@/lib/supabase/api'
import { upsertProgressSchema, parseJsonBody, temaIdParamSchema } from '@/lib/schemas'
import { checkLimit } from '@/lib/rate-limit'
import { checkTemaAccess, getUserRole, temaAccessError } from '@/lib/access'

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>

type Guard =
  | { ok: true; supabase: SupabaseClient; userId: string; temaId: number }
  | { ok: false; response: NextResponse }

/**
 * Comprobaciones comunes de GET y PUT, en este orden:
 * temaId válido (400) → sesión (401) → tema publicado (404) → acceso (403).
 */
async function guard(temaIdStr: string): Promise<Guard> {
  const temaIdParsed = temaIdParamSchema.safeParse(temaIdStr)
  if (!temaIdParsed.success) {
    return { ok: false, response: NextResponse.json({ error: 'temaId no válido' }, { status: 400 }) }
  }
  const temaId = temaIdParsed.data

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: 'No autenticado' }, { status: 401 }) }
  }

  const role = await getUserRole(supabase, user.id)
  const access = await checkTemaAccess(supabase, temaId, role)
  if (!access.ok) {
    const { status, error } = temaAccessError(access.reason)
    return { ok: false, response: NextResponse.json({ error }, { status }) }
  }

  return { ok: true, supabase, userId: user.id, temaId }
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ temaId: string }> }
) {
  const unavailable = supabaseUnavailableUnlessConfigured()
  if (unavailable) return unavailable

  const g = await guard((await params).temaId)
  if (!g.ok) return g.response
  const { supabase, userId, temaId } = g

  const { data, error } = await supabase
    .from('progress')
    .select('*')
    .eq('user_id', userId)
    .eq('tema_id', temaId)
    .maybeSingle()

  if (error) {
    console.error('[api/progress GET] error leyendo el progreso', { userId, temaId, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudo cargar el progreso' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ scroll_percent: 0, last_paragraph_id: null })
  return NextResponse.json(data)
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ temaId: string }> }
) {
  const unavailable = supabaseUnavailableUnlessConfigured()
  if (unavailable) return unavailable

  const g = await guard((await params).temaId)
  if (!g.ok) return g.response
  const { supabase, userId, temaId } = g

  if (!checkLimit(userId, 'progress-write')) {
    return NextResponse.json({ error: 'Demasiadas peticiones, inténtalo más tarde' }, { status: 429 })
  }

  const body = await parseJsonBody(request, upsertProgressSchema)
  if (!body.ok) return NextResponse.json(body.body, { status: body.status })

  const { data, error } = await supabase
    .from('progress')
    .upsert({
      user_id: userId,
      tema_id: temaId,
      scroll_percent: body.data.scroll_percent,
      last_paragraph_id: body.data.last_paragraph_id,
      last_visited_at: new Date().toISOString(),
    })
    .select()
    .single()

  if (error) {
    console.error('[api/progress PUT] error guardando el progreso', { userId, temaId, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudo guardar el progreso' }, { status: 500 })
  }
  return NextResponse.json(data)
}
