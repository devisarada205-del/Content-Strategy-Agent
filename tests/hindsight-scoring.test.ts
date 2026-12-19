import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEngagementScore,
  jaccardTrigramSimilarity,
  rankMemoriesForQuery,
  tokenize,
  type ScoreableMemory,
} from '../src/lib/hindsight-scoring.ts';

const NOW = new Date('2026-12-19T12:00:00Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
}

const SAMPLE_MEMORIES: ScoreableMemory[] = [
  {
    id: 1,
    title: 'LinkedIn tactical carousels top save benchmarks',
    content: '7-slide breakdown carousels drove 980 saves and 41 demo conversions on LinkedIn.',
    memoryKind: 'experience',
    tags: ['linkedin', 'carousel', 'saves'],
    confidence: 0.94,
    eventAt: daysAgo(5),
    supersededById: null,
    entities: ['LinkedIn', 'Tactical Carousel'],
  },
  {
    id: 2,
    title: 'Earlier assumption: frequent short opinion posts win',
    content: 'Assumed daily motivational posts on LinkedIn and X would maximize reach.',
    memoryKind: 'performance_belief',
    tags: ['linkedin', 'opinion'],
    confidence: 0.55,
    eventAt: daysAgo(70),
    supersededById: 3,
    entities: ['LinkedIn'],
  },
  {
    id: 3,
    title: 'Tactical teardowns outperform vague predictions on LinkedIn',
    content: 'Concrete playbooks and data-backed carousels beat generic predictions by 15x in saves.',
    memoryKind: 'performance_belief',
    tags: ['linkedin', 'teardown', 'carousel'],
    confidence: 0.95,
    eventAt: daysAgo(2),
    supersededById: null,
    entities: ['LinkedIn', 'Tactical Carousel'],
  },
  {
    id: 4,
    title: 'Newsletter holds 52% open rate with founder replies',
    content: 'Biweekly deep-dive memos with candid benchmarks sustain strong reply volume.',
    memoryKind: 'world_fact',
    tags: ['newsletter', 'open rate', 'founders'],
    confidence: 0.9,
    eventAt: daysAgo(12),
    supersededById: null,
    entities: ['Newsletter'],
  },
];

describe('Hindsight hybrid scoring engine', () => {
  it('tokenizes text while stripping punctuation and stop words', () => {
    const tokens = tokenize('What is the best LinkedIn carousel format?');
    assert.ok(tokens.includes('linkedin'));
    assert.ok(tokens.includes('carousel'));
    assert.ok(tokens.includes('format'));
    assert.ok(!tokens.includes('the'));
    assert.ok(!tokens.includes('what'));
  });

  it('computes higher trigram similarity for related text', () => {
    const close = jaccardTrigramSimilarity('linkedin carousel saves', 'linkedin tactical carousel saves');
    const far = jaccardTrigramSimilarity('linkedin carousel saves', 'youtube audio microphone setup');
    assert.ok(close > far);
  });

  it('excludes superseded beliefs by default and ranks relevant active beliefs highest', () => {
    const results = rankMemoriesForQuery(SAMPLE_MEMORIES, 'linkedin carousel saves', {
      now: NOW,
      limit: 5,
    });
    assert.ok(!results.some((r) => r.memory.id === 2), 'superseded belief should be excluded');
    assert.equal(results[0]?.memory.id, 3, 'active performance belief should rank first');
    assert.ok(results[0]!.matchedEntities.includes('LinkedIn'));
  });

  it('includes superseded beliefs when explicitly requested', () => {
    const results = rankMemoriesForQuery(SAMPLE_MEMORIES, 'opinion posts', {
      now: NOW,
      includeSuperseded: true,
    });
    assert.ok(results.some((r) => r.memory.id === 2));
  });

  it('respects recencyDays filtering window', () => {
    const results = rankMemoriesForQuery(SAMPLE_MEMORIES, 'newsletter open rate', {
      now: NOW,
      recencyDays: 7,
    });
    assert.ok(!results.some((r) => r.memory.id === 4));
  });

  it('computes weighted engagement rate safely with zero impressions', () => {
    const zero = computeEngagementScore({
      impressions: 0,
      clicks: 10,
      likes: 5,
      comments: 1,
      shares: 0,
      saves: 2,
      conversions: 0,
    });
    assert.equal(zero.engagementRatePct, 0);

    const active = computeEngagementScore({
      impressions: 1000,
      clicks: 50,
      likes: 40,
      comments: 10,
      shares: 5,
      saves: 20,
      conversions: 2,
    });
    assert.ok(active.weightedValue > 200);
    assert.ok(active.engagementRatePct > 20);
  });
});
