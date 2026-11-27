import React from 'react'
import { Link } from 'react-router-dom'
import './Footer.css'

const CURRENT_YEAR = new Date().getFullYear()

const PLATFORM_LINKS = [
  { label: 'How it works', to: '/#how' },
  { label: 'Post a project', to: '/client' },
  { label: 'Join as a developer', to: '/register?as=developer' },
  { label: 'Market numbers', to: '/#market' },
  { label: 'FAQ', to: '/#faq' },
]

export const Footer: React.FC = () => {
  return (
    <footer className="ft">
      <span className="ft__glow" aria-hidden="true" />
      <div className="ft__inner">
        <div className="ft__brand">
          <Link to="/" className="ft__logo">
            <span className="ft__logo-mark">
              <img src="/aim-icon.png" alt="" />
            </span>
            <span className="ft__logo-text">AiM</span>
          </Link>
          <p className="ft__tagline">
            AiM is an AI-orchestrated freelance platform for software projects in Pakistan. Describe what you need, see what it
            should cost, then choose who builds it.
          </p>
          <p className="ft__origin">Built at FAST-NUCES, Chiniot-Faisalabad</p>
        </div>

        <nav className="ft__col" aria-label="Footer">
          <h3>Platform</h3>
          <ul>
            {PLATFORM_LINKS.map((l) => (
              <li key={l.label}>
                <Link to={l.to}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

      </div>

      <div className="ft__bar">
        <p>&copy; {CURRENT_YEAR} AiM</p>
      </div>
    </footer>
  )
}
