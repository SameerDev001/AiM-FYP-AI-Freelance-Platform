import { ClerkProvider } from '@clerk/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CssBaseline, StyledEngineProvider, ThemeProvider } from '@mui/material'
import { theme } from './theme/m3'
import './index.css'
import './styles/polish.css'
import './styles/brand-blocks.css'
import App from './App.tsx'
import { warmStart } from './routes/pages'

// Return visits: fetch the dashboard code in parallel with the sign-in check.
warmStart()

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY

// Open the connection to Clerk's frontend API now. The first sign-in call otherwise
// pays for DNS and TLS (about 300ms) on top of the request itself.
try {
  // The publishable key is "pk_test_" + base64(frontend API host + "$").
  const host = atob(String(PUBLISHABLE_KEY).split('_').slice(2).join('_')).replace(/\$$/, '')
  if (/^[\w.-]+$/.test(host)) {
    const link = document.createElement('link')
    link.rel = 'preconnect'
    link.href = `https://${host}`
    link.crossOrigin = 'anonymous'
    document.head.appendChild(link)
  }
} catch {
  /* a malformed key is reported below */
}

if (!PUBLISHABLE_KEY) {
  console.warn('Missing VITE_CLERK_PUBLISHABLE_KEY in environment')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* injectFirst: MUI styles load first, so the app stylesheets can refine them. */}
    <StyledEngineProvider injectFirst>
    <ThemeProvider theme={theme}>
    <CssBaseline />
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      afterSignOutUrl="/"
      appearance={{
        variables: {
          colorPrimary: '#17356B',
          colorPrimaryForeground: '#FFFFFF',
          colorBackground: '#FFFFFF',
          colorForeground: '#131A2B',
          colorMutedForeground: '#4F586B',
          colorInput: '#FFFFFF',
          colorInputForeground: '#131A2B',
          colorNeutral: '#131A2B',
          colorDanger: '#BA1A1A',
          colorSuccess: '#059669',
          borderRadius: '0.75rem',
          fontFamily: "'Public Sans', system-ui, sans-serif",
          fontWeight: { normal: '400', medium: '500', bold: '600' },
        },
        elements: {
          rootBox: { width: '100%' },
          card: {
            border: '1px solid #E2DCCD',
            boxShadow: '0 2px 4px rgba(0, 0, 0, 0.04), 0 16px 40px rgba(0, 0, 0, 0.08)',
            borderRadius: '12px',
          },
          headerTitle: {
            fontFamily: "'Newsreader', 'Public Sans', sans-serif",
            fontWeight: '600',
            letterSpacing: '-0.02em',
            color: '#131A2B',
          },
          formButtonPrimary: {
            background: '#17356B', borderRadius: '8px',
            fontWeight: '600',
            textTransform: 'none',
            boxShadow: 'none',
            '&:hover': { background: '#0F2650' },
          },
          formFieldInput: { borderColor: '#7C7A72', borderRadius: '4px' },
          footerActionLink: { color: '#17356B', fontWeight: '600' },
          socialButtonsBlockButton: { borderColor: '#7C7A72', borderRadius: '8px' },
          badge: { background: 'rgba(23, 53, 107, 0.08)', color: '#17356B' },
        },
      }}
    >
      <App />
    </ClerkProvider>
    </ThemeProvider>
    </StyledEngineProvider>
  </StrictMode>,
)
