import {
  Children,
  Fragment,
  isValidElement,
  type ReactNode,
} from 'react'

/*
 * Markdown sencillo de lo que escribe la usuaria (textos añadidos y su versión
 * de las mnemotecnias): párrafos, **negrita**, *cursiva*, listas con «- » o
 * «1. » y saltos de línea. Se pinta con elementos de React: cualquier HTML que
 * se escriba sale como texto, nunca se interpreta.
 */

type Bloque =
  | { tipo: 'p'; lineas: string[] }
  | { tipo: 'ul' | 'ol'; items: string[] }

const VINETA = /^\s*[-*•]\s+(.*)$/
const NUMERO = /^\s*\d{1,3}[.)]\s+(.*)$/

function bloques(texto: string): Bloque[] {
  const salida: Bloque[] = []
  const ultimo = (): Bloque | undefined => salida[salida.length - 1]
  let enBloque = false
  for (const linea of texto.replace(/\r\n?/g, '\n').split('\n')) {
    if (!linea.trim()) {
      enBloque = false
      continue
    }
    const actual = enBloque ? ultimo() : undefined
    const v = VINETA.exec(linea)
    const n = v ? null : NUMERO.exec(linea)
    const item = v?.[1] ?? n?.[1]
    if (item !== undefined) {
      const tipo = v ? 'ul' : 'ol'
      if (actual && actual.tipo === tipo) actual.items.push(item)
      else salida.push({ tipo, items: [item] })
      enBloque = true
      continue
    }
    if (actual && actual.tipo === 'p') actual.lineas.push(linea)
    else if (actual && /^\s{2,}/.test(linea)) {
      // Continuación de un elemento de lista (línea sangrada)
      actual.items[actual.items.length - 1] += `\n${linea.trim()}`
    } else {
      salida.push({ tipo: 'p', lineas: [linea] })
    }
    enBloque = true
  }
  return salida
}

/** **negrita**, *cursiva* y _cursiva_; lo demás, texto tal cual. */
function enLinea(texto: string, clave: string): ReactNode[] {
  const salida: ReactNode[] = []
  const patron = /\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*|(?<![\p{L}\p{N}])_([^_\n]+?)_(?![\p{L}\p{N}])/gu
  let ultimo = 0
  let i = 0
  for (const m of texto.matchAll(patron)) {
    const pos = m.index ?? 0
    if (pos > ultimo) salida.push(texto.slice(ultimo, pos))
    if (m[1] !== undefined) salida.push(<strong key={`${clave}-${i++}`}>{enLinea(m[1], `${clave}-${i}`)}</strong>)
    else salida.push(<em key={`${clave}-${i++}`}>{m[2] ?? m[3]}</em>)
    ultimo = pos + m[0].length
  }
  if (ultimo < texto.length) salida.push(texto.slice(ultimo))
  return salida
}

function conSaltos(texto: string, clave: string): ReactNode {
  const lineas = texto.split('\n')
  return lineas.map((l, i) => (
    <Fragment key={`${clave}-l${i}`}>
      {i > 0 && <br />}
      {enLinea(l, `${clave}-l${i}`)}
    </Fragment>
  ))
}

export function MarkdownSencillo({ texto }: { texto: string }) {
  return (
    <>
      {bloques(texto).map((b, i) => {
        if (b.tipo === 'p') return <p key={i}>{conSaltos(b.lineas.join('\n'), `p${i}`)}</p>
        const Lista = b.tipo
        return (
          <Lista key={i}>
            {b.items.map((item, j) => (
              <li key={j}>{conSaltos(item, `li${i}-${j}`)}</li>
            ))}
          </Lista>
        )
      })}
    </>
  )
}

// ── Del contenido del tema a Markdown sencillo ────────────────────────────────

/** Etiqueta HTML de un elemento del MDX (también de los bloques anotables). */
function etiquetaDe(tipo: unknown): string | null {
  if (typeof tipo === 'string') return tipo
  const nombre = (tipo as { displayName?: string } | null)?.displayName
  const m = nombre ? /\((\w+)\)$/.exec(nombre) : null
  return m ? m[1] : null
}

/**
 * Convierte el contenido original de una mnemotecnia (hijos del MDX) en el
 * Markdown sencillo del editor, para empezar desde el texto que ya había.
 */
export function aMarkdownSencillo(children: ReactNode): string {
  const bloquesTexto: string[] = []

  function linea(node: ReactNode): string {
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(linea).join('')
    if (!isValidElement<{ children?: ReactNode }>(node)) return ''
    const tag = etiquetaDe(node.type)
    const dentro = linea(node.props.children)
    if (tag === 'strong' || tag === 'b') return dentro.trim() ? `**${dentro}**` : dentro
    if (tag === 'em' || tag === 'i') return dentro.trim() ? `*${dentro}*` : dentro
    if (tag === 'br') return '\n'
    return dentro
  }

  function lista(node: ReactNode, ordenada: boolean) {
    let n = 1
    for (const item of Children.toArray(node)) {
      if (!isValidElement<{ children?: ReactNode }>(item)) continue
      bloquesTexto.push(`${ordenada ? `${n++}.` : '-'} ${linea(item.props.children).replace(/\s*\n\s*/g, ' ').trim()}`)
    }
  }

  function recorrer(node: ReactNode) {
    for (const child of Children.toArray(node)) {
      if (typeof child === 'string' || typeof child === 'number') {
        if (String(child).trim()) bloquesTexto.push(String(child).trim())
        continue
      }
      if (!isValidElement<{ children?: ReactNode }>(child)) continue
      const tag = etiquetaDe(child.type)
      if (tag === 'ul' || tag === 'ol') {
        lista(child.props.children, tag === 'ol')
        bloquesTexto.push('')
      } else if (tag && /^(p|h[1-6]|blockquote|li)$/.test(tag)) {
        bloquesTexto.push(linea(child.props.children).trim(), '')
      } else {
        recorrer(child.props.children)
      }
    }
  }

  recorrer(children)
  return bloquesTexto
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// ── Ayudas del editor ─────────────────────────────────────────────────────────

export interface EdicionTexto {
  valor: string
  inicio: number
  fin: number
}

/** Rodea la selección con `marca` (o la quita si ya la tiene). */
export function alternarMarca(e: EdicionTexto, marca: string): EdicionTexto {
  const { valor, inicio, fin } = e
  const sel = valor.slice(inicio, fin)
  const antes = valor.slice(inicio - marca.length, inicio)
  const despues = valor.slice(fin, fin + marca.length)
  if (antes === marca && despues === marca) {
    return {
      valor: valor.slice(0, inicio - marca.length) + sel + valor.slice(fin + marca.length),
      inicio: inicio - marca.length,
      fin: fin - marca.length,
    }
  }
  const texto = sel || 'texto'
  return {
    valor: valor.slice(0, inicio) + marca + texto + marca + valor.slice(fin),
    inicio: inicio + marca.length,
    fin: inicio + marca.length + texto.length,
  }
}

/** Pone o quita «- » al principio de las líneas seleccionadas. */
export function alternarLista(e: EdicionTexto): EdicionTexto {
  const { valor, inicio, fin } = e
  const desde = valor.lastIndexOf('\n', inicio - 1) + 1
  const hastaSalto = valor.indexOf('\n', fin)
  const hasta = hastaSalto === -1 ? valor.length : hastaSalto
  const lineas = valor.slice(desde, hasta).split('\n')
  const todas = lineas.every((l) => VINETA.test(l))
  const nuevas = lineas.map((l) => (todas ? l.replace(/^\s*[-*•]\s+/, '') : `- ${l}`))
  const bloque = nuevas.join('\n')
  return { valor: valor.slice(0, desde) + bloque + valor.slice(hasta), inicio: desde, fin: desde + bloque.length }
}
