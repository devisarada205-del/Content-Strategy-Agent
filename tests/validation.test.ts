import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createContentSchema,
  createMetricSchema,
  createWorkspaceSchema,
  importContentBatchSchema,
  isSafeHttpUrl,
  parsePositiveIntId,
  slugify,
} from '../src/lib/validation.ts';
import { hasRequiredRole } from '../src/db/users.ts';

describe('Validation and security helpers', () => {
  it('blocks dangerous URL schemes and allows http/https', () => {
    assert.equal(isSafeHttpUrl('https://example.com/post'), true);
    assert.equal(isSafeHttpUrl('http://example.com/post'), true);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeHttpUrl('not-a-url'), false);
  });

  it('parses only positive safe integer route IDs', () => {
    assert.equal(parsePositiveIntId('42'), 42);
    assert.equal(parsePositiveIntId('0'), null);
    assert.equal(parsePositiveIntId('-5'), null);
    assert.equal(parsePositiveIntId('12abc'), null);
    assert.equal(parsePositiveIntId('1.5'), null);
  });

  it('slugifies brand workspace names cleanly', () => {
    assert.equal(slugify('Fieldnote Press & Co!'), 'fieldnote-press-co');
    assert.equal(slugify('   '), 'brand-workspace');
  });

  it('validates content creation schema and rejects invalid channel/URL', () => {
    const ok = createContentSchema.safeParse({
      title: 'Teardown of high-converting pages',
      channel: 'blog',
      format: 'Playbook',
      summary: 'Detailed breakdown of six comparison pages and their conversion patterns.',
      externalUrl: 'https://example.com/teardown',
    });
    assert.equal(ok.success, true);

    const badUrl = createContentSchema.safeParse({
      title: 'Bad link post',
      channel: 'linkedin',
      summary: 'Attempted javascript scheme should fail validation.',
      externalUrl: 'javascript:void(0)',
    });
    assert.equal(badUrl.success, false);
  });

  it('rejects negative metrics and enforces openRatePct bounds', () => {
    const negative = createMetricSchema.safeParse({ impressions: -10 });
    assert.equal(negative.success, false);

    const overPct = createMetricSchema.safeParse({ impressions: 100, openRatePct: 120 });
    assert.equal(overPct.success, false);

    const valid = createMetricSchema.safeParse({ impressions: 1200, saves: 45, openRatePct: 51.2 });
    assert.equal(valid.success, true);
  });

  it('caps bulk imports and validates workspace fields', () => {
    const ws = createWorkspaceSchema.safeParse({ name: 'A', industry: 'B2B' });
    assert.equal(ws.success, false);

    const tooMany = importContentBatchSchema.safeParse({
      rows: Array.from({ length: 101 }, (_, i) => ({
        title: `Post ${i}`,
        channel: 'blog',
        summary: 'Valid summary text for test',
      })),
    });
    assert.equal(tooMany.success, false);
  });

  it('enforces workspace RBAC role ranking', () => {
    assert.equal(hasRequiredRole('owner', 'owner'), true);
    assert.equal(hasRequiredRole('owner', 'editor'), true);
    assert.equal(hasRequiredRole('editor', 'viewer'), true);
    assert.equal(hasRequiredRole('editor', 'owner'), false);
    assert.equal(hasRequiredRole('viewer', 'editor'), false);
  });
});
