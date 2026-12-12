import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { requireBoardPermission } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';
import {
  validateAndSanitizeImageUpload,
  validateAudioUpload,
  validateVideoUpload,
} from '../security/uploadValidation';
import type { AssetStorage } from '../storage/types';

const ALLOWED_IMAGE_MIMES = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
  ['image/svg+xml', '.svg'],
]);

const ALLOWED_AUDIO_MIMES = new Map<string, string>([
  ['audio/webm', '.webm'],
  ['audio/ogg', '.ogg'],
  ['audio/wav', '.wav'],
  ['audio/x-wav', '.wav'],
  ['audio/mpeg', '.mp3'],
  ['audio/mp4', '.m4a'],
]);

const ALLOWED_VIDEO_MIMES = new Map<string, string>([
  ['video/mp4', '.mp4'],
  ['video/webm', '.webm'],
  ['video/quicktime', '.mov'],
  ['video/ogg', '.ogv'],
]);

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB for images & audio
const MAX_VIDEO_UPLOAD_BYTES = 80 * 1024 * 1024; // 80 MB for local reference video clips

export function registerAssetRoutes(
  app: FastifyInstance,
  repo: BoardRepository,
  storage: AssetStorage
): void {
  // Upload image asset (EDITOR+)
  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/assets',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const filePart = await request.file();
      if (!filePart) {
        return reply.status(400).send({
          error: {
            code: 'MISSING_FILE',
            message: 'Multipart upload must contain a file field',
          },
        });
      }

      const baseMime = filePart.mimetype.split(';')[0]?.trim().toLowerCase() ?? '';
      const imageExt = ALLOWED_IMAGE_MIMES.get(baseMime);
      const audioExt = ALLOWED_AUDIO_MIMES.get(baseMime);
      const videoExt = ALLOWED_VIDEO_MIMES.get(baseMime);
      const ext = imageExt ?? audioExt ?? videoExt;
      if (!ext) {
        return reply.status(415).send({
          error: {
            code: 'UNSUPPORTED_MEDIA_TYPE',
            message: `Unsupported asset type "${filePart.mimetype}". Allowed: PNG, JPEG, WebP, GIF, SVG, audio, or MP4/WebM/MOV/OGV video.`,
          },
        });
      }

      const rawBuffer = await filePart.toBuffer();
      const maxAllowedBytes = videoExt ? MAX_VIDEO_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
      if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > maxAllowedBytes) {
        return reply.status(413).send({
          error: {
            code: 'FILE_TOO_LARGE',
            message: videoExt
              ? 'Video asset must be between 1 byte and 80 MB.'
              : 'Asset must be between 1 byte and 15 MB.',
          },
        });
      }

      const validated = imageExt
        ? validateAndSanitizeImageUpload(baseMime, rawBuffer)
        : audioExt
          ? validateAudioUpload(baseMime, rawBuffer)
          : validateVideoUpload(baseMime, rawBuffer);
      if (!validated.ok) {
        return reply.status(415).send({
          error: {
            code: validated.code,
            message: validated.message,
          },
        });
      }

      const buffer = validated.buffer;
      const assetId = `ast-${crypto.randomUUID().slice(0, 12)}`;
      const storageKey = `${request.params.id}/${assetId}${ext}`;
      await storage.putObject(storageKey, buffer, baseMime);

      const asset = await repo.createAsset({
        id: assetId,
        boardId: request.params.id,
        storageKey,
        fileName: filePart.filename || `upload${ext}`,
        mimeType: baseMime,
        byteSize: buffer.byteLength,
      });

      return reply.status(201).send({
        asset: {
          ...asset,
          url: `/api/v1/assets/${asset.id}`,
        },
      });
    }
  );

  // Retrieve asset (enforces board VIEWER+ access when cookie/share token checked)
  app.get<{ Params: { assetId: string } }>(
    '/api/v1/assets/:assetId',
    async (request, reply) => {
      const record = await repo.getAsset(request.params.assetId);
      if (!record) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Asset not found' },
        });
      }

      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        record.boardId,
        'VIEWER'
      );
      if (!access) return;

      const data = await storage.getObject(record.storageKey);
      if (!data) {
        return reply.status(404).send({
          error: { code: 'ASSET_MISSING', message: 'Stored file not found' },
        });
      }

      reply.header('Content-Type', record.mimeType);
      reply.header('Accept-Ranges', 'bytes');
      reply.header('Cache-Control', 'private, max-age=3600');
      reply.header('Content-Security-Policy', "sandbox; default-src 'none'");
      reply.header('Content-Disposition', 'inline');

      const rangeHeader = request.headers.range;
      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const total = data.byteLength;
        const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, '').split('-');
        const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
        const end = rawEnd
          ? Math.min(total - 1, Number.parseInt(rawEnd, 10))
          : total - 1;
        if (
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          start >= 0 &&
          start <= end &&
          start < total
        ) {
          const chunk = data.subarray(start, end + 1);
          reply.status(206);
          reply.header('Content-Range', `bytes ${start}-${end}/${total}`);
          reply.header('Content-Length', chunk.byteLength);
          return reply.send(chunk);
        }
      }

      reply.header('Content-Length', data.byteLength);
      return reply.send(data);
    }
  );
}
