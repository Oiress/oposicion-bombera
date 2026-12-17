import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { supabaseUnavailableUnlessConfigured } from '@/lib/supabase/api'
import { createAnnotationSchema, parseJsonBody, temaIdParamSchema } from '@/lib/schemas'
import { checkLimit } from '@/lib/rate-limit'
import { checkTemaAccess, getUserRole, temaAccessError } from '@/lib/access'

// Las notas se guardan tal cual (texto plano, sin escapar): el visor las muestra
// como texto con React, que ya escapa al renderizar. Escapar aquí corrompía el
// texto (&amp;quot;…). No pintar nunca este campo como HTML.

export async function GET(request: NextRequest) {
  const unavailable = supabaseUnavailableUnlessConfigured()
  if (unavailable) return unavailable

  const temaIdParsed = temaIdParamSchema.safeParse(request.nextUrl.searchParams.get('temaId') ?? '')
  if (!temaIdParsed.success) {
    return NextResponse.json({ error: 'temaId no válido' }, { status: 400 })
  }
  const temaId = temaIdParsed.data

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const role = await getUserRole(supabase, user.id)
  const access = await checkTemaAccess(supabase, temaId, role)
  if (!access.ok) {
    const { status, error } = temaAccessError(access.reason)
    return NextResponse.json({ error }, { status })
  }

  const { data, error } = await supabase
    .from('annotations')
    .select('*')
    .eq('user_id', user.id)
    .eq('tema_id', temaId)

  if (error) {
    console.error('[api/annotations GET] error leyendo anotaciones', { userId: user.id, temaId, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudieron cargar las anotaciones' }, { status: 500 })
  }
  return NextResponse.json({ annotations: data })
}

export async function POST(request: NextRequest) {
  const unavailable = supabaseUnavailableUnlessConfigured()
  if (unavailable) return unavailable

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  if (!checkLimit(user.id, 'annotation-create')) {
    return NextResponse.json({ error: 'Demasiadas peticiones, inténtalo más tarde' }, { status: 429 })
  }

  const body = await parseJsonBody(request, createAnnotationSchema)
  if (!body.ok) return NextResponse.json(body.body, { status: body.status })
  const input = body.data

  const role = await getUserRole(supabase, user.id)
  const access = await checkTemaAccess(supabase, input.tema_id, role)
  if (!access.ok) {
    const { status, error } = temaAccessError(access.reason)
    return NextResponse.json({ error }, { status })
  }

  const { data, error } = await supabase
    .from('annotations')
    .insert({
      user_id: user.id,
      tema_id: input.tema_id,
      paragraph_id: input.paragraph_id,
      type: input.type,
      content: input.content || null,
      color: input.color ?? null,
      range_start: input.range_start ?? null,
      range_end: input.range_end ?? null,
    })
    .select()
    .single()

  if (error) {
    console.error('[api/annotations POST] error creando anotación', { userId: user.id, temaId: input.tema_id, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudo guardar la anotación' }, { status: 500 })
  }
  return NextResponse.json({ annotation: data }, { status: 201 })
}
