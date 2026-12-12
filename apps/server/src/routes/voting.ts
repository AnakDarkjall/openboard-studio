import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireBoardPermission } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';

const createVotingSessionSchema = z.object({
  title: z.string().trim().min(1).max(120).default('Team Dot Voting'),
  votesPerUser: z.number().int().min(1).max(20).default(3),
  isAnonymous: z.boolean().default(false),
});

const castVoteSchema = z.object({
  targetObjectId: z.string().min(1).max(120),
  action: z.enum(['add', 'remove', 'toggle']).default('toggle'),
});

function resolveVoterKey(
  request: FastifyRequest,
  userId: string | null
): string {
  if (userId) return userId;
  const guestId =
    typeof request.headers['x-guest-id'] === 'string' &&
    request.headers['x-guest-id'].trim().length > 0
      ? request.headers['x-guest-id'].trim().slice(0, 64)
      : `ip-${request.ip}`;
  return `guest:${guestId}`;
}

export function registerVotingRoutes(
  app: FastifyInstance,
  repo: BoardRepository
): void {
  app.get<{ Params: { id: string } }>(
    '/api/v1/boards/:id/voting',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'VIEWER'
      );
      if (!access) return;

      const voterKey = resolveVoterKey(request, access.user?.id ?? null);
      const sessions = await repo.listVotingSessions(request.params.id, voterKey);
      const activeSession =
        sessions.find((s) => s.status === 'active') ?? null;
      return { activeSession, sessions };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/voting',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = createVotingSessionSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_VOTING_SESSION',
            message: 'Invalid voting session configuration',
            details: parsed.error.flatten(),
          },
        });
      }

      const voterKey = resolveVoterKey(request, access.user?.id ?? null);
      const session = await repo.createVotingSession(
        request.params.id,
        {
          title: parsed.data.title,
          votesPerUser: parsed.data.votesPerUser,
          isAnonymous: parsed.data.isAnonymous,
          createdBy: access.user?.id ?? null,
        },
        voterKey
      );
      if (!session) {
        return reply.status(404).send({
          error: { code: 'BOARD_NOT_FOUND', message: 'Board not found' },
        });
      }
      return reply.status(201).send({ session });
    }
  );

  app.post<{ Params: { id: string; sessionId: string } }>(
    '/api/v1/boards/:id/voting/:sessionId/vote',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'COMMENTER'
      );
      if (!access) return;

      const parsed = castVoteSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_VOTE',
            message: 'targetObjectId is required',
            details: parsed.error.flatten(),
          },
        });
      }

      const voterKey = resolveVoterKey(request, access.user?.id ?? null);
      const result = await repo.castVote(
        request.params.id,
        request.params.sessionId,
        parsed.data.targetObjectId,
        voterKey,
        parsed.data.action
      );

      if (!result.ok) {
        if (result.code === 'NOT_FOUND') {
          return reply.status(404).send({
            error: { code: 'SESSION_NOT_FOUND', message: 'Voting session not found' },
          });
        }
        if (result.code === 'SESSION_CLOSED') {
          return reply.status(409).send({
            error: { code: 'SESSION_CLOSED', message: 'This voting session is already closed.' },
          });
        }
        return reply.status(409).send({
          error: {
            code: 'VOTE_LIMIT_REACHED',
            message: 'You have used all your votes for this session.',
          },
        });
      }

      return { session: result.session, added: result.added };
    }
  );

  app.post<{ Params: { id: string; sessionId: string } }>(
    '/api/v1/boards/:id/voting/:sessionId/close',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const voterKey = resolveVoterKey(request, access.user?.id ?? null);
      const session = await repo.closeVotingSession(
        request.params.id,
        request.params.sessionId,
        voterKey
      );
      if (!session) {
        return reply.status(404).send({
          error: { code: 'SESSION_NOT_FOUND', message: 'Voting session not found' },
        });
      }
      return { session };
    }
  );
}
