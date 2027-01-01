import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './apps/api/src/app.ts';
import { env } from './apps/api/src/config/env.ts';
import { logStructured } from './apps/api/src/utils/logger.ts';

async function startServer(): Promise<void> {
  const app = createApiApp({ envConfig: env });
  const port = Number(process.env.PORT) || env.WEB_PORT || 3000;

  if (env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    logStructured('info', 'RelayDesk full-stack server listening', {
      port,
      environment: env.NODE_ENV,
    });
  });
}

startServer().catch((err) => {
  logStructured('error', 'Failed to start server', {
    errorMessage: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
