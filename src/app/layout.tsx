import type { Metadata } from 'next'
import { Inter, Poppins } from 'next/font/google'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { Nav } from '@/components/nav'
import { SessionListener } from '@/lib/auth/session'
import { metadataBaseUrl } from '@/lib/site'
import './globals.css'

// Títulos: Inter con eje opsz (a tamaño grande se comporta como Inter Display,
// la tipografía del planificador de referencia). Texto: Poppins.
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  axes: ['opsz'],
  display: 'swap',
})

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-poppins',
  display: 'swap',
})

const SITE_NAME = 'Oposiciones a Bombero/a — Temario de estudio'
const SHORT_NAME = 'Oposición Bombero/a'
const SITE_DESCRIPTION =
  'Temario de estudio para las oposiciones a bombero/a: Consorcio (CEIS Murcia), Alicante y AENA.'

export const metadata: Metadata = {
  // Base para las URL absolutas de Open Graph. Sale de NEXT_PUBLIC_SITE_URL
  // (con la subcarpeta de Pages); si falta, http://localhost:3000.
  metadataBase: metadataBaseUrl(),
  title: { default: SITE_NAME, template: `%s — ${SHORT_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SHORT_NAME,
  openGraph: {
    type: 'website',
    locale: 'es_ES',
    siteName: SHORT_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    url: './',
  },
  twitter: {
    card: 'summary',
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${inter.variable} ${poppins.variable}`}>
      <body className="min-h-screen bg-background font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <SessionListener />
          <Nav />
          <main id="main-content">{children}</main>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  )
}
