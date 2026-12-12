import type { BoardRole } from '@openboard/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireBoardPermission } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';

const assignableMemberRoleSchema = z.enum([
  'ADMIN',
  'EDITOR',
  'COMMENTER',
  'VIEWER',
]);

const shareLinkRoleSchema = z.enum(['EDITOR', 'COMMENTER', 'VIEWER']);

const inviteMemberSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  role: assignableMemberRoleSchema,
});

const updateMemberSchema = z.object({
  role: assignableMemberRoleSchema,
});

const createShareLinkSchema = z.object({
  role: shareLinkRoleSchema,
  allowGuests: z.boolean().default(true),
  expiresInHours: z.number().int().min(1).max(24 * 365).optional(),
});

export function registerSharingRoutes(
  app: FastifyInstance,
  repo: BoardRepository
): void {
  // List members & active share links (ADMIN+)
  app.get<{ Params: { id: string } }>(
    '/api/v1/boards/:id/sharing',
    async (request, reply) => {
      const auth = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'ADMIN'
      );
      if (!auth) return;

      const [members, shareLinks] = await Promise.all([
        repo.listBoardMembers(request.params.id),
        repo.listShareLinks(request.params.id),
      ]);
      return { members, shareLinks, callerRole: auth.role };
    }
  );

  // Invite or update member by email (ADMIN+)
  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/members',
    async (request, reply) => {
      const auth = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'ADMIN'
      );
      if (!auth) return;

      const parsed = inviteMemberSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid member invite.',
          },
        });
      }

      const targetUser = await repo.findUserByEmail(parsed.data.email);
      if (!targetUser) {
        return reply.status(404).send({
          error: {
            code: 'USER_NOT_FOUND',
            message: `No registered account found for ${parsed.data.email}. Share a link or ask them to register first.`,
          },
        });
      }

      const member = await repo.upsertBoardMember(
        request.params.id,
        targetUser.id,
        parsed.data.role as BoardRole
      );
      if (!member) {
        return reply.status(400).send({
          error: {
            code: 'CANNOT_MODIFY_OWNER',
            message: 'Cannot change the role of the board owner.',
          },
        });
      }

      return reply.status(201).send({ member });
    }
  );

  // Update member role (ADMIN+)
  app.patch<{ Params: { id: string; userId: string } }>(
    '/api/v1/boards/:id/members/:userId',
    async (request, reply) => {
      const auth = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'ADMIN'
      );
      if (!auth) return;

      const parsed = updateMemberSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid member role update.',
          },
        });
      }

      const member = await repo.upsertBoardMember(
        request.params.id,
        request.params.userId,
        parsed.data.role as BoardRole
      );
      if (!member) {
        return reply.status(400).send({
          error: {
            code: 'CANNOT_MODIFY_MEMBER',
            message: 'Cannot update board owner or unknown user.',
          },
        });
      }
      return { member };
    }
  );

  // Remove member (ADMIN+)
  app.delete<{ Params: { id: string; userId: string } }>(
    '/api/v1/boards/:id/members/:userId',
    async (request, reply) => {
      const auth = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'ADMIN'
      );
      if (!auth) return;

      const removed = await repo.removeBoardMember(
        request.params.id,
        request.params.userId
      );
      if (!removed) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board member not found.' },
        });
      }
      return { removed: true, userId: request.params.userId };
    }
  );

  // Create share link (ADMIN+)
  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/share-links',
    async (request, reply) => {
      const auth = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'ADMIN'
      );
      if (!auth) return;

      const parsed = createShareLinkSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid share link configuration.',
          },
        });
      }

      const expiresAt = parsed.data.expiresInHours
        ? new Date(
            Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000
          ).toISOString()
        : null;

      const shareLink = await repo.createShareLink(request.params.id, {
        role: parsed.data.role as BoardRole,
        allowGuests: parsed.data.allowGuests,
        expiresAt,
      });

      if (!shareLink) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found.' },
        });
      }
      return reply.status(201).send({ shareLink });
    }
  );

  // Revoke share link (ADMIN+)
  app.delete<{ Params: { id: string; linkId: string } }>(
    '/api/v1/boards/:id/share-links/:linkId',
    async (request, reply) => {
      const auth = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'ADMIN'
      );
      if (!auth) return;

      const revoked = await repo.revokeShareLink(
        request.params.id,
        request.params.linkId
      );
      if (!revoked) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Share link not found.' },
        });
      }
      return { revoked: true, linkId: request.params.linkId };
    }
  );
}
