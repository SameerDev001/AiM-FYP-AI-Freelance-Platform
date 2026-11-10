import React from 'react'
import { Card, CardActionArea } from '@mui/material'
import { Briefcase, CheckCircle2, Code2 } from '../icons'
import type { SelfAssignableRole } from '../../lib/roles'

const ROLES: Array<{
  role: SelfAssignableRole
  icon: React.ElementType
  title: string
  desc: string
  points: string[]
}> = [
  {
    role: 'CLIENT',
    icon: Briefcase,
    title: 'I want to hire',
    desc: 'Describe a project, see what it should cost, then choose a developer.',
    points: ['Write the brief with the AI assistant', 'Cost estimate at Pakistani rates', 'Brief stays private until you lock it'],
  },
  {
    role: 'DEVELOPER',
    icon: Code2,
    title: 'I want to work',
    desc: 'Get matched to projects that already have a scope and a budget.',
    points: ['Briefs come with a budget range', 'Shortlisted on your skills, not your reviews', 'Needs a verified email'],
  },
]

/** FR-ACC-01: choose to register as a Client or a Developer. */
export const RoleCards: React.FC<{
  value: SelfAssignableRole | null
  onChange: (role: SelfAssignableRole) => void
}> = ({ value, onChange }) => (
  <div className="au-roles" role="group" aria-label="Account type">
    {ROLES.map(({ role, icon: Icon, title, desc, points }) => (
      <Card key={role} className={`au-role-card ${value === role ? 'is-selected' : ''}`}>
        <CardActionArea className="au-role" aria-pressed={value === role} onClick={() => onChange(role)}>
        {value === role && <CheckCircle2 size={20} className="au-role__check" aria-hidden="true" />}
        <span className="au-role__icon" aria-hidden="true">
          <Icon size={22} />
        </span>
        <h3>{title}</h3>
        <p>{desc}</p>
        <ul>
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        </CardActionArea>
      </Card>
    ))}
  </div>
)
