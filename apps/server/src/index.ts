import { buildServer } from './app';
import { loadServerConfig } from './config';

async function main(): Promise<void> {
  const config = loadServerConfig();
  const { app, repo, storage } = await buildServer({
    config,
    logger: true,
  });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: config.port, host: config.host });
  app.log.info(
    `OpenBoard Studio API listening on http://localhost:${config.port} (db=${repo.engine}, storage=${storage.driver})`
  );
}

main().catch((err) => {
  console.error('Failed to start OpenBoard Studio server:', err);
  process.exit(1);
});
