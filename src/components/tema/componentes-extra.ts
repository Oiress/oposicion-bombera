import type { MDXComponents } from 'mdx/types'
import {
  Articulo,
  Cifra,
  Concepto,
  Epigrafes,
  Esquema,
  Explicacion,
  Ficha,
  Fichas,
  Fuente,
  Guion,
  Importante,
  Normativa,
  OjoExamen,
  Pasos,
  Pregunta,
  Recuerda,
  Repaso,
  Trampa,
  Truco,
} from './componentes-mdx'

/**
 * Punto único para los componentes propios que usan los temas en el MDX
 * (guía de estilo de los temas). Lo que se exporte aquí llega a todos los temas
 * con el mismo nombre que se usa en el MDX.
 *
 * Si un tema usa un componente que no está aquí, el visor enseña su contenido
 * con un aviso en lugar de romper el tema (ver tema-mdx.tsx).
 *
 * Los párrafos de dentro de estos componentes llegan con su data-pid y se
 * pueden subrayar y anotar como cualquier otro: los componentes solo envuelven
 * `children` (ver componentes-mdx.tsx).
 */
export const COMPONENTES_EXTRA: MDXComponents = {
  // De bloque
  Epigrafes,
  Normativa,
  Articulo,
  Truco,
  OjoExamen,
  Importante,
  Recuerda,
  Esquema,
  Fichas,
  Ficha,
  Pasos,
  Repaso,
  Pregunta,
  Explicacion,
  Guion,
  Fuente,
  // En línea
  Cifra,
  Concepto,
  Trampa,
}
