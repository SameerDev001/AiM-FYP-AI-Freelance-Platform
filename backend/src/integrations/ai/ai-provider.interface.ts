/**
 * Provider-neutral AI contract used by UC-02 scoping (and later AI use cases).
 * Concrete providers (Gemini, OpenAI) implement this; the active one is chosen
 * at startup from whichever API key is configured (NFR-MAIN-02/04).
 */

/** DI token for the active AI provider. */
export const AI_PROVIDER = Symbol('AI_PROVIDER');

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Raised when the AI cannot be used, so callers switch to fallback mode (FR-SCP-08). */
export class AiUnavailableError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-configured' | 'request-failed' | 'invalid-output',
  ) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

export interface GenerateJsonOptions {
  instructions: string;
  input: ChatTurn[] | string;
  schemaName: string;
  /** OpenAI-style JSON schema; providers translate as needed. */
  schema: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface StreamTextOptions {
  instructions: string;
  input: ChatTurn[];
  signal?: AbortSignal;
}

export interface AiProvider {
  /** Human-readable provider + model, e.g. "gemini:gemini-3.5-flash-lite". */
  readonly label: string;
  /** False when no API key is set, so scoping stays in manual-form mode. */
  readonly isConfigured: boolean;
  generateJson<T>(opts: GenerateJsonOptions): Promise<T>;
  streamText(opts: StreamTextOptions): AsyncGenerator<string>;
  /** 1536-dimension embedding for UC-04 matching. */
  embed(text: string): Promise<number[]>;
}
