import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { supabaseUnavailableResponse, supabaseUnavailableUnlessConfigured } from '@/lib/supabase/api'
import { SupabaseTimeoutError, withTimeout } from '@/lib/supabase/timeout'
import { serialize } from 'next-mdx-remote/serialize'
import fs from 'fs/promises'
import path from 'path'
import type { Tema, TocItem } from '@/types/database'
import { computeParagraphId } from '@/lib/paragraph-id'
import { getUserRole, hasTemaAccess, type AccessRole } from '@/lib/access'
import { temaSlugSchema } from '@/lib/schemas'

/** Carpeta raíz de los MDX. Nada fuera de aquí se puede leer desde esta ruta. */
const CONTENT_ROOT = path.resolve(process.cwd(), 'content', 'temas')

/**
 * Ruta absoluta del MDX de un tema, o null si se sale de CONTENT_ROOT.
 * slug: general-01-constitucion → content/temas/general/01-constitucion.mdx
 * El slug ya viene validado con temaSlugSchema y debe existir en la tabla temas;
 * esta comprobación es una segunda barrera por si cambia el formato.
 */
function resolveContentPath(slug: string, parte: string): string | null {
  const prefix = `${parte}-`
  if (!slug.startsWith(prefix)) return null
  const filename = `${slug.slice(prefix.length)}.mdx`
  const parteDir = path.resolve(CONTENT_ROOT, parte)
  const filePath = path.resolve(parteDir, filename)
  // Debe quedar exactamente en content/temas/<parte>/<fichero>.mdx
  if (path.dirname(parteDir) !== CONTENT_ROOT) return null
  if (path.dirname(filePath) !== parteDir) return null
  return filePath
}

// ── Hast types (inline, avoids @types/hast dependency) ────────────────────────
interface HastText {
  type: 'text'
  value: string
}
interface HastElement {
  type: 'element'
  tagName: string
  properties: Record<string, unknown>
  children: HastNode[]
}
interface HastRoot {
  type: 'root'
  children: HastNode[]
}
type HastNode = HastText | HastElement | HastRoot | { type: string }

// Inline hast walker — avoids unist-util-visit dependency
function walkHast(node: HastNode, visitor: (node: HastNode) => void): void {
  visitor(node)
  if ('children' in node && Array.isArray(node.children)) {
    for (const child of node.children) walkHast(child, visitor)
  }
}

function getTextContent(node: HastNode): string {
  if (node.type === 'text') return (node as HastText).value
  if ('children' in node && Array.isArray(node.children)) {
    return (node.children as HastNode[]).map(getTextContent).join('')
  }
  return ''
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
}

const ANNOTATABLE_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote'])
const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

function extractTeaser(mdx: string): string {
  // Simple paragraph extraction — does not handle all MDX syntax
  const blocks = mdx.split(/\n\n+/)
  const paragraphs: string[] = []
  for (const block of blocks) {
    const trimmed = block.trim()
    if (!trimmed) continue
    if (/^[#>*\-<`\s]/.test(trimmed)) continue
    paragraphs.push(trimmed)
    if (paragraphs.length >= 2) break
  }
  return paragraphs.join('\n\n')
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const unavailable = supabaseUnavailableUnlessConfigured()
  if (unavailable) return unavailable

  const { slug: rawSlug } = await params

  // 1. Validar el formato del slug ANTES de tocar la base de datos o el disco
  const slugParsed = temaSlugSchema.safeParse(rawSlug)
  if (!slugParsed.success) {
    return NextResponse.json({ error: 'Tema no válido' }, { status: 400 })
  }
  const slug = slugParsed.data

  const supabase = await createSupabaseServerClient()

  // 2 y 3, con límite de tiempo: si Supabase no responde, 503 en vez de
  // dejar la petición colgada (o devolver un 404 falso).
  let tema: Tema | null
  let role: AccessRole = 'guest'
  try {
    // 2. El tema debe existir en la tabla y estar publicado
    const { data: temaRaw, error: temaError } = await withTimeout(
      supabase.from('temas').select('*').eq('slug', slug).maybeSingle(),
      '[api/content] tema'
    )

    if (temaError) {
      console.error('[api/content] error leyendo el tema', { slug, code: temaError.code, message: temaError.message })
      return supabaseUnavailableResponse()
    }

    tema = temaRaw as Tema | null

    if (!tema || !tema.published) {
      return NextResponse.json({ error: 'Tema no encontrado' }, { status: 404 })
    }

    // 3. Rol del usuario (los invitados ven el tema gratuito completo y el teaser del resto)
    const {
      data: { user },
    } = await withTimeout(supabase.auth.getUser(), '[api/content] getUser')

    if (user) {
      role = await withTimeout(getUserRole(supabase, user.id), '[api/content] rol')
    }
  } catch (error) {
    if (!(error instanceof SupabaseTimeoutError)) throw error
    console.error(error.message)
    return supabaseUnavailableResponse()
  }

  // 4. Acceso: regla única de src/lib/access.ts
  const hasFullAccess = hasTemaAccess(role, tema)

  // 5. Ruta del fichero, comprobada dentro de content/temas
  const filePath = resolveContentPath(slug, tema.parte)
  if (!filePath) {
    console.error('[api/content] slug y parte no casan o ruta fuera de content/temas', { slug, parte: tema.parte })
    return NextResponse.json({ error: 'Contenido no encontrado' }, { status: 404 })
  }

  let rawMdx: string
  try {
    rawMdx = await fs.readFile(filePath, 'utf-8')
  } catch {
    return NextResponse.json({ error: 'Contenido no encontrado' }, { status: 404 })
  }

  const content = hasFullAccess ? rawMdx : extractTeaser(rawMdx)

  // 6. Build rehype plugin that assigns data-pid to annotatable blocks
  const toc: TocItem[] = []

  const rehypeParagraphIds = () => (tree: HastNode) => {
    const counters: Record<string, number> = {}

    walkHast(tree, (node) => {
      if (node.type !== 'element') return
      const el = node as HastElement
      if (!ANNOTATABLE_TAGS.has(el.tagName)) return

      const tagName = el.tagName
      if (counters[tagName] === undefined) counters[tagName] = 0
      const index = counters[tagName]++

      const text = getTextContent(el)
      const pid = computeParagraphId(tagName, index, text)
      el.properties['data-pid'] = pid

      if (HEADING_TAGS.has(tagName)) {
        const headingSlug = slugify(text)
        el.properties['id'] = headingSlug
        toc.push({
          level: parseInt(tagName[1], 10),
          text,
          pid,
        })
      }
    })
  }

  const source = await serialize(content, {
    mdxOptions: {
      rehypePlugins: [rehypeParagraphIds],
    },
  })

  return NextResponse.json({
    source,
    paywalled: !hasFullAccess,
    titulo: tema.titulo,
    temaId: tema.id,
    toc,
  })
}
