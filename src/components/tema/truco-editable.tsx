'use client'

import { useId, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Eye, Lightbulb, Pencil, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useSession } from '@/lib/auth/session'
import { borrarBorrador, guardarBorrador, leerBorrador } from '@/lib/personalizacion/borradores'
import { borrarEdicionTruco, guardarEdicionTruco } from '@/lib/personalizacion/datos'
import { LIMITES } from '@/lib/personalizacion/tipos'
import { errorDetail } from '@/lib/supabase/errors'
import { ANNOTATION_UI_ATTR } from './highlight-renderer'
import { EditorTexto } from './insertos'
import { atributoMargen, lineasCabecera, lineasDeTexto } from './margen'
import { aMarkdownSencillo, MarkdownSencillo } from './markdown-sencillo'
import { usePersonalizacion } from './personalizacion-store'

const ICONO = { 'aria-hidden': true, focusable: false } as const

interface TrucoProps {
  titulo?: string
  emoji?: string
  /** truco:<hash>. Sin clave (temas antiguos) no se ofrece editar. */
  clave?: string
  /** Líneas que ocuparía el original en el margen (modo amplio; ver margen.ts). */
  lineas?: number
  children?: ReactNode
}

/**
 * Mnemotecnia (<Truco>) con la versión propia de la usuaria. Con «Editar»
 * cambia título, emoji y texto; entonces se ve «Tu versión», con «Ver
 * original» y «Restaurar original» (que borra su versión). El original sigue
 * en la página (oculto mientras se ve su versión): así sus subrayados y notas
 * no se pierden.
 */
export function TrucoEditable({ titulo, emoji, clave, lineas = Infinity, children }: TrucoProps) {
  const temaId = usePersonalizacion((s) => s.temaId)
  const edicion = usePersonalizacion((s) => (clave ? s.ediciones[clave] : undefined))
  const cargada = usePersonalizacion((s) => s.cargaEdiciones === 'listo')
  const session = useSession()
  const puedeEditar = !!clave && temaId !== null && session.status === 'signed-in' && cargada
  const [verOriginal, setVerOriginal] = useState(false)
  const [editando, setEditando] = useState(false)
  const [restaurando, setRestaurando] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  const tuya = !!edicion && !verOriginal && !editando
  const t = tuya ? edicion.titulo : titulo
  const e = tuya ? edicion.emoji ?? undefined : emoji
  // Al margen si es corta (la versión que se ve); mientras se edita, en la
  // columna del texto, donde el editor tiene sitio.
  const margen = editando
    ? undefined
    : atributoMargen(tuya ? lineasCabecera(edicion.titulo) + lineasDeTexto(edicion.contenido) : lineas)

  async function restaurar() {
    if (!clave || temaId === null) return
    setOcupado(true)
    try {
      await borrarEdicionTruco(temaId, clave)
      usePersonalizacion.getState().quitarEdicion(clave)
      setRestaurando(false)
      setVerOriginal(false)
      toast.success('Mnemotecnia original restaurada')
    } catch (error) {
      toast.error('No se ha podido restaurar el original', { description: errorDetail(error) })
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div
      className="t-caja t-truco"
      data-tuya={tuya ? '' : undefined}
      data-margen={margen}
      role="note"
      aria-label={`${t ? `Truco: ${t}` : 'Truco'}${tuya ? ' (tu versión)' : ''}`}
    >
      <div className="t-cab">
        <span className="t-chip">
          <Lightbulb {...ICONO} />
          Truco
        </span>
        {tuya && <span className="t-chip t-truco-tuya">Tu versión</span>}
        {!!edicion && verOriginal && !editando && <span className="t-chip t-truco-original">Original</span>}
        {t && <span className="t-cab-titulo">{t}</span>}
        {e && (
          <span className="t-truco-emoji" aria-hidden="true">
            {e}
          </span>
        )}
      </div>

      {editando && clave && temaId !== null && (
        <EditorTruco
          temaId={temaId}
          clave={clave}
          inicial={{
            titulo: edicion?.titulo ?? titulo ?? '',
            emoji: edicion?.emoji ?? emoji ?? '',
            contenido: edicion?.contenido ?? aMarkdownSencillo(children),
          }}
          onFin={() => {
            setEditando(false)
            setVerOriginal(false)
          }}
        />
      )}

      {/* El original no se desmonta: conserva los data-pid de subrayados y notas. */}
      <div className="t-cuerpo" hidden={tuya || editando}>
        {children}
      </div>
      {tuya && (
        <div className="t-cuerpo t-truco-texto-tuyo">
          <MarkdownSencillo texto={edicion.contenido} />
        </div>
      )}

      {puedeEditar && !editando && (
        <div className="t-truco-acciones" {...{ [ANNOTATION_UI_ATTR]: '' }}>
          <button type="button" className="t-truco-boton" onClick={() => setEditando(true)}>
            <Pencil {...ICONO} />
            {edicion ? 'Editar tu versión' : 'Editar'}
          </button>
          {edicion && (
            <>
              <button
                type="button"
                className="t-truco-boton"
                aria-pressed={verOriginal}
                onClick={() => setVerOriginal((v) => !v)}
              >
                <Eye {...ICONO} />
                {verOriginal ? 'Ver tu versión' : 'Ver original'}
              </button>
              <button type="button" className="t-truco-boton" onClick={() => setRestaurando(true)}>
                <RotateCcw {...ICONO} />
                Restaurar original
              </button>
            </>
          )}
        </div>
      )}

      <Dialog open={restaurando} onOpenChange={(o) => !ocupado && setRestaurando(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Restaurar la mnemotecnia original?</DialogTitle>
            <DialogDescription>
              Se borra tu versión de «{edicion?.titulo ?? titulo}» y vuelve a verse la del tema. No se puede
              deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRestaurando(false)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={() => void restaurar()} disabled={ocupado}>
              {ocupado ? 'Restaurando…' : 'Restaurar original'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

interface Cabecera {
  titulo: string
  emoji: string
}

function EditorTruco({
  temaId,
  clave,
  inicial,
  onFin,
}: {
  temaId: number
  clave: string
  inicial: Cabecera & { contenido: string }
  onFin: () => void
}) {
  const session = useSession()
  const userId = session.user?.id ?? null
  const claveBorrador = `truco:${clave}:cabecera`
  const [cab, setCab] = useState<Cabecera>(() => {
    const guardada = userId ? leerBorrador<Cabecera>(userId, temaId, claveBorrador) : null
    return guardada ?? { titulo: inicial.titulo, emoji: inicial.emoji }
  })
  const idTitulo = useId()
  const idEmoji = useId()

  function cambiar(parcial: Partial<Cabecera>) {
    const siguiente = { ...cab, ...parcial }
    setCab(siguiente)
    if (userId) guardarBorrador(userId, temaId, claveBorrador, siguiente)
  }

  function limpiarCabecera() {
    if (userId) borrarBorrador(userId, temaId, claveBorrador)
  }

  return (
    <div className="t-truco-editor" {...{ [ANNOTATION_UI_ATTR]: '' }}>
      <EditorTexto
        inicial={inicial.contenido}
        borrador={`truco:${clave}`}
        etiqueta="Texto de la mnemotecnia"
        max={LIMITES.contenidoTrucoMaxChars}
        filas={6}
        autoFoco={false}
        antes={
          <div className="tuyo-campos-fila">
            <div className="tuyo-campo tuyo-campo-titulo">
              <label htmlFor={idTitulo}>Título</label>
              <input
                id={idTitulo}
                type="text"
                value={cab.titulo}
                maxLength={LIMITES.tituloTrucoMaxChars}
                autoFocus
                onChange={(e) => cambiar({ titulo: e.target.value })}
              />
            </div>
            <div className="tuyo-campo tuyo-campo-emoji">
              <label htmlFor={idEmoji}>Emoji</label>
              <input
                id={idEmoji}
                type="text"
                value={cab.emoji}
                maxLength={LIMITES.emojiTrucoMaxChars}
                onChange={(e) => cambiar({ emoji: e.target.value })}
              />
            </div>
          </div>
        }
        onCancelar={() => {
          limpiarCabecera()
          onFin()
        }}
        onGuardar={async (contenido) => {
          if (!cab.titulo.trim()) throw new Error('El título no puede estar vacío.')
          const guardada = await guardarEdicionTruco(temaId, clave, {
            titulo: cab.titulo,
            emoji: cab.emoji || null,
            contenido,
          })
          usePersonalizacion.getState().ponerEdicion(guardada)
          limpiarCabecera()
          toast.success('Mnemotecnia guardada: ahora ves tu versión')
          onFin()
        }}
      />
    </div>
  )
}
