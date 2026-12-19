export interface ScoreableMemory {
  id: number;
  title: string;
  content: string;
  memoryKind: string;
  tags: string[];
  confidence: number;
  eventAt: Date;
  supersededById: number | null;
  entities: string[];
}

export interface ScoredMemoryResult<T extends ScoreableMemory = ScoreableMemory> {
  memory: T;
  score: number;
  signals: {
    semantic: number;
    keyword: number;
    entity: number;
    recency: number;
  };
  matchedEntities: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'what', 'which',
  'about', 'into', 'your', 'our', 'their', 'they', 'them', 'been', 'will', 'would',
  'could', 'should', 'more', 'most', 'less', 'than', 'then', 'when', 'where', 'how',
  'why', 'who', 'are', 'was', 'were', 'has', 'had', 'not', 'but', 'can', 'use',
  'content', 'brand', 'strategy', 'posts', 'post', 'over', 'after', 'before',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function buildTrigrams(text: string): Set<string> {
  const clean = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const grams = new Set<string>();
  if (clean.length < 3) {
    if (clean.length > 0) grams.add(clean);
    return grams;
  }
  for (let i = 0; i <= clean.length - 3; i++) {
    grams.add(clean.slice(i, i + 3));
  }
  return grams;
}

export function jaccardTrigramSimilarity(a: string, b: string): number {
  const setA = buildTrigrams(a);
  const setB = buildTrigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const gram of setA) {
    if (setB.has(gram)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Pure hybrid Hindsight-style recall scorer combining:
 * - Keyword overlap (BM25-inspired saturation across title, content, and tags)
 * - Semantic similarity (trigram Jaccard + prefix-stem overlap)
 * - Entity graph match
 * - Temporal recency decay (half-life 60 days)
 * - Slight priority boost for performance beliefs and voice rules
 */
export function rankMemoriesForQuery<T extends ScoreableMemory>(
  memories: T[],
  query: string,
  options: {
    limit?: number;
    now?: Date;
    recencyDays?: number;
    includeSuperseded?: boolean;
  } = {},
): ScoredMemoryResult<T>[] {
  const now = options.now ?? new Date();
  const limit = options.limit ?? 8;
  const queryLower = query.toLowerCase();
  const queryTokens = Array.from(new Set(tokenize(query)));

  const candidates = memories.filter((m) => {
    if (!options.includeSuperseded && m.supersededById !== null) return false;
    if (options.recencyDays) {
      const ageDays = (now.getTime() - new Date(m.eventAt).getTime()) / (1000 * 60 * 60 * 24);
      if (ageDays > options.recencyDays) return false;
    }
    return true;
  });

  const scored: ScoredMemoryResult<T>[] = candidates.map((memory) => {
    const titleLower = memory.title.toLowerCase();
    const bodyLower = `${memory.content} ${memory.tags.join(' ')}`.toLowerCase();
    const fullLower = `${titleLower} ${bodyLower}`;
    const docTokens = tokenize(fullLower);
    const docSet = new Set(docTokens);

    // Keyword signal (saturated frequency match with title boost)
    let keywordHits = 0;
    if (queryTokens.length > 0) {
      for (const token of queryTokens) {
        if (titleLower.includes(token)) {
          keywordHits += 1.4;
        } else if (docSet.has(token) || bodyLower.includes(token)) {
          keywordHits += 1.0;
        }
      }
    }
    const keyword = queryTokens.length > 0 ? Math.min(1, keywordHits / (queryTokens.length * 1.15)) : 0;

    // Semantic approximation (character trigram similarity + stem overlap)
    const triSim = jaccardTrigramSimilarity(queryLower, `${titleLower} ${memory.tags.join(' ')} ${memory.content.slice(0, 260)}`);
    let stemHits = 0;
    for (const qTok of queryTokens) {
      const stem = qTok.slice(0, Math.min(4, qTok.length));
      if (stem.length >= 3 && docTokens.some((dTok) => dTok.startsWith(stem))) {
        stemHits++;
      }
    }
    const stemRatio = queryTokens.length > 0 ? stemHits / queryTokens.length : 0;
    const semantic = Math.min(1, triSim * 0.55 + stemRatio * 0.65);

    // Entity graph match
    const matchedEntities = memory.entities.filter((ent) => {
      const entLower = ent.toLowerCase();
      return (
        queryLower.includes(entLower) ||
        queryTokens.some((tok) => entLower.includes(tok) || tok.includes(entLower))
      );
    });
    const entity =
      matchedEntities.length > 0
        ? Math.min(1, 0.55 + matchedEntities.length * 0.22)
        : 0;

    // Temporal recency decay (60-day half-life)
    const ageMs = Math.max(0, now.getTime() - new Date(memory.eventAt).getTime());
    const ageDays = ageMs / (1000 * 60 * 60 * 24);
    const recency = Math.exp(-ageDays / 60);

    // Weight by memory kind relevance
    const kindWeight =
      memory.memoryKind === 'performance_belief'
        ? 1.12
        : memory.memoryKind === 'voice_rule'
          ? 1.08
          : 1.0;

    const rawScore =
      (keyword * 0.36 + semantic * 0.3 + entity * 0.2 + recency * 0.14) *
      (0.7 + 0.3 * Math.min(1, Math.max(0.2, memory.confidence))) *
      kindWeight;

    const score = Number(Math.min(1, rawScore).toFixed(3));

    return {
      memory,
      score,
      signals: {
        semantic: Number(semantic.toFixed(3)),
        keyword: Number(keyword.toFixed(3)),
        entity: Number(entity.toFixed(3)),
        recency: Number(recency.toFixed(3)),
      },
      matchedEntities,
    };
  });

  return scored
    .sort((a, b) => b.score - a.score || new Date(b.memory.eventAt).getTime() - new Date(a.memory.eventAt).getTime())
    .slice(0, limit);
}

export function computeEngagementScore(m: {
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  conversions: number;
}): { engagementRatePct: number; weightedValue: number } {
  const weightedValue =
    m.likes + m.comments * 3 + m.shares * 4 + m.saves * 4 + m.clicks * 2 + m.conversions * 10;
  const engagementRatePct =
    m.impressions > 0 ? Number(((weightedValue / m.impressions) * 100).toFixed(2)) : 0;
  return { engagementRatePct, weightedValue };
}
