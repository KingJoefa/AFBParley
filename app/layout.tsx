import './globals.css'
import type { Metadata, Viewport } from 'next'
import { Barlow, Barlow_Condensed } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'

const body = Barlow({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-body' })
const display = Barlow_Condensed({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-display' })

const title = 'Swantail | NFL game scripts'
const description = 'What stands out in every NFL matchup this week, and a story of how the game could go.'

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description },
  twitter: { card: 'summary', title, description },
}

export const viewport: Viewport = { themeColor: '#E7EBEE' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  )
}
