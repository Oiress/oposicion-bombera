import type { Metadata } from 'next'
import { Inter, Lora } from 'next/font/google'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { Nav } from '@/components/nav'
import { metadataBaseUrl } from '@/app/auth/site-url'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const lora = Lora({
  subsets: ['latin'],
  variable: '--font-lora',
  display: 'swap',
})

const SITE_NAME = 'CEIS Murcia — Preparación Oposiciones Bombero'
const SITE_DESCRIPTION =
  'Plataforma de estudio para las oposiciones al CEIS Murcia. Temario completo, parte general y específica.'

export const metadata: Metadata = {
  // Base para las URL absolutas de Open Graph y canonical. Sale de
  // NEXT_PUBLIC_SITE_URL; si falta, http://localhost:3000.
  metadataBase: metadataBaseUrl(),
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
  applicationName: 'CEIS Murcia',
  openGraph: {
    type: 'website',
    locale: 'es_ES',
    siteName: 'CEIS Murcia',
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    url: '/',
  },
  twitter: {
    card: 'summary',
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${inter.variable} ${lora.variable}`}>
      <body className="min-h-screen bg-background font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <Nav />
          <main id="main-content">{children}</main>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  )
}
