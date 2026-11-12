import { createHash } from 'node:crypto';

/**
 * UC-02 brief model and completeness scoring.
 *
 * The score is computed here, deterministically, from per-field coverage
 * (0..1). In AI mode the coverage comes from the model's assessment; in the
 * manual fallback it comes from the heuristics below. Either way an empty
 * field always scores 0, so the AI cannot claim completeness for missing data.
 */

/** FR-SCP-02 required fields, with their weight in the 0–100 score. */
export const FIELD_WEIGHTS = {
  title: 10,
  description: 20,
  deliverables: 25,
  timeline: 20,
  techRequirements: 25,
} as const;

export type BriefField = keyof typeof FIELD_WEIGHTS;
export const BRIEF_FIELDS = Object.keys(FIELD_WEIGHTS) as BriefField[];
export type FieldCoverage = Record<BriefField, number>;

export const FIELD_LABELS: Record<BriefField, string> = {
  title: 'Project title',
  description: 'Project description',
  deliverables: 'Expected deliverables',
  timeline: 'Estimated timeline',
  techRequirements: 'Technical requirements or preferences',
};

/** UC-E02: the brief can be locked once the score reaches this (FR-SCP-04). */
export const LOCK_THRESHOLD = 80;

/** Placeholder title given to brand-new drafts. Never counts towards the score. */
export const PLACEHOLDER_TITLE = 'Untitled project';

/** Coverage below this is reported as a gap to fill (FR-SCP-05). */
const GAP_THRESHOLD = 0.7;

export interface Milestone {
  title: string;
  acceptanceCriteria: string[];
}

export interface BriefFields {
  title: string;
  description: string;
  deliverables: string[];
  timeline: string | null;
  techRequirements: string[];
  targetUsers: string | null;
}

const clamp01 = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const words = (s: string | null | undefined) => (s ?? '').trim().split(/\s+/).filter(Boolean).length;

/** True when a field holds no usable content. */
export function isEmptyField(brief: BriefFields, field: BriefField): boolean {
  switch (field) {
    case 'title':
      return !brief.title.trim() || brief.title.trim() === PLACEHOLDER_TITLE;
    case 'description':
      return !brief.description.trim();
    case 'timeline':
      return !brief.timeline?.trim();
    case 'deliverables':
    case 'techRequirements':
      return brief[field].filter((s) => s.trim()).length === 0;
  }
}

/** A timeline that names a number, a period or an occasion ("8 weeks", "before Eid"), not just "soon". */
const CONCRETE_TIMELINE =
  /\d|\b(week|month|day|year|quarter|semester|session|eid|ramadan|ramzan|january|february|march|april|may|june|july|august|september|october|november|december)s?\b/i;

/** Rule-based coverage, used in the manual fallback form (FR-SCP-08). */
export function heuristicCoverage(brief: BriefFields): FieldCoverage {
  const deliverables = brief.deliverables.filter((d) => d.trim()).length;
  const tech = brief.techRequirements.filter((t) => t.trim()).length;
  const descWords = words(brief.description);
  return {
    title: isEmptyField(brief, 'title') ? 0 : words(brief.title) >= 2 ? 1 : 0.6,
    description: descWords >= 30 ? 1 : descWords >= 15 ? 0.7 : descWords > 0 ? 0.35 : 0,
    deliverables: deliverables >= 3 ? 1 : deliverables === 2 ? 0.75 : deliverables === 1 ? 0.45 : 0,
    timeline: isEmptyField(brief, 'timeline') ? 0 : CONCRETE_TIMELINE.test(brief.timeline ?? '') ? 1 : 0.6,
    techRequirements: tech >= 2 ? 1 : tech === 1 ? 0.7 : 0,
  };
}

/**
 * Clamp coverage to 0..1, force empty fields to 0, and cap every field at what its content
 * deserves by the rule-based check. The model's own rating can lower a score but never raise it
 * past that cap, so a thin field cannot be graded as complete.
 */
export function normalizeCoverage(brief: BriefFields, coverage: Partial<FieldCoverage>): FieldCoverage {
  const ceiling = heuristicCoverage(brief);
  const out = {} as FieldCoverage;
  for (const field of BRIEF_FIELDS) {
    out[field] = isEmptyField(brief, field) ? 0 : Math.min(clamp01(coverage[field]), ceiling[field]);
  }
  return out;
}

/** Weighted completeness score, 0–100 with one decimal. */
export function completenessScore(coverage: FieldCoverage): number {
  const total = BRIEF_FIELDS.reduce((sum, f) => sum + FIELD_WEIGHTS[f] * clamp01(coverage[f]), 0);
  return Math.round(total * 10) / 10;
}

/** Plain-language gaps for fields that are missing or too vague. */
export function coverageGaps(coverage: FieldCoverage): string[] {
  return BRIEF_FIELDS.filter((f) => clamp01(coverage[f]) < GAP_THRESHOLD).map((f) =>
    clamp01(coverage[f]) === 0 ? `${FIELD_LABELS[f]} (missing)` : `${FIELD_LABELS[f]} (needs more detail)`,
  );
}

/** Trim, de-duplicate and cap a list field. */
export function cleanList(items: unknown, max = 25, maxLen = 300): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const item = raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
    const key = item.toLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
    if (out.length >= max) break;
  }
  return out;
}

export function cleanMilestones(items: unknown): Milestone[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((m): m is { title: unknown; acceptanceCriteria: unknown } => typeof m === 'object' && m !== null)
    .map((m) => ({
      title: typeof m.title === 'string' ? m.title.trim().slice(0, 200) : '',
      acceptanceCriteria: cleanList(m.acceptanceCriteria, 8),
    }))
    .filter((m) => m.title)
    .slice(0, 12);
}

/**
 * SHA-256 over a canonical (key-ordered) form of the locked brief. Stored as
 * briefHash so any later change to the recorded spec is detectable (FR-SCP-07).
 */
export function briefHash(brief: BriefFields, milestones: Milestone[]): string {
  const canonical = JSON.stringify({
    title: brief.title.trim(),
    description: brief.description.trim(),
    deliverables: brief.deliverables,
    timeline: brief.timeline?.trim() ?? null,
    techRequirements: brief.techRequirements,
    targetUsers: brief.targetUsers?.trim() ?? null,
    milestones: milestones.map((m) => ({ title: m.title, acceptanceCriteria: m.acceptanceCriteria })),
  });
  return createHash('sha256').update(canonical).digest('hex');
}

/** Text used for the 1536-d embedding that UC-04 matching searches against. */
export function embeddingText(brief: BriefFields, milestones: Milestone[]): string {
  return [
    `Title: ${brief.title}`,
    `Description: ${brief.description}`,
    `Deliverables: ${brief.deliverables.join('; ')}`,
    `Technical requirements: ${brief.techRequirements.join('; ')}`,
    brief.targetUsers ? `Target users: ${brief.targetUsers}` : '',
    brief.timeline ? `Timeline: ${brief.timeline}` : '',
    milestones.length ? `Milestones: ${milestones.map((m) => m.title).join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
