import Joi from 'joi';

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().default(3000),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:5173'),
  API_PREFIX: Joi.string().default('api'),
  DATABASE_URL: Joi.string().uri().optional(),
  // Required outside tests: without it no session token can be verified.
  CLERK_SECRET_KEY:
    process.env['NODE_ENV'] === 'test' ? Joi.string().optional() : Joi.string().required(),
  // UC-02 AI scoping. With no key set, the platform runs in fallback mode (FR-SCP-08).
  // Gemini is preferred when both are set.
  GEMINI_API_KEY: Joi.string().optional(),
  GEMINI_MODEL: Joi.string().default('gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: Joi.string().default('gemini-embedding-001'),
  OPENAI_API_KEY: Joi.string().optional(),
  OPENAI_MODEL: Joi.string().default('gpt-5.4-mini'),
  OPENAI_EMBEDDING_MODEL: Joi.string().default('text-embedding-3-small'),
  AI_TIMEOUT_MS: Joi.number().integer().min(5_000).max(300_000).default(60_000),
  // UC-03 self-hosted pricing model (Python FastAPI service).
  PRICING_SERVICE_URL: Joi.string().uri().default('http://localhost:8001'),
  PRICING_API_KEY: Joi.string().allow('').optional(),
  // Rupees per US dollar for showing model estimates in PKR (SBP interbank ~280, 2026).
  PKR_PER_USD: Joi.number().min(1).max(10_000).default(280),
  PRICING_TIMEOUT_MS: Joi.number().integer().min(1_000).max(120_000).default(15_000),
  // UC-04 matching (FR-MAT-03 fairness policy)
  // Guest trial of the scoping assistant (no sign-in)
  TRIAL_MAX_MESSAGES: Joi.number().integer().min(1).max(10).default(5),
  TRIAL_IP_HOURLY_LIMIT: Joi.number().integer().min(1).max(200).default(20),
  TRIAL_DAILY_LIMIT: Joi.number().integer().min(0).max(100000).default(300),
  MATCHING_SHORTLIST_SIZE: Joi.number().integer().min(1).max(20).default(5),
  MATCHING_MAX_ESTABLISHED_SHARE: Joi.number().min(0).max(1).default(0.6),
  MATCHING_VISIBILITY_THRESHOLD: Joi.number().integer().min(1).default(20),
  // FR-MAT-04 / FR-PRT-05: require a passed portfolio challenge for newcomers (turn on once challenges ship)
  MATCHING_REQUIRE_CHALLENGE: Joi.string().valid('true', 'false').default('false'),
  ALLOW_DEV_AUTH_HEADER: Joi.string().valid('true', 'false').default('false'),
  CLERK_PUBLISHABLE_KEY: Joi.string().optional(),
});
