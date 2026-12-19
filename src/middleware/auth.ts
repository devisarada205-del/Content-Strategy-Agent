import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser, getWorkspaceMembership, hasRequiredRole } from '../db/users.ts';
import type { WorkspaceRole } from '../db/schema.ts';
import { parsePositiveIntId } from '../lib/validation.ts';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUser;
  workspaceId?: number;
  workspaceRole?: WorkspaceRole;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Sign in required to access this resource.' },
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Missing authentication token.' },
    });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name,
      avatarUrl: decoded.picture ?? null,
    });
    req.firebaseUser = decoded;
    req.appUser = dbUser;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({
      error: { code: 'INVALID_TOKEN', message: 'Your session expired. Please sign in again.' },
    });
  }
}

export function requireWorkspaceRole(minRole: WorkspaceRole) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const rawWsId = String(req.params['wsId'] ?? '');
    const wsId = parsePositiveIntId(rawWsId);
    if (!wsId) {
      res.status(400).json({
        error: { code: 'INVALID_ID', message: 'Invalid workspace identifier.' },
      });
      return;
    }

    if (!req.appUser) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      });
      return;
    }

    try {
      const membership = await getWorkspaceMembership(wsId, req.appUser.id);
      if (!membership) {
        res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You do not have access to this workspace.' },
        });
        return;
      }
      if (!hasRequiredRole(membership.role, minRole)) {
        res.status(403).json({
          error: {
            code: 'INSUFFICIENT_ROLE',
            message: `This action requires ${minRole} permissions in the workspace.`,
          },
        });
        return;
      }
      req.workspaceId = wsId;
      req.workspaceRole = membership.role;
      next();
    } catch (error) {
      console.error('Workspace RBAC check failed:', error);
      res.status(500).json({
        error: { code: 'SERVER_ERROR', message: 'Unable to verify workspace permissions.' },
      });
    }
  };
}
