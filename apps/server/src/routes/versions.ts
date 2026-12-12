import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireBoardPermission } from '../auth/middleware';
import type { YjsRoomManager } from '../realtime/yjsServer';
import type { BoardRepository } from '../repositories/types';

const createVersionSchema = z.object({
  label: z.string().trim().max(120).optional(),
});

export function registerVersionRoutes(
  app: FastifyInstance,
  repo: BoardRepository,
  yjsManager?: YjsRoomManager
): void {
  app.get<{ Params: { id: string } }>(
    '/api/v1/boards/:id/versions',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'VIEWER'
      );
      if (!access) return;

      const versions = await repo.listBoardVersions(request.params.id);
      return { versions };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/versions',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = createVersionSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_VERSION_PAYLOAD',
            message: 'Invalid checkpoint label',
          },
        });
      }

      // Ensure live Yjs changes are flushed to DB before snapshotting
      if (yjsManager) {
        await yjsManager.flushAll();
      }

      const version = await repo.createBoardVersion(request.params.id, {
        label: parsed.data.label ?? '',
        createdByName: access.user?.displayName ?? 'Guest Editor',
      });
      if (!version) {
        return reply.status(404).send({
          error: { code: 'BOARD_NOT_FOUND', message: 'Board not found' },
        });
      }

      return reply.status(201).send({ version });
    }
  );

  app.post<{ Params: { id: string; versionId: string } }>(
    '/api/v1/boards/:id/versions/:versionId/restore',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'ADMIN'
      );
      if (!access) return;

      if (yjsManager) {
        await yjsManager.flushAll();
      }

      const restored = await repo.restoreBoardVersion(
        request.params.id,
        request.params.versionId,
        access.user?.displayName ?? 'Board Admin'
      );
      if (!restored) {
        return reply.status(404).send({
          error: { code: 'VERSION_NOT_FOUND', message: 'Version snapshot not found' },
        });
      }

      // Broadcast restored board state immediately to all live WebSocket peers
      yjsManager?.syncFromObjects(request.params.id, restored.objects);

      const versions = await repo.listBoardVersions(request.params.id);
      return {
        restoredVersion: restored.restoredVersion,
        safetySnapshot: restored.safetySnapshot,
        objects: restored.objects,
        updatedAt: restored.updatedAt,
        versions,
      };
    }
  );
}
