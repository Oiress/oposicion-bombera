/** Tiempo máximo que los Server Components esperan a Supabase (como el proxy). */
export const SUPABASE_TIMEOUT_MS = 3000

/** Lanzado por withTimeout() cuando la operación no termina a tiempo. */
export class SupabaseTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label}: Supabase no respondió en ${ms} ms`)
    this.name = 'SupabaseTimeoutError'
  }
}

/**
 * Espera a `operation` como mucho `ms` milisegundos; si tarda más, rechaza con
 * SupabaseTimeoutError. La operación original no se cancela: solo se deja de
 * esperar. Acepta los query builders de Supabase, que son thenables.
 */
export async function withTimeout<T>(
  operation: PromiseLike<T>,
  label: string,
  ms: number = SUPABASE_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SupabaseTimeoutError(label, ms)), ms)
  })

  try {
    return await Promise.race([Promise.resolve(operation), timeout])
  } finally {
    clearTimeout(timer)
  }
}
