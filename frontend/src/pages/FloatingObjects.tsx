import React from 'react'

/*
 * Flat illustrations of everyday freelancing objects for the landing hero.
 * Solid colours only, no gradients or glows. They carry no text or figures
 * other than the "Rs" on the coin, so nothing on them can be read as data.
 */

const INK = '#131A2B'
const BLUE = '#17356B'
const TINT = '#E6EBF5'
const LINE = '#E2DCCD'
const GREY = '#CFC9BA'
const GREEN = '#15803D'

export const Laptop: React.FC = () => (
  <svg viewBox="0 0 128 92" fill="none">
    <rect x="18" y="4" width="92" height="64" rx="6" fill={INK} />
    <rect x="23" y="9" width="82" height="54" rx="3" fill="#1F3363" />
    <rect x="30" y="17" width="26" height="4" rx="2" fill={BLUE} />
    <rect x="36" y="26" width="40" height="4" rx="2" fill="#8FA8D9" />
    <rect x="36" y="35" width="22" height="4" rx="2" fill={GREEN} />
    <rect x="30" y="44" width="34" height="4" rx="2" fill="#8FA8D9" />
    <rect x="30" y="53" width="16" height="4" rx="2" fill={BLUE} />
    <path d="M6 70h116l-6 14a4 4 0 0 1-3.7 2.5H15.7A4 4 0 0 1 12 84z" fill={GREY} />
    <rect x="50" y="70" width="28" height="4" rx="2" fill="#B5AE9C" />
  </svg>
)

export const Coin: React.FC = () => (
  <svg viewBox="0 0 100 100" fill="none">
    <circle cx="50" cy="56" r="40" fill="#B98512" />
    <circle cx="50" cy="50" r="40" fill="#E9B949" />
    <circle cx="50" cy="50" r="32" fill="#F2C85E" stroke="#C8962B" strokeWidth="2" />
    <text
      x="50"
      y="61"
      textAnchor="middle"
      fontFamily="Newsreader, system-ui, sans-serif"
      fontSize="30"
      fontWeight="700"
      fill="#8A5F0B"
    >
      Rs
    </text>
  </svg>
)

const Mug: React.FC = () => (
  <svg viewBox="0 0 100 100" fill="none">
    <ellipse cx="42" cy="88" rx="36" ry="7" fill={GREY} />
    <path d="M12 34h60v36a16 16 0 0 1-16 16H28A16 16 0 0 1 12 70z" fill={BLUE} />
    <path d="M72 42h6a10 10 0 0 1 0 28h-6" stroke={BLUE} strokeWidth="8" strokeLinecap="round" />
    <ellipse cx="42" cy="34" rx="30" ry="6" fill="#1F3363" />
    <rect x="22" y="52" width="40" height="5" rx="2.5" fill={TINT} opacity="0.85" />
    <path d="M30 22c-4-5 4-8 0-14M46 22c-4-5 4-8 0-14" stroke={GREY} strokeWidth="3" strokeLinecap="round" />
  </svg>
)

const CodeWindow: React.FC = () => (
  <svg viewBox="0 0 128 92" fill="none">
    <rect x="4" y="4" width="120" height="84" rx="8" fill="#FFFFFF" stroke={LINE} strokeWidth="2" />
    <path d="M4 12a8 8 0 0 1 8-8h104a8 8 0 0 1 8 8v12H4z" fill={TINT} />
    <circle cx="16" cy="14" r="3.5" fill="#E5675B" />
    <circle cx="28" cy="14" r="3.5" fill="#EBB544" />
    <circle cx="40" cy="14" r="3.5" fill="#4CAF6A" />
    <rect x="16" y="34" width="22" height="5" rx="2.5" fill={BLUE} />
    <rect x="42" y="34" width="40" height="5" rx="2.5" fill={GREY} />
    <rect x="26" y="46" width="48" height="5" rx="2.5" fill="#8FA8D9" />
    <rect x="26" y="58" width="30" height="5" rx="2.5" fill={GREEN} />
    <rect x="60" y="58" width="24" height="5" rx="2.5" fill={GREY} />
    <rect x="16" y="70" width="14" height="5" rx="2.5" fill={BLUE} />
  </svg>
)

export const Phone: React.FC = () => (
  <svg viewBox="0 0 84 120" fill="none">
    <rect x="6" y="4" width="72" height="112" rx="14" fill={INK} />
    <rect x="12" y="10" width="60" height="100" rx="9" fill="#FFFFFF" />
    <rect x="32" y="14" width="20" height="4" rx="2" fill={INK} />
    <rect x="18" y="30" width="34" height="16" rx="7" fill={LINE} />
    <rect x="32" y="52" width="34" height="16" rx="7" fill={BLUE} />
    <rect x="18" y="74" width="26" height="16" rx="7" fill={LINE} />
    <rect x="18" y="97" width="48" height="8" rx="4" fill={TINT} />
  </svg>
)

export const Invoice: React.FC = () => (
  <svg viewBox="0 0 96 120" fill="none">
    <path d="M8 4h60l20 20v88a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#FFFFFF" stroke={LINE} strokeWidth="2" />
    <path d="M68 4v16a4 4 0 0 0 4 4h16z" fill={LINE} />
    <rect x="18" y="20" width="30" height="8" rx="2" fill={BLUE} />
    <rect x="18" y="42" width="60" height="4" rx="2" fill={GREY} />
    <rect x="18" y="54" width="60" height="4" rx="2" fill={GREY} />
    <rect x="18" y="66" width="40" height="4" rx="2" fill={GREY} />
    <circle cx="66" cy="94" r="12" fill={GREEN} />
    <path d="M60 94l4 4 8-9" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export const Checklist: React.FC = () => (
  <svg viewBox="0 0 112 96" fill="none">
    <rect x="4" y="4" width="104" height="88" rx="10" fill="#FFFFFF" stroke={LINE} strokeWidth="2" />
    {[0, 1, 2].map((i) => (
      <g key={i} transform={`translate(0 ${i * 24})`}>
        <circle cx="26" cy="26" r="9" fill={i < 2 ? GREEN : '#FFFFFF'} stroke={i < 2 ? GREEN : GREY} strokeWidth="2" />
        {i < 2 && (
          <path d="M21.5 26l3.2 3.2 5.8-6.4" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}
        <rect x="42" y="23" width={i === 1 ? 44 : 52} height="6" rx="3" fill={i < 2 ? GREY : LINE} />
      </g>
    ))}
  </svg>
)

const Calendar: React.FC = () => (
  <svg viewBox="0 0 104 100" fill="none">
    <rect x="4" y="12" width="96" height="84" rx="10" fill="#FFFFFF" stroke={LINE} strokeWidth="2" />
    <path d="M4 22a10 10 0 0 1 10-10h76a10 10 0 0 1 10 10v14H4z" fill={BLUE} />
    <rect x="26" y="4" width="6" height="16" rx="3" fill={INK} />
    <rect x="72" y="4" width="6" height="16" rx="3" fill={INK} />
    {Array.from({ length: 12 }, (_, i) => (
      <rect
        key={i}
        x={14 + (i % 4) * 21}
        y={46 + Math.floor(i / 4) * 16}
        width="14"
        height="10"
        rx="3"
        fill={i === 6 ? BLUE : TINT}
      />
    ))}
  </svg>
)

export interface Floater {
  Obj: React.FC
  side: 'l' | 'r'
  top: number
  edge: number
  size: number
  rot: number
  delay: number
}

// Positions are percentages of the hero box; size is the rendered width in px.
export const FLOATERS: Floater[] = [
  { Obj: Laptop, side: 'l', top: 6, edge: 3, size: 128, rot: -6, delay: 0 },
  { Obj: Coin, side: 'l', top: 34, edge: 9, size: 76, rot: 8, delay: -2 },
  { Obj: Mug, side: 'l', top: 54, edge: 2, size: 84, rot: -4, delay: -4 },
  { Obj: CodeWindow, side: 'l', top: 74, edge: 9, size: 112, rot: 5, delay: -1 },
  { Obj: Phone, side: 'r', top: 5, edge: 4, size: 80, rot: 7, delay: -1 },
  { Obj: Invoice, side: 'r', top: 34, edge: 9, size: 88, rot: -6, delay: -3 },
  { Obj: Checklist, side: 'r', top: 56, edge: 2, size: 108, rot: 5, delay: -5 },
  { Obj: Calendar, side: 'r', top: 76, edge: 9, size: 90, rot: -5, delay: -2 },
]
