import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { loadServerConfig, type ServerConfig } from './config';
import { LiveBrowserManager } from './realtime/liveBrowserManager';
import { YjsRoomManager } from './realtime/yjsServer';
import { PrismaPostgresRepository } from './repositories/prismaRepository';
import { SqliteBoardRepository } from './repositories/sqliteRepository';
import type { BoardRepository } from './repositories/types';
import { registerAiRoutes } from './routes/ai';
import { registerAssetRoutes } from './routes/assets';
import { registerAuthRoutes } from './routes/auth';
import { registerBoardRoutes } from './routes/boards';
import { registerCommentRoutes } from './routes/comments';
import { registerFolderRoutes } from './routes/folders';
import { registerSharingRoutes } from './routes/sharing';
import { registerVersionRoutes } from './routes/versions';
import { registerVotingRoutes } from './routes/voting';
import { registerWebBrowserRoutes } from './routes/webBrowser';
import { registerWorkspaceRoutes } from './routes/workspaces';
import {
  SlidingWindowRateLimiter,
  type RateLimitConfig,
} from './security/rateLimiter';
import { LocalFileAssetStorage } from './storage/localStorage';
import { S3AssetStorage } from './storage/s3Storage';
import type { AssetStorage } from './storage/types';

export interface BuildServerOptions {
  config?: Partial<ServerConfig>;
  repository?: BoardRepository;
  storage?: AssetStorage;
  logger?: boolean;
  authRateLimit?: RateLimitConfig;
}

export async function buildServer(options: BuildServerOptions = {}): Promise<{
  app: FastifyInstance;
  repo: BoardRepository;
  storage: AssetStorage;
  yjsManager: YjsRoomManager;
  liveBrowserManager: LiveBrowserManager;
}> {
  const config = loadServerConfig(options.config);

  const repo: BoardRepository =
    options.repository ??
    (config.databaseUrl &&
    (config.databaseUrl.startsWith('postgres://') ||
      config.databaseUrl.startsWith('postgresql://'))
      ? new PrismaPostgresRepository(config.databaseUrl)
      : new SqliteBoardRepository(config.sqlitePath));

  const storage: AssetStorage =
    options.storage ??
    (config.storageDriver === 's3'
      ? new S3AssetStorage(config.s3)
      : new LocalFileAssetStorage(config.localStorageDir));

  await repo.init();

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 25 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(cookie);

  await app.register(multipart, {
    limits: {
      fileSize: 80 * 1024 * 1024,
      files: 1,
    },
  });

  await app.register(websocket);

  // Security headers on every HTTP response
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    return payload;
  });

  const authRateLimiter = new SlidingWindowRateLimiter(
    options.authRateLimit ?? { maxRequests: 60, windowMs: 15 * 60 * 1000 }
  );

  const yjsManager = new YjsRoomManager(repo);
  const liveBrowserManager = new LiveBrowserManager(repo);

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    service: 'openboard-studio-server',
    database: repo.engine,
    storage: storage.driver,
    realtime: 'yjs-websocket',
    timestamp: new Date().toISOString(),
  }));

  registerAuthRoutes(app, repo, authRateLimiter);
  registerWorkspaceRoutes(app, repo);
  registerFolderRoutes(app, repo);
  registerBoardRoutes(app, repo, yjsManager);
  registerSharingRoutes(app, repo);
  registerCommentRoutes(app, repo);
  registerVotingRoutes(app, repo);
  registerVersionRoutes(app, repo, yjsManager);
  registerAiRoutes(app, repo, config.ai, yjsManager);
  registerAssetRoutes(app, repo, storage);
  registerWebBrowserRoutes(app, repo, storage);
  liveBrowserManager.registerRoutes(app);
  yjsManager.registerRoutes(app);

  app.addHook('onClose', async () => {
    await liveBrowserManager.closeAll();
    await yjsManager.flushAll();
    await repo.close();
  });

  return { app, repo, storage, yjsManager, liveBrowserManager };
}
