import type { BoardRole, UserProfile } from '@openboard/shared';
import { hasMinBoardRole } from '@openboard/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { BoardRepository } from '../repositories/types';
import { hashToken } from './crypto';

export const SESSION_COOKIE_NAME = 'obs_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export interface AuthContext {
  user: UserProfile | null;
  sessionTokenHash: string | null;
}

export async function resolveAuthFromCookies(
  cookies: Record<string, string | undefined> | undefined,
  repo: BoardRepository
): Promise<AuthContext> {
  const rawToken = cookies?.[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { user: null, sessionTokenHash: null };
  }
  const tokenHash = hashToken(rawToken);
  const user = await repo.findUserBySessionTokenHash(tokenHash);
  if (!user) {
    return { user: null, sessionTokenHash: null };
  }
  return { user, sessionTokenHash: tokenHash };
}

export function parseCookieHeader(
  header: string | undefined
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function extractShareToken(request: FastifyRequest): string | undefined {
  const headerToken = request.headers['x-share-token'];
  if (typeof headerToken === 'string' && headerToken.trim().length > 0) {
    return headerToken.trim();
  }
  const query = request.query as Record<string, unknown> | undefined;
  if (typeof query?.share === 'string' && query.share.trim().length > 0) {
    return query.share.trim();
  }
  if (typeof query?.shareToken === 'string' && query.shareToken.trim().length > 0) {
    return query.shareToken.trim();
  }
  return undefined;
}

export async function requireAuthenticatedUser(
  request: FastifyRequest,
  reply: FastifyReply,
  repo: BoardRepository
): Promise<UserProfile | null> {
  const ctx = await resolveAuthFromCookies(request.cookies, repo);
  if (!ctx.user) {
    await reply.status(401).send({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in to continue.',
      },
    });
    return null;
  }
  return ctx.user;
}

export async function requireBoardPermission(
  request: FastifyRequest,
  reply: FastifyReply,
  repo: BoardRepository,
  boardId: string,
  requiredRole: BoardRole
): Promise<{
  user: UserProfile | null;
  role: BoardRole;
  isGuest: boolean;
} | null> {
  const ctx = await resolveAuthFromCookies(request.cookies, repo);
  const shareToken = extractShareToken(request);
  const access = await repo.resolveBoardAccess(
    boardId,
    ctx.user?.id ?? null,
    shareToken
  );

  if (!access) {
    if (!ctx.user) {
      await reply.status(401).send({
        error: {
          code: 'UNAUTHORIZED',
          message: 'This board is private. Sign in or provide a valid share link.',
        },
      });
    } else {
      await reply.status(403).send({
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have access to this board.',
        },
      });
    }
    return null;
  }

  if (!hasMinBoardRole(access.role, requiredRole)) {
    await reply.status(403).send({
      error: {
        code: 'FORBIDDEN',
        message: `This action requires ${requiredRole} permission (your role: ${access.role}).`,
      },
    });
    return null;
  }

  return {
    user: ctx.user,
    role: access.role,
    isGuest: access.isGuest,
  };
}
