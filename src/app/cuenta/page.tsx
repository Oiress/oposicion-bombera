import type { Metadata } from 'next'
import { CuentaView } from './cuenta-view'

export const metadata: Metadata = {
  title: 'Mi cuenta',
  robots: { index: false },
}

export default function CuentaPage() {
  return <CuentaView />
}
