import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { workspacesRouter } from './src/routes/workspaces.ts';
import { contentRouter } from './src/routes/content.ts';
import { memoryRouter } from './src/routes/memory.ts';
import { strategiesRouter } from './src/routes/strategies.ts';
import { getActiveMemoryMode } from './src/lib/hindsight.ts';

const PORT = Number(process.env['PORT'] ?? 3000);
const IS_PROD = process.env['NODE_ENV'] === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers tuned for Vite preview and iframe embedding
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      frameguard: false,
    }),
  );

  // Origin-aware CORS
  const allowedOrigins = new Set<string>();
  if (process.env['APP_URL']) {
    try {
      allowedOrigins.add(new URL(process.env['APP_URL']).origin);
    } catch {
      // Ignore malformed env URL
    }
  }
  if (process.env['CORS_ALLOWED_ORIGINS']) {
    for (const raw of process.env['CORS_ALLOWED_ORIGINS'].split(',')) {
      const trimmed = raw.trim();
      if (trimmed) allowedOrigins.add(trimmed);
    }
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin)) return callback(null, true);
        if (!IS_PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          return callback(null, true);
        }
        try {
          const host = new URL(origin).hostname;
          if (host.endsWith('.run.app')) {
            return callback(null, true);
          }
        } catch {
          return callback(null, false);
        }
        return callback(null, false);
      },
      credentials: false,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  // Rate limiting
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } },
  });

  const aiLimiter = rateLimit({
    windowMs: 60_000,
    max: 24,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'AI_RATE_LIMITED',
        message: 'AI generation limit reached for this minute. Please wait briefly.',
      },
    },
  });

  app.use(express.json({ limit: '2mb' }));

  // Minimal structured request logger (skips static assets)
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      const start = Date.now();
      res.on('finish', () => {
        console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - start}ms`);
      });
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      data: {
        status: 'ok',
        memoryMode: getActiveMemoryMode(),
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api', apiLimiter);
  app.use('/api/workspaces/:wsId/strategies/generate', aiLimiter);
  app.use('/api/workspaces/:wsId/strategies/demo-evolution', aiLimiter);
  app.use('/api/workspaces/:wsId/memory/reflect', aiLimiter);

  app.use('/api', workspacesRouter);
  app.use('/api', contentRouter);
  app.use('/api', memoryRouter);
  app.use('/api', strategiesRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'API endpoint not found.' },
    });
  });

  // Centralized error handler (never leaks stack traces or DB internals)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
      res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'Malformed JSON request body.' },
      });
      return;
    }
    res.status(500).json({
      error: { code: 'SERVER_ERROR', message: 'An unexpected server error occurred.' },
    });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian server running on http://0.0.0.0:${PORT} (memory engine: ${getActiveMemoryMode()})`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
