import React, { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth, useClerk } from '@clerk/react'
import { useQuery } from '@tanstack/react-query'
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  useMediaQuery,
} from '@mui/material'
import {
  BadgeCheck,
  Camera,
  ChevronsUpDown,
  FileText,
  FileTextFilled,
  LayoutDashboard,
  LayoutDashboardFilled,
  LogOut,
  MailCheck,
  Menu as MenuIcon,
  Settings,
  UserRound,
  UserRoundFilled,
} from '../icons'
import type { IconComponent } from '../icons'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { authService } from '../../services/auth.service'
import { apiErrorMessage } from '../../lib/validation'
import { ROLE_LABEL, WORKSPACE_PATH, type AiMRole } from '../../lib/roles'
import { ProfilePictureModal } from '../profile/ProfilePictureModal'
import { ScrollToTop } from '../common/ScrollToTop'
import { PageLoader } from '../common/PageLoader'
import { TrialImportNotice } from '../common/TrialImportNotice'
import { prefetchPages, ROLE_PAGES } from '../../routes/pages'
import { matchingService } from '../../services/matching.service'
import './AppShell.css'

interface NavItem {
  to: string
  label: string
  icon: IconComponent
  /** Not built yet: listed so the product's shape is clear, but disabled. */
  soon?: boolean
  /** Shows a live count badge. */
  badge?: 'invitations'
}

const NAV: Record<AiMRole, { title: string; items: NavItem[] }[]> = {
  CLIENT: [
    {
      title: 'Workspace',
      items: [
        { to: '/client', label: 'Projects', icon: FileText },
        { to: '/profile', label: 'Profile', icon: UserRound },
      ],
    },
  ],
  DEVELOPER: [
    {
      title: 'Workspace',
      items: [
        { to: '/developer', label: 'Overview', icon: LayoutDashboard },
        { to: '/developer/invitations', label: 'Invitations', icon: MailCheck, badge: 'invitations' },
        { to: '/profile', label: 'Profile', icon: UserRound },
      ],
    },
  ],
  ADMIN: [
    {
      title: 'Workspace',
      items: [
        { to: '/admin', label: 'Overview', icon: LayoutDashboard },
        { to: '/profile', label: 'Profile', icon: UserRound },
      ],
    },
  ],
}

/** M3: the active destination shows its filled icon. */
const FILLED_OF = new Map<IconComponent, IconComponent>([
  [FileText, FileTextFilled],
  [UserRound, UserRoundFilled],
  [LayoutDashboard, LayoutDashboardFilled],
])

const DRAWER_WIDTH = 288

/**
 * Signed-in layout: a Material 3 navigation drawer (permanent on desktop,
 * modal on phones) instead of the website header and footer.
 */
export const AppShell: React.FC = () => {
  const { role, aimUser, clerkUser, refetchUser, signOut } = useAiMAuth()
  // Fetch this role's other pages in the background so switching pages is instant.
  useEffect(() => {
    if (role) prefetchPages(ROLE_PAGES[role])
  }, [role])
  const clerk = useClerk()
  const { getToken } = useAuth()
  const invitations = useQuery({
    queryKey: ['matching', 'invitations'],
    enabled: role === 'DEVELOPER',
    staleTime: 60_000,
    queryFn: async () => {
      const t = await getToken()
      if (!t) throw new Error('Your session has expired.')
      return matchingService.invitations(t)
    },
  })
  const badgeCount = (key?: NavItem['badge']) =>
    key === 'invitations' ? (invitations.data?.filter((i) => i.status === 'INVITED').length ?? 0) : 0
  const { pathname } = useLocation()
  const desktop = useMediaQuery('(min-width: 901px)', { noSsr: true })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [accountEl, setAccountEl] = useState<HTMLElement | null>(null)
  const [avatarModal, setAvatarModal] = useState(false)
  const [roleEl, setRoleEl] = useState<HTMLElement | null>(null)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [switching, setSwitching] = useState(false)
  const navigate = useNavigate()

  const switchRole = async (next: 'CLIENT' | 'DEVELOPER') => {
    if (next === role) {
      setRoleEl(null)
      return
    }
    setRoleError(null)
    setSwitching(true)
    try {
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')
      await authService.updateRole(next, token)
      await refetchUser()
      setRoleEl(null)
      setMobileOpen(false)
      navigate(WORKSPACE_PATH[next])
    } catch (err) {
      setRoleError(apiErrorMessage(err, 'Could not switch your role. Please try again.'))
    } finally {
      setSwitching(false)
    }
  }

  // Close the modal drawer and the account menu on navigation (adjusted during render).
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    setMobileOpen(false)
    setAccountEl(null)
  }

  const avatarUrl = aimUser?.profile?.avatarUrl ?? null
  const avatarSrc = avatarUrl ?? (clerkUser?.hasImage ? clerkUser.imageUrl : undefined)
  const name = aimUser?.profile?.name ?? clerkUser?.fullName ?? 'Your account'
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const groups = role ? NAV[role] : []
  const home = role ? WORKSPACE_PATH[role] : '/onboarding'
  const isActive = (to: string) => (to === '/client' ? pathname.startsWith('/client') : pathname === to)

  const drawer = (
    <Box component="aside" aria-label="Dashboard" className="as-side">
      <Link to={home} className="as-brand">
        <img src="/aim-icon.png" alt="" />
        <span>AiM</span>
        {role && (role === 'CLIENT' || role === 'DEVELOPER') && (
          <Chip
            label={ROLE_LABEL[role]}
            size="small"
            variant="outlined"
            className="as-role-chip"
            clickable
            deleteIcon={<ChevronsUpDown size={14} />}
            onDelete={(e) => {
              e.preventDefault()
              setRoleEl(e.currentTarget.closest('.as-role-chip') as HTMLElement)
            }}
            onClick={(e) => {
              e.preventDefault()
              setRoleEl(e.currentTarget)
            }}
            aria-haspopup="menu"
            aria-label={`Current role: ${ROLE_LABEL[role]}. Switch role`}
          />
        )}
        {role && role !== 'CLIENT' && role !== 'DEVELOPER' && (
          <Chip label={ROLE_LABEL[role]} size="small" variant="outlined" className="as-role-chip" />
        )}
      </Link>

      <Box component="nav" aria-label="Main" className="as-nav">
        {groups.map((g, gi) => (
          <React.Fragment key={g.title}>
            {gi > 0 && <Divider sx={{ my: 1.5, mx: 2 }} />}
            <List aria-label={g.title} disablePadding sx={{ display: 'grid', gap: 0.5 }}>
              {g.items.map((it) =>
                it.soon ? (
                  <ListItemButton key={it.label} disabled aria-disabled="true" className="as-item as-item--soon">
                    <ListItemIcon>
                      <it.icon size={20} />
                    </ListItemIcon>
                    <ListItemText primary={it.label} />
                  </ListItemButton>
                ) : (
                  <ListItemButton
                    key={it.label}
                    component={NavLink}
                    to={it.to}
                    selected={isActive(it.to)}
                    aria-current={isActive(it.to) ? 'page' : undefined}
                    className="as-item"
                  >
                    <ListItemIcon>
                      {(() => {
                        const Icon = isActive(it.to) ? (FILLED_OF.get(it.icon) ?? it.icon) : it.icon
                        return <Icon size={24} />
                      })()}
                    </ListItemIcon>
                    <ListItemText primary={it.label} slotProps={{ primary: { sx: { fontWeight: 500 } } }} />
                    {badgeCount(it.badge) > 0 && (
                      <Badge badgeContent={badgeCount(it.badge)} color="primary" className="as-badge" aria-label={`${badgeCount(it.badge)} new`} />
                    )}
                  </ListItemButton>
                ),
              )}
            </List>
          </React.Fragment>
        ))}
      </Box>

      <ListItemButton
        aria-label={`Account menu: ${name}${aimUser?.isVerified ? ", verified email" : ""}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(accountEl)}
        onClick={(e) => setAccountEl(e.currentTarget)}
        className="as-account"
      >
        <ListItemAvatar sx={{ minWidth: 52 }}>
          <Avatar src={avatarSrc} className="as-account__avatar">
            {initials}
          </Avatar>
        </ListItemAvatar>
        <ListItemText
          primary={
            <span className="as-account__name">
              <span className="as-account__text">{name}</span>
              {aimUser?.isVerified && (
                <BadgeCheck size={16} className="as-account__verified" />
              )}
            </span>
          }
        />
        <span className="as-account__chev" aria-hidden="true">
          <ChevronsUpDown size={18} />
        </span>
      </ListItemButton>
    </Box>
  )

  return (
    <Box className="as" sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <ScrollToTop />

      {!desktop && (
        <AppBar position="fixed" sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Toolbar>
            <IconButton edge="start" aria-label="Open navigation" onClick={() => setMobileOpen(true)} sx={{ mr: 1 }}>
              <MenuIcon size={24} />
            </IconButton>
            <Link to={home} className="as-brand as-brand--bar">
              <img src="/aim-icon.png" alt="" />
              <span>AiM</span>
            </Link>
          </Toolbar>
        </AppBar>
      )}

      <Drawer
        variant={desktop ? 'permanent' : 'temporary'}
        open={desktop || mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          width: desktop ? DRAWER_WIDTH : undefined,
          flexShrink: 0,
          '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box', borderRadius: desktop ? 0 : '0 16px 16px 0' },
        }}
      >
        {drawer}
      </Drawer>

      <Box component="main" className="as-main" sx={{ flex: 1, minWidth: 0, pt: desktop ? 0 : 8 }}>
        {/* A brief started in the free trial is saved to the account right after sign-in. */}
        {role === 'CLIENT' && <TrialImportNotice />}
        <div key={pathname} className="page-enter">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </div>
      </Box>

      <Menu
        anchorEl={roleEl}
        open={Boolean(roleEl)}
        onClose={() => {
          setRoleEl(null)
          setRoleError(null)
        }}
        slotProps={{ paper: { sx: { minWidth: 220 } } }}
      >
        {(['CLIENT', 'DEVELOPER'] as const).map((r) => (
          <MenuItem key={r} selected={r === role} disabled={switching} onClick={() => void switchRole(r)}>
            {r === role ? `${ROLE_LABEL[r]} (current)` : `Switch to ${ROLE_LABEL[r]}`}
          </MenuItem>
        ))}
        {roleError && (
          <Box role="alert" sx={{ px: 2, py: 1, maxWidth: 260, fontSize: '0.8rem', color: 'error.main' }}>
            {roleError}
          </Box>
        )}
      </Menu>

      <Menu
        anchorEl={accountEl}
        open={Boolean(accountEl)}
        onClose={() => setAccountEl(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { minWidth: 248 } } }}
      >
        {aimUser && (
          <MenuItem component={Link} to="/profile" onClick={() => setAccountEl(null)}>
            <ListItemIcon>
              <UserRound size={20} />
            </ListItemIcon>
            My profile
          </MenuItem>
        )}
        {aimUser && (
          <MenuItem
            onClick={() => {
              setAccountEl(null)
              setAvatarModal(true)
            }}
          >
            <ListItemIcon>
              <Camera size={20} />
            </ListItemIcon>
            Change picture
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setAccountEl(null)
            clerk.openUserProfile()
          }}
        >
          <ListItemIcon>
            <Settings size={20} />
          </ListItemIcon>
          Manage account
        </MenuItem>
        <Divider />
        <MenuItem onClick={() => void signOut('/')} sx={{ color: 'error.main' }}>
          <ListItemIcon sx={{ color: 'error.main' }}>
            <LogOut size={20} />
          </ListItemIcon>
          Sign out
        </MenuItem>
      </Menu>

      {avatarModal && (
        <ProfilePictureModal
          isOpen
          onClose={() => setAvatarModal(false)}
          currentAvatarUrl={avatarUrl}
          userName={name}
          onUpdated={() => void refetchUser()}
        />
      )}
    </Box>
  )
}
