import React, { useState } from 'react'
import { Autocomplete, Chip, TextField } from '@mui/material'
import { Plus, X } from '../icons'
import { ALL_SKILLS, SKILL_GROUP, canonicalSkill, rankOptions, suggestSkills } from './profileSuggestions'
import './profileFields.css'

interface SkillsPickerProps {
  id: string
  value: string[]
  onChange: (skills: string[]) => void
  /** Headline or bio, used to suggest matching skills. */
  context?: string
  label?: string
  max?: number
  error?: string
  helperText?: string
}

/**
 * Skills as tags: type to search a list of common skills (typos and short
 * forms like "node" are understood), press Enter or comma to add, or tap a
 * suggestion underneath. Anything not in the list can still be typed.
 */
export const SkillsPicker: React.FC<SkillsPickerProps> = ({
  id,
  value,
  onChange,
  context = '',
  label = 'Skills',
  max = 20,
  error,
  helperText,
}) => {
  const [input, setInput] = useState('')
  const full = value.length >= max

  const add = (items: string[]) => {
    const next = [...value]
    for (const raw of items) {
      const skill = canonicalSkill(raw)
      if (!skill || next.length >= max) continue
      if (!next.some((s) => s.toLowerCase() === skill.toLowerCase())) next.push(skill)
    }
    if (next.length !== value.length) onChange(next)
  }

  const suggestions = full ? [] : suggestSkills(context, value)

  return (
    <div className="pfx">
      <Autocomplete
        multiple
        freeSolo
        autoHighlight
        filterSelectedOptions
        id={id}
        options={ALL_SKILLS}
        value={value}
        inputValue={input}
        groupBy={(o) => SKILL_GROUP[o] ?? 'Other'}
        filterOptions={(options, state) => rankOptions(options, state.inputValue)}
        getOptionDisabled={() => full}
        onChange={(_e, next, reason) => {
          if (reason === 'removeOption' || reason === 'clear') {
            onChange(next as string[])
            return
          }
          // Keep existing tags, clean up the new one (spelling, duplicates, limit).
          const added = (next as string[]).filter((s) => !value.includes(s))
          add(added)
          setInput('')
        }}
        onInputChange={(_e, text, reason) => {
          if (reason === 'reset') return
          if (text.includes(',')) {
            const parts = text.split(',')
            add(parts.slice(0, -1))
            setInput(parts[parts.length - 1].trimStart())
            return
          }
          setInput(text)
        }}
        onBlur={() => {
          if (input.trim()) add([input])
          setInput('')
        }}
        renderValue={(tags, getItemProps) =>
          tags.map((tag, index) => {
            const { key, ...itemProps } = getItemProps({ index })
            return (
              <Chip
                key={key}
                {...itemProps}
                label={tag}
                size="small"
                variant="outlined"
                deleteIcon={<X size={14} aria-label={`Remove ${tag}`} />}
              />
            )
          })
        }
        renderInput={(params) => (
          <TextField
            {...params}
            label={label}
            placeholder={full ? '' : value.length ? 'Add another' : 'Search or type, e.g. React'}
            error={Boolean(error)}
            helperText={error ?? helperText ?? `Optional. Pick from the list or type your own. ${value.length}/${max}`}
          />
        )}
      />

      {suggestions.length > 0 && (
        <div className="pfx-quick" role="group" aria-label="Quick add">
          <span className="pfx-quick__label">Quick add</span>
          {suggestions.map((s) => (
            <button key={s} type="button" className="pfx-quick__item" onClick={() => add([s])} aria-label={`Add ${s}`}>
              <Plus size={14} aria-hidden="true" />
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
