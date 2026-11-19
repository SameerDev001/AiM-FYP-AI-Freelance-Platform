import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { canonicalSkill, rankOptions, suggestSkills, ALL_SKILLS } from '../components/profile/profileSuggestions'
import { SkillsPicker } from '../components/profile/SkillsPicker'
import { HeadlineField } from '../components/profile/HeadlineField'

describe('skill matching', () => {
  it('fixes small typos and known short forms', () => {
    expect(canonicalSkill('Web develeopment')).toBe('Web Development')
    expect(canonicalSkill('Mobile Development')).toBe('Mobile App Development')
    expect(canonicalSkill('node')).toBe('Node.js')
    expect(canonicalSkill('  reactjs ')).toBe('React')
    expect(canonicalSkill('postgresql')).toBe('PostgreSQL')
  })

  it('keeps skills it does not know, as typed', () => {
    expect(canonicalSkill('Odoo')).toBe('Odoo')
  })

  it('ranks prefix matches first and finds typos', () => {
    expect(rankOptions(ALL_SKILLS, 'rea')[0]).toBe('React')
    expect(rankOptions(ALL_SKILLS, 'native')).toContain('React Native')
    expect(rankOptions(ALL_SKILLS, 'develeopment')).toContain('Web Development')
  })

  it('suggests skills that fit the headline and skips ones already picked', () => {
    const s = suggestSkills('Full-Stack Developer (MERN)', ['React'])
    expect(s).toEqual(expect.arrayContaining(['Node.js', 'Express.js', 'MongoDB']))
    expect(s).not.toContain('React')
    expect(suggestSkills('JavaScript developer', [])).not.toContain('Java')
  })
})

function Harness({ onChange }: { onChange: (v: string[]) => void }) {
  const [skills, setSkills] = useState<string[]>([])
  return (
    <SkillsPicker
      id="t-skills"
      value={skills}
      onChange={(v) => {
        setSkills(v)
        onChange(v)
      }}
      context="React and Node.js Developer"
    />
  )
}

describe('SkillsPicker', () => {
  it('turns comma-separated typing into clean tags', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.change(screen.getByLabelText(/skills/i), { target: { value: 'Web develeopment , Mobile Development,' } })
    expect(onChange).toHaveBeenLastCalledWith(['Web Development', 'Mobile App Development'])
  })

  it('adds a suggestion with one tap', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add React' }))
    expect(onChange).toHaveBeenLastCalledWith(['React'])
    expect(screen.queryByRole('button', { name: 'Add React' })).toBeNull()
  })
})

describe('HeadlineField', () => {
  it('fills the headline from a quick pick', () => {
    const onChange = vi.fn()
    render(<HeadlineField id="t-head" role="DEVELOPER" label="Headline" value="" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Full-Stack Developer (MERN)' }))
    expect(onChange).toHaveBeenCalledWith('Full-Stack Developer (MERN)')
  })
})
