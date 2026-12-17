import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { supabaseUnavailableUnlessConfigured } from '@/lib/supabase/api'
import { annotationIdSchema, parseJsonBody, updateAnnotationSchema } from '@/lib/schemas'
import { checkLimit } from '@/lib/rate-limit'

// Editar o borrar una anotación propia no exige acceso al tema (p. ej. un
// usuario que deja de ser premium puede seguir borrando sus notas); la
// propiedad se comprueba aquí por user_id y además por RLS.
// El contenido se guarda como texto plano sin escapar (ver api/annotations).

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>

type OwnedAnnotationResult =
  | { ok: true }
  | { ok: false; response: NextResponse }

async function findOwnAnnotation(
  supabase: SupabaseClient,
  id: string,
  userId: string,
  logContext: string
): Promise<OwnedAnnotationResult> {
  const { data: existing, error } = await supabase
    .from('annotations')
    .select('id, user_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    console.error(`[${logContext}] error buscando anotación`, { userId, annotationId: id, code: error.code, message: error.message })
    return { ok: false, response: NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 }) }
  }
  if (!existing || existing.user_id !== userId) {
    return { ok: false, response: NextResponse.json({ error: 'Anotación no encontrada' }, { status: 404 }) }
  }
  return { ok: true }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const unavailable = supabaseUnavailableUnlessConfigured()
  if (unavailable) return unavailable

  const { id: rawId } = await params
  const idParsed = annotationIdSchema.safeParse(rawId)
  if (!idParsed.success) {
    return NextResponse.json({ error: 'id de anotación no válido' }, { status: 400 })
  }
  const id = idParsed.data

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  if (!checkLimit(user.id, 'annotation-update')) {
    return NextResponse.json({ error: 'Demasiadas peticiones, inténtalo más tarde' }, { status: 429 })
  }

  const body = await parseJsonBody(request, updateAnnotationSchema)
  if (!body.ok) return NextResponse.json(body.body, { status: body.status })

  const found = await findOwnAnnotation(supabase, id, user.id, 'api/annotations PATCH')
  if (!found.ok) return found.response

  const patch: { content?: string; color?: 'yellow' | 'green' | 'pink' | 'blue' } = {}
  if (body.data.content !== undefined) patch.content = body.data.content
  if (body.data.color !== undefined) patch.color = body.data.color

  const { data, error } = await supabase
    .from('annotations')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) {
    console.error('[api/annotations PATCH] error actualizando anotación', { userId: user.id, annotationId: id, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudo actualizar la anotación' }, { status: 500 })
  }
  return NextResponse.json({ annotation: data })
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const unavailable = supabaseUnavailableUnlessConfigured()
  if (unavailable) return unavailable

  const { id: rawId } = await params
  const idParsed = annotationIdSchema.safeParse(rawId)
  if (!idParsed.success) {
    return NextResponse.json({ error: 'id de anotación no válido' }, { status: 400 })
  }
  const id = idParsed.data

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  if (!checkLimit(user.id, 'annotation-delete')) {
    return NextResponse.json({ error: 'Demasiadas peticiones, inténtalo más tarde' }, { status: 429 })
  }

  const found = await findOwnAnnotation(supabase, id, user.id, 'api/annotations DELETE')
  if (!found.ok) return found.response

  const { error } = await supabase
    .from('annotations')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) {
    console.error('[api/annotations DELETE] error borrando anotación', { userId: user.id, annotationId: id, code: error.code, message: error.message })
    return NextResponse.json({ error: 'No se pudo borrar la anotación' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
