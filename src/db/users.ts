import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, workspaceMembers, type WorkspaceRole } from '../db/schema.ts';

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  avatarUrl?: string | null;
}) {
  try {
    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName?.trim() || params.email.split('@')[0] || 'Member',
        avatarUrl: params.avatarUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName?.trim() || params.email.split('@')[0] || 'Member',
          avatarUrl: params.avatarUrl ?? null,
        },
      })
      .returning();

    if (!row) {
      throw new Error('User record could not be created.');
    }
    return row;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to load your account right now. Please try again.', { cause: error });
  }
}

export async function getWorkspaceMembership(workspaceId: number, userId: number) {
  try {
    const [membership] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      )
      .limit(1);
    return membership ?? null;
  } catch (error) {
    console.error('Workspace membership check failed:', error);
    throw new Error('Unable to verify workspace access.', { cause: error });
  }
}

export function hasRequiredRole(actual: WorkspaceRole, required: WorkspaceRole): boolean {
  const rank: Record<WorkspaceRole, number> = {
    viewer: 1,
    editor: 2,
    owner: 3,
  };
  return rank[actual] >= rank[required];
}
