import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  brandVoices,
  memoryEntries,
  strategyRuns,
  strategyTopics,
  workspaces,
  type ContentChannel,
  type RecallSnapshotItem,
} from '../db/schema.ts';
import { requireAuth, requireWorkspaceRole, type AuthRequest } from '../middleware/auth.ts';
import {
  CHANNELS,
  formatZodError,
  generateStrategySchema,
  paginationSchema,
  parsePositiveIntId,
  updateTopicSchema,
} from '../lib/validation.ts';
import { generateStructuredJson } from '../lib/gemini.ts';
import { getActiveMemoryMode, recallMemories, retainMemory } from '../lib/hindsight.ts';

export const strategiesRouter = Router();

interface GeneratedTopicPayload {
  title: string;
  channel: ContentChannel;
  format: string;
  hookAngle: string;
  rationale: string;
  citedMemoryIds: number[];
}

interface GeneratedStrategyPayload {
  executiveSummary: string;
  voiceAlignmentNotes: string;
  topics: GeneratedTopicPayload[];
}

const STRATEGY_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    voiceAlignmentNotes: { type: 'string' },
    topics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          channel: { type: 'string', enum: ['blog', 'linkedin', 'x', 'newsletter', 'youtube'] },
          format: { type: 'string' },
          hookAngle: { type: 'string' },
          rationale: { type: 'string' },
          citedMemoryIds: { type: 'array', items: { type: 'integer' } },
        },
        required: ['title', 'channel', 'format', 'hookAngle', 'rationale', 'citedMemoryIds'],
      },
    },
  },
  required: ['executiveSummary', 'voiceAlignmentNotes', 'topics'],
};

async function runStrategyGeneration(params: {
  workspaceId: number;
  bankId: string;
  workspaceName: string;
  industry: string;
  userId: number;
  goal: string;
  channels: ContentChannel[];
  timeframe: string;
  audienceFocus?: string;
  label?: string;
  useMemory: boolean;
  compareRunId?: number | null;
}) {
  const [latestRun] = await db
    .select({ versionNum: strategyRuns.versionNum })
    .from(strategyRuns)
    .where(eq(strategyRuns.workspaceId, params.workspaceId))
    .orderBy(desc(strategyRuns.versionNum))
    .limit(1);
  const versionNum = (latestRun?.versionNum ?? 0) + 1;

  let recallSnapshot: RecallSnapshotItem[] = [];
  let recalledIds: number[] = [];
  let memoryEngine = getActiveMemoryMode();
  let memoryContextText = 'No persistent brand memory supplied (baseline cold-start generation).';
  let voiceText = 'No brand voice constraints supplied.';

  if (params.useMemory) {
    const [activeVoice] = await db
      .select()
      .from(brandVoices)
      .where(and(eq(brandVoices.workspaceId, params.workspaceId), eq(brandVoices.isActive, true)))
      .orderBy(desc(brandVoices.version))
      .limit(1);

    if (activeVoice) {
      voiceText = `Tone traits: ${activeVoice.toneTraits.join(', ')}\nTarget audience: ${activeVoice.targetAudience}\nContent pillars: ${activeVoice.contentPillars.join('; ')}\nProhibited phrases (NEVER use): ${activeVoice.prohibitedPhrases.join(', ') || 'None'}\nExemplar: ${activeVoice.exemplarCopy}`;
    }

    const recalled = await recallMemories({
      workspaceId: params.workspaceId,
      bankId: params.bankId,
      query: `${params.goal} ${params.channels.join(' ')} ${params.audienceFocus ?? ''}`,
      limit: 12,
    });
    memoryEngine = recalled.engine;
    recallSnapshot = recalled.results.map((r) => ({
      memoryId: r.memory.id,
      title: r.memory.title,
      memoryKind: r.memory.memoryKind,
      score: r.score,
      signals: r.signals,
      matchedEntities: r.matchedEntities,
    }));
    recalledIds = recalled.results.map((r) => r.memory.id);

    if (recalled.results.length > 0) {
      memoryContextText = recalled.results
        .map(
          (r) =>
            `[Memory ID:${r.memory.id} | ${r.memory.memoryKind} | score:${r.score}] ${r.memory.title}: ${r.memory.content}`,
        )
        .join('\n');
    }
  }

  const validMemoryIdSet = new Set(recalledIds);
  const generated = await generateStructuredJson<GeneratedStrategyPayload>({
    systemInstruction: params.useMemory
      ? 'You are Meridian, an evidence-grounded Content Strategy Agent powered by Hindsight persistent memory. Produce a sharp, actionable multi-channel strategy strictly honoring the brand voice and avoiding prohibited phrases. Every topic MUST reference real [Memory ID:...] entries in citedMemoryIds and explicitly adapt away from underperforming patterns documented in memory. Generate 5 to 6 distinct, concrete topics across the requested channels.'
      : 'You are a generic content strategy assistant with NO access to the brand’s historical performance, past posts, or voice memory. Propose 5 general topics across the requested channels. Leave citedMemoryIds empty.',
    prompt: `Brand: ${params.workspaceName} (${params.industry})\nGoal: ${params.goal}\nChannels: ${params.channels.join(', ')}\nTimeframe: ${params.timeframe}\nAudience focus: ${params.audienceFocus || 'Primary audience'}\n\nBrand Voice Profile:\n${voiceText}\n\nRecalled Hindsight Memories:\n${memoryContextText}`,
    schema: STRATEGY_SCHEMA,
    thinkingLevel: 'medium',
  });

  const runLabel =
    params.label?.trim() ||
    (params.useMemory ? `Memory-Grounded Strategy v${versionNum}` : `Baseline (No Memory) v${versionNum}`);

  const [run] = await db
    .insert(strategyRuns)
    .values({
      workspaceId: params.workspaceId,
      versionNum,
      label: runLabel.slice(0, 80),
      goal: params.goal,
      channels: params.channels,
      timeframe: params.timeframe,
      audienceFocus: params.audienceFocus ?? '',
      usedMemory: params.useMemory,
      memoryEngine: params.useMemory ? memoryEngine : 'none',
      recalledMemoryIds: recalledIds,
      recallSnapshot,
      executiveSummary: generated.executiveSummary,
      voiceAlignmentNotes: generated.voiceAlignmentNotes,
      compareRunId: params.compareRunId ?? null,
      createdBy: params.userId,
    })
    .returning();

  if (!run) throw new Error('Failed to persist strategy run.');

  const insertedTopics = [];
  for (const t of (generated.topics ?? []).slice(0, 8)) {
    const channel: ContentChannel = (CHANNELS as readonly string[]).includes(t.channel)
      ? t.channel
      : params.channels[0] ?? 'blog';
    const citedIds = params.useMemory
      ? (t.citedMemoryIds ?? []).filter((id) => validMemoryIdSet.has(id))
      : [];

    const [topic] = await db
      .insert(strategyTopics)
      .values({
        strategyRunId: run.id,
        workspaceId: params.workspaceId,
        title: t.title.slice(0, 180),
        channel,
        format: t.format.slice(0, 60),
        hookAngle: t.hookAngle.slice(0, 500),
        rationale: t.rationale.slice(0, 900),
        citedMemoryIds: citedIds,
        status: 'suggested',
      })
      .returning();

    if (topic) insertedTopics.push(topic);
  }

  return { run, topics: insertedTopics };
}

strategiesRouter.get(
  '/workspaces/:wsId/strategies',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    const pg = paginationSchema.safeParse(req.query);
    if (!pg.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid pagination params.' } });
      return;
    }
    const { page, limit } = pg.data;

    try {
      const wsId = req.workspaceId!;
      const runs = await db
        .select()
        .from(strategyRuns)
        .where(eq(strategyRuns.workspaceId, wsId))
        .orderBy(desc(strategyRuns.createdAt), desc(strategyRuns.id));

      const total = runs.length;
      const offset = (page - 1) * limit;
      const pageRuns = runs.slice(offset, offset + limit);

      const runIds = pageRuns.map((r) => r.id);
      const topicsByRun = new Map<number, typeof strategyTopics.$inferSelect[]>();
      if (runIds.length > 0) {
        const allTopics = await db
          .select()
          .from(strategyTopics)
          .where(inArray(strategyTopics.strategyRunId, runIds))
          .orderBy(strategyTopics.id);
        for (const t of allTopics) {
          const list = topicsByRun.get(t.strategyRunId) ?? [];
          list.push(t);
          topicsByRun.set(t.strategyRunId, list);
        }
      }

      res.json({
        data: pageRuns.map((r) => ({
          ...r,
          topics: topicsByRun.get(r.id) ?? [],
        })),
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch (error) {
      console.error('GET strategies failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load strategies.' } });
    }
  },
);

strategiesRouter.get(
  '/workspaces/:wsId/strategies/:runId',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    const runId = parsePositiveIntId(String(req.params['runId'] ?? ''));
    if (!runId) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid strategy run ID.' } });
      return;
    }

    try {
      const wsId = req.workspaceId!;
      const [run] = await db
        .select()
        .from(strategyRuns)
        .where(and(eq(strategyRuns.id, runId), eq(strategyRuns.workspaceId, wsId)))
        .limit(1);

      if (!run) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Strategy run not found.' } });
        return;
      }

      const topics = await db
        .select()
        .from(strategyTopics)
        .where(and(eq(strategyTopics.strategyRunId, runId), eq(strategyTopics.workspaceId, wsId)))
        .orderBy(strategyTopics.id);

      const recalledMemories =
        run.recalledMemoryIds.length > 0
          ? await db
              .select()
              .from(memoryEntries)
              .where(
                and(
                  eq(memoryEntries.workspaceId, wsId),
                  inArray(memoryEntries.id, run.recalledMemoryIds),
                ),
              )
          : [];

      res.json({ data: { run, topics, recalledMemories } });
    } catch (error) {
      console.error('GET strategy detail failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load strategy details.' } });
    }
  },
);

strategiesRouter.post(
  '/workspaces/:wsId/strategies/generate',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const parsed = generateStrategySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid strategy request.', details: formatZodError(parsed.error) },
      });
      return;
    }

    try {
      const wsId = req.workspaceId!;
      const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, wsId)).limit(1);
      if (!ws) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workspace not found.' } });
        return;
      }

      const created = await runStrategyGeneration({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        workspaceName: ws.name,
        industry: ws.industry,
        userId: req.appUser!.id,
        goal: parsed.data.goal,
        channels: parsed.data.channels,
        timeframe: parsed.data.timeframe,
        audienceFocus: parsed.data.audienceFocus,
        label: parsed.data.label,
        useMemory: parsed.data.useMemory ?? true,
        compareRunId: parsed.data.compareRunId ?? null,
      });

      res.status(201).json({ data: created });
    } catch (error) {
      console.error('POST strategy generate failed:', error);
      res.status(502).json({
        error: {
          code: 'STRATEGY_ERROR',
          message: error instanceof Error ? error.message : 'Unable to generate strategy.',
        },
      });
    }
  },
);

strategiesRouter.post(
  '/workspaces/:wsId/strategies/demo-evolution',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    try {
      const wsId = req.workspaceId!;
      const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, wsId)).limit(1);
      if (!ws) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workspace not found.' } });
        return;
      }

      const goal = 'Increase qualified inbound demo signups and high-intent saves over the next 30 days';
      const channels: ContentChannel[] = ['blog', 'linkedin', 'x', 'newsletter', 'youtube'];

      const baseline = await runStrategyGeneration({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        workspaceName: ws.name,
        industry: ws.industry,
        userId: req.appUser!.id,
        goal,
        channels,
        timeframe: 'Next 30 days',
        label: 'Before Memory (Cold Start)',
        useMemory: false,
      });

      const evolved = await runStrategyGeneration({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        workspaceName: ws.name,
        industry: ws.industry,
        userId: req.appUser!.id,
        goal,
        channels,
        timeframe: 'Next 30 days',
        label: 'After Hindsight Recall (Memory-Grounded)',
        useMemory: true,
        compareRunId: baseline.run.id,
      });

      res.status(201).json({ data: { baseline, evolved } });
    } catch (error) {
      console.error('POST demo-evolution failed:', error);
      res.status(502).json({
        error: {
          code: 'STRATEGY_DEMO_ERROR',
          message: error instanceof Error ? error.message : 'Unable to run comparison demo.',
        },
      });
    }
  },
);

strategiesRouter.patch(
  '/workspaces/:wsId/strategies/topics/:topicId',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const topicId = parsePositiveIntId(String(req.params['topicId'] ?? ''));
    if (!topicId) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid topic ID.' } });
      return;
    }
    const parsed = updateTopicSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid topic update.', details: formatZodError(parsed.error) },
      });
      return;
    }

    try {
      const wsId = req.workspaceId!;
      const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, wsId)).limit(1);
      if (!ws) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workspace not found.' } });
        return;
      }

      const updates: Partial<typeof strategyTopics.$inferInsert> = { updatedAt: new Date() };
      if (parsed.data.status !== undefined) updates.status = parsed.data.status;
      if (parsed.data.userFeedbackNote !== undefined) {
        updates.userFeedbackNote = parsed.data.userFeedbackNote;
      }
      if (parsed.data.scheduledFor !== undefined) {
        updates.scheduledFor = parsed.data.scheduledFor;
      }

      const [updated] = await db
        .update(strategyTopics)
        .set(updates)
        .where(and(eq(strategyTopics.id, topicId), eq(strategyTopics.workspaceId, wsId)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Topic not found.' } });
        return;
      }

      let retainedCount = 0;
      if (
        parsed.data.status === 'accepted' ||
        parsed.data.status === 'rejected' ||
        (parsed.data.userFeedbackNote && parsed.data.userFeedbackNote.length > 0)
      ) {
        const retained = await retainMemory({
          workspaceId: wsId,
          bankId: ws.hindsightBankId,
          sourceType: 'feedback',
          sourceId: updated.id,
          memoryKind: 'experience',
          title: `Team ${updated.status} ${updated.channel} topic: ${updated.title.slice(0, 70)}`,
          content: `The editorial team marked the suggested ${updated.format} on ${updated.channel} ("${updated.title}") as ${updated.status}.${updated.userFeedbackNote ? ` Feedback note: ${updated.userFeedbackNote}` : ''}`,
          tags: [updated.channel, updated.status, 'team feedback', updated.format.toLowerCase()],
          confidence: 0.92,
          extractWithAi: false,
        });
        retainedCount = retained.entries.length;
      }

      res.json({ data: { topic: updated, retainedMemories: retainedCount } });
    } catch (error) {
      console.error('PATCH topic failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not update topic.' } });
    }
  },
);
