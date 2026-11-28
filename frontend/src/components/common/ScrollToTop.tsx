import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** Scrolls to the top when the route path changes, but leaves #hash links alone. */
export const ScrollToTop: React.FC = () => {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) return
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname, hash])
  return null
}
