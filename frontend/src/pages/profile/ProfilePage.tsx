import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, useClerk } from '@clerk/react'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import {
  AlertCircle,
  BadgeCheck,
  Check,
  KeyRound,
  LogOut,
  Lock,
  Pencil,
  Repeat,
  User,
} from '../../components/icons'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { authService } from '../../services/auth.service'
import { ProfilePictureModal } from '../../components/profile/ProfilePictureModal'
import { ROLE_LABEL, WORKSPACE_PATH } from '../../lib/roles'
import { apiErrorMessage, fieldErrors, profileSchema } from '../../lib/validation'
import { SkillsPicker } from '../../components/profile/SkillsPicker'
import '../auth/auth.css'

const MAX_SKILLS = 20

/** FR-ACC-09 profile management, plus account security and sign-out (FR-ACC-08). */
export const ProfilePage: React.FC = () => {
  const { aimUser, refetchUser, signOut } = useAiMAuth()
  const { getToken } = useAuth()
  const clerk = useClerk()
  const navigate = useNavigate()

  const profile = aimUser?.profile
  const [name, setName] = useState(profile?.name ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [location, setLocation] = useState(profile?.location ?? '')
  const [skills, setSkills] = useState<string[]>(profile?.skills ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [avatarOpen, setAvatarOpen] = useState(false)

  if (!aimUser) return null
  const isDeveloper = aimUser.role === 'DEVELOPER'
  const otherRole = aimUser.role === 'CLIENT' ? 'DEVELOPER' : 'CLIENT'

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    const parsed = profileSchema.safeParse({ name, bio, phone, location, skills })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})

    try {
      setSaving(true)
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')
      await authService.updateProfile(
        {
          name: parsed.data.name,
          bio: parsed.data.bio,
          phone: parsed.data.phone || null,
          location: parsed.data.location || null,
          ...(isDeveloper ? { skills: parsed.data.skills } : {}),
        },
        token,
      )
      setSkills(parsed.data.skills)
      await refetchUser()
      setMessage({ kind: 'success', text: 'Profile saved.' })
    } catch (err) {
      setMessage({ kind: 'error', text: apiErrorMessage(err, 'Could not save your profile. Please try again.') })
    } finally {
      setSaving(false)
    }
  }

  const handleSwitchRole = async () => {
    setMessage(null)
    try {
      setSwitching(true)
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')
      await authService.updateRole(otherRole, token)
      await refetchUser()
      navigate(WORKSPACE_PATH[otherRole])
    } catch (err) {
      setMessage({ kind: 'error', text: apiErrorMessage(err, 'Could not switch your role. Please try again.') })
    } finally {
      setSwitching(false)
    }
  }

  const initials = (profile?.name || aimUser.email)
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="au-page pf-page">
      <Card className="pf-card">
        <CardContent className="au-identity">
          <IconButton onClick={() => setAvatarOpen(true)} aria-label="Change profile picture" sx={{ p: 0 }}>
            <Badge
              overlap="circular"
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
              badgeContent={
                <span className="pf-avatar-edit">
                  <Pencil size={16} />
                </span>
              }
            >
              <Avatar src={profile?.avatarUrl ?? undefined} sx={{ width: 88, height: 88, fontSize: 30 }}>
                {initials}
              </Avatar>
            </Badge>
          </IconButton>
          <div>
            <Typography variant="h5" component="h1">
              {profile?.name || 'Your profile'}
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 1, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                {aimUser.email}
              </Typography>
              <Chip size="small" label={ROLE_LABEL[aimUser.role]} color="primary" />
              {aimUser.isVerified ? (
                <Chip size="small" variant="outlined" color="success" icon={<BadgeCheck size={16} />} label="Verified" />
              ) : (
                <Chip size="small" variant="outlined" color="warning" label="Email not verified" />
              )}
            </Stack>
          </div>
        </CardContent>
      </Card>

      {message && (
        <Alert severity={message.kind} icon={message.kind === 'error' ? <AlertCircle size={22} /> : <Check size={22} />} sx={{ mb: 2 }}>
          {message.text}
        </Alert>
      )}

      <form onSubmit={handleSave} noValidate>
        <Card className="pf-card">
          <CardContent>
            <Typography variant="subtitle1" component="h2" className="pf-title">
              <User size={22} /> Public profile
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Shown to clients and developers you work with.
            </Typography>

            <Stack spacing={2.5}>
              <TextField
                id="pf-name"
                label="Display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={Boolean(errors['name'])}
                helperText={errors['name']}
                autoComplete="name"
                required
              />
              <TextField
                id="pf-bio"
                label={isDeveloper ? 'About you' : 'About your company or projects'}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                error={Boolean(errors['bio'])}
                helperText={errors['bio'] ?? `${bio.length}/2000`}
                multiline
                minRows={3}
                slotProps={{ htmlInput: { maxLength: 2000 } }}
              />

              {isDeveloper && (
                <SkillsPicker
                  id="pf-skill"
                  label="Skill tags"
                  value={skills}
                  onChange={(next) => {
                    setSkills(next)
                    setErrors(({ skills: _drop, ...rest }) => rest)
                  }}
                  context={bio}
                  max={MAX_SKILLS}
                  error={errors['skills']}
                  helperText={`Used for matching. Pick from the list or type your own. ${skills.length}/${MAX_SKILLS}`}
                />
              )}
            </Stack>
          </CardContent>
        </Card>

        <Card className="pf-card">
          <CardContent>
            <Typography variant="subtitle1" component="h2" className="pf-title">
              <Lock size={22} /> Contact details
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Private. Only you and platform admins can see these.
            </Typography>
            <div className="pf-grid">
              <TextField
                id="pf-phone"
                label="Phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                error={Boolean(errors['phone'])}
                helperText={errors['phone']}
                placeholder="+92 300 1234567"
                autoComplete="tel"
              />
              <TextField
                id="pf-location"
                label="City / location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                error={Boolean(errors['location'])}
                helperText={errors['location']}
                placeholder="e.g. Faisalabad, Pakistan"
                autoComplete="address-level2"
              />
              <TextField
                id="pf-email"
                label="Email"
                value={aimUser.email}
                helperText="Change your email under Account and security below."
                slotProps={{ htmlInput: { readOnly: true } }}
                className="pf-full"
              />
            </div>
          </CardContent>
          <CardActions sx={{ justifyContent: 'flex-end', px: 2, pb: 2 }}>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </Button>
          </CardActions>
        </Card>
      </form>

      <Card className="pf-card">
        <CardContent sx={{ pb: 1 }}>
          <Typography variant="subtitle1" component="h2" className="pf-title">
            <KeyRound size={22} /> Account and security
          </Typography>
        </CardContent>
        <List disablePadding>
          {aimUser.role !== 'ADMIN' && (
            <ListItem
              divider
              secondaryAction={
                <Button variant="outlined" size="small" startIcon={<Repeat size={18} />} onClick={handleSwitchRole} disabled={switching}>
                  {switching ? 'Switching…' : `Become a ${ROLE_LABEL[otherRole].toLowerCase()}`}
                </Button>
              }
            >
              <ListItemText
                primary={`Switch to ${ROLE_LABEL[otherRole].toLowerCase()} account`}
                secondary={otherRole === 'DEVELOPER' ? 'Find work on AiM. Requires a verified email.' : 'Post projects and hire developers.'}
                sx={{ pr: 22 }}
              />
            </ListItem>
          )}
          <ListItem
            divider
            secondaryAction={
              <Button variant="outlined" size="small" onClick={() => clerk.openUserProfile()}>
                Manage security
              </Button>
            }
          >
            <ListItemText primary="Email and connected accounts" secondary="Verify or change email, link Google or GitHub." sx={{ pr: 22 }} />
          </ListItem>
          <ListItem
            secondaryAction={
              <Button variant="outlined" color="error" size="small" startIcon={<LogOut size={18} />} onClick={() => void signOut('/')}>
                Sign out
              </Button>
            }
          >
            <ListItemText primary="Sign out" secondary="End your session on this device." sx={{ pr: 22 }} />
          </ListItem>
        </List>
      </Card>

      {avatarOpen && (
        <ProfilePictureModal
          isOpen
          onClose={() => setAvatarOpen(false)}
          currentAvatarUrl={profile?.avatarUrl ?? null}
          userName={profile?.name ?? 'AiM User'}
          onUpdated={() => void refetchUser()}
        />
      )}
    </div>
  )
}

export default ProfilePage
