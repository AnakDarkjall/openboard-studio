import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AiProviderMode } from '@openboard/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../data');

export interface ServerConfig {
  port: number;
  host: string;
  corsOrigin: string;
  databaseUrl: string | undefined;
  sqlitePath: string;
  storageDriver: 'local' | 's3';
  localStorageDir: string;
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
  };
  ai: {
    enabled: boolean;
    provider: AiProviderMode;
    baseUrl: string;
    model: string;
    apiKey: string;
  };
}

export function loadServerConfig(
  overrides: Partial<ServerConfig> = {}
): ServerConfig {
  const databaseUrl = process.env.DATABASE_URL?.trim() || undefined;
  const s3Endpoint = process.env.S3_ENDPOINT?.trim() || '';
  const explicitDriver = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  const storageDriver: 'local' | 's3' =
    explicitDriver === 's3' || (explicitDriver !== 'local' && s3Endpoint.length > 0)
      ? 's3'
      : 'local';

  const rawProvider = (process.env.AI_PROVIDER ?? 'local').trim().toLowerCase();
  const validProviders: AiProviderMode[] = [
    'local',
    'gemini',
    'openrouter',
    'groq',
    'deepseek',
    'openai',
    'anthropic',
    'ollama',
    'openai-compatible',
  ];
  const aiProvider: AiProviderMode = validProviders.includes(
    rawProvider as AiProviderMode
  )
    ? (rawProvider as AiProviderMode)
    : 'local';

  return {
    port: Number(process.env.PORT) || 4000,
    host: process.env.HOST || '0.0.0.0',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    databaseUrl,
    sqlitePath:
      process.env.SQLITE_PATH || path.join(DEFAULT_DATA_DIR, 'openboard.sqlite'),
    storageDriver,
    localStorageDir:
      process.env.LOCAL_STORAGE_DIR || path.join(DEFAULT_DATA_DIR, 'uploads'),
    s3: {
      endpoint: s3Endpoint || 'http://localhost:9000',
      region: process.env.S3_REGION || 'us-east-1',
      bucket: process.env.S3_BUCKET || 'openboard-assets',
      accessKey: process.env.S3_ACCESS_KEY || 'minioadmin',
      secretKey: process.env.S3_SECRET_KEY || 'minioadmin',
    },
    ai: {
      enabled: process.env.AI_ENABLED !== 'false',
      provider: aiProvider,
      baseUrl:
        process.env.AI_BASE_URL?.trim() ||
        (aiProvider === 'ollama' ? 'http://localhost:11434' : ''),
      model:
        process.env.AI_MODEL?.trim() ||
        (aiProvider === 'ollama'
          ? 'llama3.2'
          : aiProvider === 'openai-compatible'
            ? 'gpt-4o-mini'
            : 'openboard-local-v1'),
      apiKey: process.env.AI_API_KEY?.trim() || '',
    },
    ...overrides,
  };
}
