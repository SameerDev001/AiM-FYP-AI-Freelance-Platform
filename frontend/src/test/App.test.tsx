import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import App from '../App'
import { router } from '../routes'

describe('AiM Frontend Application', () => {
  it('renders the brand and main navigation', () => {
    render(<App />)
    expect(screen.getAllByText('AiM').length).toBeGreaterThanOrEqual(1)
    const nav = screen.getByRole('navigation', { name: /main/i })
    expect(nav).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: /^home$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /find talent/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /find work/i })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /how it works/i }).length).toBeGreaterThanOrEqual(1)
  })

  it('opens a navigation dropdown with described items', () => {
    render(<App />)
    const trigger = screen.getByRole('button', { name: /find talent/i })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByText(/Describe what you need and get a brief/i).length).toBeGreaterThanOrEqual(1)
  })

  it('renders a literal hero with search and calls to action', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /hire developers in pakistan with a clear brief and a pkr estimate/i,
    )
    expect(screen.getByRole('search')).toBeInTheDocument()
    expect(screen.getAllByText(/AI-orchestrated freelance platform/i).length).toBeGreaterThanOrEqual(1)
    // Signed-out visitors who want to post a project are sent to sign in (hero and header buttons;
    // the footer link goes to /client, which redirects signed-out visitors to sign in too).
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
    const postLinks = screen
      .getAllByRole('link', { name: /post a project/i })
      .filter((link) => !link.closest('footer'))
    expect(within(hero).getAllByRole('link', { name: /post a project/i })).toHaveLength(1)
    expect(postLinks.length).toBeGreaterThanOrEqual(3)
    for (const link of postLinks) expect(link).toHaveAttribute('href', '/login')
    // The hero has no "Browse as developer" button.
    expect(within(hero).queryByRole('link', { name: /browse as developer/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /^log in/i }).length).toBeGreaterThanOrEqual(1)
  })

  it('offers a free trial in the hero, the header menu and the closing section', () => {
    render(<App />)
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
    expect(within(hero).getByRole('link', { name: /try it free/i })).toHaveAttribute('href', '/try')
    const closing = document.querySelector('.hm-cta') as HTMLElement
    expect(within(closing).getByRole('link', { name: /try it free/i })).toHaveAttribute('href', '/try')
    // The menu is a modal that hides the page from assistive technology, so open it last.
    fireEvent.click(screen.getByRole('button', { name: /find talent/i }))
    expect(screen.getByRole('menuitem', { name: /try it free/i })).toHaveAttribute('href', '/try')
  })

  it('sends "Start a brief" to the free trial', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /start a brief/i }))
    try {
      expect(await screen.findByRole('heading', { name: /try the brief builder, free/i })).toBeInTheDocument()
      expect(window.location.pathname).toBe('/try')
    } finally {
      // The app router is shared by every test in this file: go back to the landing page.
      await act(() => router.navigate('/'))
    }
  })

  it('keeps the landing copy free of em dashes, glyph icons and AI tags', () => {
    render(<App />)
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/—/)
    // Pictographs (emoji, checkmarks, sparkles, stars). The copyright sign is plain text, not an icon.
    const glyphs = text.match(/[✓✔✨★]|\p{Extended_Pictographic}/gu) ?? []
    expect(glyphs.filter((g) => g !== '©')).toEqual([])
    expect(text).not.toMatch(/AI-powered|AI-assisted|Made with AI/i)
  })

  it('walks through the six steps without status tags', () => {
    render(<App />)
    const how = document.getElementById('how')!
    const steps = within(how).getAllByRole('listitem')
    expect(steps.map((li) => within(li).getByRole('heading').textContent)).toEqual([
      'Scope',
      'Estimate',
      'Match',
      'Negotiate',
      'Build',
      'Pay',
    ])
    // No status tags on the steps or the feature cards.
    expect(within(how).queryByText(/^(in development|available|soon)$/i)).not.toBeInTheDocument()
    const features = document.getElementById('features')!
    expect(within(features).queryByText(/^(in development|available|soon)$/i)).not.toBeInTheDocument()
  })

  it('explains what the platform does, with real figures and sources', () => {
    render(<App />)
    const features = document.getElementById('features')!
    expect(within(features).getAllByRole('heading', { level: 3 })).toHaveLength(5)
    expect(within(features).getByText(/a cost estimate in pkr/i)).toBeInTheDocument()
    // The example estimate section was removed.
    expect(document.getElementById('example')).toBeNull()
    expect(screen.queryByText(/an example estimate/i)).not.toBeInTheDocument()
    // Market figures are shown with their sources
    expect(screen.getAllByRole('link', { name: /Express Tribune/i }).length).toBe(1)
  })
})
