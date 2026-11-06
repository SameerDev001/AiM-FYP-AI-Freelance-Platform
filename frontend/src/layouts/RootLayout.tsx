import React, { Suspense, lazy, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Navbar } from '../components/layout/Navbar'
import { Footer } from '../components/layout/Footer'
import { ScrollToTop } from '../components/common/ScrollToTop'
import { useAiMAuth } from '../hooks/useAiMAuth'
import { PageLoader } from '../components/common/PageLoader'
import { pages, prefetchPages } from '../routes/pages'

// The signed-in shell (sidebar, menus) is its own chunk, so visitors never download it.
const AppShell = lazy(() => pages.appShell().then((m) => ({ default: m.AppShell })))

/**
 * Two faces: visitors get the marketing site (header + footer); signed-in
 * users with an account get the dashboard shell (sidebar, no footer).
 */
export const RootLayout: React.FC = () => {
  const { isSignedIn, role } = useAiMAuth()
  if (isSignedIn && role) {
    return (
      <Suspense fallback={<PageLoader />}>
        <AppShell />
      </Suspense>
    )
  }
  return <MarketingLayout />
}

const MarketingLayout: React.FC = () => {
  const { pathname } = useLocation()
  // Visitors usually go on to sign in or sign up: fetch those pages while idle.
  useEffect(() => prefetchPages(['try', 'login', 'register', 'onboarding']), [])

  // Sign-in pages are full-screen split layouts, without the site header and footer.
  if (pathname.startsWith('/login') || pathname.startsWith('/register')) {
    return (
      <main className="page-enter" key={pathname}>
        <ScrollToTop />
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <ScrollToTop />
      <Navbar />
      <main className="main-content">
        {/* Keyed on the path so each route change replays the fade. */}
        <div key={pathname} className="page-enter">
          <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
        </div>
      </main>
      <Footer />
    </div>
  )
}
