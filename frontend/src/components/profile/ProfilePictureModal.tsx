import React, { useEffect, useRef, useState } from 'react'
import { Camera, Upload, Trash2, X, Check, Image as ImageIcon } from '../icons'
import { useAuth, useUser } from '@clerk/react'
import { Alert, Avatar, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField, Typography } from '@mui/material'
import { authService } from '../../services/auth.service'

/**
 * State is initialised from props on mount, so render this only while open
 * (`{open && <ProfilePictureModal isOpen … />}`) to start fresh each time.
 */
interface ProfilePictureModalProps {
  isOpen: boolean
  onClose: () => void
  currentAvatarUrl?: string | null
  userName?: string
  /** Called after the picture is saved (new URL) or removed (null). */
  onUpdated?: (newAvatarUrl: string | null) => void
}

const MAX_FILE_BYTES = 5 * 1024 * 1024

const isHttpsUrl = (value: string) => {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

const getInitials = (name: string) =>
  name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

const errorMessage = (err: unknown, fallback: string) => {
  const apiMessage = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
  if (Array.isArray(apiMessage)) return apiMessage.join(', ')
  return apiMessage || fallback
}

export const ProfilePictureModal: React.FC<ProfilePictureModalProps> = ({
  isOpen,
  onClose,
  currentAvatarUrl,
  userName = 'AiM User',
  onUpdated,
}) => {
  const { getToken } = useAuth()
  const { user: clerkUser } = useUser()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentAvatarUrl || null)
  const [customUrl, setCustomUrl] = useState<string>('')
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Release object URLs created for local file previews.
  useEffect(() => {
    return () => {
      if (previewUrl?.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  if (!isOpen) return null

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null)
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (PNG, JPG, WebP).')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('Image size must be 5MB or smaller.')
      return
    }

    setSelectedFile(file)
    setCustomUrl('')
    setPreviewUrl(URL.createObjectURL(file))
  }

  const finish = (message: string, url: string | null) => {
    setSuccessMsg(message)
    onUpdated?.(url)
    setTimeout(onClose, 700)
  }

  const handleSave = async () => {
    setErrorMsg(null)
    setSuccessMsg(null)

    if (!selectedFile && !previewUrl) {
      setErrorMsg('Choose a picture first.')
      return
    }
    if (!selectedFile && previewUrl && !isHttpsUrl(previewUrl)) {
      setErrorMsg('Image URL must start with https://')
      return
    }

    try {
      setIsSubmitting(true)
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')

      let avatarUrl = previewUrl as string

      // Device uploads are stored by Clerk; we only persist the hosted URL.
      if (selectedFile) {
        if (!clerkUser) throw new Error('Not signed in.')
        await clerkUser.setProfileImage({ file: selectedFile })
        await clerkUser.reload()
        avatarUrl = clerkUser.imageUrl
      }

      await authService.updateProfile({ avatarUrl }, token)
      finish('Profile picture updated successfully!', avatarUrl)
    } catch (err) {
      console.error('Error saving profile picture:', err)
      setErrorMsg(errorMessage(err, (err as Error)?.message || 'Failed to update profile picture. Please try again.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRemove = async () => {
    setErrorMsg(null)
    setSuccessMsg(null)
    try {
      setIsSubmitting(true)
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')

      await authService.updateProfile({ avatarUrl: null }, token)

      // If the saved picture was the one uploaded to Clerk, remove it there too.
      if (clerkUser?.hasImage && currentAvatarUrl === clerkUser.imageUrl) {
        await clerkUser.setProfileImage({ file: null })
      }

      setPreviewUrl(null)
      setSelectedFile(null)
      setCustomUrl('')
      finish('Profile picture removed.', null)
    } catch (err) {
      console.error('Error removing profile picture:', err)
      setErrorMsg(errorMessage(err, 'Failed to remove profile picture.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="ppm-title">
      <DialogTitle id="ppm-title" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pr: 7 }}>
        <Camera size={24} />
        Profile picture
        <IconButton aria-label="Close" onClick={onClose} sx={{ position: 'absolute', right: 12, top: 12 }}>
          <X size={22} />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ display: 'grid', gap: 2.5 }}>
        {errorMsg && <Alert severity="error">{errorMsg}</Alert>}
        {successMsg && (
          <Alert severity="success" icon={<Check size={22} />}>
            {successMsg}
          </Alert>
        )}

        <Stack spacing={1} sx={{ alignItems: 'center' }}>
          <Avatar src={previewUrl ?? undefined} alt={userName} sx={{ width: 120, height: 120, fontSize: 40 }}>
            {getInitials(userName)}
          </Avatar>
          <Typography variant="body2" color="text.secondary">
            Profile picture for <strong>{userName}</strong>
          </Typography>
        </Stack>

        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
        />
        <Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button variant="contained" color="secondary" startIcon={<Upload size={20} />} onClick={() => fileInputRef.current?.click()}>
            Upload from device
          </Button>
          {currentAvatarUrl && (
            <Button variant="outlined" color="error" startIcon={<Trash2 size={20} />} onClick={handleRemove} disabled={isSubmitting}>
              Remove
            </Button>
          )}
        </Stack>

        <TextField
          type="url"
          label="Or paste an image link"
          placeholder="https://example.com/avatar.jpg"
          value={customUrl}
          onChange={(e) => {
            const value = e.target.value.trim()
            setCustomUrl(e.target.value)
            setSelectedFile(null)
            setPreviewUrl(value || currentAvatarUrl || null)
          }}
          slotProps={{
            htmlInput: { inputMode: 'url' },
            input: { startAdornment: <ImageIcon size={20} style={{ marginRight: 8, flex: 'none' }} /> },
          }}
        />
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Button onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button variant="contained" onClick={handleSave} disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save picture'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
