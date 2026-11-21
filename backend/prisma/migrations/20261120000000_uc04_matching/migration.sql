-- UC-04 Developer Vector Matching and Fair Discovery

-- Negotiation hand-off states (SSD-03 sendNegotiationInvite)
ALTER TYPE "NegotiationStatus" ADD VALUE IF NOT EXISTS 'INVITED';
ALTER TYPE "NegotiationStatus" ADD VALUE IF NOT EXISTS 'DECLINED';

-- Developer profile vector, availability and historical visibility (FR-MAT-01..03)
ALTER TABLE "Profile"
  ADD COLUMN "embedding" vector(1536),
  ADD COLUMN "embeddingStale" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "available" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "shortlistImpressions" INTEGER NOT NULL DEFAULT 0;

-- NFR-SCAL-01: approximate-nearest-neighbour index for cosine search
CREATE INDEX IF NOT EXISTS "Profile_embedding_hnsw_idx"
  ON "Profile" USING hnsw ("embedding" vector_cosine_ops);

-- Shortlist detail (FR-MAT-05 rationale, FR-MAT-08 fallback label)
ALTER TABLE "MatchResult"
  ADD COLUMN "rank" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "semanticScore" DOUBLE PRECISION,
  ADD COLUMN "skillCoverage" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "matchedSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "isNewcomer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "source" TEXT NOT NULL DEFAULT 'VECTOR';

-- One negotiation per client project and developer
CREATE UNIQUE INDEX IF NOT EXISTS "NegotiationSession_projectId_developerId_key"
  ON "NegotiationSession"("projectId", "developerId");
