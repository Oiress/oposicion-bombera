import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TestSkeleton } from '@/components/tests/hacer-test-page'
import { RevisionIntentoPage } from '@/components/tests/revision-intento'
import { getOposicion, isOposicionSlug, OPOSICION_SLUGS } from '@/lib/oposiciones'

// Revisión de un intento del historial: ?id=<id del intento>.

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
    title: `Resultado del test — ${getOposicion(oposicion)?.nombre ?? 'Tests'}`,
    robots: { index: false },
  }
}

export default async function Page({ params }: Props) {
  const { oposicion } = await params
  if (!isOposicionSlug(oposicion)) notFound()
  return (
    <Suspense fallback={<TestSkeleton />}>
      <RevisionIntentoPage oposicion={oposicion} />
    </Suspense>
  )
}
