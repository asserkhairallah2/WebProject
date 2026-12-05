import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { query } from './config/db.js';
import { env } from './config/env.js';
import { csrfOriginCheck } from './middleware/csrfOrigin.js';
import { apiNotFound, errorHandler } from './middleware/errorHandler.js';
import { adminRouter } from './routes/admin/admin.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { memberRouter } from './routes/member.routes.js';
import { publicRouter } from './routes/public.routes.js';
import { asyncHandler } from './utils/asyncHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '../../client');
const uploadsDir = path.resolve(__dirname, '../uploads');

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginOpenerPolicy: env.NODE_ENV === 'production',
      originAgentCluster: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
        },
      },
    })
  );

  if (env.NODE_ENV === 'development') {
    app.use(morgan('dev'));
  }

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Static uploads
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));

  // API routes
  app.use('/api', csrfOriginCheck);

  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      await query('SELECT 1');
      res.json({ data: { status: 'ok', db: 'up' } });
    })
  );

  app.use('/api/auth', authRouter);
  app.use('/api', publicRouter);
  app.use('/api', memberRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', apiNotFound);

  // Clean HTML page routes -> client/*.html
  const pageMap = {
    '/': 'index.html',
    '/books': 'books.html',
    '/book': 'book.html',
    '/categories': 'categories.html',
    '/login': 'login.html',
    '/register': 'register.html',
    '/favorites': 'favorites.html',
    '/my-borrowings': 'my-borrowings.html',
    '/profile': 'profile.html',
    '/notifications': 'notifications.html',
    '/admin': 'admin/dashboard.html',
    '/admin/dashboard': 'admin/dashboard.html',
    '/admin/books': 'admin/books.html',
    '/admin/categories': 'admin/categories.html',
    '/admin/borrowings': 'admin/borrowings.html',
    '/admin/users': 'admin/users.html',
    '/admin/admins': 'admin/admins.html',
    '/admin/settings': 'admin/settings.html',
  };

  for (const [routePath, htmlFile] of Object.entries(pageMap)) {
    app.get(routePath, (_req, res) => {
      res.sendFile(path.join(clientDir, htmlFile));
    });
  }

  // Static client assets & .html files
  app.use(
    express.static(clientDir, {
      etag: true,
      maxAge: env.NODE_ENV === 'production' ? '1h' : 0,
      setHeaders: (res) => {
        if (env.NODE_ENV !== 'production') {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  // Fallback 404 page for unknown frontend routes
  app.use((req, res) => {
    res.status(404).sendFile(path.join(clientDir, '404.html'));
  });

  app.use(errorHandler);
  return app;
}
