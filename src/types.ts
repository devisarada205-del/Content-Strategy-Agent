export type WorkspaceRole = 'owner' | 'editor' | 'viewer';
export type ContentChannel = 'blog' | 'linkedin' | 'x' | 'newsletter' | 'youtube';
export type ContentStatus = 'draft' | 'published' | 'archived';
export type MemoryKind =
  | 'world_fact'
  | 'experience'
  | 'voice_rule'
  | 'performance_belief'
  | 'entity_summary';
export type MemorySource =
  | 'content'
  | 'metric'
  | 'voice'
  | 'feedback'
  | 'manual'
  | 'reflection'
  | 'seed';
export type TopicStatus = 'suggested' | 'accepted' | 'rejected' | 'scheduled' | 'published';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface WorkspaceSummary {
  id: number;
  name: string;
  slug: string;
  industry: string;
  description: string;
  hindsightBankId: string;
  role: WorkspaceRole;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMember {
  id: number;
  role: WorkspaceRole;
  createdAt: string;
  userId: number;
  email: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface BrandVoice {
  id: number;
  workspaceId: number;
  version: number;
  toneTraits: string[];
  targetAudience: string;
  contentPillars: string[];
  prohibitedPhrases: string[];
  exemplarCopy: string;
  isActive: boolean;
  createdAt: string;
}

export interface EngagementMetric {
  id: number;
  contentItemId: number;
  workspaceId: number;
  recordedAt: string;
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  watchTimeSec: number;
  openRatePct: number | null;
  conversions: number;
  notes: string;
}

export interface ContentItem {
  id: number;
  workspaceId: number;
  title: string;
  channel: ContentChannel;
  format: string;
  summary: string;
  bodyExcerpt: string;
  externalUrl: string | null;
  tags: string[];
  status: ContentStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  latestMetric?: EngagementMetric | null;
  engagementRatePct?: number;
}

export interface MemoryEntry {
  id: number;
  workspaceId: number;
  sourceType: MemorySource;
  sourceId: number | null;
  memoryKind: MemoryKind;
  title: string;
  content: string;
  confidence: number;
  tags: string[];
  metadata: Record<string, unknown>;
  supersededById: number | null;
  externalMemoryId: string | null;
  eventAt: string;
  createdAt: string;
  entities?: string[];
}

export interface MemoryEntity {
  id: number;
  workspaceId: number;
  name: string;
  entityType: string;
  summary: string;
  updatedAt: string;
}

export interface RecallResult {
  memory: MemoryEntry;
  score: number;
  signals: {
    semantic: number;
    keyword: number;
    entity: number;
    recency: number;
  };
  matchedEntities: string[];
}

export interface StrategyTopic {
  id: number;
  strategyRunId: number;
  workspaceId: number;
  title: string;
  channel: ContentChannel;
  format: string;
  hookAngle: string;
  rationale: string;
  citedMemoryIds: number[];
  status: TopicStatus;
  userFeedbackNote: string;
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
}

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

export interface StrategyRun {
  id: number;
  workspaceId: number;
  versionNum: number;
  label: string;
  goal: string;
  channels: string[];
  timeframe: string;
  audienceFocus: string;
  usedMemory: boolean;
  memoryEngine: string;
  recalledMemoryIds: number[];
  recallSnapshot: RecallSnapshotItem[];
  executiveSummary: string;
  voiceAlignmentNotes: string;
  compareRunId: number | null;
  createdAt: string;
  topics: StrategyTopic[];
}

export interface OverviewData {
  stats: {
    contentCount: number;
    memoryCount: number;
    beliefCount: number;
    strategyCount: number;
    acceptedTopics: number;
    totalImpressions: number;
    totalSaves: number;
    totalConversions: number;
  };
  channelBreakdown: Array<{
    channel: ContentChannel;
    posts: number;
    impressions: number;
    clicks: number;
    saves: number;
    conversions: number;
    avgEngagementPct: number;
  }>;
  topPerformers: Array<{
    id: number;
    title: string;
    channel: ContentChannel;
    format: string;
    publishedAt: string | null;
    impressions: number;
    saves: number;
    conversions: number;
    engagementRatePct: number;
  }>;
  recentBeliefs: MemoryEntry[];
  recentRuns: Array<{
    id: number;
    versionNum: number;
    label: string;
    goal: string;
    usedMemory: boolean;
    createdAt: string;
  }>;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
