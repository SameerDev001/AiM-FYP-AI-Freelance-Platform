// Material 3 light scheme (Fidelity: keeps the brand hue and chroma) generated from the AiM brand purple.
import { argbFromHex, hexFromArgb, Hct, SchemeFidelity, MaterialDynamicColors } from '@material/material-color-utilities'

const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'surface', 'onSurface', 'onSurfaceVariant',
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
  'outline', 'outlineVariant', 'inverseSurface', 'inverseOnSurface', 'inversePrimary',
] as const

const s = new SchemeFidelity(Hct.fromInt(argbFromHex(process.env.SEED ?? '#14A800')), false, 0)
export const scheme = Object.fromEntries(
  ROLES.map((r) => [r, hexFromArgb((MaterialDynamicColors as unknown as Record<string, { getArgb: (x: unknown) => number }>)[r].getArgb(s)).toUpperCase()]),
)

// Tertiary from the logo cyan, so the scheme matches the purple -> cyan mark.
import { TonalPalette } from '@material/material-color-utilities'
const cyan = TonalPalette.fromInt(argbFromHex(process.env.TERTIARY ?? '#0B7F8A'))
export const tertiaryFromCyan = {
  tertiary: hexFromArgb(cyan.tone(40)).toUpperCase(),
  onTertiary: hexFromArgb(cyan.tone(100)).toUpperCase(),
  tertiaryContainer: hexFromArgb(cyan.tone(90)).toUpperCase(),
  onTertiaryContainer: hexFromArgb(cyan.tone(10)).toUpperCase(),
}
