import { API_BASE_URL, apiClient } from './api'
import { parseSseBlock, type ProjectBrief } from './scoping.service'
import type { TrialTurn } from '../lib/trialStore'

/** The brief a guest sees: the signed-in brief shape, minus anything that is stored. */
export type TrialBrief = Omit<
  ProjectBrief,
  'id' | 'scopingMode' | 'status' | 'isFrozen' | 'briefHash' | 'lockedAt' | 'createdAt' | 'updatedAt'
>

export interface TrialEstimate {
  currency: string
  minBudget: number
  maxBudget: number
  pointBudget: number
  estimatedDaysMin: number
  estimatedDaysMax: number
}

export type TrialEvent =
  | { event: 'brief'; data: TrialBrief }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: { id: string; role: 'ASSISTANT'; content: string; createdAt: string; aiGenerated: true } }
  | { event: 'estimate'; data: TrialEstimate }
  | { event: 'fallback'; data: { reason: string; message: string } }
  | { event: 'error'; data: { message: string } }

export const trialService = {
  async status() {
    const res = await apiClient.get<{ aiAvailable: boolean; maxMessages: number }>('/trial/status')
    return res.data
  },

  /** Send the conversation so far and receive the brief, reply and estimate as they stream in. */
  async send(turns: TrialTurn[], onEvent: (e: TrialEvent) => void, signal?: AbortSignal): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/trial/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ messages: turns }),
      signal,
    })
    if (!res.ok || !res.body) {
      throw new Error(
        res.status === 429 ? 'Too many messages. Please wait a minute and try again.' : 'Your message could not be sent. Please try again.',
      )
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let split: number
      while ((split = buffer.indexOf('\n\n')) !== -1) {
        const raw = buffer.slice(0, split)
        buffer = buffer.slice(split + 2)
        const parsed = parseSseBlock(raw)
        if (parsed) onEvent(parsed as unknown as TrialEvent)
      }
    }
  },
}
