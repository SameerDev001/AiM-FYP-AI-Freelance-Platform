import {
  cleanList,
  cleanMilestones,
  completenessScore,
  normalizeCoverage,
  type BriefFields,
  type FieldCoverage,
  type Milestone,
} from './brief-scoring.js';
import type { BriefExtraction } from './scoping.prompts.js';

/** Extractions below this confidence don't overwrite the brief. */
export const MIN_EXTRACTION_CONFIDENCE = 0.35;

export interface NormalisedExtraction {
  brief: BriefFields;
  milestones: Milestone[];
  coverage: FieldCoverage;
  score: number;
  missingInfo: string[];
}

/**
 * Turns the model's raw extraction into a clean brief with its coverage and
 * completeness score. Shared by the signed-in scoping flow and the guest trial,
 * so both are scored by exactly the same rules. Returns null when the model was
 * unsure (off-topic or unclear message): the caller keeps the previous brief.
 */
export function normaliseExtraction(current: BriefFields, x: BriefExtraction | null | undefined): NormalisedExtraction | null {
  if (typeof x?.confidence !== 'number' || x.confidence < MIN_EXTRACTION_CONFIDENCE) return null;

  const title = typeof x.title === 'string' && x.title.trim() ? x.title.trim().slice(0, 120) : current.title;
  const brief: BriefFields = {
    title,
    description: typeof x.description === 'string' ? x.description.trim().slice(0, 4000) : current.description,
    deliverables: cleanList(x.deliverables),
    timeline: typeof x.timeline === 'string' && x.timeline.trim() ? x.timeline.trim().slice(0, 200) : null,
    techRequirements: cleanList(x.techRequirements),
    targetUsers: typeof x.targetUsers === 'string' && x.targetUsers.trim() ? x.targetUsers.trim().slice(0, 500) : null,
  };
  const coverage = normalizeCoverage(brief, x.coverage ?? {});
  return {
    brief,
    milestones: cleanMilestones(x.milestones),
    coverage,
    score: completenessScore(coverage),
    missingInfo: cleanList(x.missingInfo, 4, 200),
  };
}
