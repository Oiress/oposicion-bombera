/**
 * Tipos del planificador (tabla public.plan_estudio, migración 0010): salen
 * de src/types/database.ts.
 */

export type { PlanEstudio, PlanEstudioNuevo, PlanEstudioCambio } from '@/types/database'

/** Fecha sin hora, 'AAAA-MM-DD' (columna `date`). */
export type FechaISO = string

/** Límites del contrato (la base de datos los vuelve a comprobar). */
export const LIMITES_PLAN = {
  texto: 200,
  nota: 500,
  ordenMax: 999,
  fechaMin: '2020-01-01',
  fechaMax: '2100-12-31',
} as const
