import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const workspaceRoleEnum = pgEnum('workspace_role', ['owner', 'editor', 'viewer']);
export const channelEnum = pgEnum('content_channel', [
  'blog',
  'linkedin',
  'x',
  'newsletter',
  'youtube',
]);
export const contentStatusEnum = pgEnum('content_status', ['draft', 'published', 'archived']);
export const memorySourceEnum = pgEnum('memory_source', [
  'content',
  'metric',
  'voice',
  'feedback',
  'manual',
  'reflection',
  'seed',
]);
export const memoryKindEnum = pgEnum('memory_kind', [
  'world_fact',
  'experience',
  'voice_rule',
  'performance_belief',
  'entity_summary',
]);
export const topicStatusEnum = pgEnum('topic_status', [
  'suggested',
  'accepted',
  'rejected',
  'scheduled',
  'published',
]);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaces = pgTable(
  'workspaces',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    industry: text('industry').notNull().default('General'),
    description: text('description').notNull().default(''),
    hindsightBankId: text('hindsight_bank_id').notNull().unique(),
    createdBy: integer('created_by')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('workspaces_created_by_idx').on(table.createdBy)],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: workspaceRoleEnum('role').notNull().default('editor'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('workspace_members_ws_user_uidx').on(table.workspaceId, table.userId),
    index('workspace_members_user_idx').on(table.userId),
  ],
);

export const brandVoices = pgTable(
  'brand_voices',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    version: integer('version').notNull(),
    toneTraits: jsonb('tone_traits').$type<string[]>().notNull().default([]),
    targetAudience: text('target_audience').notNull().default(''),
    contentPillars: jsonb('content_pillars').$type<string[]>().notNull().default([]),
    prohibitedPhrases: jsonb('prohibited_phrases').$type<string[]>().notNull().default([]),
    exemplarCopy: text('exemplar_copy').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: integer('created_by')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('brand_voices_ws_active_idx').on(table.workspaceId, table.isActive),
    uniqueIndex('brand_voices_ws_version_uidx').on(table.workspaceId, table.version),
  ],
);

export const contentItems = pgTable(
  'content_items',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    channel: channelEnum('channel').notNull(),
    format: text('format').notNull().default('Article'),
    summary: text('summary').notNull(),
    bodyExcerpt: text('body_excerpt').notNull().default(''),
    externalUrl: text('external_url'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    status: contentStatusEnum('status').notNull().default('published'),
    publishedAt: timestamp('published_at'),
    createdBy: integer('created_by')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('content_items_ws_channel_pub_idx').on(
      table.workspaceId,
      table.channel,
      table.publishedAt,
    ),
    index('content_items_ws_status_idx').on(table.workspaceId, table.status),
  ],
);

export const engagementMetrics = pgTable(
  'engagement_metrics',
  {
    id: serial('id').primaryKey(),
    contentItemId: integer('content_item_id')
      .references(() => contentItems.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
    impressions: integer('impressions').notNull().default(0),
    clicks: integer('clicks').notNull().default(0),
    likes: integer('likes').notNull().default(0),
    comments: integer('comments').notNull().default(0),
    shares: integer('shares').notNull().default(0),
    saves: integer('saves').notNull().default(0),
    watchTimeSec: integer('watch_time_sec').notNull().default(0),
    openRatePct: real('open_rate_pct'),
    conversions: integer('conversions').notNull().default(0),
    notes: text('notes').notNull().default(''),
  },
  (table) => [
    index('engagement_metrics_item_rec_idx').on(table.contentItemId, table.recordedAt),
    index('engagement_metrics_ws_rec_idx').on(table.workspaceId, table.recordedAt),
  ],
);

export const memoryEntries = pgTable(
  'memory_entries',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    sourceType: memorySourceEnum('source_type').notNull(),
    sourceId: integer('source_id'),
    memoryKind: memoryKindEnum('memory_kind').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    confidence: real('confidence').notNull().default(0.8),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    supersededById: integer('superseded_by_id'),
    externalMemoryId: text('external_memory_id'),
    eventAt: timestamp('event_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('memory_entries_ws_kind_created_idx').on(
      table.workspaceId,
      table.memoryKind,
      table.createdAt,
    ),
    index('memory_entries_ws_superseded_idx').on(table.workspaceId, table.supersededById),
  ],
);

export const memoryEntities = pgTable(
  'memory_entities',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    entityType: text('entity_type').notNull().default('topic'),
    summary: text('summary').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('memory_entities_ws_name_uidx').on(table.workspaceId, table.name)],
);

export const memoryEntityLinks = pgTable(
  'memory_entity_links',
  {
    id: serial('id').primaryKey(),
    memoryId: integer('memory_id')
      .references(() => memoryEntries.id, { onDelete: 'cascade' })
      .notNull(),
    entityId: integer('entity_id')
      .references(() => memoryEntities.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('memory_entity_links_pair_uidx').on(table.memoryId, table.entityId)],
);

export const memoryEdges = pgTable(
  'memory_edges',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    fromMemoryId: integer('from_memory_id')
      .references(() => memoryEntries.id, { onDelete: 'cascade' })
      .notNull(),
    toMemoryId: integer('to_memory_id')
      .references(() => memoryEntries.id, { onDelete: 'cascade' })
      .notNull(),
    relationType: text('relation_type').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('memory_edges_ws_from_idx').on(table.workspaceId, table.fromMemoryId),
    index('memory_edges_ws_to_idx').on(table.workspaceId, table.toMemoryId),
  ],
);

export interface RecallSnapshotItem {
  memoryId: number;
  title: string;
  memoryKind: string;
  score: number;
  signals: {
    semantic: number;
    keyword: number;
    entity: number;
    recency: number;
  };
  matchedEntities: string[];
}

export const strategyRuns = pgTable(
  'strategy_runs',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    versionNum: integer('version_num').notNull(),
    label: text('label').notNull(),
    goal: text('goal').notNull(),
    channels: jsonb('channels').$type<string[]>().notNull().default([]),
    timeframe: text('timeframe').notNull().default('Next 30 days'),
    audienceFocus: text('audience_focus').notNull().default(''),
    usedMemory: boolean('used_memory').notNull().default(true),
    memoryEngine: text('memory_engine').notNull().default('builtin'),
    recalledMemoryIds: jsonb('recalled_memory_ids').$type<number[]>().notNull().default([]),
    recallSnapshot: jsonb('recall_snapshot').$type<RecallSnapshotItem[]>().notNull().default([]),
    executiveSummary: text('executive_summary').notNull(),
    voiceAlignmentNotes: text('voice_alignment_notes').notNull().default(''),
    compareRunId: integer('compare_run_id'),
    createdBy: integer('created_by')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('strategy_runs_ws_version_idx').on(table.workspaceId, table.versionNum)],
);

export const strategyTopics = pgTable(
  'strategy_topics',
  {
    id: serial('id').primaryKey(),
    strategyRunId: integer('strategy_run_id')
      .references(() => strategyRuns.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    channel: channelEnum('channel').notNull(),
    format: text('format').notNull(),
    hookAngle: text('hook_angle').notNull(),
    rationale: text('rationale').notNull(),
    citedMemoryIds: jsonb('cited_memory_ids').$type<number[]>().notNull().default([]),
    status: topicStatusEnum('status').notNull().default('suggested'),
    userFeedbackNote: text('user_feedback_note').notNull().default(''),
    scheduledFor: text('scheduled_for'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('strategy_topics_run_idx').on(table.strategyRunId),
    index('strategy_topics_ws_status_idx').on(table.workspaceId, table.status),
  ],
);

export type WorkspaceRole = (typeof workspaceRoleEnum.enumValues)[number];
export type ContentChannel = (typeof channelEnum.enumValues)[number];
export type ContentStatus = (typeof contentStatusEnum.enumValues)[number];
export type MemorySource = (typeof memorySourceEnum.enumValues)[number];
export type MemoryKind = (typeof memoryKindEnum.enumValues)[number];
export type TopicStatus = (typeof topicStatusEnum.enumValues)[number];
