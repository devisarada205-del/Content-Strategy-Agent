import { z } from 'zod';

export const CHANNELS = ['blog', 'linkedin', 'x', 'newsletter', 'youtube'] as const;
export const WORKSPACE_ROLES = ['owner', 'editor', 'viewer'] as const;
export const CONTENT_STATUSES = ['draft', 'published', 'archived'] as const;
export const MEMORY_KINDS = [
  'world_fact',
  'experience',
  'voice_rule',
  'performance_belief',
  'entity_summary',
] as const;
export const TOPIC_STATUSES = [
  'suggested',
  'accepted',
  'rejected',
  'scheduled',
  'published',
] as const;

export function sanitizePlainText(value: string, maxLen = 4000): string {
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'brand-workspace';
}

export const safeUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((val) => val === '' || isSafeHttpUrl(val), {
    message: 'URL must start with http:// or https://',
  })
  .optional()
  .nullable();

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(80),
  industry: z.string().trim().min(2, 'Industry is required').max(60),
  description: z.string().trim().max(400).optional().default(''),
  seedDemo: z.boolean().optional().default(false),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  industry: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(400).optional(),
});

export const addMemberSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160),
  role: z.enum(WORKSPACE_ROLES),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(WORKSPACE_ROLES),
});

export const brandVoiceSchema = z.object({
  toneTraits: z.array(z.string().trim().min(1).max(40)).min(1, 'Add at least one tone trait').max(12),
  targetAudience: z.string().trim().min(5, 'Describe your target audience').max(600),
  contentPillars: z
    .array(z.string().trim().min(1).max(80))
    .min(1, 'Add at least one content pillar')
    .max(10),
  prohibitedPhrases: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  exemplarCopy: z.string().trim().max(3000).optional().default(''),
});

export const createContentSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(180),
  channel: z.enum(CHANNELS),
  format: z.string().trim().min(2).max(60).default('Article'),
  summary: z.string().trim().min(10, 'Summary must be at least 10 characters').max(1200),
  bodyExcerpt: z.string().trim().max(4000).optional().default(''),
  externalUrl: safeUrlSchema,
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  status: z.enum(CONTENT_STATUSES).default('published'),
  publishedAt: z.string().trim().optional().nullable(),
});

export const updateContentSchema = createContentSchema.partial();

export const createMetricSchema = z.object({
  recordedAt: z.string().trim().optional(),
  impressions: z.coerce.number().int().min(0).max(100_000_000).default(0),
  clicks: z.coerce.number().int().min(0).max(100_000_000).default(0),
  likes: z.coerce.number().int().min(0).max(100_000_000).default(0),
  comments: z.coerce.number().int().min(0).max(100_000_000).default(0),
  shares: z.coerce.number().int().min(0).max(100_000_000).default(0),
  saves: z.coerce.number().int().min(0).max(100_000_000).default(0),
  watchTimeSec: z.coerce.number().int().min(0).max(1_000_000_000).default(0),
  openRatePct: z.coerce.number().min(0).max(100).nullable().optional(),
  conversions: z.coerce.number().int().min(0).max(100_000_000).default(0),
  notes: z.string().trim().max(600).optional().default(''),
});

export const importContentRowSchema = z.object({
  title: z.string().trim().min(3).max(180),
  channel: z.enum(CHANNELS),
  format: z.string().trim().min(2).max(60).default('Article'),
  summary: z.string().trim().min(5).max(1200),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  publishedAt: z.string().trim().optional(),
  externalUrl: safeUrlSchema,
  impressions: z.coerce.number().int().min(0).max(100_000_000).default(0),
  clicks: z.coerce.number().int().min(0).max(100_000_000).default(0),
  likes: z.coerce.number().int().min(0).max(100_000_000).default(0),
  comments: z.coerce.number().int().min(0).max(100_000_000).default(0),
  shares: z.coerce.number().int().min(0).max(100_000_000).default(0),
  saves: z.coerce.number().int().min(0).max(100_000_000).default(0),
  watchTimeSec: z.coerce.number().int().min(0).max(1_000_000_000).default(0),
  openRatePct: z.coerce.number().min(0).max(100).nullable().optional(),
  conversions: z.coerce.number().int().min(0).max(100_000_000).default(0),
});

export const importContentBatchSchema = z.object({
  rows: z.array(importContentRowSchema).min(1, 'Provide at least one row').max(100, 'Max 100 rows per import'),
});

export const retainMemorySchema = z.object({
  title: z.string().trim().min(3, 'Title is required').max(160),
  content: z.string().trim().min(10, 'Provide at least 10 characters of context').max(3000),
  memoryKind: z.enum(MEMORY_KINDS).default('world_fact'),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  eventAt: z.string().trim().optional(),
});

export const recallMemorySchema = z.object({
  query: z.string().trim().min(2, 'Enter a search query').max(400),
  limit: z.coerce.number().int().min(1).max(25).default(8),
  kinds: z.array(z.enum(MEMORY_KINDS)).optional(),
  recencyDays: z.coerce.number().int().min(1).max(3650).optional(),
  includeSuperseded: z.boolean().optional().default(false),
});

export const reflectMemorySchema = z.object({
  focusQuestion: z.string().trim().max(400).optional().default(''),
});

export const generateStrategySchema = z.object({
  goal: z.string().trim().min(6, 'Describe your content goal').max(400),
  channels: z.array(z.enum(CHANNELS)).min(1, 'Select at least one channel').max(5),
  timeframe: z.string().trim().min(2).max(60).default('Next 30 days'),
  audienceFocus: z.string().trim().max(300).optional().default(''),
  label: z.string().trim().max(80).optional(),
  useMemory: z.boolean().optional().default(true),
  compareRunId: z.coerce.number().int().positive().optional().nullable(),
});

export const updateTopicSchema = z.object({
  status: z.enum(TOPIC_STATUSES).optional(),
  userFeedbackNote: z.string().trim().max(600).optional(),
  scheduledFor: z.string().trim().max(32).nullable().optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});

export function parsePositiveIntId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function formatZodError(error: z.ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}
