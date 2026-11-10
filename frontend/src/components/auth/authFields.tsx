import React, { useState } from 'react'
import { Divider, IconButton, InputAdornment, TextField, type TextFieldProps } from '@mui/material'
import { Eye, EyeOff } from '../icons'

/** Outlined password field with a show/hide toggle (Material 3 trailing icon). */
export const PasswordField: React.FC<TextFieldProps> = (props) => {
  const [show, setShow] = useState(false)
  return (
    <TextField
      {...props}
      type={show ? 'text' : 'password'}
      slotProps={{
        ...props.slotProps,
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => setShow((s) => !s)}
                edge="end"
                tabIndex={-1}
              >
                {show ? <EyeOff size={22} /> : <Eye size={22} />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  )
}

/** "or" divider between the email form and the Google / GitHub buttons. */
export const OrDivider: React.FC<{ label?: string }> = ({ label = 'or' }) => (
  <Divider sx={{ my: 3, color: 'text.secondary', fontSize: '0.875rem' }}>{label}</Divider>
)
