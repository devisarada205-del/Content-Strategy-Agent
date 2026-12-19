import { Router } from 'express';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  memoryEntities,
  memoryEntityLinks,
  memoryEntries,
  workspaces,
  type MemoryKind,
} from '../db/schema.ts';
import { requireAuth, requireWorkspaceRole, type AuthRequest } from '../middleware/auth.ts';
import {
  formatZodError,
  MEMORY_KINDS,
  paginationSchema,
  parsePositiveIntId,
  recallMemorySchema,
  reflectMemorySchema,
  retainMemorySchema,
} from '../lib/validation.ts';
import {
  getActiveMemoryMode,
  recallMemories,
  reflectWorkspaceMemory,
  retainMemory,
} from '../lib/hindsight.ts';

export const memoryRouter = Router();

memoryRouter.get(
  '/workspaces/:wsId/memory',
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
    const kindParam = String(req.query['kind'] ?? '').trim();
    const searchParam = String(req.query['q'] ?? '').trim().toLowerCase();
    const includeSuperseded = req.query['includeSuperseded'] === 'true';

    try {
      const wsId = req.workspaceId!;
      const conditions = [eq(memoryEntries.workspaceId, wsId)];
      if (!includeSuperseded) {
        conditions.push(isNull(memoryEntries.supersededById));
      }
      if ((MEMORY_KINDS as readonly string[]).includes(kindParam)) {
        conditions.push(eq(memoryEntries.memoryKind, kindParam as MemoryKind));
      }

      const rows = await db
        .select()
        .from(memoryEntries)
        .where(and(...conditions))
        .orderBy(desc(memoryEntries.eventAt), desc(memoryEntries.id));

      const filtered = searchParam
        ? rows.filter(
            (r) =>
              r.title.toLowerCase().includes(searchParam) ||
              r.content.toLowerCase().includes(searchParam) ||
              r.tags.some((t) => t.toLowerCase().includes(searchParam)),
          )
        : rows;

      const total = filtered.length;
      const offset = (page - 1) * limit;
      const pageRows = filtered.slice(offset, offset + limit);

      const ids = pageRows.map((r) => r.id);
      const entityMap = new Map<number, string[]>();
      if (ids.length > 0) {
        const links = await db
          .select({
            memoryId: memoryEntityLinks.memoryId,
            entityName: memoryEntities.name,
          })
          .from(memoryEntityLinks)
          .innerJoin(memoryEntities, eq(memoryEntityLinks.entityId, memoryEntities.id))
          .where(inArray(memoryEntityLinks.memoryId, ids));
        for (const l of links) {
          const arr = entityMap.get(l.memoryId) ?? [];
          arr.push(l.entityName);
          entityMap.set(l.memoryId, arr);
        }
      }

      const entities = await db
        .select()
        .from(memoryEntities)
        .where(eq(memoryEntities.workspaceId, wsId))
        .orderBy(desc(memoryEntities.updatedAt))
        .limit(30);

      res.json({
        data: {
          memories: pageRows.map((m) => ({ ...m, entities: entityMap.get(m.id) ?? [] })),
          entities,
          engineMode: getActiveMemoryMode(),
        },
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch (error) {
      console.error('GET memory failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load memories.' } });
    }
  },
);

memoryRouter.post(
  '/workspaces/:wsId/memory/retain',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const parsed = retainMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid memory entry.', details: formatZodError(parsed.error) },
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

      const eventDate = parsed.data.eventAt ? new Date(parsed.data.eventAt) : new Date();
      const safeDate = Number.isNaN(eventDate.getTime()) ? new Date() : eventDate;

      const result = await retainMemory({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        sourceType: 'manual',
        memoryKind: parsed.data.memoryKind,
        title: parsed.data.title,
        content: parsed.data.content,
        tags: parsed.data.tags,
        eventAt: safeDate,
        extractWithAi: true,
      });

      res.status(201).json({ data: result });
    } catch (error) {
      console.error('POST retain failed:', error);
      res.status(502).json({
        error: {
          code: 'MEMORY_RETAIN_ERROR',
          message: error instanceof Error ? error.message : 'Unable to retain memory.',
        },
      });
    }
  },
);

memoryRouter.post(
  '/workspaces/:wsId/memory/recall',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    const parsed = recallMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid recall query.', details: formatZodError(parsed.error) },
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

      const recalled = await recallMemories({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        query: parsed.data.query,
        limit: parsed.data.limit,
        kinds: parsed.data.kinds,
        recencyDays: parsed.data.recencyDays,
        includeSuperseded: parsed.data.includeSuperseded,
      });

      res.json({ data: recalled });
    } catch (error) {
      console.error('POST recall failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to recall memories.' } });
    }
  },
);

memoryRouter.post(
  '/workspaces/:wsId/memory/reflect',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const parsed = reflectMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid reflection request.', details: formatZodError(parsed.error) },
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

      const result = await reflectWorkspaceMemory({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        focusQuestion: parsed.data.focusQuestion,
      });

      res.status(201).json({ data: result });
    } catch (error) {
      console.error('POST reflect failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to run memory reflection.';
      res.status(message.includes('Add published content') ? 400 : 502).json({
        error: { code: 'REFLECT_ERROR', message },
      });
    }
  },
);

memoryRouter.delete(
  '/workspaces/:wsId/memory/:id',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const id = parsePositiveIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid memory ID.' } });
      return;
    }

    try {
      const [deleted] = await db
        .delete(memoryEntries)
        .where(and(eq(memoryEntries.id, id), eq(memoryEntries.workspaceId, req.workspaceId!)))
        .returning({ id: memoryEntries.id });

      if (!deleted) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Memory entry not found.' } });
        return;
      }
      res.json({ data: { deleted: true, id: deleted.id } });
    } catch (error) {
      console.error('DELETE memory failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not delete memory.' } });
    }
  },
);
