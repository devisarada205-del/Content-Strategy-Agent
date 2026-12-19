import { Router } from 'express';
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  contentItems,
  engagementMetrics,
  memoryEntries,
  strategyRuns,
  strategyTopics,
  workspaces,
  type ContentChannel,
  type ContentStatus,
} from '../db/schema.ts';
import { requireAuth, requireWorkspaceRole, type AuthRequest } from '../middleware/auth.ts';
import {
  CHANNELS,
  CONTENT_STATUSES,
  createContentSchema,
  createMetricSchema,
  formatZodError,
  importContentBatchSchema,
  paginationSchema,
  parsePositiveIntId,
  updateContentSchema,
} from '../lib/validation.ts';
import { retainMemory } from '../lib/hindsight.ts';
import { computeEngagementScore } from '../lib/hindsight-scoring.ts';

export const contentRouter = Router();

contentRouter.get(
  '/workspaces/:wsId/overview',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    try {
      const wsId = req.workspaceId!;
      const [contentCount] = await db
        .select({ total: count() })
        .from(contentItems)
        .where(eq(contentItems.workspaceId, wsId));

      const [memoryCount] = await db
        .select({ total: count() })
        .from(memoryEntries)
        .where(and(eq(memoryEntries.workspaceId, wsId), isNull(memoryEntries.supersededById)));

      const [beliefCount] = await db
        .select({ total: count() })
        .from(memoryEntries)
        .where(
          and(
            eq(memoryEntries.workspaceId, wsId),
            eq(memoryEntries.memoryKind, 'performance_belief'),
            isNull(memoryEntries.supersededById),
          ),
        );

      const [strategyCount] = await db
        .select({ total: count() })
        .from(strategyRuns)
        .where(eq(strategyRuns.workspaceId, wsId));

      const [acceptedCount] = await db
        .select({ total: count() })
        .from(strategyTopics)
        .where(and(eq(strategyTopics.workspaceId, wsId), eq(strategyTopics.status, 'accepted')));

      const items = await db
        .select()
        .from(contentItems)
        .where(eq(contentItems.workspaceId, wsId))
        .orderBy(desc(contentItems.publishedAt));

      const metrics = await db
        .select()
        .from(engagementMetrics)
        .where(eq(engagementMetrics.workspaceId, wsId))
        .orderBy(desc(engagementMetrics.recordedAt));

      const latestByItem = new Map<number, (typeof metrics)[number]>();
      for (const m of metrics) {
        if (!latestByItem.has(m.contentItemId)) {
          latestByItem.set(m.contentItemId, m);
        }
      }

      const channelAgg = new Map<
        ContentChannel,
        {
          channel: ContentChannel;
          posts: number;
          impressions: number;
          clicks: number;
          saves: number;
          conversions: number;
          engagementSum: number;
        }
      >();
      for (const ch of CHANNELS) {
        channelAgg.set(ch, {
          channel: ch,
          posts: 0,
          impressions: 0,
          clicks: 0,
          saves: 0,
          conversions: 0,
          engagementSum: 0,
        });
      }

      let totalImpressions = 0;
      let totalSaves = 0;
      let totalConversions = 0;

      const rankedItems = items.map((item) => {
        const m = latestByItem.get(item.id);
        const agg = channelAgg.get(item.channel)!;
        agg.posts += 1;
        let engRate = 0;
        if (m) {
          const calc = computeEngagementScore(m);
          engRate = calc.engagementRatePct;
          agg.impressions += m.impressions;
          agg.clicks += m.clicks;
          agg.saves += m.saves;
          agg.conversions += m.conversions;
          agg.engagementSum += engRate;
          totalImpressions += m.impressions;
          totalSaves += m.saves;
          totalConversions += m.conversions;
        }
        return {
          id: item.id,
          title: item.title,
          channel: item.channel,
          format: item.format,
          publishedAt: item.publishedAt,
          impressions: m?.impressions ?? 0,
          saves: m?.saves ?? 0,
          conversions: m?.conversions ?? 0,
          engagementRatePct: engRate,
        };
      });

      const channelBreakdown = Array.from(channelAgg.values()).map((c) => ({
        channel: c.channel,
        posts: c.posts,
        impressions: c.impressions,
        clicks: c.clicks,
        saves: c.saves,
        conversions: c.conversions,
        avgEngagementPct: c.posts > 0 ? Number((c.engagementSum / c.posts).toFixed(2)) : 0,
      }));

      const recentBeliefs = await db
        .select()
        .from(memoryEntries)
        .where(
          and(
            eq(memoryEntries.workspaceId, wsId),
            eq(memoryEntries.memoryKind, 'performance_belief'),
            isNull(memoryEntries.supersededById),
          ),
        )
        .orderBy(desc(memoryEntries.eventAt))
        .limit(4);

      const recentRuns = await db
        .select({
          id: strategyRuns.id,
          versionNum: strategyRuns.versionNum,
          label: strategyRuns.label,
          goal: strategyRuns.goal,
          usedMemory: strategyRuns.usedMemory,
          createdAt: strategyRuns.createdAt,
        })
        .from(strategyRuns)
        .where(eq(strategyRuns.workspaceId, wsId))
        .orderBy(desc(strategyRuns.createdAt))
        .limit(4);

      const topPerformers = rankedItems
        .filter((i) => i.impressions > 0)
        .sort((a, b) => b.saves + b.conversions * 10 - (a.saves + a.conversions * 10))
        .slice(0, 5);

      res.json({
        data: {
          stats: {
            contentCount: contentCount?.total ?? 0,
            memoryCount: memoryCount?.total ?? 0,
            beliefCount: beliefCount?.total ?? 0,
            strategyCount: strategyCount?.total ?? 0,
            acceptedTopics: acceptedCount?.total ?? 0,
            totalImpressions,
            totalSaves,
            totalConversions,
          },
          channelBreakdown,
          topPerformers,
          recentBeliefs,
          recentRuns,
        },
      });
    } catch (error) {
      console.error('GET overview failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load overview metrics.' } });
    }
  },
);

contentRouter.get(
  '/workspaces/:wsId/content',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    const pg = paginationSchema.safeParse(req.query);
    if (!pg.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid pagination params.' },
      });
      return;
    }
    const { page, limit } = pg.data;
    const channelParam = String(req.query['channel'] ?? '').trim();
    const statusParam = String(req.query['status'] ?? '').trim();
    const searchParam = String(req.query['q'] ?? '').trim().toLowerCase();

    try {
      const wsId = req.workspaceId!;
      const conditions = [eq(contentItems.workspaceId, wsId)];
      if ((CHANNELS as readonly string[]).includes(channelParam)) {
        conditions.push(eq(contentItems.channel, channelParam as ContentChannel));
      }
      if ((CONTENT_STATUSES as readonly string[]).includes(statusParam)) {
        conditions.push(eq(contentItems.status, statusParam as ContentStatus));
      }

      const allItems = await db
        .select()
        .from(contentItems)
        .where(and(...conditions))
        .orderBy(desc(contentItems.publishedAt), desc(contentItems.id));

      const filtered = searchParam
        ? allItems.filter(
            (i) =>
              i.title.toLowerCase().includes(searchParam) ||
              i.summary.toLowerCase().includes(searchParam) ||
              i.format.toLowerCase().includes(searchParam) ||
              i.tags.some((t) => t.toLowerCase().includes(searchParam)),
          )
        : allItems;

      const total = filtered.length;
      const offset = (page - 1) * limit;
      const pageItems = filtered.slice(offset, offset + limit);

      const itemIds = pageItems.map((i) => i.id);
      const latestMap = new Map<number, typeof engagementMetrics.$inferSelect>();
      if (itemIds.length > 0) {
        const metrics = await db
          .select()
          .from(engagementMetrics)
          .where(inArray(engagementMetrics.contentItemId, itemIds))
          .orderBy(desc(engagementMetrics.recordedAt));
        for (const m of metrics) {
          if (!latestMap.has(m.contentItemId)) {
            latestMap.set(m.contentItemId, m);
          }
        }
      }

      const enriched = pageItems.map((item) => {
        const latestMetric = latestMap.get(item.id) ?? null;
        const calc = latestMetric ? computeEngagementScore(latestMetric) : null;
        return {
          ...item,
          latestMetric,
          engagementRatePct: calc?.engagementRatePct ?? 0,
        };
      });

      res.json({
        data: enriched,
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch (error) {
      console.error('GET content failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load content library.' } });
    }
  },
);

contentRouter.post(
  '/workspaces/:wsId/content',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const parsed = createContentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid content item.', details: formatZodError(parsed.error) },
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

      const pubDate = parsed.data.publishedAt ? new Date(parsed.data.publishedAt) : new Date();
      const safePubDate = Number.isNaN(pubDate.getTime()) ? new Date() : pubDate;

      const [created] = await db
        .insert(contentItems)
        .values({
          workspaceId: wsId,
          title: parsed.data.title,
          channel: parsed.data.channel,
          format: parsed.data.format,
          summary: parsed.data.summary,
          bodyExcerpt: parsed.data.bodyExcerpt ?? '',
          externalUrl: parsed.data.externalUrl || null,
          tags: parsed.data.tags,
          status: parsed.data.status,
          publishedAt: safePubDate,
          createdBy: req.appUser!.id,
        })
        .returning();

      if (!created) throw new Error('Insert failed.');

      const retained = await retainMemory({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        sourceType: 'content',
        sourceId: created.id,
        memoryKind: 'world_fact',
        title: `Published ${created.channel} ${created.format}: ${created.title}`,
        content: `${created.summary}${created.bodyExcerpt ? ` Excerpt: ${created.bodyExcerpt.slice(0, 600)}` : ''}`,
        tags: [created.channel, created.format.toLowerCase(), ...created.tags],
        eventAt: safePubDate,
        extractWithAi: true,
      });

      res.status(201).json({
        data: {
          item: created,
          retainedMemories: retained.entries.length,
          memoryEngine: retained.engine,
        },
      });
    } catch (error) {
      console.error('POST content failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not save content item.' } });
    }
  },
);

contentRouter.get(
  '/workspaces/:wsId/content/:id',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    const id = parsePositiveIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid content ID.' } });
      return;
    }

    try {
      const wsId = req.workspaceId!;
      const [item] = await db
        .select()
        .from(contentItems)
        .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, wsId)))
        .limit(1);

      if (!item) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content item not found.' } });
        return;
      }

      const metrics = await db
        .select()
        .from(engagementMetrics)
        .where(and(eq(engagementMetrics.contentItemId, id), eq(engagementMetrics.workspaceId, wsId)))
        .orderBy(desc(engagementMetrics.recordedAt));

      const memories = await db
        .select()
        .from(memoryEntries)
        .where(and(eq(memoryEntries.workspaceId, wsId), eq(memoryEntries.sourceId, id)))
        .orderBy(desc(memoryEntries.createdAt));

      res.json({ data: { item, metrics, memories } });
    } catch (error) {
      console.error('GET content detail failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load content details.' } });
    }
  },
);

contentRouter.patch(
  '/workspaces/:wsId/content/:id',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const id = parsePositiveIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid content ID.' } });
      return;
    }
    const parsed = updateContentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid content update.', details: formatZodError(parsed.error) },
      });
      return;
    }

    try {
      const updates: Partial<typeof contentItems.$inferInsert> = { updatedAt: new Date() };
      if (parsed.data.title !== undefined) updates.title = parsed.data.title;
      if (parsed.data.channel !== undefined) updates.channel = parsed.data.channel;
      if (parsed.data.format !== undefined) updates.format = parsed.data.format;
      if (parsed.data.summary !== undefined) updates.summary = parsed.data.summary;
      if (parsed.data.bodyExcerpt !== undefined) updates.bodyExcerpt = parsed.data.bodyExcerpt;
      if (parsed.data.externalUrl !== undefined) updates.externalUrl = parsed.data.externalUrl || null;
      if (parsed.data.tags !== undefined) updates.tags = parsed.data.tags;
      if (parsed.data.status !== undefined) updates.status = parsed.data.status;
      if (parsed.data.publishedAt) {
        const d = new Date(parsed.data.publishedAt);
        if (!Number.isNaN(d.getTime())) updates.publishedAt = d;
      }

      const [updated] = await db
        .update(contentItems)
        .set(updates)
        .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, req.workspaceId!)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content item not found.' } });
        return;
      }

      res.json({ data: updated });
    } catch (error) {
      console.error('PATCH content failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not update content item.' } });
    }
  },
);

contentRouter.delete(
  '/workspaces/:wsId/content/:id',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const id = parsePositiveIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid content ID.' } });
      return;
    }

    try {
      const [deleted] = await db
        .delete(contentItems)
        .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, req.workspaceId!)))
        .returning({ id: contentItems.id });

      if (!deleted) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content item not found.' } });
        return;
      }
      res.json({ data: { deleted: true, id: deleted.id } });
    } catch (error) {
      console.error('DELETE content failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not delete content item.' } });
    }
  },
);

contentRouter.post(
  '/workspaces/:wsId/content/:id/metrics',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const id = parsePositiveIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid content ID.' } });
      return;
    }
    const parsed = createMetricSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid engagement metrics.', details: formatZodError(parsed.error) },
      });
      return;
    }

    try {
      const wsId = req.workspaceId!;
      const [item] = await db
        .select()
        .from(contentItems)
        .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, wsId)))
        .limit(1);

      if (!item) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content item not found.' } });
        return;
      }

      const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, wsId)).limit(1);
      if (!ws) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workspace not found.' } });
        return;
      }

      const recDate = parsed.data.recordedAt ? new Date(parsed.data.recordedAt) : new Date();
      const safeRecDate = Number.isNaN(recDate.getTime()) ? new Date() : recDate;

      const [metric] = await db
        .insert(engagementMetrics)
        .values({
          contentItemId: id,
          workspaceId: wsId,
          recordedAt: safeRecDate,
          impressions: parsed.data.impressions,
          clicks: parsed.data.clicks,
          likes: parsed.data.likes,
          comments: parsed.data.comments,
          shares: parsed.data.shares,
          saves: parsed.data.saves,
          watchTimeSec: parsed.data.watchTimeSec,
          openRatePct: parsed.data.openRatePct ?? null,
          conversions: parsed.data.conversions,
          notes: parsed.data.notes ?? '',
        })
        .returning();

      const calc = computeEngagementScore(parsed.data);
      const retained = await retainMemory({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        sourceType: 'metric',
        sourceId: id,
        memoryKind: 'experience',
        title: `Performance update: ${item.title} (${item.channel})`,
        content: `${item.format} on ${item.channel} recorded ${parsed.data.impressions} impressions, ${parsed.data.clicks} clicks, ${parsed.data.likes} likes, ${parsed.data.comments} comments, ${parsed.data.shares} shares, ${parsed.data.saves} saves, ${parsed.data.conversions} conversions${parsed.data.openRatePct != null ? `, ${parsed.data.openRatePct}% open rate` : ''}${parsed.data.watchTimeSec ? `, ${parsed.data.watchTimeSec}s avg watch time` : ''}. Weighted engagement rate: ${calc.engagementRatePct}%. ${parsed.data.notes ? `Notes: ${parsed.data.notes}` : ''}`,
        tags: [item.channel, item.format.toLowerCase(), 'performance', ...item.tags.slice(0, 3)],
        eventAt: safeRecDate,
        confidence: 0.9,
        extractWithAi: true,
      });

      res.status(201).json({
        data: {
          metric,
          engagementRatePct: calc.engagementRatePct,
          retainedMemories: retained.entries.length,
          memoryEngine: retained.engine,
        },
      });
    } catch (error) {
      console.error('POST metric failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not save engagement metrics.' } });
    }
  },
);

contentRouter.post(
  '/workspaces/:wsId/content/import',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const parsed = importContentBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid import batch.', details: formatZodError(parsed.error) },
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

      let importedCount = 0;
      let retainedCount = 0;
      for (const row of parsed.data.rows) {
        const pubDate = row.publishedAt ? new Date(row.publishedAt) : new Date();
        const safePubDate = Number.isNaN(pubDate.getTime()) ? new Date() : pubDate;

        const [item] = await db
          .insert(contentItems)
          .values({
            workspaceId: wsId,
            title: row.title,
            channel: row.channel,
            format: row.format,
            summary: row.summary,
            externalUrl: row.externalUrl || null,
            tags: row.tags,
            status: 'published',
            publishedAt: safePubDate,
            createdBy: req.appUser!.id,
          })
          .returning();

        if (!item) continue;
        importedCount += 1;

        await db.insert(engagementMetrics).values({
          contentItemId: item.id,
          workspaceId: wsId,
          recordedAt: safePubDate,
          impressions: row.impressions,
          clicks: row.clicks,
          likes: row.likes,
          comments: row.comments,
          shares: row.shares,
          saves: row.saves,
          watchTimeSec: row.watchTimeSec,
          openRatePct: row.openRatePct ?? null,
          conversions: row.conversions,
          notes: 'Bulk imported snapshot',
        });

        const calc = computeEngagementScore(row);
        const retained = await retainMemory({
          workspaceId: wsId,
          bankId: ws.hindsightBankId,
          sourceType: 'metric',
          sourceId: item.id,
          memoryKind: 'experience',
          title: `Imported ${row.channel} ${row.format}: ${row.title}`,
          content: `${row.summary} Metrics: ${row.impressions} impressions, ${row.saves} saves, ${row.clicks} clicks, ${row.conversions} conversions (${calc.engagementRatePct}% weighted engagement).`,
          tags: [row.channel, row.format.toLowerCase(), 'imported', ...row.tags.slice(0, 3)],
          eventAt: safePubDate,
          extractWithAi: false,
        });
        retainedCount += retained.entries.length;
      }

      res.status(201).json({
        data: { importedCount, retainedCount },
      });
    } catch (error) {
      console.error('POST import failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Import failed. Please review your file and try again.' } });
    }
  },
);
