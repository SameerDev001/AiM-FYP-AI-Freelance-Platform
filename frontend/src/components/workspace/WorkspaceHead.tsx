import React, { useState } from 'react'
import { CheckCircle2, Info } from '../icons'
import { greeting } from './workspace'

/**
 * Shared dashboard header: today's date, a greeting, and one status line that
 * pairs an icon with words (never colour alone).
 */
export const WorkspaceHead: React.FC<{
  name?: string | null
  status: { ok: boolean; text: string }
  actions?: React.ReactNode
  id: string
}> = ({ name, status, actions, id }) => {
  // Read the clock once, when the page opens.
  const [now] = useState(() => new Date())
  const first = name?.trim().split(/\s+/)[0]
  const today = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <header className="wk-head wk-rise" style={{ '--i': 0 } as React.CSSProperties} aria-labelledby={id}>
      <div>
        <p className="wk-date">{today}</p>
        <h1 id={id}>
          {greeting(now)}
          {first ? `, ${first}` : ''}.
        </h1>
        <p className={`wk-status ${status.ok ? 'is-ok' : 'is-warn'}`}>
          {status.ok ? <CheckCircle2 size={18} /> : <Info size={18} />}
          {status.text}
        </p>
      </div>
      {actions && <div className="wk-head__actions">{actions}</div>}
    </header>
  )
}
