import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { supabaseUnavailableUnlessConfigured } from '@/lib/supabase/api'
import { upsertSummarySchema, parseJsonBody, temaIdParamSchema } from '@/lib/schemas'
import { checkLimit } from '@/lib/rate-limit'
import { checkTemaAccess, getUserRole, temaAccessError } from '@/lib/access'

// El resumen se guarda como texto plano sin escapar: el visor lo muestra en un
// <textarea> (React escapa al renderizar). No pintarlo nunca como HTML.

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
    .from('summaries')
    .select('*')
    .eq('user_id', userId)
    .eq('tema_id', temaId)
    .maybeSingle()

  if (error) {
    console.error('[api/summaries GET] error leyendo el resumen', { userId, temaId, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudo cargar el resumen' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ content: '' })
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

  if (!checkLimit(userId, 'summary-write')) {
    return NextResponse.json({ error: 'Demasiadas peticiones, inténtalo más tarde' }, { status: 429 })
  }

  const body = await parseJsonBody(request, upsertSummarySchema)
  if (!body.ok) return NextResponse.json(body.body, { status: body.status })

  const { data, error } = await supabase
    .from('summaries')
    .upsert({ user_id: userId, tema_id: temaId, content: body.data.content })
    .select()
    .single()

  if (error) {
    console.error('[api/summaries PUT] error guardando el resumen', { userId, temaId, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudo guardar el resumen' }, { status: 500 })
  }
  return NextResponse.json(data)
}
