'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { toast } from 'sonner'
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Camera,
  ImagePlus,
  Italic,
  List,
  Move,
  PenLine,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react'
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
import {
  borrarImagen,
  borrarInserto,
  cambiarInserto,
  crearInserto,
  firmarImagenes,
  subirImagen,
} from '@/lib/personalizacion/datos'
import { imagenDe, reducirImagen, type ImagenReducida } from '@/lib/personalizacion/imagen'
import { insertosDe, ordenAlFinal, planColocar, planDesplazar, type CambioOrden } from '@/lib/personalizacion/orden'
import { ANCHOS, ANCHO_ETIQUETA, LIMITES, type InsertoAncho, type Inserto } from '@/lib/personalizacion/tipos'
import { errorDetail } from '@/lib/supabase/errors'
import { cn } from '@/lib/utils'
import { ANNOTATION_UI_ATTR } from './highlight-renderer'
import { atributoMargen, lineasDeTexto } from './margen'
import { alternarLista, alternarMarca, MarkdownSencillo, type EdicionTexto } from './markdown-sencillo'
import { usePersonalizacion } from './personalizacion-store'
import { getScrollContainer } from './progress-tracker'

/*
 * Lo que la usuaria añade al tema: textos e imágenes detrás de cualquier
 * bloque (ancla = data-pid del bloque; null = al principio). Cada bloque del
 * tema pinta su <HuecoInsertos>; lo que no encuentra su bloque sale al final,
 * en «Sin ubicar».
 *
 * Todo va dentro de un elemento con data-annotation-ui: no cuenta en las
 * posiciones de los subrayados del bloque y no se puede subrayar.
 */

const UI = { [ANNOTATION_UI_ATTR]: '' }

// ── URL firmadas ──────────────────────────────────────────────────────────────

const pidiendo = new Set<string>()

/** Pide (en lote) las URL firmadas de las rutas que no tienen una válida. */
export async function pedirUrls(rutas: string[], forzar = false): Promise<void> {
  const ahora = Date.now()
  const { urls, ponerUrls } = usePersonalizacion.getState()
  const faltan = rutas.filter(
    (r) => !pidiendo.has(r) && (forzar || !urls[r] || urls[r].caduca - ahora < 5 * 60_000),
  )
  if (faltan.length === 0) return
  faltan.forEach((r) => pidiendo.add(r))
  try {
    const firmadas = await firmarImagenes(faltan)
    ponerUrls(firmadas, Date.now() + LIMITES.urlFirmadaSegundos * 1000)
  } catch {
    ponerUrls(new Map(faltan.map((r) => [r, null])), Date.now() + 30_000)
  } finally {
    faltan.forEach((r) => pidiendo.delete(r))
  }
}

function useUrlImagen(ruta: string | null): { url: string | null; cargando: boolean } {
  const entrada = usePersonalizacion((s) => (ruta ? s.urls[ruta] : undefined))
  useEffect(() => {
    if (ruta) void pedirUrls([ruta])
  }, [ruta])
  return { url: entrada?.url ?? null, cargando: !!ruta && entrada === undefined }
}

// ── Guardar el orden (optimista) ──────────────────────────────────────────────

async function guardarOrden(cambios: CambioOrden[]): Promise<boolean> {
  if (cambios.length === 0) return true
  const { insertos, aplicarOrden } = usePersonalizacion.getState()
  const antes: CambioOrden[] = cambios.map((c) => {
    const i = insertos.find((x) => x.id === c.id)!
    return { id: c.id, ancla_pid: i.ancla_pid, orden: i.orden }
  })
  aplicarOrden(cambios)
  const resultados = await Promise.allSettled(
    cambios.map((c) => cambiarInserto(c.id, { ancla_pid: c.ancla_pid, orden: c.orden })),
  )
  const fallo = resultados.find((r) => r.status === 'rejected')
  if (fallo) {
    // Se deshace lo que no se ha guardado (lo guardado se queda).
    aplicarOrden(antes.filter((_, i) => resultados[i].status === 'rejected'))
    toast.error('No se ha podido mover', { description: errorDetail((fallo as PromiseRejectedResult).reason) })
    return false
  }
  return true
}

/** Lleva la vista al inserto (tras moverlo o crearlo). */
function enfocarInserto(id: string) {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-inserto="${CSS.escape(id)}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    el?.focus({ preventScroll: true })
  })
}

// ── Hueco de un bloque ────────────────────────────────────────────────────────

/** Insertos de una ancla, el editor de uno nuevo y el punto de inserción. */
export function HuecoInsertos({ pid }: { pid: string | null }) {
  const lista = usePersonalizacion(useShallow((s) => insertosDe(s.insertos, pid)))
  const colocando = usePersonalizacion((s) => s.colocando)
  const elegible = usePersonalizacion((s) => pid === null || (s.pids !== null && s.anclas.includes(pid)))
  const nuevo = usePersonalizacion((s) => (s.nuevo && s.nuevo.ancla === pid ? s.nuevo : null))
  const punto = !!colocando && elegible

  if (lista.length === 0 && !nuevo && !punto) return null
  return (
    <div {...UI} className="tuyo-hueco not-prose" data-hueco={pid ?? ''}>
      {lista.map((ins, i) => (
        <InsertoVista key={ins.id} inserto={ins} primero={i === 0} ultimo={i === lista.length - 1} />
      ))}
      {nuevo?.tipo === 'texto' && <NuevoTexto ancla={pid} />}
      {nuevo?.tipo === 'imagen' && <NuevaImagen ancla={pid} />}
      {punto && <PuntoInsercion pid={pid} />}
    </div>
  )
}

/**
 * Termina de colocar en `pid` lo que se está colocando: abre el editor de un
 * inserto nuevo o mueve el inserto elegido.
 */
export async function elegirAncla(pid: string | null): Promise<void> {
  const s = usePersonalizacion.getState()
  const c = s.colocando
  if (!c) return
  if (c.accion === 'mover') {
    s.setColocando(null)
    if (await guardarOrden(planColocar(s.insertos, c.id, pid, Infinity))) enfocarInserto(c.id)
  } else {
    s.setNuevo({ tipo: c.accion, ancla: pid })
  }
}

function PuntoInsercion({ pid }: { pid: string | null }) {
  const colocando = usePersonalizacion((s) => s.colocando)
  if (!colocando) return null
  const mover = colocando.accion === 'mover'

  const texto = mover ? 'Mover aquí' : colocando.accion === 'texto' ? 'Añadir texto aquí' : 'Añadir imagen aquí'
  return (
    <button type="button" className="tuyo-punto" onClick={() => sinSaltos(() => void elegirAncla(pid))}>
      <span className="tuyo-punto-linea" aria-hidden="true" />
      <span className="tuyo-punto-pildora">
        {mover ? <Move aria-hidden="true" /> : <Plus aria-hidden="true" />}
        {texto}
      </span>
      <span className="tuyo-punto-linea" aria-hidden="true" />
    </button>
  )
}

// ── Un inserto ────────────────────────────────────────────────────────────────

function InsertoVista({ inserto, primero, ultimo }: { inserto: Inserto; primero: boolean; ultimo: boolean }) {
  const [editando, setEditando] = useState(false)
  const [borrando, setBorrando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const anclas = usePersonalizacion((s) => s.anclas)
  const moviendoEste = usePersonalizacion(
    (s) => s.colocando?.accion === 'mover' && s.colocando.id === inserto.id,
  )
  const esImagen = inserto.tipo === 'imagen'
  const etiquetaId = useId()

  /** Anclas visibles (las de dentro de algo oculto, como el original de un truco editado, no). */
  function anclasVisibles(): (string | null)[] {
    const visibles = anclas.filter((pid) => {
      const el = document.querySelector(`[data-pid="${CSS.escape(pid)}"]`)
      return !!el && !el.closest('[hidden]')
    })
    return [null, ...visibles]
  }

  async function desplazar(dir: -1 | 1) {
    const { insertos } = usePersonalizacion.getState()
    const plan = planDesplazar(insertos, inserto.id, dir, anclasVisibles())
    if (plan.length === 0) {
      toast(dir === -1 ? 'Ya está al principio del tema' : 'Ya está al final del tema')
      return
    }
    setOcupado(true)
    if (await guardarOrden(plan)) enfocarInserto(inserto.id)
    setOcupado(false)
  }

  async function borrar() {
    setOcupado(true)
    try {
      const { ficheroPendiente } = await borrarInserto(inserto)
      usePersonalizacion.getState().quitarInserto(inserto.id)
      setBorrando(false)
      if (ficheroPendiente) {
        toast('Borrado. El fichero de la imagen no se ha podido borrar ahora.', {
          description: 'No ocupa sitio en el tema; se puede quitar más tarde desde el almacén.',
        })
      } else {
        toast.success(esImagen ? 'Imagen borrada' : 'Texto borrado')
      }
    } catch (error) {
      toast.error('No se ha podido borrar', { description: errorDetail(error) })
    } finally {
      setOcupado(false)
    }
  }

  const sinUbicar = usePersonalizacion((s) => s.pids !== null && inserto.ancla_pid !== null && !s.pids.has(inserto.ancla_pid))
  // Modo amplio: los textos cortos y las imágenes pequeñas o medianas van al
  // margen (margen.ts); mientras se editan, en la columna del texto.
  const margen = editando
    ? undefined
    : esImagen
      ? inserto.ancho === 'completa'
        ? undefined
        : ''
      : atributoMargen(2 + lineasDeTexto(inserto.texto ?? ''))

  return (
    <section
      className={cn('tuyo', esImagen && 'tuyo-imagen', moviendoEste && 'tuyo-moviendo')}
      data-inserto={inserto.id}
      data-ancho={esImagen ? inserto.ancho : undefined}
      data-margen={margen}
      aria-labelledby={etiquetaId}
      tabIndex={-1}
    >
      <header className="tuyo-cab">
        <span id={etiquetaId} className="tuyo-etiqueta">
          <PenLine aria-hidden="true" />
          {esImagen ? 'Tu imagen' : 'Tu texto'}
        </span>
        {!editando && (
          <div className="tuyo-acciones" role="toolbar" aria-label={esImagen ? 'Acciones de tu imagen' : 'Acciones de tu texto'}>
            <BotonIcono etiqueta={esImagen ? 'Editar el pie' : 'Editar el texto'} onClick={() => setEditando(true)} disabled={ocupado}>
              <Pencil />
            </BotonIcono>
            {!sinUbicar && (
              <>
                <BotonIcono etiqueta="Subir" onClick={() => void desplazar(-1)} disabled={ocupado || (primero && inserto.ancla_pid === null)}>
                  <ArrowUp />
                </BotonIcono>
                <BotonIcono etiqueta="Bajar" onClick={() => void desplazar(1)} disabled={ocupado || (ultimo && inserto.ancla_pid === anclas[anclas.length - 1])}>
                  <ArrowDown />
                </BotonIcono>
              </>
            )}
            <BotonIcono
              etiqueta={moviendoEste ? 'Cancelar mover' : 'Mover a otro sitio'}
              pulsado={moviendoEste}
              onClick={() =>
                sinSaltos(() => usePersonalizacion.getState().setColocando(moviendoEste ? null : { accion: 'mover', id: inserto.id }))
              }
              disabled={ocupado}
            >
              <Move />
            </BotonIcono>
            <BotonIcono etiqueta="Borrar" onClick={() => setBorrando(true)} disabled={ocupado} peligro>
              <Trash2 />
            </BotonIcono>
          </div>
        )}
      </header>

      {esImagen ? (
        <ImagenVista inserto={inserto} editando={editando} onFin={() => setEditando(false)} />
      ) : editando ? (
        <EditorTexto
          inicial={inserto.texto ?? ''}
          borrador={`inserto:${inserto.id}`}
          etiqueta="Editar tu texto"
          onCancelar={() => setEditando(false)}
          onGuardar={async (texto) => {
            const guardado = await cambiarInserto(inserto.id, { texto })
            usePersonalizacion.getState().ponerInserto(guardado)
            setEditando(false)
          }}
        />
      ) : (
        <div className="tuyo-texto">
          <MarkdownSencillo texto={inserto.texto ?? ''} />
        </div>
      )}

      <Dialog open={borrando} onOpenChange={(o) => !ocupado && setBorrando(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{esImagen ? '¿Borrar esta imagen?' : '¿Borrar este texto?'}</DialogTitle>
            <DialogDescription>
              {esImagen
                ? 'Se borran la imagen y su pie. No se puede deshacer.'
                : 'Se borra el texto que añadiste aquí. No se puede deshacer.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBorrando(false)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={() => void borrar()} disabled={ocupado}>
              {ocupado ? 'Borrando…' : 'Borrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function BotonIcono({
  etiqueta,
  onClick,
  disabled,
  peligro,
  pulsado,
  children,
}: {
  etiqueta: string
  onClick: () => void
  disabled?: boolean
  peligro?: boolean
  pulsado?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={cn('tuyo-boton', peligro && 'tuyo-boton-peligro')}
      onClick={onClick}
      disabled={disabled}
      aria-label={etiqueta}
      aria-pressed={pulsado}
      title={etiqueta}
    >
      {children}
    </button>
  )
}

// ── Imagen ────────────────────────────────────────────────────────────────────

function ImagenVista({ inserto, editando, onFin }: { inserto: Inserto; editando: boolean; onFin: () => void }) {
  const { url, cargando } = useUrlImagen(inserto.imagen_path)
  const reintentos = useRef(0)
  const [pie, setPie] = useState(inserto.pie ?? '')
  const [ancho, setAncho] = useState<InsertoAncho>(inserto.ancho)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar() {
    setGuardando(true)
    setError(null)
    try {
      const guardado = await cambiarInserto(inserto.id, { pie: pie.trim() || null, ancho })
      usePersonalizacion.getState().ponerInserto(guardado)
      onFin()
    } catch (e) {
      setError(errorDetail(e))
    } finally {
      setGuardando(false)
    }
  }

  async function cambiarAncho(nuevo: InsertoAncho) {
    if (editando) {
      setAncho(nuevo)
      return
    }
    const previo = inserto.ancho
    usePersonalizacion.getState().ponerInserto({ ...inserto, ancho: nuevo })
    try {
      usePersonalizacion.getState().ponerInserto(await cambiarInserto(inserto.id, { ancho: nuevo }))
    } catch (e) {
      usePersonalizacion.getState().ponerInserto({ ...inserto, ancho: previo })
      toast.error('No se ha podido cambiar el tamaño', { description: errorDetail(e) })
    }
  }

  return (
    <figure className="tuyo-figura">
      <div className="tuyo-marco" data-ancho={editando ? ancho : inserto.ancho}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- imagen privada con URL firmada (sin optimizador en una web estática)
          <img
            src={url}
            alt={inserto.pie ? `Tu imagen: ${inserto.pie}` : 'Tu imagen'}
            loading="lazy"
            decoding="async"
            onError={() => {
              // La URL firmada caduca: se pide otra una vez.
              if (inserto.imagen_path && reintentos.current++ < 1) void pedirUrls([inserto.imagen_path], true)
            }}
          />
        ) : (
          <div className="tuyo-imagen-hueco" role="img" aria-label={cargando ? 'Cargando tu imagen' : 'No se ha podido cargar tu imagen'}>
            {cargando ? 'Cargando imagen…' : (
              <>
                No se ha podido cargar la imagen.
                <button
                  type="button"
                  className="tuyo-enlace"
                  onClick={() => inserto.imagen_path && void pedirUrls([inserto.imagen_path], true)}
                >
                  Reintentar
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <SelectorAncho valor={editando ? ancho : inserto.ancho} onChange={(a) => void cambiarAncho(a)} />
      {editando ? (
        <div className="tuyo-form">
          <CampoPie valor={pie} onChange={setPie} />
          {error && <p role="alert" className="tuyo-error">{error}</p>}
          <div className="tuyo-form-botones">
            <Button size="sm" onClick={() => void guardar()} disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
            <Button size="sm" variant="outline" onClick={onFin} disabled={guardando}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        inserto.pie && <figcaption className="tuyo-pie">{inserto.pie}</figcaption>
      )}
    </figure>
  )
}

function SelectorAncho({ valor, onChange }: { valor: InsertoAncho; onChange: (a: InsertoAncho) => void }) {
  return (
    <div className="tuyo-anchos" role="group" aria-label="Tamaño de la imagen">
      {ANCHOS.map((a) => (
        <button
          key={a}
          type="button"
          className="tuyo-ancho"
          aria-pressed={valor === a}
          onClick={() => onChange(a)}
        >
          {ANCHO_ETIQUETA[a]}
        </button>
      ))}
    </div>
  )
}

function CampoPie({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  const id = useId()
  return (
    <div className="tuyo-campo">
      <label htmlFor={id}>Pie de la imagen (opcional)</label>
      <input
        id={id}
        type="text"
        value={valor}
        maxLength={LIMITES.pieMaxChars}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Qué es o por qué la pones aquí"
      />
    </div>
  )
}

/** Editor de una imagen nueva: archivo, cámara, pegar o arrastrar. */
function NuevaImagen({ ancla }: { ancla: string | null }) {
  const temaId = usePersonalizacion((s) => s.temaId)
  const [reducida, setReducida] = useState<ImagenReducida | null>(null)
  const [vista, setVista] = useState<string | null>(null)
  const [pie, setPie] = useState('')
  const [ancho, setAncho] = useState<InsertoAncho>('completa')
  const [estado, setEstado] = useState<'eligiendo' | 'reduciendo' | 'lista' | 'subiendo'>('eligiendo')
  const [error, setError] = useState<string | null>(null)
  const [encima, setEncima] = useState(false)
  /** Ruta ya subida si falló después crear la fila (para no volver a subir). */
  const subidaRef = useRef<string | null>(null)
  const zonaRef = useRef<HTMLDivElement>(null)
  const [id] = useState(() => crypto.randomUUID())
  const archivoRef = useRef<HTMLInputElement>(null)
  const camaraRef = useRef<HTMLInputElement>(null)

  const cerrar = useCallback(() => {
    usePersonalizacion.getState().setNuevo(null)
  }, [])

  const usar = useCallback(async (file: File | null) => {
    if (!file) return
    setError(null)
    setEstado('reduciendo')
    try {
      const r = await reducirImagen(file)
      subidaRef.current = null
      setReducida(r)
      setVista((previa) => {
        if (previa) URL.revokeObjectURL(previa)
        return URL.createObjectURL(r.blob)
      })
      setEstado('lista')
    } catch (e) {
      setError(errorDetail(e))
      setEstado('eligiendo')
    }
  }, [])

  useEffect(() => () => {
    if (vista) URL.revokeObjectURL(vista)
  }, [vista])

  // Pegar una imagen mientras el editor está abierto (y el foco no está en otro campo de texto)
  useEffect(() => {
    zonaRef.current?.focus({ preventScroll: true })
    zonaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    function alPegar(e: ClipboardEvent) {
      const file = imagenDe(e.clipboardData)
      if (!file) return
      e.preventDefault()
      void usar(file)
    }
    document.addEventListener('paste', alPegar)
    return () => document.removeEventListener('paste', alPegar)
  }, [usar])

  async function guardar() {
    if (!reducida || temaId === null) return
    setEstado('subiendo')
    setError(null)
    try {
      const ruta = subidaRef.current ?? (await subirImagen(temaId, reducida.blob))
      subidaRef.current = ruta
      const { insertos } = usePersonalizacion.getState()
      const creado = await crearInserto(temaId, {
        tipo: 'imagen',
        ancla_pid: ancla,
        orden: ordenAlFinal(insertos, ancla),
        imagen_path: ruta,
        ancho,
        pie: pie.trim() || null,
      }, id)
      subidaRef.current = null
      // La vista previa sirve de imagen hasta que llegue la URL firmada.
      void pedirUrls([ruta])
      usePersonalizacion.getState().ponerInserto(creado)
      cerrar()
      toast.success('Imagen añadida')
      enfocarInserto(creado.id)
    } catch (e) {
      const ruta = subidaRef.current
      // Si la fila no se ha podido crear, no se deja el fichero suelto (salvo
      // que sea un corte de red: entonces se reintenta con la misma ruta).
      if (ruta && !/conectar|conexión/i.test(errorDetail(e))) {
        subidaRef.current = null
        void borrarImagen(ruta).catch(() => {})
      }
      setError(errorDetail(e))
      setEstado('lista')
    }
  }

  return (
    <div className="tuyo tuyo-editor" role="group" aria-label="Añadir una imagen">
      <header className="tuyo-cab">
        <span className="tuyo-etiqueta">
          <ImagePlus aria-hidden="true" />
          Nueva imagen
        </span>
      </header>

      {estado === 'eligiendo' || estado === 'reduciendo' ? (
        <div
          ref={zonaRef}
          tabIndex={0}
          className={cn('tuyo-zona', encima && 'tuyo-zona-encima')}
          aria-label="Zona para pegar o soltar una imagen"
          onDragOver={(e) => {
            e.preventDefault()
            setEncima(true)
          }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => {
            e.preventDefault()
            setEncima(false)
            void usar(imagenDe(e.dataTransfer))
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') cerrar()
          }}
        >
          {estado === 'reduciendo' ? (
            <p role="status">Preparando la imagen…</p>
          ) : (
            <>
              <div className="tuyo-zona-botones">
                <Button size="sm" onClick={() => archivoRef.current?.click()}>
                  <Upload aria-hidden="true" />
                  Elegir archivo
                </Button>
                <Button size="sm" variant="outline" onClick={() => camaraRef.current?.click()}>
                  <Camera aria-hidden="true" />
                  Hacer una foto
                </Button>
              </div>
              <p className="tuyo-zona-ayuda">
                o pega una captura (Ctrl+V) o arrastra una imagen aquí. Se reduce antes de subirla.
              </p>
            </>
          )}
          <input
            ref={archivoRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void usar(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
          <input
            ref={camaraRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              void usar(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
        </div>
      ) : (
        <figure className="tuyo-figura">
          <div className="tuyo-marco" data-ancho={ancho}>
            {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
            {vista && <img src={vista} alt="Vista previa de la imagen" />}
          </div>
          <SelectorAncho valor={ancho} onChange={setAncho} />
          <div className="tuyo-form">
            <CampoPie valor={pie} onChange={setPie} />
          </div>
        </figure>
      )}

      {error && (
        <p role="alert" className="tuyo-error">
          {error}
        </p>
      )}
      <div className="tuyo-form-botones">
        {(estado === 'lista' || estado === 'subiendo') && (
          <>
            <Button size="sm" onClick={() => void guardar()} disabled={estado === 'subiendo'}>
              {estado === 'subiendo' ? 'Subiendo…' : error ? 'Reintentar' : 'Guardar imagen'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setReducida(null)
                setEstado('eligiendo')
                setError(null)
              }}
              disabled={estado === 'subiendo'}
            >
              <RotateCcw aria-hidden="true" />
              Otra imagen
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" onClick={cerrar} disabled={estado === 'subiendo'}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

// ── Texto ─────────────────────────────────────────────────────────────────────

function NuevoTexto({ ancla }: { ancla: string | null }) {
  const temaId = usePersonalizacion((s) => s.temaId)
  // Un id por editor: reintentar tras un corte de red no duplica el texto.
  const [id] = useState(() => crypto.randomUUID())
  return (
    <div className="tuyo tuyo-editor" role="group" aria-label="Añadir un texto">
      <header className="tuyo-cab">
        <span className="tuyo-etiqueta">
          <PenLine aria-hidden="true" />
          Nuevo texto
        </span>
      </header>
      <EditorTexto
        inicial=""
        borrador={`nuevo:${ancla ?? 'inicio'}`}
        etiqueta="Tu texto"
        autoFoco
        onCancelar={() => usePersonalizacion.getState().setNuevo(null)}
        onGuardar={async (texto) => {
          if (temaId === null) return
          const { insertos } = usePersonalizacion.getState()
          const creado = await crearInserto(temaId, {
            tipo: 'texto',
            ancla_pid: ancla,
            orden: ordenAlFinal(insertos, ancla),
            texto,
          }, id)
          const s = usePersonalizacion.getState()
          s.ponerInserto(creado)
          s.setNuevo(null)
          toast.success('Texto añadido')
          enfocarInserto(creado.id)
        }}
      />
    </div>
  )
}

/**
 * Editor de Markdown sencillo con negrita, cursiva y lista. Lo escrito se
 * guarda como borrador en el navegador: si falla la red, no se pierde.
 */
export function EditorTexto({
  inicial,
  borrador,
  etiqueta,
  max = LIMITES.textoMaxChars,
  autoFoco = true,
  onGuardar,
  onCancelar,
  filas = 5,
  antes,
}: {
  inicial: string
  /** Identificador del borrador (por tema y usuaria). */
  borrador: string
  etiqueta: string
  max?: number
  autoFoco?: boolean
  onGuardar: (texto: string) => Promise<void>
  onCancelar: () => void
  filas?: number
  /** Campos que van antes del texto (p. ej. título y emoji de una mnemotecnia). */
  antes?: ReactNode
}) {
  const session = useSession()
  const userId = session.user?.id ?? null
  const temaId = usePersonalizacion((s) => s.temaId)
  const [valor, setValor] = useState(() => {
    if (!userId || temaId === null) return inicial
    return leerBorrador<string>(userId, temaId, borrador) ?? inicial
  })
  const [recuperado] = useState(() => valor !== inicial)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const ayudaId = useId()

  useEffect(() => {
    if (!autoFoco) return
    const t = ref.current
    if (!t) return
    t.focus({ preventScroll: true })
    t.setSelectionRange(t.value.length, t.value.length)
    t.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [autoFoco])

  function cambiar(v: string) {
    setValor(v)
    if (userId && temaId !== null) {
      if (v === inicial) borrarBorrador(userId, temaId, borrador)
      else guardarBorrador(userId, temaId, borrador, v)
    }
  }

  function aplicar(f: (e: EdicionTexto) => EdicionTexto) {
    const t = ref.current
    if (!t) return
    const r = f({ valor, inicio: t.selectionStart, fin: t.selectionEnd })
    cambiar(r.valor)
    requestAnimationFrame(() => {
      t.focus()
      t.setSelectionRange(r.inicio, r.fin)
    })
  }

  async function guardar() {
    if (!valor.trim()) {
      setError('El texto está vacío.')
      return
    }
    setGuardando(true)
    setError(null)
    try {
      await onGuardar(valor)
      if (userId && temaId !== null) borrarBorrador(userId, temaId, borrador)
    } catch (e) {
      // El editor sigue abierto con lo escrito (y el borrador guardado).
      setError(`${errorDetail(e)} Lo que has escrito sigue aquí: vuelve a intentarlo.`)
    } finally {
      setGuardando(false)
    }
  }

  function cancelar() {
    if (userId && temaId !== null) borrarBorrador(userId, temaId, borrador)
    onCancelar()
  }

  return (
    <div className="tuyo-form">
      {antes}
      <div className="tuyo-formato" role="toolbar" aria-label="Formato">
        <BotonIcono etiqueta="Negrita" onClick={() => aplicar((e) => alternarMarca(e, '**'))}>
          <Bold />
        </BotonIcono>
        <BotonIcono etiqueta="Cursiva" onClick={() => aplicar((e) => alternarMarca(e, '*'))}>
          <Italic />
        </BotonIcono>
        <BotonIcono etiqueta="Lista" onClick={() => aplicar(alternarLista)}>
          <List />
        </BotonIcono>
      </div>
      <textarea
        ref={ref}
        value={valor}
        rows={filas}
        maxLength={max}
        aria-label={etiqueta}
        aria-describedby={ayudaId}
        onChange={(e) => cambiar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            void guardar()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            cancelar()
          }
        }}
      />
      <p id={ayudaId} className="tuyo-ayuda">
        **negrita**, *cursiva*, «- » para listas. Ctrl+Intro guarda.
        <span className="tuyo-contador">
          {valor.length.toLocaleString('es-ES')}/{max.toLocaleString('es-ES')}
        </span>
      </p>
      {recuperado && !error && (
        <p className="tuyo-ayuda" role="status">
          Se ha recuperado lo que estabas escribiendo.
        </p>
      )}
      {error && (
        <p role="alert" className="tuyo-error">
          {error}
        </p>
      )}
      <div className="tuyo-form-botones">
        <Button size="sm" onClick={() => void guardar()} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
        <Button size="sm" variant="outline" onClick={cancelar} disabled={guardando}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

// ── Sin ubicar ────────────────────────────────────────────────────────────────

/**
 * Insertos cuyo bloque ya no está en el tema (se ha actualizado). Se
 * conservan aquí, al final, y se pueden mover a otro sitio o borrar.
 */
export function SinUbicar() {
  const huerfanos = usePersonalizacion(
    useShallow((s) =>
      s.pids === null ? [] : s.insertos.filter((i) => i.ancla_pid !== null && !s.pids!.has(i.ancla_pid)),
    ),
  )
  if (huerfanos.length === 0) return null
  return (
    <section {...UI} className="tuyo-sin-ubicar not-prose" aria-labelledby="tuyo-sin-ubicar-titulo">
      <h2 id="tuyo-sin-ubicar-titulo">Sin ubicar</h2>
      <p>
        El tema se ha actualizado y el párrafo junto al que estaban ya no existe. Están a salvo: usa
        «Mover a otro sitio» para colocarlos de nuevo.
      </p>
      {huerfanos.map((ins, i) => (
        <InsertoVista key={ins.id} inserto={ins} primero={i === 0} ultimo={i === huerfanos.length - 1} />
      ))}
    </section>
  )
}

// ── Sin saltos al mostrar u ocultar los puntos de inserción ───────────────────

/**
 * Ejecuta `cambio` (que añade o quita los puntos «Añadir aquí» de todo el tema)
 * sin que se mueva lo que se está leyendo: mide el primer bloque visible antes
 * y corrige el scroll después.
 */
export function sinSaltos(cambio: () => void): void {
  const container = getScrollContainer()
  const article = document.querySelector('.tema-content')
  if (!container || !article) {
    cambio()
    return
  }
  const top = container.getBoundingClientRect().top
  let ref: HTMLElement | null = null
  for (const el of article.querySelectorAll<HTMLElement>('[data-pid]')) {
    if (el.closest('[hidden]')) continue
    if (el.getBoundingClientRect().bottom > top + 8) {
      ref = el
      break
    }
  }
  const antes = ref?.getBoundingClientRect().top ?? 0
  cambio()
  if (!ref) return
  const corregir = () => {
    if (!ref?.isConnected) return
    container.scrollTop += ref.getBoundingClientRect().top - antes
  }
  requestAnimationFrame(corregir)
}

// ── «Aquí»: el bloque que se está leyendo ─────────────────────────────────────

/** Ancla del bloque elegible más cercano al centro de la vista (o null). */
export function anclaEnPantalla(): string | null {
  const { anclas } = usePersonalizacion.getState()
  const container = getScrollContainer()
  const rect = container?.getBoundingClientRect()
  const top = rect?.top ?? 0
  const bottom = rect?.bottom ?? window.innerHeight
  const centro = (top + bottom) / 2
  let mejor: string | null = null
  let distancia = Infinity
  for (const pid of anclas) {
    const el = document.querySelector<HTMLElement>(`[data-pid="${CSS.escape(pid)}"]`)
    if (!el || el.closest('[hidden]')) continue
    const r = el.getBoundingClientRect()
    if (r.bottom < top || r.top > bottom) continue
    // Se prefiere el bloque que acaba por encima del centro (se añade detrás).
    const d = Math.abs(r.bottom - centro)
    if (d < distancia) {
      distancia = d
      mejor = pid
    }
  }
  return mejor
}
