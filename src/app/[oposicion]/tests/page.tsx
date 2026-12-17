import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TestsPortada } from '@/components/tests/tests-portada'
import { getOposicion, OPOSICION_SLUGS } from '@/lib/oposiciones'

export const dynamicParams = false

export function generateStaticParams() {
  return OPOSICION_SLUGS.map((oposicion) => ({ oposicion }))
}

interface Props {
  params: Promise<{ oposicion: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { oposicion } = await params
  const info = getOposicion(oposicion)
  return {
    title: info ? `Tests — ${info.nombre}` : 'Tests',
    description: info ? `Tests por tema, por bloque y simulacros de examen: ${info.nombre}.` : undefined,
  }
}

export default async function Page({ params }: Props) {
  const { oposicion } = await params
  const info = getOposicion(oposicion)
  if (!info) notFound()
  return <TestsPortada oposicion={info} />
}
