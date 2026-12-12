import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuthenticatedUser } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, 'Workspace name is required').max(120),
  accentColor: z.string().max(24).optional(),
});

const renameWorkspaceSchema = z.object({
  name: z.string().trim().min(1, 'Workspace name is required').max(120),
});

export function registerWorkspaceRoutes(
  app: FastifyInstance,
  repo: BoardRepository
): void {
  app.get('/api/v1/workspaces', async (request, reply) => {
    const user = await requireAuthenticatedUser(request, reply, repo);
    if (!user) return;
    const workspaces = await repo.listWorkspaces(user.id);
    return { workspaces };
  });

  app.post('/api/v1/workspaces', async (request, reply) => {
    const user = await requireAuthenticatedUser(request, reply, repo);
    if (!user) return;

    const parsed = createWorkspaceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid workspace payload',
          details: parsed.error.flatten(),
        },
      });
    }
    const workspace = await repo.createWorkspace(
      parsed.data.name,
      parsed.data.accentColor,
      user.id
    );
    return reply.status(201).send({ workspace });
  });

  app.patch<{ Params: { id: string } }>(
    '/api/v1/workspaces/:id',
    async (request, reply) => {
      const user = await requireAuthenticatedUser(request, reply, repo);
      if (!user) return;

      const parsed = renameWorkspaceSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid workspace rename payload',
            details: parsed.error.flatten(),
          },
        });
      }
      const workspace = await repo.renameWorkspace(
        request.params.id,
        parsed.data.name
      );
      if (!workspace) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Workspace not found' },
        });
      }
      return { workspace };
    }
  );
}
