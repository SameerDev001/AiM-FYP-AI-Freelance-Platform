/**
 * UC-04 ranking logic, kept free of I/O so it can be unit-tested.
 *
 * Score = semantic fit (pgvector cosine) + skill coverage + quality - workload,
 * then a fairness policy (FR-MAT-03) caps how much of the shortlist can go to
 * developers who have already had a lot of shortlist exposure.
 */

export interface MatchCandidate {
  userId: string;
  name: string;
  skills: string[];
  /** cosine similarity brief vs profile, or null when unavailable */
  semantic: number | null;
  ratingAvg: number;
  /** completed projects with a rating */
  ratedProjects: number;
  passedChallenges: number;
  activeProjects: number;
  /** FR-MAT-03: times already shown in client shortlists */
  impressions: number;
}

export interface BriefTerms {
  /** lower-cased brief text: title, description, deliverables, tech, users */
  text: string;
  /** technology terms the brief mentions (from the known vocabulary or tech list) */
  techTerms: string[];
}

export interface ScoredCandidate extends MatchCandidate {
  matchedSkills: string[];
  skillCoverage: number;
  score: number;
}

export interface ShortlistPick extends ScoredCandidate {
  rank: number;
  isNewcomer: boolean;
  fairnessScore: number;
  reasons: string[];
}

export interface FairnessOptions {
  size: number;
  /** FR-MAT-03: max share of the shortlist for developers at or above the threshold */
  maxEstablishedShare: number;
  /** impressions at or above which a developer counts as already established */
  visibilityThreshold: number;
}

/** Common stack terms recognised in free-text briefs. */
const TECH_VOCAB = [
  'react', 'next.js', 'vue', 'angular', 'svelte', 'javascript', 'typescript', 'node.js', 'nestjs', 'express',
  'python', 'django', 'flask', 'fastapi', 'php', 'laravel', 'wordpress', 'java', 'spring', 'kotlin', 'swift',
  'flutter', 'react native', 'android', 'ios', 'c#', '.net', 'go', 'rust', 'ruby', 'rails', 'postgresql', 'mysql',
  'mongodb', 'redis', 'firebase', 'supabase', 'graphql', 'rest', 'docker', 'kubernetes', 'aws', 'azure', 'gcp',
  'tailwind', 'figma', 'ui/ux', 'stripe', 'jazzcash', 'easypaisa', 'shopify', 'machine learning', 'ai', 'llm',
  'openai', 'tensorflow', 'pytorch', 'data analysis', 'power bi', 'excel', 'seo', 'websocket', 'maps', 'sms',
];

/** Spelling variants mapped to one canonical skill. */
const ALIASES: Record<string, string> = {
  reactjs: 'react',
  'react.js': 'react',
  nextjs: 'next.js',
  next: 'next.js',
  node: 'node.js',
  nodejs: 'node.js',
  nest: 'nestjs',
  'nest.js': 'nestjs',
  postgres: 'postgresql',
  psql: 'postgresql',
  js: 'javascript',
  ts: 'typescript',
  mongo: 'mongodb',
  vuejs: 'vue',
  'vue.js': 'vue',
  dotnet: '.net',
  'asp.net': '.net',
  golang: 'go',
  'tailwind css': 'tailwind',
  tailwindcss: 'tailwind',
  'react-native': 'react native',
  ml: 'machine learning',
  'ui ux': 'ui/ux',
  ux: 'ui/ux',
  ui: 'ui/ux',
  k8s: 'kubernetes',
};

export function canonicalSkill(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return ALIASES[s] ?? s;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when `term` appears in `text` as a whole word or phrase. */
export function mentions(text: string, term: string): boolean {
  const variants = [term, ...Object.entries(ALIASES).filter(([, v]) => v === term).map(([k]) => k)];
  return variants.some((v) => new RegExp(`(^|[^a-z0-9])${escape(v)}($|[^a-z0-9])`, 'i').test(text));
}

export function briefTerms(brief: {
  title: string;
  description: string;
  deliverables: string[];
  techRequirements: string[];
  targetUsers?: string | null;
}): BriefTerms {
  const text = [brief.title, brief.description, ...brief.deliverables, ...brief.techRequirements, brief.targetUsers ?? '']
    .join(' \n ')
    .toLowerCase();
  const techTerms = TECH_VOCAB.filter((t) => mentions(text, t));
  return { text, techTerms };
}

/** FR-MAT-01 skill coverage: brief technologies the developer lists, plus other listed skills the brief mentions. */
export function scoreSkills(skills: string[], terms: BriefTerms): { matched: string[]; coverage: number } {
  const canon = [...new Set(skills.map(canonicalSkill))];
  const matched = canon.filter((s) => mentions(terms.text, s));
  if (terms.techTerms.length > 0) {
    const covered = terms.techTerms.filter((t) => canon.includes(t)).length;
    return { matched, coverage: covered / terms.techTerms.length };
  }
  // Brief names no recognisable technology: reward any overlap, saturating at three skills.
  return { matched, coverage: Math.min(1, matched.length / 3) };
}

/** Cosine similarity of text embeddings sits roughly in 0.3–1.0; stretch that range to 0–1 (no early ceiling, so strong matches stay distinguishable). */
export function normaliseSemantic(sim: number | null): number {
  if (sim == null || Number.isNaN(sim)) return 0;
  return Math.max(0, Math.min(1, (sim - 0.3) / 0.7));
}

export const WEIGHTS = { semantic: 0.5, skills: 0.35, quality: 0.15, perActiveProject: 0.05 } as const;

export function qualitySignal(c: Pick<MatchCandidate, 'ratingAvg' | 'ratedProjects' | 'passedChallenges'>): number {
  if (c.ratedProjects > 0 && c.ratingAvg > 0) return Math.min(1, c.ratingAvg / 5);
  if (c.passedChallenges > 0) return 0.7;
  return 0.5; // neutral: no history is not a negative signal
}

/** Composite score with semantic fit (or skills only when no vectors are available). */
export function scoreCandidate(c: MatchCandidate, terms: BriefTerms, useSemantic: boolean): ScoredCandidate {
  const { matched, coverage } = scoreSkills(c.skills, terms);
  const workload = Math.min(c.activeProjects, 3) * WEIGHTS.perActiveProject;
  const quality = qualitySignal(c);
  const score = useSemantic
    ? WEIGHTS.semantic * normaliseSemantic(c.semantic) + WEIGHTS.skills * coverage + WEIGHTS.quality * quality - workload
    : 0.75 * coverage + 0.25 * quality - workload;
  return { ...c, matchedSkills: matched, skillCoverage: coverage, score: round(score) };
}

/**
 * FR-MAT-03 fairness policy. Walks the ranked list and lets developers at or
 * above the visibility threshold take at most `maxEstablishedShare` of the
 * places; the rest go to the best-ranked developers below the threshold. The
 * cap is only relaxed when there are not enough newer developers to fill it.
 */
export function applyFairness(
  ranked: ScoredCandidate[],
  opts: FairnessOptions,
): { picks: Omit<ShortlistPick, 'reasons'>[]; capRelaxed: boolean } {
  const maxEstablished = Math.floor(opts.size * opts.maxEstablishedShare);
  const isEstablished = (c: ScoredCandidate) => c.impressions >= opts.visibilityThreshold;
  const chosen: { c: ScoredCandidate; newcomerSlot: boolean }[] = [];
  let established = 0;

  for (const c of ranked) {
    if (chosen.length >= opts.size) break;
    if (isEstablished(c)) {
      if (established < maxEstablished) {
        chosen.push({ c, newcomerSlot: false });
        established++;
      }
    } else {
      chosen.push({ c, newcomerSlot: true });
    }
  }

  let capRelaxed = false;
  if (chosen.length < opts.size) {
    for (const c of ranked) {
      if (chosen.length >= opts.size) break;
      if (!chosen.some((x) => x.c.userId === c.userId)) {
        chosen.push({ c, newcomerSlot: false });
        capRelaxed = true;
      }
    }
  }

  // Keep the order by score; the fairness-adjusted score records the reserved slot.
  const ordered = chosen.sort((a, b) => byScore(a.c, b.c));
  const picks = ordered.map(({ c, newcomerSlot }, i) => ({
    ...c,
    rank: i + 1,
    isNewcomer: newcomerSlot && !isEstablished(c) && c.impressions < opts.visibilityThreshold && c.ratedProjects === 0,
    fairnessScore: round(c.score + (newcomerSlot ? 0.05 : 0)),
  }));
  return { picks, capRelaxed };
}

/** FR-MAT-05: short, plain-English reasons shown with each shortlist entry. */
export function reasonsFor(p: ScoredCandidate & { isNewcomer: boolean }, useSemantic: boolean): string[] {
  const out: string[] = [];
  if (useSemantic && p.semantic != null) {
    const s = normaliseSemantic(p.semantic);
    if (s >= 0.6) out.push('Profile closely matches what your brief describes');
    else if (s >= 0.35) out.push('Profile is related to the work in your brief');
  }
  if (p.matchedSkills.length) {
    const list = p.matchedSkills.slice(0, 4).join(', ');
    out.push(`Lists ${list}, which your brief needs`);
  }
  if (p.ratedProjects > 0 && p.ratingAvg > 0) out.push(`Rated ${p.ratingAvg.toFixed(1)} across ${p.ratedProjects} project${p.ratedProjects > 1 ? 's' : ''}`);
  else if (p.passedChallenges > 0) out.push(`Passed ${p.passedChallenges} portfolio challenge${p.passedChallenges > 1 ? 's' : ''}`);
  if (p.activeProjects === 0) out.push('No active projects right now');
  if (p.isNewcomer) out.push('Newer to AiM, shown in a place kept for newer developers');
  return out;
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

/** Sort by score, then raw similarity, then name, so equal scores always rank the same way. */
export function byScore(a: ScoredCandidate, b: ScoredCandidate): number {
  return b.score - a.score || (b.semantic ?? 0) - (a.semantic ?? 0) || a.name.localeCompare(b.name);
}
