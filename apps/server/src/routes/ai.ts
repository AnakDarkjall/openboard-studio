import type { AiActionType, AiStatusInfo } from '@openboard/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  buildLocalDocumentOutline,
  parseUploadedDocument,
} from '../ai/documentParser';
import { executeDocumentVisualization } from '../ai/documentVisualizer';
import { executeFlowStep } from '../ai/flowExecutor';
import { executeBoardAiAction } from '../ai/providerAdapter';
import { requireBoardPermission } from '../auth/middleware';
import type { ServerConfig } from '../config';
import type { YjsRoomManager } from '../realtime/yjsServer';
import type { BoardRepository } from '../repositories/types';

const ALL_ACTIONS: AiActionType[] = [
  'mindmap',
  'stickies',
  'summarize',
  'flowchart',
  'cluster',
];

const providerOverrideSchema = z
  .object({
    mode: z.enum([
      'local',
      'gemini',
      'openrouter',
      'groq',
      'deepseek',
      'openai',
      'anthropic',
      'ollama',
      'openai-compatible',
    ]),
    baseUrl: z.string().max(300).optional(),
    model: z.string().max(120).optional(),
    apiKey: z.string().max(300).optional(),
  })
  .optional();

const aiGenerateSchema = z.object({
  action: z.enum(['mindmap', 'stickies', 'summarize', 'flowchart', 'cluster']),
  prompt: z.string().max(4000).optional(),
  centerX: z.number().finite().optional(),
  centerY: z.number().finite().optional(),
  selectedIds: z.array(z.string().max(120)).max(500).optional(),
  providerOverride: providerOverrideSchema,
});

const flowExecuteSchema = z.object({
  stepTitle: z.string().max(160).optional(),
  prompt: z.string().min(1).max(4000),
  outputFormat: z.enum([
    'doc',
    'table',
    'kanban',
    'timeline',
    'matrix',
    'prototype',
    'stickies',
    'flowchart',
    'mindmap',
    'summary',
  ]),
  upstreamContext: z.array(z.string().max(2000)).max(25).optional(),
  anchorX: z.number().finite(),
  anchorY: z.number().finite(),
  providerOverride: providerOverrideSchema,
});

const parseDocumentJsonSchema = z.object({
  title: z.string().max(160).optional(),
  text: z.string().min(1).max(60_000),
  depth: z.enum(['brief', 'standard', 'detailed']).optional(),
});

const documentOutlineSchema = z.object({
  title: z.string().min(1).max(160),
  overview: z.string().max(2000),
  keyTakeaways: z.array(z.string().max(400)).max(12),
  actionItems: z.array(z.string().max(400)).max(12),
  branches: z
    .array(
      z.object({
        label: z.string().min(1).max(120),
        summary: z.string().max(400).optional(),
        children: z.array(z.string().max(300)).max(8),
      })
    )
    .min(1)
    .max(10),
});

const visualizeDocumentSchema = z.object({
  title: z.string().max(160).optional(),
  text: z.string().min(1).max(60_000),
  style: z.enum([
    'radial-mindmap',
    'tree-mindmap',
    'visual-summary',
    'study-cards',
  ]),
  depth: z.enum(['brief', 'standard', 'detailed']).optional(),
  centerX: z.number().finite().optional(),
  centerY: z.number().finite().optional(),
  providerOverride: providerOverrideSchema,
  prebuiltOutline: documentOutlineSchema.optional(),
});

const MAX_DOC_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export function registerAiRoutes(
  app: FastifyInstance,
  repo: BoardRepository,
  aiConfig: ServerConfig['ai'],
  yjsManager?: YjsRoomManager
): void {
  app.get('/api/v1/ai/status', async (): Promise<AiStatusInfo> => ({
    enabled: aiConfig.enabled,
    defaultProvider: aiConfig.provider,
    configuredModel: aiConfig.model,
    externalEndpointConfigured:
      aiConfig.provider !== 'local' && aiConfig.baseUrl.length > 0,
    supportedActions: ALL_ACTIONS,
  }));

  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/ai/generate',
    async (request, reply) => {
      if (!aiConfig.enabled) {
        return reply.status(503).send({
          error: {
            code: 'AI_DISABLED',
            message: 'Optional AI features are disabled on this server.',
          },
        });
      }

      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = aiGenerateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_AI_REQUEST',
            message: 'Invalid AI generation payload.',
            details: parsed.error.flatten(),
          },
        });
      }

      if (yjsManager) {
        await yjsManager.flushAll();
      }

      const boardData = await repo.getBoardWithDocument(
        request.params.id,
        access.role
      );
      if (!boardData) {
        return reply.status(404).send({
          error: { code: 'BOARD_NOT_FOUND', message: 'Board not found.' },
        });
      }

      return executeBoardAiAction(
        parsed.data,
        boardData.document.objects,
        aiConfig
      );
    }
  );

  // Parse uploaded PDF / DOCX / MD / TXT or pasted text into a structured Document Preview
  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/ai/parse-document',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      if (request.isMultipart()) {
        const filePart = await request.file();
        if (!filePart) {
          return reply.status(400).send({
            error: {
              code: 'MISSING_FILE',
              message: 'Please attach a PDF, DOCX, Markdown, or TXT file.',
            },
          });
        }
        const buffer = await filePart.toBuffer();
        if (buffer.byteLength === 0 || buffer.byteLength > MAX_DOC_UPLOAD_BYTES) {
          return reply.status(413).send({
            error: {
              code: 'FILE_TOO_LARGE',
              message: 'Document must be between 1 byte and 15 MB.',
            },
          });
        }
        const parsed = await parseUploadedDocument({
          fileName: filePart.filename || 'document.txt',
          mimeType: filePart.mimetype || 'application/octet-stream',
          buffer,
        });
        if (!parsed.ok) {
          return reply.status(parsed.statusCode).send({
            error: { code: parsed.code, message: parsed.message },
          });
        }
        return parsed.preview;
      }

      const jsonParsed = parseDocumentJsonSchema.safeParse(request.body);
      if (!jsonParsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_DOCUMENT_TEXT',
            message: 'Provide text content to parse.',
            details: jsonParsed.error.flatten(),
          },
        });
      }

      const text = jsonParsed.data.text.trim();
      const title = jsonParsed.data.title?.trim() || 'Pasted Notes';
      const outline = buildLocalDocumentOutline(
        text,
        jsonParsed.data.depth ?? 'standard',
        title
      );
      return {
        fileName: title,
        fileKind: 'text',
        wordCount: text.split(/\s+/).length,
        charCount: text.length,
        truncated: false,
        extractedText: text,
        detectedOutline: outline,
      };
    }
  );

  // Convert parsed PDF/DOCX/Text into Radial Mind Map, Horizontal Tree, Visual Summary, or Study Cards
  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/ai/visualize-document',
    async (request, reply) => {
      if (!aiConfig.enabled) {
        return reply.status(503).send({
          error: {
            code: 'AI_DISABLED',
            message: 'Optional AI features are disabled on this server.',
          },
        });
      }

      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = visualizeDocumentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_VISUALIZE_REQUEST',
            message: 'Invalid Document Visualization payload.',
            details: parsed.error.flatten(),
          },
        });
      }

      if (yjsManager) {
        await yjsManager.flushAll();
      }

      const boardData = await repo.getBoardWithDocument(
        request.params.id,
        access.role
      );
      if (!boardData) {
        return reply.status(404).send({
          error: { code: 'BOARD_NOT_FOUND', message: 'Board not found.' },
        });
      }

      return executeDocumentVisualization(
        parsed.data,
        boardData.document.objects,
        aiConfig
      );
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/flows/execute',
    async (request, reply) => {
      if (!aiConfig.enabled) {
        return reply.status(503).send({
          error: {
            code: 'AI_DISABLED',
            message: 'Optional AI features are disabled on this server.',
          },
        });
      }

      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = flowExecuteSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'INVALID_FLOW_REQUEST',
            message: 'Invalid Visual Flow execution payload.',
            details: parsed.error.flatten(),
          },
        });
      }

      if (yjsManager) {
        await yjsManager.flushAll();
      }

      const boardData = await repo.getBoardWithDocument(
        request.params.id,
        access.role
      );
      if (!boardData) {
        return reply.status(404).send({
          error: { code: 'BOARD_NOT_FOUND', message: 'Board not found.' },
        });
      }

      return executeFlowStep(
        parsed.data,
        boardData.document.objects,
        aiConfig
      );
    }
  );
}
