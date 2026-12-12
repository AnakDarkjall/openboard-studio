import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuthenticatedUser } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';

const createFolderSchema = z.object({
  name: z.string().trim().min(1, 'Folder name is required').max(120),
  color: z.string().max(24).optional(),
});

const updateFolderSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  color: z.string().max(24).optional(),
});

export function registerFolderRoutes(
  app: FastifyInstance,
  repo: BoardRepository
): void {
  app.get<{ Querystring: { workspaceId?: string } }>(
    '/api/v1/folders',
    async (request, reply) => {
      const user = await requireAuthenticatedUser(request, reply, repo);
      if (!user) return;
      const folders = await repo.listFolders(request.query.workspaceId, user.id);
      return { folders };
    }
  );

  app.get<{ Params: { workspaceId: string } }>(
    '/api/v1/workspaces/:workspaceId/folders',
    async (request, reply) => {
      const user = await requireAuthenticatedUser(request, reply, repo);
      if (!user) return;
      const folders = await repo.listFolders(request.params.workspaceId, user.id);
      return { folders };
    }
  );

  app.post<{ Params: { workspaceId: string } }>(
    '/api/v1/workspaces/:workspaceId/folders',
    async (request, reply) => {
      const user = await requireAuthenticatedUser(request, reply, repo);
      if (!user) return;

      const parsed = createFolderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid folder payload',
            details: parsed.error.flatten(),
          },
        });
      }
      const folder = await repo.createFolder(
        request.params.workspaceId,
        parsed.data.name,
        parsed.data.color
      );
      if (!folder) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Workspace not found' },
        });
      }
      return reply.status(201).send({ folder });
    }
  );

  app.patch<{ Params: { id: string } }>(
    '/api/v1/folders/:id',
    async (request, reply) => {
      const user = await requireAuthenticatedUser(request, reply, repo);
      if (!user) return;

      const parsed = updateFolderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid folder update payload',
            details: parsed.error.flatten(),
          },
        });
      }
      const folder = await repo.updateFolder(request.params.id, parsed.data);
      if (!folder) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Folder not found' },
        });
      }
      return { folder };
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/v1/folders/:id',
    async (request, reply) => {
      const user = await requireAuthenticatedUser(request, reply, repo);
      if (!user) return;

      const deleted = await repo.deleteFolder(request.params.id);
      if (!deleted) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Folder not found' },
        });
      }
      return { deleted: true, id: request.params.id };
    }
  );
}
