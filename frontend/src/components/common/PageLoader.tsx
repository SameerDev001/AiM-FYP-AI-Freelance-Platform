import React from 'react'

/**
 * Quiet placeholder while a page or the session loads: no visible message,
 * just reserved space so nothing jumps when the page arrives. Screen readers
 * still hear that something is loading.
 */
export const PageLoader: React.FC = () => (
  <div role="status" aria-live="polite" style={{ minHeight: '60vh' }}>
    <span className="sr-only">Loading</span>
  </div>
)
