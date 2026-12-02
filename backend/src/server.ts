import Fastify from 'fastify';
import cors from '@fastify/cors';
import { registerAiRoutes } from './ai-invoice/ai.routes.js';
import { registerPosRoutes } from './zoho-pos/pos.routes.js';
import { startZohoWatcherDaemon } from './zoho-pos/zoho-watcher.service.js';

async function main() {
  const app = Fastify({ logger: true, bodyLimit: 10 * 1024 * 1024 });

  await app.register(cors, {
    origin: true,
  });

  app.get('/health', async () => ({
    status: 'ok',
    service: 'quickshelf-build-2036-demo',
    modules: ['zoho-pos-sync', 'ai-invoice-ocr', 'prc-04-guardrails'],
  }));

  await registerPosRoutes(app);
  await registerAiRoutes(app);

  startZohoWatcherDaemon();

  const port = Number(process.env.PORT || 3000);
  await app.listen({ port, host: '0.0.0.0' });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
