-- UC-03 Regional Cost & Duration Estimation: extend CostEstimate with the ML
-- model output, line-item breakdown and the client acknowledgement.

-- CreateEnum
CREATE TYPE "EstimateSource" AS ENUM ('MODEL', 'FALLBACK');

-- AlterTable
ALTER TABLE "CostEstimate"
  ADD COLUMN "pointBudget" DECIMAL(12,2),
  ADD COLUMN "skillTier" TEXT,
  ADD COLUMN "detectedCapabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "lineItems" JSONB,
  ADD COLUMN "source" "EstimateSource" NOT NULL DEFAULT 'MODEL',
  ADD COLUMN "modelTrainedAt" TEXT,
  ADD COLUMN "acknowledgedAt" TIMESTAMP(3);
