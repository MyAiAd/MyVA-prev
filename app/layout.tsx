import React, { Suspense } from 'react'
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { AuthProvider } from '@/lib/auth'
import { ThemeProvider } from '@/lib/theme'
import SkipNavigation from '@/components/layout/SkipNavigation'
import CookieConsent from '@/components/gdpr/CookieConsent'
import { InstallPrompt } from '@/components/mobile/InstallPrompt'
import { AnalyticsProvider, AnalyticsScript } from '@/lib/analytics'

const inter = Inter({ subsets: ['latin'] })

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#4f46e5' },
    { media: '(prefers-color-scheme: dark)', color: '#1f2937' },
  ],
}

export const metadata: Metadata = {
  title: 'MyVA - Life Wheel & App Builder',
  description: 'Make better decisions with the Life Wheel Decision Engine, then build apps with AI-powered development tools',
  keywords: 'life wheel, decision making, app builder, PRD, AI development, Ralphy',
  authors: [{ name: 'MyVA' }],
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'MyVA',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/LogoDarkShieldStroke.png', sizes: '16x16', type: 'image/png' },
      { url: '/LogoDarkShieldStroke.png', sizes: '32x32', type: 'image/png' },
      { url: '/LogoDarkShieldStroke.png', sizes: '192x192', type: 'image/png' },
      { url: '/LogoDarkShieldStroke.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/LogoDarkShieldStroke.png',
    apple: [
      { url: '/LogoDarkShieldStroke.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  openGraph: {
    title: 'MyVA - AI-Powered Mindset Transformation',
    description: 'Transform your mindset with AI-powered insights and personalized coaching',
    url: 'https://myai.vercel.app',
    siteName: 'MyVA',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'MyVA - AI-Powered Mindset Transformation',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MyVA - AI-Powered Mindset Transformation',
    description: 'Transform your mindset with AI-powered insights and personalized coaching',
    images: ['/og-image.jpg'],
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                const savedTheme = localStorage.getItem('darkMode');
                const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                const isDark = savedTheme !== null ? savedTheme === 'true' : prefersDark;
                if (isDark) {
                  document.documentElement.classList.add('dark');
                }
              } catch (e) {}
            `,
          }}
        />
        <AnalyticsScript />
      </head>
      <body className={inter.className}>
        {/* Version: 2025-12-31 - Community Tags Fix (Migration 048) */}
        <ThemeProvider>
          <AuthProvider>
            <Suspense fallback={null}>
              <AnalyticsProvider>
                <SkipNavigation />
                <main id="main-content" className="min-h-screen bg-background text-foreground">
                  {children}
                </main>
                <CookieConsent />
                <InstallPrompt />
              </AnalyticsProvider>
            </Suspense>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
} 