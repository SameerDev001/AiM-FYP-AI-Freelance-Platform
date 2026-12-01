import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
// Named import: the default import breaks when a build tool (Vercel's included)
// resolves openai's CommonJS type files.
import { OpenAI } from 'openai';
import {
  AiUnavailableError,
  type AiProvider,
  type ChatTurn,
} from '../ai/ai-provider.interface.js';

// Re-exported so existing imports from this module keep working.
export { AiUnavailableError };
export type { ChatTurn };

/**
 * OpenAI provider behind the shared AiProvider contract (NFR-MAIN-04:
 * third-party APIs in a dedicated module). Model names come from config so
 * they can change without code edits (NFR-MAIN-02).
 */
@Injectable()
export class OpenAiService implements AiProvider {
  private readonly logger = new Logger(OpenAiService.name);
  private readonly client: OpenAI | null;
  readonly model: string;
  private readonly embeddingModel: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('OPENAI_API_KEY')?.trim();
    this.model = config.get<string>('OPENAI_MODEL') ?? 'gpt-5.4-mini';
    this.embeddingModel = config.get<string>('OPENAI_EMBEDDING_MODEL') ?? 'text-embedding-3-small';
    this.client = apiKey
      ? new OpenAI({ apiKey, timeout: config.get<number>('AI_TIMEOUT_MS') ?? 60_000, maxRetries: 2 })
      : null;
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  get label(): string {
    return `openai:${this.model}`;
  }

  private requireClient(): OpenAI {
    if (!this.client) throw new AiUnavailableError('AI is not configured', 'not-configured');
    return this.client;
  }

  /** Structured output constrained to a JSON schema. */
  async generateJson<T>(opts: {
    instructions: string;
    input: ChatTurn[] | string;
    schemaName: string;
    schema: Record<string, unknown>;
    signal?: AbortSignal;
  }): Promise<T> {
    const client = this.requireClient();
    let text: string;
    try {
      const response = await client.responses.create(
        {
          model: this.model,
          instructions: opts.instructions,
          input: opts.input,
          store: false,
          text: {
            format: { type: 'json_schema', name: opts.schemaName, schema: opts.schema, strict: true },
          },
        },
        { signal: opts.signal },
      );
      text = response.output_text;
    } catch (err: any) {
      if (opts.signal?.aborted) throw err;
      this.logger.warn(`OpenAI structured request failed: ${err?.status ?? ''} ${err?.message}`);
      throw new AiUnavailableError('The AI service did not respond', 'request-failed');
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new AiUnavailableError('The AI returned an unreadable answer', 'invalid-output');
    }
  }

  /** Stream plain-text output, yielding each text delta (NFR-PERF-02). */
  async *streamText(opts: {
    instructions: string;
    input: ChatTurn[];
    signal?: AbortSignal;
  }): AsyncGenerator<string> {
    const client = this.requireClient();
    let stream: AsyncIterable<{ type: string; delta?: string }>;
    try {
      stream = (await client.responses.create(
        { model: this.model, instructions: opts.instructions, input: opts.input, store: false, stream: true },
        { signal: opts.signal },
      )) as unknown as AsyncIterable<{ type: string; delta?: string }>;
    } catch (err: any) {
      if (opts.signal?.aborted) return;
      this.logger.warn(`OpenAI stream failed to start: ${err?.status ?? ''} ${err?.message}`);
      throw new AiUnavailableError('The AI service did not respond', 'request-failed');
    }
    try {
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta' && event.delta) yield event.delta;
        if (event.type === 'error' || event.type === 'response.failed') {
          throw new AiUnavailableError('The AI stream failed', 'request-failed');
        }
      }
    } catch (err: any) {
      if (opts.signal?.aborted) return;
      if (err instanceof AiUnavailableError) throw err;
      this.logger.warn(`OpenAI stream interrupted: ${err?.message}`);
      throw new AiUnavailableError('The AI stream was interrupted', 'request-failed');
    }
  }

  /** 1536-dimension embedding (text-embedding-3-small) for UC-04 matching. */
  async embed(text: string): Promise<number[]> {
    const client = this.requireClient();
    try {
      const res = await client.embeddings.create({ model: this.embeddingModel, input: text });
      return res.data[0].embedding;
    } catch (err: any) {
      this.logger.warn(`OpenAI embedding failed: ${err?.status ?? ''} ${err?.message}`);
      throw new AiUnavailableError('Could not compute embedding', 'request-failed');
    }
  }
}
