import { describe, it, expect } from 'vitest';
import {
  applyFairness,
  briefTerms,
  canonicalSkill,
  reasonsFor,
  scoreCandidate,
  scoreSkills,
  type MatchCandidate,
} from './matching.engine.js';

const brief = briefTerms({
  title: 'Clinic booking website',
  description: 'Patients book appointments online and pay by card. Built with React and NestJS.',
  deliverables: ['Patient booking screen', 'Admin dashboard'],
  techRequirements: ['React', 'NestJS', 'PostgreSQL'],
  targetUsers: 'Clinics',
});

const dev = (over: Partial<MatchCandidate> = {}): MatchCandidate => ({
  userId: Math.random().toString(36).slice(2),
  name: 'Dev',
  skills: [],
  semantic: 0.6,
  ratingAvg: 0,
  ratedProjects: 0,
  passedChallenges: 0,
  activeProjects: 0,
  impressions: 0,
  ...over,
});

describe('UC-04 matching engine', () => {
  it('normalises skill spellings', () => {
    expect(canonicalSkill('ReactJS')).toBe('react');
    expect(canonicalSkill(' Postgres ')).toBe('postgresql');
    expect(canonicalSkill('Node')).toBe('node.js');
  });

  it('reads the technologies a brief asks for', () => {
    expect(brief.techTerms).toEqual(expect.arrayContaining(['react', 'nestjs', 'postgresql']));
  });

  it('scores skill coverage against the brief (FR-MAT-01)', () => {
    const full = scoreSkills(['React', 'NestJS', 'Postgres'], brief);
    expect(full.coverage).toBe(1);
    expect(full.matched).toEqual(expect.arrayContaining(['react', 'nestjs', 'postgresql']));
    const partial = scoreSkills(['React', 'Figma'], brief);
    expect(partial.coverage).toBeCloseTo(1 / 3);
    expect(scoreSkills(['Swift'], brief).coverage).toBe(0);
  });

  it('ranks semantic fit and skill coverage above everything else', () => {
    const strong = scoreCandidate(dev({ skills: ['React', 'NestJS', 'PostgreSQL'], semantic: 0.85 }), brief, true);
    const weak = scoreCandidate(dev({ skills: ['Swift'], semantic: 0.35 }), brief, true);
    expect(strong.score).toBeGreaterThan(weak.score);
  });

  it('applies a small workload penalty', () => {
    const free = scoreCandidate(dev({ skills: ['React'] }), brief, true);
    const busy = scoreCandidate(dev({ skills: ['React'], activeProjects: 3 }), brief, true);
    expect(free.score - busy.score).toBeCloseTo(0.15);
  });

  it('caps the share of established developers in the shortlist (FR-MAT-03)', () => {
    const established = Array.from({ length: 6 }, (_, i) =>
      scoreCandidate(dev({ userId: `e${i}`, skills: ['React', 'NestJS', 'PostgreSQL'], semantic: 0.9, impressions: 50 }), brief, true),
    );
    const newer = Array.from({ length: 4 }, (_, i) =>
      scoreCandidate(dev({ userId: `n${i}`, skills: ['React'], semantic: 0.5 }), brief, true),
    );
    const ranked = [...established, ...newer].sort((a, b) => b.score - a.score);
    const { picks, capRelaxed } = applyFairness(ranked, { size: 5, maxEstablishedShare: 0.6, visibilityThreshold: 20 });
    expect(picks).toHaveLength(5);
    expect(picks.filter((p) => p.impressions >= 20)).toHaveLength(3);
    expect(picks.filter((p) => p.isNewcomer)).toHaveLength(2);
    expect(capRelaxed).toBe(false);
    expect(picks.map((p) => p.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('relaxes the cap only when there are not enough newer developers', () => {
    const ranked = Array.from({ length: 5 }, (_, i) =>
      scoreCandidate(dev({ userId: `e${i}`, skills: ['React'], impressions: 99 }), brief, true),
    );
    const { picks, capRelaxed } = applyFairness(ranked, { size: 5, maxEstablishedShare: 0.6, visibilityThreshold: 20 });
    expect(picks).toHaveLength(5);
    expect(capRelaxed).toBe(true);
  });

  it('explains each pick in plain English (FR-MAT-05)', () => {
    const p = { ...scoreCandidate(dev({ skills: ['React', 'NestJS'], semantic: 0.85 }), brief, true), isNewcomer: true };
    const reasons = reasonsFor(p, true);
    expect(reasons[0]).toMatch(/closely matches/);
    expect(reasons.join(' ')).toMatch(/react, nestjs/);
    expect(reasons.join(' ')).toMatch(/newer developers/);
  });
});
