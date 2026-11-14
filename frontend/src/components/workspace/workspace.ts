import type React from 'react'

/** "Good morning" etc. from the viewer's own clock. */
export function greeting(now = new Date()): string {
  const h = now.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/**
 * Props for the staggered entrance (`.wk-rise`). Pass the element's own classes
 * as `className`; spreading this after a separate className would replace it.
 */
export const rise = (i: number, className = '') => ({
  className: `wk-rise ${className}`.trim(),
  style: { '--i': i } as React.CSSProperties,
})
