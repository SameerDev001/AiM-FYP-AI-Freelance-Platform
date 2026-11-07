import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiUnavailableError,
  type AiProvider,
  type ChatTurn,
  type GenerateJsonOptions,
  type StreamTextOptions,
} from '../ai/ai-provider.interface.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const EMBED_DIMS = 1536;

/**
 * Google Gemini provider (free tier). Uses the REST API directly to avoid an
 * extra SDK. Retries the transient 503/429 "high demand" errors the free tier
 * returns; anything else becomes AiUnavailableError so scoping falls back.
 */
@Injectable()
export class GeminiService implements AiProvider {
  private readonly logger = new Logger(GeminiService.name);
  private readonly apiKey: string;
  private readonly model: string;
  private readonly embeddingModel: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('GEMINI_API_KEY')?.trim() ?? '';
    this.model = config.get<string>('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
    this.embeddingModel = config.get<string>('GEMINI_EMBEDDING_MODEL') ?? 'gemini-embedding-001';
    this.timeoutMs = config.get<number>('AI_TIMEOUT_MS') ?? 60_000;
  }

  get isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  get label(): string {
    return `gemini:${this.model}`;
  }

  private requireKey(): void {
    if (!this.isConfigured) throw new AiUnavailableError('AI is not configured', 'not-configured');
  }

  /** POST with retry on transient 503/429. Returns the parsed JSON body. */
  private async post(path: string, body: unknown, signal?: AbortSignal): Promise<any> {
    const url = `${BASE}/${path}?key=${this.apiKey}`;
    let lastStatus = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      const timer = AbortSignal.timeout(this.timeoutMs);
      const merged = signal ? AbortSignal.any([signal, timer]) : timer;
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: merged,
        });
      } catch (err: any) {
        if (signal?.aborted) throw err;
        this.logger.warn(`Gemini request error: ${err?.message}`);
        throw new AiUnavailableError('The AI service did not respond', 'request-failed');
      }
      if (res.status === 503 || res.status === 429) {
        lastStatus = res.status;
        const wait = await retryWaitMs(res, attempt);
        if (wait === null) break; // e.g. the daily quota is used up: waiting will not help
        await sleep(wait, signal);
        continue;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        this.logger.warn(`Gemini ${res.status}: ${text.slice(0, 200)}`);
        throw new AiUnavailableError('The AI service returned an error', 'request-failed');
      }
      return res.json();
    }
    this.logger.warn(`Gemini still busy after retries (HTTP ${lastStatus})`);
    throw new AiUnavailableError('The AI service is busy. Please try again.', 'request-failed');
  }

  private contents(input: ChatTurn[] | string) {
    const turns = typeof input === 'string' ? [{ role: 'user' as const, content: input }] : input;
    return turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] }));
  }

  async generateJson<T>(opts: GenerateJsonOptions): Promise<T> {
    this.requireKey();
    const data = await this.post(
      `models/${this.model}:generateContent`,
      {
        systemInstruction: { parts: [{ text: opts.instructions }] },
        contents: this.contents(opts.input),
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: toGeminiSchema(opts.schema),
          // Low temperature: the brief must faithfully record what the client said.
          temperature: 0.1,
        },
      },
      opts.signal,
    );
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string') throw new AiUnavailableError('The AI returned no answer', 'invalid-output');
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new AiUnavailableError('The AI returned an unreadable answer', 'invalid-output');
    }
  }

  async *streamText(opts: StreamTextOptions): AsyncGenerator<string> {
    this.requireKey();
    const url = `${BASE}/models/${this.model}:streamGenerateContent?alt=sse&key=${this.apiKey}`;
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: opts.instructions }] },
      contents: this.contents(opts.input),
      generationConfig: { temperature: 0.5 },
    });

    // Retry only the initial connection on 503/429; once streaming we don't restart.
    let res: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const timer = AbortSignal.timeout(this.timeoutMs);
      const merged = opts.signal ? AbortSignal.any([opts.signal, timer]) : timer;
      try {
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: merged });
      } catch {
        if (opts.signal?.aborted) return;
        throw new AiUnavailableError('The AI service did not respond', 'request-failed');
      }
      if (res.status === 503 || res.status === 429) {
        const wait = await retryWaitMs(res, attempt);
        res = null;
        if (wait === null) break;
        await sleep(wait, opts.signal);
        if (opts.signal?.aborted) return;
        continue;
      }
      break;
    }
    if (!res || !res.ok || !res.body) {
      throw new AiUnavailableError('The AI service is busy. Please try again.', 'request-failed');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const chunk = JSON.parse(payload);
            const text = chunk?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) yield text;
          } catch {
            /* ignore keep-alive / partial lines */
          }
        }
      }
    } catch {
      if (opts.signal?.aborted) return;
      throw new AiUnavailableError('The AI stream was interrupted', 'request-failed');
    }
  }

  async embed(text: string): Promise<number[]> {
    this.requireKey();
    const data = await this.post(`models/${this.embeddingModel}:embedContent`, {
      content: { parts: [{ text }] },
      outputDimensionality: EMBED_DIMS,
    });
    const values: number[] | undefined = data?.embedding?.values;
    if (!Array.isArray(values)) throw new AiUnavailableError('Could not compute embedding', 'request-failed');
    // Reduced-dimension Gemini embeddings are not pre-normalized; normalize for cosine matching.
    return normalize(values);
  }
}

/** Longest the user is made to wait for a rate limit to clear before falling back. */
export const MAX_RETRY_WAIT_MS = 20_000;

/**
 * How long to wait before retrying a 429/503. Gemini's free tier allows 15
 * requests a minute and says how long to wait (RetryInfo.retryDelay, e.g.
 * "19.6s"); honouring it turns a busy minute into a short wait instead of the
 * fallback form. Returns null when waiting is pointless: a delay beyond
 * MAX_RETRY_WAIT_MS, as when the daily quota is used up.
 */
export async function retryWaitMs(res: Response, attempt: number): Promise<number | null> {
  const fallback = 1500 * (attempt + 1);
  let body: any;
  try {
    body = await res.json();
  } catch {
    return fallback;
  }
  const details: any[] = Array.isArray(body?.error?.details) ? body.error.details : [];
  const hint = details.find((d) => typeof d?.retryDelay === 'string')?.retryDelay as string | undefined;
  const seconds = hint ? Number.parseFloat(hint) : Number.NaN;
  if (!Number.isFinite(seconds)) return fallback;
  const ms = Math.ceil(seconds * 1000) + 250;
  return ms > MAX_RETRY_WAIT_MS ? null : ms;
}

/** setTimeout as a promise that ends early if the request is cancelled. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

/** Scale a vector to unit length (safe no-op if it is all zeros). */
function normalize(v: number[]): number[] {
  const mag = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return mag > 0 ? v.map((x) => x / mag) : v;
}

/**
 * Translate the OpenAI-style JSON schema used by the prompts into Gemini's
 * schema dialect (uppercase types, `nullable`, `propertyOrdering`; no
 * `additionalProperties`/`strict`).
 */
export function toGeminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const convert = (node: any): any => {
    if (!node || typeof node !== 'object') return node;
    const out: any = {};
    let type = node.type;
    if (Array.isArray(type)) {
      out.nullable = type.includes('null');
      type = type.find((t: string) => t !== 'null');
    }
    switch (type) {
      case 'object': {
        out.type = 'OBJECT';
        if (node.properties) {
          out.properties = {};
          for (const [k, v] of Object.entries(node.properties)) out.properties[k] = convert(v);
          out.propertyOrdering = Array.isArray(node.required) ? node.required : Object.keys(node.properties);
        }
        if (Array.isArray(node.required)) out.required = node.required;
        break;
      }
      case 'array':
        out.type = 'ARRAY';
        if (node.items) out.items = convert(node.items);
        break;
      case 'number':
      case 'integer':
        out.type = 'NUMBER';
        break;
      case 'boolean':
        out.type = 'BOOLEAN';
        break;
      default:
        out.type = 'STRING';
    }
    if (typeof node.description === 'string') out.description = node.description;
    return out;
  };
  return convert(schema);
}
