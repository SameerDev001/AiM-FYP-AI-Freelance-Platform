import { createTheme, alpha } from '@mui/material/styles'

/**
 * Material 3 colour roles for AiM. Solid colours only, no gradients.
 * - primary is the logo's blue, deepened to #17356B (6.7:1 with white).
 * - secondary is the logo's navy #131A2B; dark panels use it too.
 * - containers are light blue-grey tints.
 */
export const m3 = {
  primary: '#17356B',
  onPrimary: '#FFFFFF',
  primaryContainer: '#DCE3F2',
  onPrimaryContainer: '#0B1D40',
  secondary: '#131A2B',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#E9ECF3',
  onSecondaryContainer: '#131A2B',
  tertiary: '#00687A',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#ACEDFF',
  onTertiaryContainer: '#001F26',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',
  surface: '#FAF7F1',
  onSurface: '#131A2B',
  onSurfaceVariant: '#4F586B',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F5F1E8',
  surfaceContainer: '#EFEADF',
  surfaceContainerHigh: '#E8E2D5',
  surfaceContainerHighest: '#E0D9CA',
  outline: '#7C7A72',
  outlineVariant: '#E2DCCD',
  inverseSurface: '#131A2B',
  inverseOnSurface: '#EEF1F8',
  inversePrimary: '#A9BCE6',
} as const

/** Hover and pressed shade of the primary blue. */
export const primaryHover = '#0F2650'
/** Hover shade for tinted (tonal) surfaces. */
const tonalHover = '#D2DAEC'

const font = "'Public Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"
/** Display and headline roles: Newsreader. */
export const displayFont = "'Newsreader', 'Public Sans', system-ui, sans-serif"

/** M3 state layers: hover 8%, focus/pressed 10%. */
const hover = (c: string) => alpha(c, 0.08)

export const theme = createTheme({
  cssVariables: true,
  palette: {
    mode: 'light',
    primary: { main: m3.primary, contrastText: m3.onPrimary, light: m3.primaryContainer, dark: '#0B1D40' },
    secondary: { main: m3.secondary, contrastText: m3.onSecondary, light: m3.secondaryContainer },
    info: { main: m3.tertiary, contrastText: m3.onTertiary, light: m3.tertiaryContainer },
    error: { main: m3.error, contrastText: m3.onError, light: m3.errorContainer },
    success: { main: '#15803D', light: '#DCFCE7', contrastText: '#FFFFFF' },
    warning: { main: '#7A5900', light: '#FFDF99' },
    background: { default: m3.surface, paper: m3.surfaceContainerLowest },
    text: { primary: m3.onSurface, secondary: m3.onSurfaceVariant },
    divider: m3.outlineVariant,
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: font,
    // M3 type scale. Display and headline roles use Newsreader 600; body and labels use Public Sans.
    h1: { fontFamily: displayFont, fontSize: '3.5625rem', lineHeight: '4rem', fontWeight: 600, letterSpacing: "-0.015em" }, // display large 57/64
    h2: { fontFamily: displayFont, fontSize: '2.8125rem', lineHeight: '3.25rem', fontWeight: 600, letterSpacing: "-0.012em" }, // display medium 45/52
    h3: { fontFamily: displayFont, fontSize: '2.25rem', lineHeight: '2.75rem', fontWeight: 600, letterSpacing: '-0.015em' }, // display small 36/44
    h4: { fontFamily: displayFont, fontSize: '2rem', lineHeight: '2.5rem', fontWeight: 600, letterSpacing: '-0.015em' }, // headline large 32/40
    h5: { fontFamily: displayFont, fontSize: '1.75rem', lineHeight: '2.25rem', fontWeight: 600, letterSpacing: '-0.015em' }, // headline medium 28/36
    h6: { fontFamily: displayFont, fontSize: '1.5rem', lineHeight: '2rem', fontWeight: 600, letterSpacing: '-0.015em' }, // headline small 24/32
    subtitle1: { fontFamily: displayFont, fontSize: '1.375rem', lineHeight: '1.75rem', fontWeight: 500 }, // title large 22/28
    subtitle2: { fontSize: '1rem', lineHeight: '1.5rem', fontWeight: 500, letterSpacing: '0.009em' }, // title medium
    body1: { fontSize: '1rem', lineHeight: '1.5rem', letterSpacing: 0 }, // body large
    body2: { fontSize: '0.875rem', lineHeight: '1.25rem', letterSpacing: '0.005em' }, // body medium
    caption: { fontSize: '0.75rem', lineHeight: '1rem', letterSpacing: '0.01em' }, // body small
    button: { fontSize: '0.875rem', lineHeight: '1.25rem', fontWeight: 600, letterSpacing: '0.005em', textTransform: 'none' }, // label large
    overline: { fontSize: '0.6875rem', lineHeight: '1rem', fontWeight: 500, letterSpacing: '0.045em', textTransform: 'none' }, // label small
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: { body: { backgroundColor: m3.surface } },
    },
    MuiButtonBase: { defaultProps: { disableRipple: false } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 8,
          minHeight: 40,
          paddingInline: 24,
          fontWeight: 500,
        },
        sizeLarge: { minHeight: 56, paddingInline: 28, fontSize: '1rem' },
        sizeSmall: { minHeight: 32, paddingInline: 16 },
        outlined: { borderColor: m3.primary, borderWidth: 2, color: m3.primary, '&:hover': { borderWidth: 2, borderColor: m3.primary, backgroundColor: hover(m3.primary) } },
        text: { paddingInline: 12, '&:hover': { backgroundColor: hover(m3.primary) } },
        contained: { '&:hover': { boxShadow: '0 1px 2px rgba(0,0,0,.3), 0 1px 3px 1px rgba(0,0,0,.15)' } },
      },
      variants: [
        // Filled primary buttons: solid blue, darker on hover
        {
          props: { color: 'primary', variant: 'contained' },
          style: {
            backgroundColor: m3.primary,
            '&:hover': { backgroundColor: primaryHover },
            '&.Mui-disabled': { backgroundColor: 'rgba(19, 26, 43, 0.12)' },
          },
        },
        // M3 "tonal" button: secondary container
        {
          props: { color: 'secondary', variant: 'contained' },
          style: { backgroundColor: m3.secondaryContainer, color: m3.onSecondaryContainer, '&:hover': { backgroundColor: tonalHover } },
        },
      ],
    },
    MuiIconButton: {
      styleOverrides: { root: { '&:hover': { backgroundColor: hover(m3.onSurfaceVariant) } } },
    },
    MuiFab: {
      styleOverrides: {
        root: { borderRadius: 8, boxShadow: '0 1px 2px rgba(0,0,0,.2), 0 2px 6px rgba(0,0,0,.12)' },
        primary: { backgroundColor: m3.primary, '&:hover': { backgroundColor: primaryHover } },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { rounded: { borderRadius: 12 } },
    },
    MuiCard: {
      defaultProps: { variant: 'outlined' },
      styleOverrides: {
        root: { borderRadius: 12, borderColor: m3.outlineVariant, backgroundColor: m3.surfaceContainerLowest },
      },
    },
    MuiCardActionArea: {
      styleOverrides: { root: { borderRadius: 12 } },
    },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 8, fontWeight: 500 },
        outlined: { borderColor: m3.outlineVariant },
      },
    },
    MuiTextField: { defaultProps: { variant: 'outlined', fullWidth: true } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 4, // M3 text field corner
          backgroundColor: m3.surfaceContainerLowest,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: m3.outline },
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        // Selected tab = underline indicator along the bottom (M3 primary tabs).
        indicator: { height: 3, borderRadius: '3px 3px 0 0', backgroundColor: m3.primary },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          fontSize: '0.875rem',
          minHeight: 48,
          color: m3.onSurfaceVariant,
          '&.Mui-selected': { color: m3.primary },
          '&:hover': { backgroundColor: hover(m3.onSurface) },
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: { root: { borderRadius: 8 } },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          borderColor: m3.outline,
          color: m3.onSurface,
          paddingInline: 16,
          '&.Mui-selected': {
            backgroundColor: m3.secondaryContainer,
            color: m3.onSecondaryContainer,
            '&:hover': { backgroundColor: tonalHover },
          },
        },
      },
    },
    MuiAppBar: {
      defaultProps: { elevation: 0, color: 'inherit' },
      styleOverrides: { root: { backgroundColor: alpha(m3.surface, 0.86), backdropFilter: 'blur(12px)' } },
    },
    MuiDrawer: {
      styleOverrides: { paper: { backgroundColor: m3.surfaceContainerLow, borderRight: 0 } },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          minHeight: 48,
          paddingInline: 16,
          // Navigation drawer: the active item gets a tinted background
          '&.Mui-selected': {
            backgroundColor: m3.secondaryContainer,
            color: m3.onSecondaryContainer,
            '& .MuiListItemIcon-root': { color: m3.primary },
            '&:hover': { backgroundColor: tonalHover },
          },
        },
      },
    },
    MuiListItemIcon: { styleOverrides: { root: { minWidth: 40, color: m3.onSurfaceVariant } } },
    MuiMenu: {
      styleOverrides: {
        paper: {
          borderRadius: 12,
          backgroundColor: m3.surfaceContainer,
          boxShadow: '0 1px 2px rgba(0,0,0,.3), 0 2px 6px 2px rgba(0,0,0,.15)',
        },
      },
    },
    MuiMenuItem: { styleOverrides: { root: { minHeight: 48, '&:hover': { backgroundColor: hover(m3.onSurface) } } } },
    MuiDialog: {
      styleOverrides: { paper: { borderRadius: 16, backgroundColor: m3.surfaceContainerLowest } },
    },
    MuiAlert: {
      styleOverrides: { root: { borderRadius: 12, alignItems: 'center' } },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { height: 6, borderRadius: 3, backgroundColor: m3.secondaryContainer },
        bar: { borderRadius: 3, backgroundColor: m3.primary },
      },
    },
    MuiAccordion: {
      defaultProps: { disableGutters: true, elevation: 0 },
      styleOverrides: {
        root: {
          backgroundColor: 'transparent',
          borderBottom: `1px solid ${m3.outlineVariant}`,
          '&::before': { display: 'none' },
        },
      },
    },
    MuiAvatar: {
      styleOverrides: { colorDefault: { backgroundColor: m3.primaryContainer, color: m3.onPrimaryContainer, fontWeight: 600 } },
    },
    MuiTooltip: {
      styleOverrides: { tooltip: { backgroundColor: m3.inverseSurface, color: m3.inverseOnSurface, borderRadius: 4 } },
    },
  },
})
