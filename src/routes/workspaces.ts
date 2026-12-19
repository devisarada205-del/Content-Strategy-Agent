import { Router } from 'express';
import { and, count, desc, eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from '../db/index.ts';
import {
  brandVoices,
  contentItems,
  users,
  workspaceMembers,
  workspaces,
} from '../db/schema.ts';
import { requireAuth, requireWorkspaceRole, type AuthRequest } from '../middleware/auth.ts';
import {
  addMemberSchema,
  brandVoiceSchema,
  createWorkspaceSchema,
  formatZodError,
  parsePositiveIntId,
  slugify,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
} from '../lib/validation.ts';
import { seedDemoWorkspaceData } from '../lib/seed-demo.ts';
import { retainMemory } from '../lib/hindsight.ts';

export const workspacesRouter = Router();

workspacesRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.appUser!;
    const rows = await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        industry: workspaces.industry,
        description: workspaces.description,
        hindsightBankId: workspaces.hindsightBankId,
        role: workspaceMembers.role,
        createdAt: workspaces.createdAt,
        updatedAt: workspaces.updatedAt,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(eq(workspaceMembers.userId, user.id))
      .orderBy(desc(workspaces.updatedAt));

    res.json({ data: { user, workspaces: rows } });
  } catch (error) {
    console.error('GET /api/me failed:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load profile.' } });
  }
});

workspacesRouter.get('/workspaces', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.appUser!;
    const rows = await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        industry: workspaces.industry,
        description: workspaces.description,
        hindsightBankId: workspaces.hindsightBankId,
        role: workspaceMembers.role,
        createdAt: workspaces.createdAt,
        updatedAt: workspaces.updatedAt,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(eq(workspaceMembers.userId, user.id))
      .orderBy(desc(workspaces.updatedAt));

    res.json({ data: rows });
  } catch (error) {
    console.error('GET /api/workspaces failed:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load workspaces.' } });
  }
});

workspacesRouter.post('/workspaces', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createWorkspaceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid workspace data.', details: formatZodError(parsed.error) },
    });
    return;
  }

  try {
    const user = req.appUser!;
    const suffix = crypto.randomBytes(3).toString('hex');
    const slug = `${slugify(parsed.data.name)}-${suffix}`;
    const hindsightBankId = `meridian-${slug}`;

    const [created] = await db
      .insert(workspaces)
      .values({
        name: parsed.data.name,
        slug,
        industry: parsed.data.industry,
        description: parsed.data.description ?? '',
        hindsightBankId,
        createdBy: user.id,
      })
      .returning();

    if (!created) {
      throw new Error('Workspace creation returned empty row.');
    }

    await db.insert(workspaceMembers).values({
      workspaceId: created.id,
      userId: user.id,
      role: 'owner',
    });

    let seeded = null;
    if (parsed.data.seedDemo) {
      seeded = await seedDemoWorkspaceData(created.id, user.id);
    }

    res.status(201).json({
      data: { ...created, role: 'owner', seeded },
    });
  } catch (error) {
    console.error('POST /api/workspaces failed:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not create workspace.' } });
  }
});

workspacesRouter.patch(
  '/workspaces/:wsId',
  requireAuth,
  requireWorkspaceRole('owner'),
  async (req: AuthRequest, res) => {
    const parsed = updateWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid update payload.', details: formatZodError(parsed.error) },
      });
      return;
    }

    try {
      const updates: Partial<typeof workspaces.$inferInsert> = { updatedAt: new Date() };
      if (parsed.data.name !== undefined) updates.name = parsed.data.name;
      if (parsed.data.industry !== undefined) updates.industry = parsed.data.industry;
      if (parsed.data.description !== undefined) updates.description = parsed.data.description;

      const [updated] = await db
        .update(workspaces)
        .set(updates)
        .where(eq(workspaces.id, req.workspaceId!))
        .returning();

      if (!updated) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workspace not found.' } });
        return;
      }

      res.json({ data: updated });
    } catch (error) {
      console.error('PATCH /api/workspaces/:wsId failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not update workspace.' } });
    }
  },
);

workspacesRouter.delete(
  '/workspaces/:wsId',
  requireAuth,
  requireWorkspaceRole('owner'),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(workspaces)
        .where(eq(workspaces.id, req.workspaceId!))
        .returning({ id: workspaces.id });

      if (!deleted) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workspace not found.' } });
        return;
      }

      res.json({ data: { deleted: true, id: deleted.id } });
    } catch (error) {
      console.error('DELETE /api/workspaces/:wsId failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not delete workspace.' } });
    }
  },
);

workspacesRouter.post(
  '/workspaces/:wsId/seed-demo',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    try {
      const wsId = req.workspaceId!;
      const [existingCount] = await db
        .select({ total: count() })
        .from(contentItems)
        .where(eq(contentItems.workspaceId, wsId));

      if (existingCount && existingCount.total > 0) {
        res.status(409).json({
          error: {
            code: 'ALREADY_POPULATED',
            message: 'Demo data can only be loaded into an empty workspace.',
          },
        });
        return;
      }

      const seeded = await seedDemoWorkspaceData(wsId, req.appUser!.id);
      res.status(201).json({ data: seeded });
    } catch (error) {
      console.error('POST /api/workspaces/:wsId/seed-demo failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load demo dataset.' } });
    }
  },
);

workspacesRouter.get(
  '/workspaces/:wsId/members',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: workspaceMembers.id,
          role: workspaceMembers.role,
          createdAt: workspaceMembers.createdAt,
          userId: users.id,
          email: users.email,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(workspaceMembers.userId, users.id))
        .where(eq(workspaceMembers.workspaceId, req.workspaceId!))
        .orderBy(workspaceMembers.createdAt);

      res.json({ data: rows });
    } catch (error) {
      console.error('GET members failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load team members.' } });
    }
  },
);

workspacesRouter.post(
  '/workspaces/:wsId/members',
  requireAuth,
  requireWorkspaceRole('owner'),
  async (req: AuthRequest, res) => {
    const parsed = addMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid member details.', details: formatZodError(parsed.error) },
      });
      return;
    }

    try {
      const [targetUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, parsed.data.email.toLowerCase()))
        .limit(1);

      if (!targetUser) {
        res.status(404).json({
          error: {
            code: 'USER_NOT_FOUND',
            message: 'No Meridian account found with that email yet. Ask them to sign in once first.',
          },
        });
        return;
      }

      const [membership] = await db
        .insert(workspaceMembers)
        .values({
          workspaceId: req.workspaceId!,
          userId: targetUser.id,
          role: parsed.data.role,
        })
        .onConflictDoUpdate({
          target: [workspaceMembers.workspaceId, workspaceMembers.userId],
          set: { role: parsed.data.role },
        })
        .returning();

      res.status(201).json({
        data: {
          id: membership?.id,
          role: membership?.role,
          userId: targetUser.id,
          email: targetUser.email,
          displayName: targetUser.displayName,
          avatarUrl: targetUser.avatarUrl,
        },
      });
    } catch (error) {
      console.error('POST member failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to add member.' } });
    }
  },
);

workspacesRouter.patch(
  '/workspaces/:wsId/members/:memberId',
  requireAuth,
  requireWorkspaceRole('owner'),
  async (req: AuthRequest, res) => {
    const memberId = parsePositiveIntId(String(req.params['memberId'] ?? ''));
    if (!memberId) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid member ID.' } });
      return;
    }
    const parsed = updateMemberRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid role.', details: formatZodError(parsed.error) },
      });
      return;
    }

    try {
      const [updated] = await db
        .update(workspaceMembers)
        .set({ role: parsed.data.role })
        .where(
          and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, req.workspaceId!)),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Member not found.' } });
        return;
      }
      res.json({ data: updated });
    } catch (error) {
      console.error('PATCH member failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to update role.' } });
    }
  },
);

workspacesRouter.get(
  '/workspaces/:wsId/voice',
  requireAuth,
  requireWorkspaceRole('viewer'),
  async (req: AuthRequest, res) => {
    try {
      const history = await db
        .select()
        .from(brandVoices)
        .where(eq(brandVoices.workspaceId, req.workspaceId!))
        .orderBy(desc(brandVoices.version));

      const active = history.find((v) => v.isActive) ?? history[0] ?? null;
      res.json({ data: { active, history } });
    } catch (error) {
      console.error('GET voice failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load brand voice.' } });
    }
  },
);

workspacesRouter.put(
  '/workspaces/:wsId/voice',
  requireAuth,
  requireWorkspaceRole('editor'),
  async (req: AuthRequest, res) => {
    const parsed = brandVoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid brand voice settings.', details: formatZodError(parsed.error) },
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

      const [latest] = await db
        .select({ version: brandVoices.version })
        .from(brandVoices)
        .where(eq(brandVoices.workspaceId, wsId))
        .orderBy(desc(brandVoices.version))
        .limit(1);

      const nextVersion = (latest?.version ?? 0) + 1;

      await db
        .update(brandVoices)
        .set({ isActive: false })
        .where(eq(brandVoices.workspaceId, wsId));

      const [created] = await db
        .insert(brandVoices)
        .values({
          workspaceId: wsId,
          version: nextVersion,
          toneTraits: parsed.data.toneTraits,
          targetAudience: parsed.data.targetAudience,
          contentPillars: parsed.data.contentPillars,
          prohibitedPhrases: parsed.data.prohibitedPhrases,
          exemplarCopy: parsed.data.exemplarCopy ?? '',
          isActive: true,
          createdBy: req.appUser!.id,
        })
        .returning();

      const retainResult = await retainMemory({
        workspaceId: wsId,
        bankId: ws.hindsightBankId,
        sourceType: 'voice',
        sourceId: created?.id ?? null,
        memoryKind: 'voice_rule',
        title: `Brand voice v${nextVersion}: ${parsed.data.toneTraits.slice(0, 3).join(', ')}`,
        content: `Tone traits: ${parsed.data.toneTraits.join(', ')}. Target audience: ${parsed.data.targetAudience}. Content pillars: ${parsed.data.contentPillars.join('; ')}. Avoid phrases: ${parsed.data.prohibitedPhrases.join(', ') || 'None specified'}.${parsed.data.exemplarCopy ? ` Exemplar: "${parsed.data.exemplarCopy}"` : ''}`,
        tags: ['brand voice', ...parsed.data.toneTraits.slice(0, 3).map((t) => t.toLowerCase())],
        confidence: 0.96,
        extractWithAi: false,
      });

      res.json({
        data: {
          voice: created,
          retainedMemories: retainResult.entries.length,
          memoryEngine: retainResult.engine,
        },
      });
    } catch (error) {
      console.error('PUT voice failed:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not save brand voice.' } });
    }
  },
);
