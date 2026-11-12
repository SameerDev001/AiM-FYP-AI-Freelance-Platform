import { describe, it, expect } from 'vitest';
import {
  LOCK_THRESHOLD,
  PLACEHOLDER_TITLE,
  briefHash,
  completenessScore,
  coverageGaps,
  heuristicCoverage,
  normalizeCoverage,
  type BriefFields,
} from './brief-scoring.js';

const full: BriefFields = {
  title: 'Clinic appointment booking app',
  description: Array(45).fill('word').join(' '),
  deliverables: ['Patient booking screen', 'Doctor calendar', 'SMS reminders'],
  timeline: '6 weeks',
  techRequirements: ['React web app', 'PostgreSQL'],
  targetUsers: 'Small clinics in Faisalabad',
};

describe('UC-02 brief scoring', () => {
  it('scores a complete brief at 100 and an empty one at 0', () => {
    expect(completenessScore(heuristicCoverage(full))).toBe(100);
    const empty = {
      ...full,
      title: PLACEHOLDER_TITLE,
      description: '',
      deliverables: [],
      timeline: null,
      techRequirements: [],
    };
    expect(completenessScore(heuristicCoverage(empty))).toBe(0);
  });

  it('forces empty fields to zero even if the AI claims full coverage', () => {
    const brief = { ...full, deliverables: [], timeline: '' };
    const cov = normalizeCoverage(brief, {
      title: 1,
      description: 1,
      deliverables: 1,
      timeline: 1,
      techRequirements: 1,
    });
    expect(cov.deliverables).toBe(0);
    expect(cov.timeline).toBe(0);
    expect(completenessScore(cov)).toBe(55);
    expect(completenessScore(cov)).toBeLessThan(LOCK_THRESHOLD);
  });

  it('clamps out-of-range AI values', () => {
    const cov = normalizeCoverage(full, {
      title: 7,
      description: -2,
      deliverables: Number.NaN,
      timeline: 0.5,
      techRequirements: 1,
    });
    expect(cov).toEqual({ title: 1, description: 0, deliverables: 0, timeline: 0.5, techRequirements: 1 });
  });

  it('does not let the AI grade a thin brief as complete', () => {
    const thin: BriefFields = {
      title: 'Shop website',
      description: 'A website for my shop.',
      deliverables: ['Home page'],
      timeline: 'soon',
      techRequirements: ['Web'],
      targetUsers: null,
    };
    // The model claims everything is perfect; the content does not support it.
    const cov = normalizeCoverage(thin, { title: 1, description: 1, deliverables: 1, timeline: 1, techRequirements: 1 });
    expect(cov.description).toBeLessThan(0.5);
    expect(cov.deliverables).toBeLessThan(0.5);
    expect(cov.timeline).toBeLessThan(1);
    expect(cov.techRequirements).toBeLessThan(1);
    expect(completenessScore(cov)).toBeLessThan(LOCK_THRESHOLD);
  });

  it('only ever lowers the AI rating, never raises it', () => {
    const cov = normalizeCoverage(full, { title: 0.5, description: 0.5, deliverables: 0.5, timeline: 0.5, techRequirements: 0.5 });
    expect(cov).toEqual({ title: 0.5, description: 0.5, deliverables: 0.5, timeline: 0.5, techRequirements: 0.5 });
  });

  it('accepts a named occasion or period as a concrete timeline', () => {
    for (const timeline of ['before Eid', 'by April', 'within 3 months', 'next session', '8 weeks']) {
      expect(heuristicCoverage({ ...full, timeline }).timeline, timeline).toBe(1);
    }
    for (const timeline of ['soon', 'ASAP', 'flexible']) {
      expect(heuristicCoverage({ ...full, timeline }).timeline, timeline).toBeLessThan(1);
    }
  });

  it('lists vague or missing fields as gaps', () => {
    const gaps = coverageGaps({ title: 1, description: 0.5, deliverables: 0, timeline: 1, techRequirements: 1 });
    expect(gaps).toEqual(['Project description (needs more detail)', 'Expected deliverables (missing)']);
  });

  it('produces a stable hash that changes when the spec changes', () => {
    const a = briefHash(full, []);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(briefHash({ ...full }, [])).toBe(a);
    expect(briefHash({ ...full, timeline: '8 weeks' }, [])).not.toBe(a);
  });
});
