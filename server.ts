import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from './server/db/database.ts';
import { createApiRouter } from './server/routes/api.ts';
import { isLocalOriginAllowed } from './server/middleware/security.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction =
  process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

async function startServer(): Promise<void> {
  // Ensure SQLite database & initial tables exist on boot
  getDb();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Restrict browser CORS to localhost / 127.0.0.1 / APP_URL (non-browser agents like OpenCode work without Origin)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isLocalOriginAllowed(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Google-Access-Token, X-Studio-Confirm, X-OpenCode-Agent'
    );
    if (req.method === 'OPTIONS') {
      if (origin && !isLocalOriginAllowed(origin)) {
        res.status(403).end();
        return;
      }
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api', createApiRouter());

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build não encontrado. Execute "npm run build" antes de iniciar.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Studio Analytics rodando em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar o servidor Studio Analytics:', err);
  process.exit(1);
});
