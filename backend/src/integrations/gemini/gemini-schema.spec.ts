import { describe, it, expect } from 'vitest';
import { toGeminiSchema } from './gemini.service.js';
import { BRIEF_EXTRACTION_SCHEMA } from '../../modules/scoping/scoping.prompts.js';

describe('toGeminiSchema (OpenAI schema -> Gemini dialect)', () => {
  it('uppercases types and keeps required + ordering', () => {
    const out = toGeminiSchema({
      type: 'object',
      additionalProperties: false,
      required: ['title', 'tags'],
      properties: { title: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
    });
    expect(out.type).toBe('OBJECT');
    expect(out.required).toEqual(['title', 'tags']);
    expect(out.propertyOrdering).toEqual(['title', 'tags']);
    expect((out.properties as any).tags).toEqual({ type: 'ARRAY', items: { type: 'STRING' } });
    expect(out).not.toHaveProperty('additionalProperties');
  });

  it('maps nullable union types to Gemini nullable', () => {
    const out = toGeminiSchema({ type: ['string', 'null'] });
    expect(out).toEqual({ type: 'STRING', nullable: true });
  });

  it('maps number to NUMBER and keeps descriptions', () => {
    expect(toGeminiSchema({ type: 'number', description: '0..1' })).toEqual({ type: 'NUMBER', description: '0..1' });
  });

  it('converts the real brief-extraction schema without leaking OpenAI-only keys', () => {
    const out = JSON.stringify(toGeminiSchema(BRIEF_EXTRACTION_SCHEMA));
    expect(out).not.toContain('additionalProperties');
    expect(out).not.toContain('"strict"');
    expect(out).toContain('OBJECT');
    expect(out).toContain('propertyOrdering');
  });
});
