import type {
  BoardFilter,
  BoardObject,
  BoardSort,
  TemplateId,
} from '@openboard/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  requireAuthenticatedUser,
  requireBoardPermission,
} from '../auth/middleware';
import type { YjsRoomManager } from '../realtime/yjsServer';
import type { BoardRepository } from '../repositories/types';

const templateIdSchema = z.enum([
  'blank',
  'brainstorming',
  'kanban-flow',
  'architecture-diagram',
  'user-journey',
  'retrospective-deck',
]);

const boardObjectBaseSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum([
      'sticky',
      'text',
      'shape',
      'connector',
      'freehand',
      'image',
      'frame',
      'doc',
      'table',
      'kanban',
      'timeline',
      'matrix',
      'prototype',
      'engage',
      'talktrack',
      'flow_node',
    ]),
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    rotation: z.number(),
    opacity: z.number(),
    zIndex: z.number(),
    locked: z.boolean(),
    groupId: z.string().nullable(),
    frameId: z.string().nullable(),
  })
  .passthrough();

const objectsRecordSchema = z.record(z.string(), boardObjectBaseSchema);

const createBoardSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{4,64}$/).optional(),
  workspaceId: z.string().min(1),
  folderId: z.string().nullable().optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  templateId: templateIdSchema.optional(),
  initialObjects: objectsRecordSchema.optional(),
});

const updateBoardSchema = z.object({
  title: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  folderId: z.string().nullable().optional(),
  isFavorite: z.boolean().optional(),
  lastOpenedAt: z.string().optional(),
});

const saveDocumentSchema = z.object({
  objects: objectsRecordSchema,
});

const importJsonSchema = z.object({
  mode: z.enum(['replace', 'append']).default('replace'),
  title: z.string().max(200).optional(),
  objects: objectsRecordSchema,
});

export function registerBoardRoutes(
  app: FastifyInstance,
  repo: BoardRepository,
  yjsManager: YjsRoomManager
): void {
  // List boards accessible to the signed-in user
  app.get<{
    Querystring: {
      workspaceId?: string;
      folderId?: string;
      filter?: BoardFilter;
      search?: string;
      sort?: BoardSort;
    };
  }>('/api/v1/boards', async (request, reply) => {
    const user = await requireAuthenticatedUser(request, reply, repo);
    if (!user) return;

    const boards = await repo.listBoards(
      {
        workspaceId: request.query.workspaceId,
        folderId: request.query.folderId,
        filter: request.query.filter,
        search: request.query.search,
        sort: request.query.sort,
      },
      user.id
    );
    return { boards };
  });

  // Create board (authenticated user becomes OWNER)
  app.post('/api/v1/boards', async (request, reply) => {
    const user = await requireAuthenticatedUser(request, reply, repo);
    if (!user) return;

    const parsed = createBoardSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid board creation payload',
          details: parsed.error.flatten(),
        },
      });
    }
    const created = await repo.createBoard({
      id: parsed.data.id,
      workspaceId: parsed.data.workspaceId,
      ownerId: user.id,
      folderId: parsed.data.folderId ?? null,
      title: parsed.data.title,
      description: parsed.data.description,
      templateId: parsed.data.templateId as TemplateId | undefined,
      initialObjects: parsed.data.initialObjects as
        | Record<string, BoardObject>
        | undefined,
    });
    return reply.status(201).send(created);
  });

  // Read board & document (VIEWER+ or valid guest share link)
  app.get<{ Params: { id: string } }>(
    '/api/v1/boards/:id',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'VIEWER'
      );
      if (!access) return;

      const found = await repo.getBoardWithDocument(request.params.id, access.role);
      if (!found) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found' },
        });
      }
      await repo.updateBoard(request.params.id, {
        lastOpenedAt: new Date().toISOString(),
      });
      return {
        ...found,
        access: {
          role: access.role,
          isGuest: access.isGuest,
        },
      };
    }
  );

  // Update board metadata (EDITOR+)
  app.patch<{ Params: { id: string } }>(
    '/api/v1/boards/:id',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = updateBoardSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid board update payload',
            details: parsed.error.flatten(),
          },
        });
      }
      const board = await repo.updateBoard(request.params.id, parsed.data);
      if (!board) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found' },
        });
      }
      return { board: { ...board, role: access.role } };
    }
  );

  // Duplicate board (VIEWER+ authenticated user duplicates into their workspace)
  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/duplicate',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'VIEWER'
      );
      if (!access) return;
      if (!access.user) {
        return reply.status(401).send({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Sign in to duplicate a shared board.',
          },
        });
      }

      const duplicated = await repo.duplicateBoard(
        request.params.id,
        access.user.id
      );
      if (!duplicated) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found' },
        });
      }
      return reply.status(201).send(duplicated);
    }
  );

  // Delete board (OWNER ONLY!)
  app.delete<{ Params: { id: string } }>(
    '/api/v1/boards/:id',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'OWNER'
      );
      if (!access) return;

      const deleted = await repo.deleteBoard(request.params.id);
      if (!deleted) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found' },
        });
      }
      yjsManager.evictRoom(request.params.id);
      return { deleted: true, id: request.params.id };
    }
  );

  // Autosave board objects document (EDITOR+)
  app.put<{ Params: { id: string } }>(
    '/api/v1/boards/:id/document',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = saveDocumentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid board document payload',
            details: parsed.error.flatten(),
          },
        });
      }
      const objects = parsed.data.objects as unknown as Record<string, BoardObject>;
      const saved = await repo.saveBoardDocument(request.params.id, objects);
      if (!saved) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found' },
        });
      }
      yjsManager.syncFromObjects(request.params.id, objects);
      return saved;
    }
  );

  // Lossless JSON board export (VIEWER+)
  app.get<{ Params: { id: string } }>(
    '/api/v1/boards/:id/export/json',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'VIEWER'
      );
      if (!access) return;

      const found = await repo.getBoardWithDocument(request.params.id, access.role);
      if (!found) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found' },
        });
      }
      const safeName =
        found.board.title.replace(/[^a-zA-Z0-9._-]+/g, '-').toLowerCase() ||
        'board';
      reply.header(
        'Content-Disposition',
        `attachment; filename="${safeName}.openboard.json"`
      );
      return {
        format: 'openboard-studio',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        board: {
          title: found.board.title,
          description: found.board.description,
          templateId: found.board.templateId,
        },
        objects: found.document.objects,
      };
    }
  );

  // Lossless JSON board import (EDITOR+)
  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/import/json',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = importJsonSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid JSON board import payload',
            details: parsed.error.flatten(),
          },
        });
      }

      const existing = await repo.getBoardWithDocument(request.params.id, access.role);
      if (!existing) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Board not found' },
        });
      }

      const incoming = parsed.data.objects as unknown as Record<string, BoardObject>;
      const merged: Record<string, BoardObject> =
        parsed.data.mode === 'replace'
          ? incoming
          : { ...existing.document.objects, ...incoming };

      const saved = await repo.saveBoardDocument(request.params.id, merged);
      if (parsed.data.title && parsed.data.mode === 'replace') {
        await repo.updateBoard(request.params.id, { title: parsed.data.title });
      }
      yjsManager.syncFromObjects(request.params.id, merged);
      return {
        importedCount: Object.keys(incoming).length,
        totalObjectCount: saved?.objectCount ?? Object.keys(merged).length,
        updatedAt: saved?.updatedAt ?? new Date().toISOString(),
        objects: merged,
      };
    }
  );
}
