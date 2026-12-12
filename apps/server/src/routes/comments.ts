import { hasMinBoardRole } from '@openboard/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireBoardPermission } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';

const createCommentSchema = z.object({
  parentId: z.string().nullable().optional(),
  targetObjectId: z.string().nullable().optional(),
  worldX: z.number().finite(),
  worldY: z.number().finite(),
  body: z.string().trim().min(1).max(2000),
});

const updateCommentSchema = z.object({
  body: z.string().trim().min(1).max(2000).optional(),
  resolved: z.boolean().optional(),
});

const toggleReactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

function resolveActorIdentity(
  request: FastifyRequest,
  user: { id: string; displayName: string; accentColor: string } | null
): { actorKey: string; authorId: string | null; authorName: string; authorColor: string } {
  if (user) {
    return {
      actorKey: user.id,
      authorId: user.id,
      authorName: user.displayName,
      authorColor: user.accentColor,
    };
  }
  const guestId =
    typeof request.headers['x-guest-id'] === 'string' &&
    request.headers['x-guest-id'].trim().length > 0
      ? request.headers['x-guest-id'].trim().slice(0, 64)
      : `ip-${request.ip}`;
  const guestName =
    typeof request.headers['x-guest-name'] === 'string' &&
    request.headers['x-guest-name'].trim().length > 0
      ? request.headers['x-guest-name'].trim().slice(0, 60)
      : 'Guest Collaborator';
  return {
    actorKey: `guest:${guestId}`,
    authorId: null,
    authorName: guestName,
    authorColor: '#0ea5e9',
  };
}

export function registerCommentRoutes(
  app: FastifyInstance,
  repo: BoardRepository
): void {
  app.get<{ Params: { id: string } }>(
    '/api/v1/boards/:id/comments',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'VIEWER'
      );
      if (!access) return;

      const actor = resolveActorIdentity(request, access.user);
      const comments = await repo.listComments(request.params.id, actor.actorKey);
      return { comments };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/comments',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'COMMENTER'
      );
      if (!access) return;

      const parsed = createCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_COMMENT',
            message: 'Invalid comment payload',
            details: parsed.error.flatten(),
          },
        });
      }

      const actor = resolveActorIdentity(request, access.user);
      const comment = await repo.createComment(request.params.id, {
        parentId: parsed.data.parentId ?? null,
        authorId: actor.authorId,
        authorName: actor.authorName,
        authorColor: actor.authorColor,
        targetObjectId: parsed.data.targetObjectId ?? null,
        worldX: parsed.data.worldX,
        worldY: parsed.data.worldY,
        body: parsed.data.body,
      });

      if (!comment) {
        return reply.status(404).send({
          error: { code: 'BOARD_NOT_FOUND', message: 'Board not found' },
        });
      }
      return reply.status(201).send({ comment });
    }
  );

  app.patch<{ Params: { id: string; commentId: string } }>(
    '/api/v1/boards/:id/comments/:commentId',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'COMMENTER'
      );
      if (!access) return;

      const parsed = updateCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_COMMENT_UPDATE',
            message: 'Invalid comment update payload',
            details: parsed.error.flatten(),
          },
        });
      }

      const actor = resolveActorIdentity(request, access.user);
      const existing = await repo.getCommentById(
        request.params.id,
        request.params.commentId,
        actor.actorKey
      );
      if (!existing) {
        return reply.status(404).send({
          error: { code: 'COMMENT_NOT_FOUND', message: 'Comment not found' },
        });
      }

      // Editing comment body requires author ownership or ADMIN+ role
      if (
        parsed.data.body !== undefined &&
        existing.authorId !== access.user?.id &&
        !hasMinBoardRole(access.role, 'ADMIN')
      ) {
        return reply.status(403).send({
          error: {
            code: 'FORBIDDEN',
            message: 'Only the comment author or board admin can edit comment text.',
          },
        });
      }

      const updated = await repo.updateComment(
        request.params.id,
        request.params.commentId,
        parsed.data,
        actor.actorKey
      );
      return { comment: updated };
    }
  );

  app.delete<{ Params: { id: string; commentId: string } }>(
    '/api/v1/boards/:id/comments/:commentId',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'COMMENTER'
      );
      if (!access) return;

      const actor = resolveActorIdentity(request, access.user);
      const existing = await repo.getCommentById(
        request.params.id,
        request.params.commentId,
        actor.actorKey
      );
      if (!existing) {
        return reply.status(404).send({
          error: { code: 'COMMENT_NOT_FOUND', message: 'Comment not found' },
        });
      }

      const isAuthor =
        access.user !== null && existing.authorId === access.user.id;
      if (!isAuthor && !hasMinBoardRole(access.role, 'ADMIN')) {
        return reply.status(403).send({
          error: {
            code: 'FORBIDDEN',
            message: 'Only the comment author or board admin can delete this comment.',
          },
        });
      }

      await repo.deleteComment(request.params.id, request.params.commentId);
      return { deleted: true, id: request.params.commentId };
    }
  );

  app.post<{ Params: { id: string; commentId: string } }>(
    '/api/v1/boards/:id/comments/:commentId/reactions',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'COMMENTER'
      );
      if (!access) return;

      const parsed = toggleReactionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_REACTION',
            message: 'Emoji is required',
          },
        });
      }

      const actor = resolveActorIdentity(request, access.user);
      const comment = await repo.toggleCommentReaction(
        request.params.id,
        request.params.commentId,
        parsed.data.emoji,
        actor.actorKey
      );
      if (!comment) {
        return reply.status(404).send({
          error: { code: 'COMMENT_NOT_FOUND', message: 'Comment not found' },
        });
      }
      return { comment };
    }
  );
}
