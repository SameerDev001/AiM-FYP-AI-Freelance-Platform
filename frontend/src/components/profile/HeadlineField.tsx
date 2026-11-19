import React from 'react'
import { Autocomplete, TextField } from '@mui/material'
import { CLIENT_HEADLINES, DEVELOPER_HEADLINES, rankOptions } from './profileSuggestions'
import './profileFields.css'

interface HeadlineFieldProps {
  id: string
  role: 'CLIENT' | 'DEVELOPER' | null
  value: string
  onChange: (value: string) => void
  label: string
  placeholder?: string
  error?: string
  helperText?: string
}

/**
 * One-line headline with ready-made choices for the user's role. Opens a list
 * on focus; picking fills the field, and the user can still write their own.
 */
export const HeadlineField: React.FC<HeadlineFieldProps> = ({
  id,
  role,
  value,
  onChange,
  label,
  placeholder,
  error,
  helperText,
}) => {
  const options = role === 'DEVELOPER' ? DEVELOPER_HEADLINES : CLIENT_HEADLINES
  const quick = options.slice(0, 4).filter((o) => o !== value)

  return (
    <div className="pfx">
      <Autocomplete
        freeSolo
        openOnFocus
        id={id}
        options={options}
        inputValue={value}
        onInputChange={(_e, text) => onChange(text)}
        filterOptions={(opts, state) => rankOptions(opts, state.inputValue === value && opts.includes(value) ? '' : state.inputValue)}
        renderInput={(params) => (
          <TextField
            {...params}
            label={label}
            placeholder={placeholder}
            error={Boolean(error)}
            helperText={error ?? helperText ?? 'Optional. Pick one or write your own.'}
          />
        )}
      />
      {!value.trim() && (
        <div className="pfx-quick" role="group" aria-label="Quick pick">
          <span className="pfx-quick__label">Quick pick</span>
          {quick.map((o) => (
            <button key={o} type="button" className="pfx-quick__item" onClick={() => onChange(o)}>
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
