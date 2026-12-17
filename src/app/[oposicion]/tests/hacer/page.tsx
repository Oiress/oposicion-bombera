import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { HacerTestPage, TestSkeleton } from '@/components/tests/hacer-test-page'
import { getOposicion, isOposicionSlug, OPOSICION_SLUGS } from '@/lib/oposiciones'

// Una sola página estática por oposición: el test va en la query
// (?modo=tema&t=<slug>, ?modo=bloque&b=<bloque>&n=20, ?modo=simulacro,
// ?modo=fallos) y se prepara en el navegador.

export const dynamicParams = false

export function generateStaticParams() {
  return OPOSICION_SLUGS.map((oposicion) => ({ oposicion }))
}

interface Props {
  params: Promise<{ oposicion: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { oposicion } = await params
  return {
    title: `Test — ${getOposicion(oposicion)?.nombre ?? 'Tests'}`,
    robots: { index: false },
  }
}

export default async function Page({ params }: Props) {
  const { oposicion } = await params
  if (!isOposicionSlug(oposicion)) notFound()
  // useSearchParams solo existe en el navegador: hasta entonces, el esqueleto.
  return (
    <Suspense fallback={<TestSkeleton />}>
      <HacerTestPage oposicion={oposicion} />
    </Suspense>
  )
}
