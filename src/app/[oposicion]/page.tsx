import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TemarioPage } from '@/components/temario/temario-page'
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
    title: info ? `Temario — ${info.nombre}` : 'Temario',
    description: info?.descripcion,
  }
}

export default async function Page({ params }: Props) {
  const { oposicion } = await params
  const info = getOposicion(oposicion)
  if (!info) notFound()
  return <TemarioPage oposicion={info} />
}
