import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck, MapPin, Pencil, Star, Tags } from '../../components/icons'
import { SKILL_GROUP, SKILL_GROUPS, canonicalSkill } from '../../components/profile/profileSuggestions'

interface ProfilePreviewProps {
  name: string | null | undefined
  headline: string | null | undefined
  avatarUrl: string | null | undefined
  location: string | null | undefined
  rating: number | null | undefined
  skills: string[]
  verified: boolean
  available: boolean
}

const MAX_CHIPS = 10
const GROUP_ORDER = SKILL_GROUPS.map((g) => g.group)
const GROUP_NAME: Record<string, string> = { Roles: 'Focus', 'CMS and e-commerce': 'CMS', 'Payments and integrations': 'Integrations' }

/** Skills sorted into the same groups the skills picker uses, in that order. */
function groupSkills(skills: string[]) {
  const groups = new Map<string, string[]>()
  for (const s of skills) {
    const g = SKILL_GROUP[canonicalSkill(s)] ?? 'Other'
    groups.set(g, [...(groups.get(g) ?? []), s])
  }
  return [...groups.entries()].sort(([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b))
}

/** Profile photo, falling back to the initial when there is none or it fails to load. */
const Avatar: React.FC<{ url: string | null | undefined; name: string }> = ({ url, name }) => {
  const [failed, setFailed] = useState(false)
  if (url && !failed) return <img className="wk-pv__avatar" src={url} alt="" onError={() => setFailed(true)} />
  return (
    <span className="wk-pv__avatar" aria-hidden="true">
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}

/** The developer's card as it appears in a client's shortlist, built from real profile fields. */
export const ProfilePreview: React.FC<ProfilePreviewProps> = ({
  name,
  headline,
  avatarUrl,
  location,
  rating,
  skills,
  verified,
  available,
}) => {
  const display = name?.trim() || 'Your name'
  // Up to MAX_CHIPS tags in total, filled group by group.
  const groups = groupSkills(skills).reduce<{ group: string; shown: string[]; used: number }[]>((acc, [group, list]) => {
    const used = acc.length ? acc[acc.length - 1].used : 0
    const shown = list.slice(0, Math.max(0, MAX_CHIPS - used))
    return [...acc, { group, shown, used: used + shown.length }]
  }, [])
  const hidden = Math.max(0, skills.length - MAX_CHIPS)

  return (
    <section className="wk-card wk-pv" aria-label="Your profile">
      <div className="wk-pv__band">
        <Link to="/profile" className="wk-pv__edit" aria-label="Edit profile">
          <Pencil size={16} aria-hidden="true" /> Edit
        </Link>
      </div>

      <div className="wk-pv__body">
        <div className="wk-pv__top">
          {/* Remount on a new photo so a failed one does not hide the next. */}
          <Avatar key={avatarUrl ?? 'none'} url={avatarUrl} name={display} />
          <span className={`wk-pv__avail ${available ? 'is-on' : ''}`}>
            <span className="wk-pv__dot" aria-hidden="true" />
            {available ? 'Available for work' : 'Not taking work'}
          </span>
        </div>

        <p className="wk-pv__name">
          {display}
          {verified && <BadgeCheck size={20} aria-label="Verified" />}
        </p>
        <p className={`wk-pv__headline ${headline?.trim() ? '' : 'is-empty'}`}>{headline?.trim() || 'No headline yet'}</p>

        <dl className="wk-pv__facts">
          <div>
            <dt>
              <MapPin size={16} aria-hidden="true" /> City
            </dt>
            <dd className={location?.trim() ? undefined : 'is-empty'}>{location?.trim() || 'Not set'}</dd>
          </div>
          <div>
            <dt>
              <Star size={16} aria-hidden="true" /> Rating
            </dt>
            <dd className={rating ? undefined : 'is-empty'}>{rating ? `${rating.toFixed(1)} of 5` : 'None yet'}</dd>
          </div>
          <div>
            <dt>
              <Tags size={16} aria-hidden="true" /> Skills
            </dt>
            <dd className={skills.length ? undefined : 'is-empty'}>{skills.length || 'None yet'}</dd>
          </div>
        </dl>

        {skills.length > 0 ? (
          <div className="wk-pv__skills" aria-label="Your skills">
            {groups
              .filter((g) => g.shown.length > 0)
              .map((g) => (
                <div key={g.group} className="wk-pv__group">
                  <span className="wk-pv__group-name">{GROUP_NAME[g.group] ?? g.group}</span>
                  <ul>
                    {g.shown.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              ))}
            {hidden > 0 && <p className="wk-pv__more">+{hidden} more on your profile</p>}
          </div>
        ) : (
          <p className="wk-pv__empty">
            No skills yet. Clients are matched to you by skill. <Link to="/profile">Add skills</Link>
          </p>
        )}
      </div>
    </section>
  )
}
