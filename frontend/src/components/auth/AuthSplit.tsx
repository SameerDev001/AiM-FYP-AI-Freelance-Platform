import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from '../icons'
import { Checklist, Coin, Invoice, Laptop } from '../../pages/FloatingObjects'
import './AuthSplit.css'

const POINTS = [
  'The AI assistant writes the brief with you',
  'Cost estimates in PKR from our own pricing model',
  'A shortlist of five developers matched to the brief',
]

export interface AuthSteps {
  labels: string[]
  /** Zero-based index of the step being shown. */
  current: number
}

/**
 * Two-column sign-in layout: the AiM story on the left, the form in a card on
 * the right. Used by the login and register pages, which render without the
 * site header. The logo links home.
 */
export const AuthSplit: React.FC<{
  title: string
  subtitle: React.ReactNode
  children: React.ReactNode
  /** Optional element above the title (e.g. "Change account type"). */
  top?: React.ReactNode
  /** Optional progress shown above the title on multi-step flows. */
  steps?: AuthSteps
}> = ({ title, subtitle, children, top, steps }) => (
  <div className="ax">
    <section className="ax-brand" aria-label="About AiM">
      <Link to="/" className="ax-logo">
        <img src="/aim-icon.png" alt="" />
        <span>AiM</span>
      </Link>
      <h2 className="ax-headline">Get a written brief and a PKR estimate before you hire.</h2>
      <p className="ax-lead">
        AiM turns a plain description of your project into a brief, estimates its cost at Pakistani rates, and shortlists
        developers whose skills match it.
      </p>
      <ul className="ax-points">
        {POINTS.map((p) => (
          <li key={p}>
            <ArrowRight size={18} />
            {p}
          </li>
        ))}
      </ul>
      <div className="ax-objects" aria-hidden="true">
        <span className="ax-obj ax-obj--a"><Laptop /></span>
        <span className="ax-obj ax-obj--b"><Invoice /></span>
        <span className="ax-obj ax-obj--c"><Checklist /></span>
        <span className="ax-obj ax-obj--d"><Coin /></span>
      </div>
    </section>

    <section className="ax-form">
      <div className="ax-form__inner">
        {steps && (
          <ol className="ax-stepper" aria-label={`Step ${steps.current + 1} of ${steps.labels.length}`}>
            {steps.labels.map((label, i) => (
              <li
                key={label}
                className={i < steps.current ? 'is-done' : i === steps.current ? 'is-current' : undefined}
                aria-current={i === steps.current ? 'step' : undefined}
              >
                <span className="ax-stepper__bar" />
                <span className="ax-stepper__label">{label}</span>
              </li>
            ))}
          </ol>
        )}
        {top && <div className="ax-top">{top}</div>}
        <h1 className="ax-title">{title}</h1>
        <p className="ax-sub">{subtitle}</p>
        {children}
      </div>
    </section>
  </div>
)
