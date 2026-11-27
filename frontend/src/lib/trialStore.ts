/**
 * The guest trial lives in this browser only (the server stores nothing). Keeping
 * it here lets a visitor refresh the page, and lets the brief become a real
 * project when they sign up.
 */

import type { TrialBrief, TrialEstimate } from '../services/trial.service'

export interface TrialTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface TrialSnapshot {
  version: 1
  savedAt: number
  /** The whole conversation, starting with the assistant's opening message. */
  turns: TrialTurn[]
  /** The last brief and estimate shown, so a refresh does not start from a blank card. */
  brief?: TrialBrief | null
  estimate?: TrialEstimate | null
}

const KEY = 'aim_trial_v1'
/** A trial older than this is dropped. */
export const TRIAL_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function readTrial(now = Date.now()): TrialSnapshot | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<TrialSnapshot>
    if (parsed.version !== 1 || !Array.isArray(parsed.turns) || typeof parsed.savedAt !== 'number') return null
    if (now - parsed.savedAt > TRIAL_TTL_MS) {
      localStorage.removeItem(KEY)
      return null
    }
    const turns = parsed.turns.filter(
      (t): t is TrialTurn =>
        Boolean(t) && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.length > 0,
    )
    return { version: 1, savedAt: parsed.savedAt, turns, brief: parsed.brief ?? null, estimate: parsed.estimate ?? null }
  } catch {
    return null
  }
}

export function writeTrial(
  turns: TrialTurn[],
  extra: { brief?: TrialBrief | null; estimate?: TrialEstimate | null } = {},
  now = Date.now(),
) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, savedAt: now, turns, ...extra } satisfies TrialSnapshot))
  } catch {
    /* storage unavailable (private mode): the trial still works, it just is not kept */
  }
}

export function clearTrial() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

/** True if the visitor said something in a saved trial, so there is something worth carrying over. */
export function hasTrialToImport(): boolean {
  return readTrial()?.turns.some((t) => t.role === 'user') ?? false
}
