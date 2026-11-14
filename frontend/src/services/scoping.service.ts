import { apiClient, API_BASE_URL } from './api'

export type BriefField = 'title' | 'description' | 'deliverables' | 'timeline' | 'techRequirements'

export interface Milestone {
  title: string
  acceptanceCriteria: string[]
}

export interface ProjectBrief {
  id: string
  title: string
  description: string
  deliverables: string[]
  timeline: string | null
  techRequirements: string[]
  targetUsers: string | null
  milestones: Milestone[]
  completenessScore: number
  fieldCoverage: Record<BriefField, number> | null
  missingInfo: string[]
  scopingMode: 'AI' | 'MANUAL'
  status: 'DRAFT' | 'SCOPED' | 'MATCHING' | 'LOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
  isFrozen: boolean
  briefHash: string | null
  lockedAt: string | null
  createdAt: string
  updatedAt: string
  lockThreshold: number
  canLock: boolean
}

export interface ScopingMessage {
  id: string
  role: 'USER' | 'ASSISTANT'
  content: string
  createdAt: string
  aiGenerated: boolean
}

export interface BriefUpdate {
  title?: string
  description?: string
  deliverables?: string[]
  timeline?: string | null
  techRequirements?: string[]
  targetUsers?: string | null
  source?: 'EDIT' | 'FALLBACK_FORM'
}

export type StreamEvent =
  | { event: 'message'; data: ScopingMessage }
  | { event: 'brief'; data: ProjectBrief }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: ScopingMessage }
  | { event: 'fallback'; data: { reason: string; message: string } }
  | { event: 'error'; data: { message: string } }

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

export const scopingService = {
  async list(token: string) {
    const res = await apiClient.get<{ projects: ProjectBrief[]; aiAvailable: boolean }>('/scoping/projects', auth(token))
    return res.data
  },

  async create(token: string) {
    const res = await apiClient.post<ProjectBrief>('/scoping/projects', {}, auth(token))
    return res.data
  },

  async get(id: string, token: string) {
    const res = await apiClient.get<{ project: ProjectBrief; messages: ScopingMessage[]; aiAvailable: boolean }>(
      `/scoping/projects/${id}`,
      auth(token),
    )
    return res.data
  },

  async updateBrief(id: string, update: BriefUpdate, token: string) {
    const res = await apiClient.put<ProjectBrief>(`/scoping/projects/${id}/brief`, update, auth(token))
    return res.data
  },

  /** Continue a free-trial conversation as a real project (the brief is rebuilt on the server). */
  async importConversation(turns: { role: 'user' | 'assistant'; content: string }[], token: string) {
    const res = await apiClient.post<ProjectBrief>('/scoping/projects/import', { messages: turns }, auth(token))
    return res.data
  },

  async lock(id: string, token: string) {
    const res = await apiClient.post<{ project: ProjectBrief; embedded: boolean }>(
      `/scoping/projects/${id}/lock`,
      {},
      auth(token),
    )
    return res.data
  },

  async remove(id: string, token: string) {
    await apiClient.delete(`/scoping/projects/${id}`, auth(token))
  },

  /**
   * Send a message and receive server-sent events as they stream in
   * (NFR-PERF-02). Uses fetch because axios cannot stream in the browser.
   */
  async sendMessage(
    id: string,
    content: string,
    token: string,
    onEvent: (e: StreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/scoping/projects/${id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      body: JSON.stringify({ content }),
      signal,
    })
    if (!res.ok || !res.body) {
      let message = res.status === 429 ? 'Too many messages. Please wait a minute and try again.' : 'Message could not be sent.'
      try {
        const body = await res.json()
        if (res.status !== 429 && body?.message) message = Array.isArray(body.message) ? body.message.join(' ') : body.message
      } catch {
        /* non-JSON error body */
      }
      throw new Error(message)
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
        if (parsed) onEvent(parsed)
      }
    }
  },
}

/** Parse one "event: x\ndata: {...}" block. Exported for tests. */
export function parseSseBlock(raw: string): StreamEvent | null {
  let event = 'message'
  const data: string[] = []
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
  }
  if (!data.length) return null
  try {
    return { event, data: JSON.parse(data.join('\n')) } as StreamEvent
  } catch {
    return null
  }
}
