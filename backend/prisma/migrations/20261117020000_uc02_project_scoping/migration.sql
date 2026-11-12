-- UC-02 Interactive AI Project Scoping

-- CreateEnum
CREATE TYPE "ScopingMode" AS ENUM ('AI', 'MANUAL');

-- CreateEnum
CREATE TYPE "ScopingRole" AS ENUM ('USER', 'ASSISTANT');

-- AlterTable
ALTER TABLE "ProjectBrief" ADD COLUMN "deliverables" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "timeline" TEXT,
ADD COLUMN "techRequirements" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "targetUsers" TEXT,
ADD COLUMN "milestones" JSONB,
ADD COLUMN "fieldCoverage" JSONB,
ADD COLUMN "missingInfo" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "scopingMode" "ScopingMode" NOT NULL DEFAULT 'AI',
ADD COLUMN "lockedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ScopingMessage" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "role" "ScopingRole" NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScopingMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScopingMessage_projectId_createdAt_idx" ON "ScopingMessage"("projectId", "createdAt");

-- AddForeignKey
ALTER TABLE "ScopingMessage" ADD CONSTRAINT "ScopingMessage_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ProjectBrief"("id") ON DELETE CASCADE ON UPDATE CASCADE;
