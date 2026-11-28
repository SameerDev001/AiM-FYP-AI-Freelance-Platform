import React from 'react'

/** Shimmering placeholder blocks shaped like the content they stand in for. */
export const SkeletonCard: React.FC<{ lines?: number; className?: string }> = ({ lines = 3, className = '' }) => (
  <div className={`skeleton-card ${className}`} aria-hidden="true">
    <div className="skeleton skeleton-title" />
    {Array.from({ length: lines }).map((_, i) => (
      <div key={i} className="skeleton skeleton-line" style={{ width: `${92 - i * 14}%` }} />
    ))}
  </div>
)

/** A grid of skeleton cards plus a screen-reader status message. */
export const SkeletonGrid: React.FC<{ count?: number; label: string; columns?: number }> = ({
  count = 3,
  label,
  columns = 3,
}) => (
  <div role="status" aria-live="polite">
    <span className="sr-only">{label}</span>
    <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: `repeat(auto-fill, minmax(${columns >= 3 ? 280 : 360}px, 1fr))` }}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  </div>
)
