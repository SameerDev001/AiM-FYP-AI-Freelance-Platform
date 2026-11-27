import React, { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Show, useClerk } from '@clerk/react'
import {
  AppBar,
  Avatar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Toolbar,
} from '@mui/material'
import {
  BadgeCheck,
  Bot,
  ChevronDown,
  FileText,
  LayoutGrid,
  LogOut,
  Menu as MenuIcon,
  Settings,
  TrendingUp,
  Users,
  X,
} from '../icons'
import type { IconComponent } from '../icons'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { WORKSPACE_PATH } from '../../lib/roles'
import './Navbar.css'

interface MenuLink {
  to: string
  label: string
  description: string
  icon: IconComponent
}

const MENUS: { id: string; label: string; items: MenuLink[] }[] = [
  {
    id: 'talent',
    label: 'Find talent',
    items: [
      { to: '/try', label: 'Try it free', description: 'Build a brief and see a rough cost, no account needed', icon: Bot },
      { to: '/login', label: 'Post a project', description: 'Describe what you need and get a brief', icon: FileText },
      { to: '/#categories', label: 'Categories', description: 'Kinds of work you can hire for', icon: LayoutGrid },
    ],
  },
  {
    id: 'work',
    label: 'Find work',
    items: [
      { to: '/register?as=developer', label: 'Join as a developer', description: 'Sign up with GitHub or Google', icon: BadgeCheck },
      { to: '/#how', label: 'How matching works', description: 'How briefs reach developers', icon: Users },
      { to: '/#market', label: 'Market numbers', description: "Pakistan's freelance market in figures", icon: TrendingUp },
    ],
  },
]

/**
 * Website header (Material 3 top app bar). Visitors and not-yet-onboarded
 * users see it; signed-in users with an account get the dashboard shell.
 * The current page is marked with a bottom underline.
 */
export const Navbar: React.FC = () => {
  const { role, aimUser, clerkUser, signOut, isSignedIn } = useAiMAuth()
  const clerk = useClerk()
  const { pathname } = useLocation()
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  const [account, setAccount] = useState<HTMLElement | null>(null)
  const [drawer, setDrawer] = useState(false)

  const home = isSignedIn ? (role ? WORKSPACE_PATH[role] : '/onboarding') : '/'
  const name = aimUser?.profile?.name ?? clerkUser?.fullName ?? 'Your account'
  const avatarSrc = aimUser?.profile?.avatarUrl ?? (clerkUser?.hasImage ? clerkUser.imageUrl : undefined)
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const closeAll = () => {
    setMenu(null)
    setAccount(null)
    setDrawer(false)
  }

  return (
    <AppBar position="sticky" className="navbar nv" sx={{ borderBottom: 1, borderColor: 'divider' }}>
      <Toolbar className="nv-bar" sx={{ minHeight: { xs: 64 } }}>
        <Link to={home} className="brand-logo" onClick={closeAll}>
          <div className="brand-icon">
            <img src="/aim-icon.png" alt="AiM" className="brand-icon-img" />
          </div>
          <div className="brand-text">
            <span className="brand-title">AiM</span>
          </div>
        </Link>

        <Box component="nav" aria-label="Main" className="nv-menu">
          {!isSignedIn && (
            <>
              <Button
                component={NavLink}
                to="/"
                end
                color="inherit"
                className={`nv-tab ${pathname === '/' ? 'is-active' : ''}`}
                aria-current={pathname === '/' ? 'page' : undefined}
              >
                Home
              </Button>
              {MENUS.map((g) => {
                const open = menu?.id === g.id
                return (
                  <Button
                    key={g.id}
                    color="inherit"
                    className={`nv-tab ${open ? 'is-open' : ''}`}
                    aria-expanded={open}
                    aria-haspopup="menu"
                    aria-controls={open ? `nv-menu-${g.id}` : undefined}
                    endIcon={<ChevronDown size={18} className="nv-caret" />}
                    onClick={(e) => setMenu(open ? null : { id: g.id, anchor: e.currentTarget })}
                  >
                    {g.label}
                  </Button>
                )
              })}
            </>
          )}
        </Box>

        <Box className="nv-actions">
          <Show when="signed-out">
            <Button component={Link} to="/login" variant="outlined" className="nv-hide-mobile">
              Log in
            </Button>
            <Button component={Link} to="/login" variant="contained" className="nv-hide-mobile">
              Post a project
            </Button>
          </Show>
          <Show when="signed-in">
            {!role && (
              <Button component={Link} to="/onboarding" variant="outlined">
                Finish setup
              </Button>
            )}
            <IconButton aria-label="Account menu" aria-haspopup="menu" onClick={(e) => setAccount(e.currentTarget)} size="small">
              <Avatar src={avatarSrc} sx={{ width: 36, height: 36, fontSize: 14 }}>
                {initials}
              </Avatar>
            </IconButton>
          </Show>
          <IconButton className="nv-burger" aria-label="Open menu" onClick={() => setDrawer(true)}>
            <MenuIcon size={24} />
          </IconButton>
        </Box>
      </Toolbar>

      {/* Dropdown menus with descriptions */}
      {MENUS.map((g) => (
        <Menu
          key={g.id}
          id={`nv-menu-${g.id}`}
          anchorEl={menu?.id === g.id ? menu.anchor : null}
          open={menu?.id === g.id}
          onClose={() => setMenu(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          slotProps={{ paper: { sx: { mt: 1, minWidth: 320 } } }}
        >
          {g.items.map((it) => (
            <MenuItem key={it.label} component={Link} to={it.to} onClick={closeAll} sx={{ py: 1.25, borderRadius: 2, mx: 1 }}>
              <ListItemIcon>
                <it.icon size={22} />
              </ListItemIcon>
              <ListItemText primary={it.label} secondary={it.description} slotProps={{ primary: { sx: { fontWeight: 500 } } }} />
            </MenuItem>
          ))}
        </Menu>
      ))}

      {/* Account menu (signed in, still onboarding) */}
      <Menu
        anchorEl={account}
        open={Boolean(account)}
        onClose={() => setAccount(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => {
            closeAll()
            clerk.openUserProfile()
          }}
        >
          <ListItemIcon>
            <Settings size={20} />
          </ListItemIcon>
          Manage account
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeAll()
            void signOut('/')
          }}
          sx={{ color: 'error.main' }}
        >
          <ListItemIcon sx={{ color: 'error.main' }}>
            <LogOut size={20} />
          </ListItemIcon>
          Sign out
        </MenuItem>
      </Menu>

      {/* Mobile navigation drawer */}
      <Drawer anchor="right" open={drawer} onClose={() => setDrawer(false)} slotProps={{ paper: { sx: { width: 320, p: 1.5 } } }}>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <IconButton aria-label="Close menu" onClick={() => setDrawer(false)}>
            <X size={22} />
          </IconButton>
        </Box>
        <List>
          <ListItemButton component={NavLink} to="/" selected={pathname === '/'} onClick={closeAll}>
            <ListItemText primary="Home" />
          </ListItemButton>
          {MENUS.map((g) => (
            <React.Fragment key={g.id}>
              <Divider sx={{ my: 1 }} />
              <ListSubheader disableSticky sx={{ bgcolor: 'transparent', lineHeight: '40px' }}>
                {g.label}
              </ListSubheader>
              {g.items.map((it) => (
                <ListItemButton key={it.label} component={Link} to={it.to} onClick={closeAll}>
                  <ListItemIcon>
                    <it.icon size={22} />
                  </ListItemIcon>
                  <ListItemText primary={it.label} />
                </ListItemButton>
              ))}
            </React.Fragment>
          ))}
        </List>
        <Show when="signed-out">
          <Box sx={{ display: 'grid', gap: 1, mt: 2 }}>
            <Button component={Link} to="/login" variant="outlined" onClick={closeAll}>
              Log in
            </Button>
            <Button component={Link} to="/login" variant="contained" onClick={closeAll}>
              Post a project
            </Button>
          </Box>
        </Show>
      </Drawer>
    </AppBar>
  )
}
