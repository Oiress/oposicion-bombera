import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TemaPage } from '@/components/tema/tema-page'
import { TemaSkeleton } from '@/components/tema/tema-skeleton'
import { getOposicion, isOposicionSlug, OPOSICION_SLUGS } from '@/lib/oposiciones'

// Una sola página estática por oposición: el tema va en ?t=<slug> y se carga
// en el navegador, así que un tema nuevo no obliga a recompilar la web.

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
    title: `Tema — ${getOposicion(oposicion)?.nombre ?? 'Temario'}`,
    robots: { index: false },
  }
}

export default async function Page({ params }: Props) {
  const { oposicion } = await params
  if (!isOposicionSlug(oposicion)) notFound()
  // useSearchParams solo existe en el navegador: hasta entonces, el esqueleto.
  return (
    <Suspense fallback={<TemaSkeleton />}>
      <TemaPage oposicion={oposicion} />
    </Suspense>
  )
}
