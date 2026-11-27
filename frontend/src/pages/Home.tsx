import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Button,
  InputBase,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material'
import {
  ArrowRight,
  Banknote,
  ChevronDown,
  Cloud,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  FileText,
  Handshake,
  Layers,
  Palette,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
} from '../components/icons'
import { useAiMAuth } from '../hooks/useAiMAuth'
import { useReveal } from '../hooks/useReveal'
import { FLOATERS } from './FloatingObjects'
import { WORKSPACE_PATH } from '../lib/roles'
import './Home.css'

/*
 * Landing page. Plain, literal copy and only real numbers: market figures
 * link to their sources, and the worked example is real pricing-model output.
 */

const CATEGORIES = [
  { icon: Code2, title: 'Web apps', desc: 'Booking systems, portals, dashboards and online stores.' },
  { icon: Smartphone, title: 'Mobile apps', desc: 'Android and iOS apps, or one codebase for both.' },
  { icon: Cpu, title: 'AI features', desc: 'Chat assistants, recommendations and document processing.' },
  { icon: Database, title: 'Databases', desc: 'Schema design, migrations and slow-query fixes.' },
  { icon: Cloud, title: 'Cloud and DevOps', desc: 'Deployment, CI pipelines and hosting set-up.' },
  { icon: Layers, title: 'APIs and integrations', desc: 'Payment gateways, SMS, maps and third-party APIs.' },
  { icon: Palette, title: 'UI and UX design', desc: 'Screens, prototypes and design systems.' },
  { icon: ShieldCheck, title: 'Security reviews', desc: 'Auth checks, dependency audits and hardening.' },
]

const FEATURES = [
  {
    icon: FileText,
    title: 'A written brief',
    desc: 'The assistant asks about users, features and deadlines, then writes a brief with deliverables, milestones and a completeness score. You edit it and lock it when it is right.',
  },
  {
    icon: Wallet,
    title: 'A cost estimate in PKR',
    desc: 'A pricing model trained on Pakistani freelance rates gives a cost range, a duration and a cost for each deliverable. It is a starting point for negotiation, not a quote.',
  },
  {
    icon: Users,
    title: 'A shortlist of five developers',
    desc: 'Developers are ranked on how well their skills and profile fit the brief. Established developers can take at most three of the five places; the others go to newer developers, unless there are not enough of them.',
  },
  {
    icon: Handshake,
    title: 'Private price agreement',
    desc: 'You and the developer each enter a budget range. AiM only tells you whether the ranges overlap.',
  },
  {
    icon: Banknote,
    title: 'Payment by milestone',
    desc: 'Payment for each milestone is released only after you approve that milestone.',
  },
]

const STEPS = [
  { title: 'Scope', desc: 'Describe the project to the assistant and lock the brief it writes.' },
  { title: 'Estimate', desc: 'See the PKR cost range and the cost of each deliverable.' },
  { title: 'Match', desc: 'Get a shortlist of five developers and invite up to three at a time.' },
  { title: 'Negotiate', desc: 'Agree a price privately with the developer you pick.' },
  { title: 'Build', desc: 'The developer delivers the work milestone by milestone.' },
  { title: 'Pay', desc: 'Approve each milestone to release its payment.' },
]

// Sourced figures. Keep the source links when updating these numbers.
const FACTS = [
  {
    value: '$4.6 bn',
    label: 'IT and IT-enabled services exports in FY2025-26, up 21% on the year before.',
    source: 'The Express Tribune, 18 July 2026',
    href: 'https://tribune.com.pk/story/2618902/it-exports-hit-record-46b-1',
  },
  {
    value: '$1.76 bn',
    label: 'Earned by Pakistani freelancers in FY2025-26, up 78% year on year (State Bank of Pakistan data).',
    source: 'Arab News, 19 July 2026',
    href: 'https://www.arabnews.pk/node/2651521',
  },
  {
    value: '$19 / hr',
    label: 'Average rate of Pakistani freelancers on Upwork and Freelancer.com (men; about $16 for women).',
    source: 'LUMS Mahbub ul Haq Research Centre',
    href: 'https://mhrc.lums.edu.pk/skills-cities-and-gender-what-affects-freelance-earnings-pakistan',
  },
  {
    value: '0 to 20%',
    label: 'Taken from freelancer earnings: Upwork charges 0 to 15% per contract, Fiverr keeps 20% of each order.',
    source: 'Upwork vs. Fiverr comparison guide',
    href: 'https://www.upwork.com/en-gb/resources/upwork-vs-fiverr',
  },
]

const FAQ = [
  {
    q: 'How does the assistant work out what I need?',
    a: 'It asks what the project should do, who will use it, which features matter most and how soon you need it. Your answers become a brief with a completeness score. You can edit anything before you lock it.',
  },
  {
    q: 'Where do the cost estimates come from?',
    a: 'From a pricing model we trained on Pakistani freelance rates. It looks at your deliverables and the features they need, then gives a range and a cost for each deliverable. It is a starting point for negotiation, not a quote.',
  },
  {
    q: 'Does the AI make decisions for me?',
    a: 'No. It drafts briefs and suggests prices and shortlists. Locking a brief, picking a developer, agreeing a price and releasing payment are always your decision.',
  },
  {
    q: "I'm a new developer with no reviews. Will anyone see me?",
    a: 'Yes. Two of the five places on a shortlist are kept for newer developers whenever there are enough of them, and matching looks at your skills rather than your review count.',
  },
  {
    q: 'What happens if the AI service is down?',
    a: 'You can still fill in your brief with a form, and estimates fall back to a simpler rate-based calculation. Nothing you have entered is lost.',
  },
]

const cssVar = (vars: Record<string, string | number>) => vars as React.CSSProperties

/** Marks an element for the scroll reveal; `order` staggers items in a group (80ms apart). */
const reveal = (order = 0) => ({ 'data-reveal': true, style: cssVar({ '--d': order }) })

export const Home: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [mode, setMode] = useState<'hire' | 'work'>('hire')
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const { hash } = useLocation()
  const { role } = useAiMAuth()
  // Signed-out visitors sign in first; signed-in users go straight to their workspace.
  const postTo = role === 'CLIENT' ? '/client' : role ? WORKSPACE_PATH[role] : '/login'
  // The free trial needs no account; signed-in users have the full version already.
  const tryTo = role ? WORKSPACE_PATH[role] : '/try'
  const browseTo = role === 'DEVELOPER' ? '/developer' : role ? WORKSPACE_PATH[role] : '/register?as=developer'
  const rootRef = useRef<HTMLDivElement>(null)
  useReveal(rootRef)

  // Hiring opens the free trial with what was typed; working starts developer sign-up.
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    navigate(mode === 'hire' ? tryTo : browseTo, { state: { query: query.trim() } })
  }

  // Decorative pointer parallax: the logo and the floating tiles drift a few pixels in
  // opposite directions as the pointer moves over the hero. Eased with a rAF loop so it
  // has momentum. Off for touch input and reduced motion.
  const tiltRef = useRef<HTMLSpanElement>(null)
  const floatersRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const hero = rootRef.current?.querySelector<HTMLElement>('.hm-hero')
    const tilt = tiltRef.current
    const floaters = floatersRef.current
    if (!hero || !tilt || !floaters) return
    if (!window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return

    let tx = 0, ty = 0, x = 0, y = 0, raf = 0
    const tick = () => {
      x += (tx - x) * 0.08
      y += (ty - y) * 0.08
      tilt.style.transform = `translate3d(${(x * 10).toFixed(2)}px, ${(y * 8).toFixed(2)}px, 0)`
      floaters.style.transform = `translate3d(${(-x * 18).toFixed(2)}px, ${(-y * 14).toFixed(2)}px, 0)`
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.001 ? requestAnimationFrame(tick) : 0
    }
    const onMove = (e: PointerEvent) => {
      const r = hero.getBoundingClientRect()
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const onLeave = () => {
      tx = 0
      ty = 0
      if (!raf) raf = requestAnimationFrame(tick)
    }
    hero.addEventListener('pointermove', onMove)
    hero.addEventListener('pointerleave', onLeave)
    return () => {
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])

  // Scroll to in-page sections when arriving via /#section links.
  useEffect(() => {
    if (!hash) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <div className="hm" ref={rootRef}>
      {/* ================= HERO ================= */}
      <section className="hm-hero">
        <div className="hm-floaters" aria-hidden="true" ref={floatersRef}>
          {FLOATERS.map((f, i) => (
            <span
              key={`${f.side}${f.top}`}
              className="hm-floater"
              style={cssVar({
                top: `${f.top}%`,
                [f.side === 'l' ? 'left' : 'right']: `${f.edge}%`,
                '--fd': `${f.delay}s`,
                '--s': `${f.size}px`,
                '--r': `${f.rot}deg`,
                '--ei': `${300 + i * 70}ms`,
              })}
            >
              <f.Obj />
            </span>
          ))}
        </div>
        <div className="hm-wrap hm-hero__grid">
          <div className="hm-hero__mark" aria-hidden="true" {...reveal(0)}>
            <span className="hm-hero__tilt" ref={tiltRef}>
              <img className="hm-hero__logo" src="/aim-logo.png" alt="" width={150} height={178} />
            </span>
            <span className="hm-hero__shadow" />
          </div>
          <div className="hm-hero__copy">
            <h1 className="hm-hero__title" {...reveal(0)}>Hire developers in Pakistan with a clear brief and a PKR estimate.</h1>
            <p className="hm-hero__lead" {...reveal(1)}>
              Describe your project. AiM writes the brief, estimates the cost and shortlists matching developers.
            </p>

            <form className="hm-finder" role="search" onSubmit={handleSearch} {...reveal(2)}>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={mode}
                onChange={(_, v) => v && setMode(v)}
                aria-label="What do you want to do?"
                className="hm-finder__seg"
              >
                <ToggleButton value="hire">I want to hire</ToggleButton>
                <ToggleButton value="work">I want to work</ToggleButton>
              </ToggleButtonGroup>
              <div className="hm-finder__row">
                <Search size={22} className="hm-finder__icon" />
                <InputBase
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={mode === 'hire' ? 'What do you want built?' : 'Your skills, e.g. React, NestJS'}
                  slotProps={{ input: { 'aria-label': mode === 'hire' ? 'Describe what you want built' : 'Your skills' } }}
                  className="hm-finder__input"
                />
                <Button type="submit" variant="contained" size="large" className="hm-finder__go">
                  {mode === 'hire' ? 'Start a brief' : 'Find briefs'}
                </Button>
              </div>
            </form>

            <div className="hm-hero__links" {...reveal(3)}>
              <Button component={Link} to={postTo} variant="contained" size="large" endIcon={<ArrowRight size={20} />}>
                Post a project
              </Button>
              <Button component={Link} to={tryTo} variant="outlined" size="large">
                Try it free, no sign-up
              </Button>
            </div>
          </div>

        </div>
      </section>

      {/* ================= CATEGORIES ================= */}
      <section className="hm-section hm-wrap" id="categories">
        <header className="hm-head" {...reveal()}>
          <h2>Kinds of work you can post</h2>
          <p>Anything that can be described as deliverables can be scoped and priced. Pick a category to start a brief.</p>
        </header>
        <ul className="hm-cats">
          {CATEGORIES.map((c, i) => (
            <li key={c.title} {...reveal(i % 4)}>
              <Link to={postTo} className="hm-cat">
                <span className="hm-cat__icon">
                  <c.icon size={22} />
                </span>
                <span className="hm-cat__title">{c.title}</span>
                <span className="hm-cat__desc">{c.desc}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* ================= WHAT YOU GET ================= */}
      <section className="hm-section hm-wrap" id="features">
        <header className="hm-head" {...reveal()}>
          <h2>What AiM does for a client</h2>
          <p>The first three are working now. The last two are being built.</p>
        </header>
        <ul className="hm-features">
          {FEATURES.map((f, i) => (
            <li key={f.title} className="hm-feature" {...reveal(i % 2)}>
              <span className="hm-feature__icon">
                <f.icon size={22} />
              </span>
              <div>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* ================= HOW IT WORKS ================= */}
      <section className="hm-section hm-wrap" id="how">
        <header className="hm-head" {...reveal()}>
          <h2>How it works</h2>
          <p>Six steps from idea to paid milestone. The AI drafts and suggests; every decision is yours.</p>
        </header>
        <ol className="hm-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="hm-step" {...reveal(i % 6)}>
              <span className="hm-step__num mono">{i + 1}</span>
              <h3>{s.title}</h3>
              <p>{s.desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ================= MARKET NUMBERS ================= */}
      <section className="hm-section hm-wrap" id="market">
        <header className="hm-head" {...reveal()}>
          <h2>Pakistan&apos;s freelance market</h2>
          <p>Published figures that AiM is designed around. Each one links to its source.</p>
        </header>
        <div className="hm-facts">
          {FACTS.map((f, i) => (
            <figure key={f.value} className="hm-fact" {...reveal(i)}>
              <strong>{f.value}</strong>
              <figcaption>{f.label}</figcaption>
              <a href={f.href} target="_blank" rel="noreferrer">
                {f.source} <ExternalLink size={12} />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </figure>
          ))}
        </div>
      </section>

      {/* ================= FAQ ================= */}
      <section className="hm-section hm-wrap hm-faq" id="faq">
        <header className="hm-faq__head" {...reveal()}>
          <h2>FAQs</h2>
          <p>
            Anything else? <Link to="/register">Create an account</Link> and try scoping a project. Nothing is shared until you
            lock the brief.
          </p>
        </header>
        <div className="hm-faq__list" {...reveal(1)}>
          {FAQ.map((f, i) => (
            <Accordion key={f.q} expanded={openFaq === i} onChange={(_, open) => setOpenFaq(open ? i : null)}>
              <AccordionSummary expandIcon={<ChevronDown size={24} />}>
                <span className="hm-faq__q">{f.q}</span>
              </AccordionSummary>
              <AccordionDetails>
                <p className="hm-faq__a">{f.a}</p>
              </AccordionDetails>
            </Accordion>
          ))}
        </div>
      </section>

      {/* ================= CTA ================= */}
      <section className="hm-section hm-section--last hm-wrap">
        <div className="hm-cta" {...reveal()}>
          <div>
            <h2>Start a brief</h2>
            <p>It takes about five minutes. You can stop at any point and continue later.</p>
          </div>
          <div className="hm-cta__actions">
            <Button component={Link} to={tryTo} variant="contained" size="large">
              Try it free
            </Button>
            <Button component={Link} to={postTo} variant="outlined" size="large">
              Post a project
            </Button>
            <Button component={Link} to={browseTo} variant="outlined" size="large">
              Browse as developer
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}
