import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Raised when the self-hosted pricing model can't be reached (triggers FR-CST-06 fallback). */
export class PricingUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingUnavailableError';
  }
}

export interface ModelLineItem {
  label: string;
  cost: number;
  days: number;
  share: number;
}

export interface ModelEstimate {
  region: string;
  currency: string;
  pakistanCalibrated: boolean;
  skillTier: string;
  platform: string;
  /** Detected project category, e.g. "hotel" or "school". */
  category?: string;
  /** Which trained model produced the estimate, e.g. "Random forest". */
  model?: string;
  /** Amounts are in `currency` (PKR for the current model; USD for estimates from the retired v1 model). */
  minBudget: number;
  maxBudget: number;
  pointBudget: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  regionalMultiplier: number;
  detectedCapabilities: string[];
  lineItems: ModelLineItem[];
  modelTrainedAt: string | null;
}

export interface BriefForEstimate {
  title: string;
  description: string;
  deliverables: string[];
  techRequirements: string[];
  milestones: { title: string }[];
  targetUsers: string | null;
}

/**
 * Client for AiM's own trained pricing model (the Python FastAPI service).
 * NFR-MAIN-04: third-party/out-of-process services behind a dedicated module.
 */
@Injectable()
export class PricingModelClient {
  private readonly logger = new Logger(PricingModelClient.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.baseUrl = (config.get<string>('PRICING_SERVICE_URL') ?? 'http://localhost:8001').replace(/\/+$/, '');
    this.apiKey = config.get<string>('PRICING_API_KEY')?.trim() ?? '';
    this.timeoutMs = config.get<number>('PRICING_TIMEOUT_MS') ?? 15_000;
  }

  async predict(brief: BriefForEstimate): Promise<ModelEstimate> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/predict`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { 'x-api-key': this.apiKey } : {}),
        },
        body: JSON.stringify(brief),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err: any) {
      this.logger.warn(`Pricing model unreachable: ${err?.message}`);
      throw new PricingUnavailableError('The pricing model service is not reachable');
    }
    if (!res.ok) {
      this.logger.warn(`Pricing model returned HTTP ${res.status}`);
      throw new PricingUnavailableError(`Pricing model returned HTTP ${res.status}`);
    }
    return (await res.json()) as ModelEstimate;
  }

  async isHealthy(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(3_000) });
      if (!res.ok) return false;
      const body = (await res.json()) as { modelLoaded?: boolean };
      return body.modelLoaded === true;
    } catch {
      return false;
    }
  }
}
