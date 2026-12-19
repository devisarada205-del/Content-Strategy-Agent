import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  memoryEdges,
  memoryEntities,
  memoryEntityLinks,
  memoryEntries,
  type MemoryKind,
  type MemorySource,
} from '../db/schema.ts';
import { generateStructuredJson } from './gemini.ts';
import { rankMemoriesForQuery, type ScoreableMemory, type ScoredMemoryResult } from './hindsight-scoring.ts';

export type MemoryEngineMode = 'external' | 'builtin';

export function getActiveMemoryMode(): MemoryEngineMode {
  const url = process.env['HINDSIGHT_API_URL']?.trim();
  return url ? 'external' : 'builtin';
}

function getExternalConfig(): { baseUrl: string; apiKey?: string } | null {
  const baseUrl = process.env['HINDSIGHT_API_URL']?.trim();
  if (!baseUrl) return null;
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return {
      baseUrl: parsed.origin + parsed.pathname.replace(/\/+$/, ''),
      apiKey: process.env['HINDSIGHT_API_KEY']?.trim() || undefined,
    };
  } catch {
    return null;
  }
}

async function externalHindsightFetch<T>(
  path: string,
  body: Record<string, unknown>,
): Promise<T | null> {
  const cfg = getExternalConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (cfg.apiKey) {
      headers['Authorization'] = `Bearer ${cfg.apiKey}`;
    }
    const response = await fetch(`${cfg.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      console.warn(`External Hindsight API returned ${response.status} on ${path}; falling back to built-in engine.`);
      return null;
    }
    return (await response.json()) as T;
  } catch (err) {
    console.warn('External Hindsight API unreachable; falling back to built-in engine.', err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

interface ExtractedFact {
  title: string;
  content: string;
  memoryKind: MemoryKind;
  confidence: number;
  tags: string[];
  entities: Array<{ name: string; entityType: string; summary: string }>;
}

const EXTRACT_FACTS_SCHEMA = {
  type: 'object',
  properties: {
    facts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          content: { type: 'string' },
          memoryKind: {
            type: 'string',
            enum: ['world_fact', 'experience', 'voice_rule', 'performance_belief', 'entity_summary'],
          },
          confidence: { type: 'number' },
          tags: { type: 'array', items: { type: 'string' } },
          entities: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                entityType: { type: 'string' },
                summary: { type: 'string' },
              },
              required: ['name', 'entityType', 'summary'],
            },
          },
        },
        required: ['title', 'content', 'memoryKind', 'confidence', 'tags', 'entities'],
      },
    },
  },
  required: ['facts'],
};

const REFLECT_SCHEMA = {
  type: 'object',
  properties: {
    synthesis: { type: 'string' },
    beliefs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          content: { type: 'string' },
          confidence: { type: 'number' },
          tags: { type: 'array', items: { type: 'string' } },
          evidenceMemoryIds: { type: 'array', items: { type: 'integer' } },
          supersedesBeliefId: { type: 'integer', nullable: true },
        },
        required: ['title', 'content', 'confidence', 'tags', 'evidenceMemoryIds'],
      },
    },
  },
  required: ['synthesis', 'beliefs'],
};

async function upsertEntitiesAndLink(
  workspaceId: number,
  memoryId: number,
  entities: Array<{ name: string; entityType: string; summary: string }>,
) {
  for (const entity of entities.slice(0, 6)) {
    const cleanName = entity.name.trim().slice(0, 64);
    if (!cleanName) continue;
    const [row] = await db
      .insert(memoryEntities)
      .values({
        workspaceId,
        name: cleanName,
        entityType: entity.entityType.trim().slice(0, 32) || 'topic',
        summary: entity.summary.trim().slice(0, 240),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [memoryEntities.workspaceId, memoryEntities.name],
        set: {
          summary: entity.summary.trim().slice(0, 240),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (row) {
      await db
        .insert(memoryEntityLinks)
        .values({ memoryId, entityId: row.id })
        .onConflictDoNothing();
    }
  }
}

export async function retainMemory(params: {
  workspaceId: number;
  bankId: string;
  sourceType: MemorySource;
  sourceId?: number | null;
  title: string;
  content: string;
  memoryKind: MemoryKind;
  tags?: string[];
  eventAt?: Date;
  confidence?: number;
  metadata?: Record<string, unknown>;
  extractWithAi?: boolean;
}) {
  const eventAt = params.eventAt ?? new Date();
  const baseTags = params.tags ?? [];

  // Optionally forward to external Hindsight API
  let externalMemoryId: string | null = null;
  let usedEngine: MemoryEngineMode = 'builtin';
  if (getExternalConfig()) {
    const ext = await externalHindsightFetch<{ id?: string; memory_id?: string }>(
      `/v1/default/banks/${encodeURIComponent(params.bankId)}/memories`,
      {
        items: [
          {
            content: `${params.title}\n\n${params.content}`,
            context: `${params.sourceType}:${params.memoryKind}`,
            timestamp: eventAt.toISOString(),
            metadata: { tags: baseTags, ...(params.metadata ?? {}) },
          },
        ],
      },
    );
    if (ext) {
      externalMemoryId = ext.id ?? ext.memory_id ?? 'external-synced';
      usedEngine = 'external';
    }
  }

  let extractedFacts: ExtractedFact[] = [];
  if (params.extractWithAi && process.env['GEMINI_API_KEY']) {
    try {
      const parsed = await generateStructuredJson<{ facts: ExtractedFact[] }>({
        systemInstruction:
          'You are the Hindsight Retain extractor for a Content Strategy Agent. Extract 1 to 3 crisp, durable, evidence-grounded memory facts from the supplied brand input. Keep titles under 80 characters and entities concrete (channels, formats, audience segments, topics). Do not invent metrics that are not present.',
        prompt: `Source type: ${params.sourceType}\nDefault kind: ${params.memoryKind}\nTitle: ${params.title}\nTags: ${baseTags.join(', ')}\n\nContent:\n${params.content}`,
        schema: EXTRACT_FACTS_SCHEMA,
        thinkingLevel: 'minimal',
      });
      if (Array.isArray(parsed.facts) && parsed.facts.length > 0) {
        extractedFacts = parsed.facts.slice(0, 3);
      }
    } catch (err) {
      console.warn('AI fact extraction unavailable; storing structured entry directly.', err);
    }
  }

  const factsToStore: ExtractedFact[] =
    extractedFacts.length > 0
      ? extractedFacts
      : [
          {
            title: params.title.slice(0, 160),
            content: params.content.slice(0, 2800),
            memoryKind: params.memoryKind,
            confidence: params.confidence ?? 0.82,
            tags: baseTags,
            entities: baseTags.slice(0, 4).map((t) => ({
              name: t,
              entityType: 'topic',
              summary: `Referenced in ${params.title}`,
            })),
          },
        ];

  const inserted = [];
  for (const fact of factsToStore) {
    const mergedTags = Array.from(new Set([...baseTags, ...(fact.tags ?? [])])).slice(0, 12);
    const [entry] = await db
      .insert(memoryEntries)
      .values({
        workspaceId: params.workspaceId,
        sourceType: params.sourceType,
        sourceId: params.sourceId ?? null,
        memoryKind: fact.memoryKind,
        title: fact.title.slice(0, 160),
        content: fact.content.slice(0, 2800),
        confidence: Math.min(1, Math.max(0.2, Number(fact.confidence) || params.confidence || 0.82)),
        tags: mergedTags,
        metadata: { ...(params.metadata ?? {}), extractedByAi: extractedFacts.length > 0 },
        externalMemoryId,
        eventAt,
      })
      .returning();

    if (entry) {
      await upsertEntitiesAndLink(params.workspaceId, entry.id, fact.entities ?? []);
      inserted.push(entry);
    }
  }

  return { entries: inserted, engine: usedEngine };
}

export async function loadWorkspaceMemoriesWithEntities(
  workspaceId: number,
  options: { includeSuperseded?: boolean; kinds?: MemoryKind[] } = {},
): Promise<(ScoreableMemory & {
  sourceType: MemorySource;
  sourceId: number | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  externalMemoryId: string | null;
})[]> {
  const conditions = [eq(memoryEntries.workspaceId, workspaceId)];
  if (!options.includeSuperseded) {
    conditions.push(isNull(memoryEntries.supersededById));
  }
  if (options.kinds && options.kinds.length > 0) {
    conditions.push(inArray(memoryEntries.memoryKind, options.kinds));
  }

  const rows = await db
    .select()
    .from(memoryEntries)
    .where(and(...conditions))
    .orderBy(desc(memoryEntries.eventAt), desc(memoryEntries.id))
    .limit(250);

  if (rows.length === 0) return [];

  const memoryIds = rows.map((r) => r.id);
  const links = await db
    .select({
      memoryId: memoryEntityLinks.memoryId,
      entityName: memoryEntities.name,
    })
    .from(memoryEntityLinks)
    .innerJoin(memoryEntities, eq(memoryEntityLinks.entityId, memoryEntities.id))
    .where(inArray(memoryEntityLinks.memoryId, memoryIds));

  const entityMap = new Map<number, string[]>();
  for (const link of links) {
    const existing = entityMap.get(link.memoryId) ?? [];
    existing.push(link.entityName);
    entityMap.set(link.memoryId, existing);
  }

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    content: r.content,
    memoryKind: r.memoryKind,
    tags: r.tags,
    confidence: r.confidence,
    eventAt: r.eventAt,
    supersededById: r.supersededById,
    entities: entityMap.get(r.id) ?? [],
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    metadata: r.metadata,
    createdAt: r.createdAt,
    externalMemoryId: r.externalMemoryId,
  }));
}

export async function recallMemories(params: {
  workspaceId: number;
  bankId: string;
  query: string;
  limit?: number;
  kinds?: MemoryKind[];
  recencyDays?: number;
  includeSuperseded?: boolean;
}): Promise<{
  results: ScoredMemoryResult<Awaited<ReturnType<typeof loadWorkspaceMemoriesWithEntities>>[number]>[];
  engine: MemoryEngineMode;
  externalContextNote?: string;
}> {
  let engine: MemoryEngineMode = 'builtin';
  let externalContextNote: string | undefined;

  if (getExternalConfig()) {
    const ext = await externalHindsightFetch<{ results?: unknown[] }>(
      `/v1/default/banks/${encodeURIComponent(params.bankId)}/memories/recall`,
      { query: params.query, limit: params.limit ?? 8 },
    );
    if (ext && Array.isArray(ext.results)) {
      engine = 'external';
      externalContextNote = `Synced with external Hindsight bank (${ext.results.length} matches).`;
    }
  }

  const all = await loadWorkspaceMemoriesWithEntities(params.workspaceId, {
    includeSuperseded: params.includeSuperseded,
    kinds: params.kinds,
  });

  const ranked = rankMemoriesForQuery(all, params.query, {
    limit: params.limit ?? 8,
    recencyDays: params.recencyDays,
    includeSuperseded: params.includeSuperseded,
  });

  return { results: ranked, engine, externalContextNote };
}

export async function reflectWorkspaceMemory(params: {
  workspaceId: number;
  bankId: string;
  focusQuestion?: string;
}) {
  let engine: MemoryEngineMode = 'builtin';
  if (getExternalConfig()) {
    const ext = await externalHindsightFetch<{ text?: string }>(
      `/v1/default/banks/${encodeURIComponent(params.bankId)}/reflect`,
      {
        query:
          params.focusQuestion?.trim() ||
          'Synthesize our latest content performance patterns, audience resonance, and brand voice rules.',
      },
    );
    if (ext) {
      engine = 'external';
    }
  }

  const activeMemories = await loadWorkspaceMemoriesWithEntities(params.workspaceId, {
    includeSuperseded: false,
  });

  if (activeMemories.length === 0) {
    throw new Error('Add published content, engagement metrics, or manual insights before running Reflect.');
  }

  const memoryDigest = activeMemories
    .slice(0, 45)
    .map(
      (m) =>
        `[ID:${m.id} | ${m.memoryKind} | ${m.sourceType} | ${m.eventAt.toISOString().slice(0, 10)}] ${m.title}: ${m.content} (tags: ${m.tags.join(', ')})`,
    )
    .join('\n');

  const reflection = await generateStructuredJson<{
    synthesis: string;
    beliefs: Array<{
      title: string;
      content: string;
      confidence: number;
      tags: string[];
      evidenceMemoryIds: number[];
      supersedesBeliefId?: number | null;
    }>;
  }>({
    systemInstruction:
      'You are the Hindsight Reflect engine for Meridian Content Strategy Agent. Synthesize the brand memory bank into 2 to 4 concrete, falsifiable performance beliefs grounded strictly in cited [ID:...] memories. If a newer observation contradicts or refines an older performance_belief, set supersedesBeliefId to that older belief ID so history stays auditable. Never hallucinate numbers.',
    prompt: `Focus question: ${params.focusQuestion?.trim() || 'What content formats, channels, topics, and hooks are working best or fading based on our latest history?'}\n\nMemory Bank (${activeMemories.length} active entries):\n${memoryDigest}`,
    schema: REFLECT_SCHEMA,
    thinkingLevel: 'medium',
  });

  const validIds = new Set(activeMemories.map((m) => m.id));
  const createdBeliefs = [];
  const supersededIds: number[] = [];

  for (const belief of (reflection.beliefs ?? []).slice(0, 4)) {
    const [newEntry] = await db
      .insert(memoryEntries)
      .values({
        workspaceId: params.workspaceId,
        sourceType: 'reflection',
        memoryKind: 'performance_belief',
        title: belief.title.slice(0, 160),
        content: belief.content.slice(0, 2000),
        confidence: Math.min(1, Math.max(0.3, Number(belief.confidence) || 0.85)),
        tags: Array.from(new Set((belief.tags ?? []).slice(0, 8))),
        metadata: {
          evidenceMemoryIds: (belief.evidenceMemoryIds ?? []).filter((id) => validIds.has(id)),
          supersedesBeliefId: belief.supersedesBeliefId ?? null,
          focusQuestion: params.focusQuestion?.trim() || null,
        },
        eventAt: new Date(),
      })
      .returning();

    if (!newEntry) continue;
    createdBeliefs.push(newEntry);

    for (const evId of (belief.evidenceMemoryIds ?? []).slice(0, 8)) {
      if (validIds.has(evId)) {
        await db.insert(memoryEdges).values({
          workspaceId: params.workspaceId,
          fromMemoryId: newEntry.id,
          toMemoryId: evId,
          relationType: 'supported_by',
        });
      }
    }

    if (
      belief.supersedesBeliefId &&
      validIds.has(belief.supersedesBeliefId) &&
      belief.supersedesBeliefId !== newEntry.id
    ) {
      await db
        .update(memoryEntries)
        .set({ supersededById: newEntry.id })
        .where(
          and(
            eq(memoryEntries.id, belief.supersedesBeliefId),
            eq(memoryEntries.workspaceId, params.workspaceId),
          ),
        );
      await db.insert(memoryEdges).values({
        workspaceId: params.workspaceId,
        fromMemoryId: newEntry.id,
        toMemoryId: belief.supersedesBeliefId,
        relationType: 'supersedes',
      });
      supersededIds.push(belief.supersedesBeliefId);
    }
  }

  return {
    synthesis: reflection.synthesis,
    createdBeliefs,
    supersededIds,
    engine,
  };
}
