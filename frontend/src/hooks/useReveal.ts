import { useLayoutEffect, type RefObject } from 'react'

/**
 * Subtle Apple-style reveal: elements marked `data-reveal` inside `root` fade in
 * and rise 16px once, the first time they enter the viewport.
 *
 * Content is never hidden unless this hook is running: the hiding class is only
 * added when IntersectionObserver exists and the user has not asked for reduced
 * motion, so no-JS, tests and reduced-motion users always see everything.
 */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = root.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    el.classList.add('has-reveal')
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-in')
          io.unobserve(entry.target) // once only, like apple.com
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.1 },
    )
    el.querySelectorAll('[data-reveal]').forEach((n) => io.observe(n))

    return () => {
      io.disconnect()
      el.classList.remove('has-reveal')
    }
  }, [root])
}
