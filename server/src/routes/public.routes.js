import { Router } from 'express';
import { optionalAuth } from '../middleware/authenticate.js';
import { getBookDetails, getHomeData, listPublicBooks } from '../services/books.service.js';
import { listCategories } from '../services/categories.service.js';
import { getPublicStats } from '../services/stats.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const publicRouter = Router();

publicRouter.get(
  '/books/home',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const data = await getHomeData(req.user);
    res.json({ data });
  })
);

publicRouter.get(
  '/books',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const result = await listPublicBooks(req.query, req.user);
    res.json(result);
  })
);

publicRouter.get(
  '/books/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const data = await getBookDetails(req.params.id, req.user);
    res.json({ data });
  })
);

publicRouter.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const data = await listCategories();
    res.json({ data });
  })
);

publicRouter.get(
  '/stats/public',
  asyncHandler(async (_req, res) => {
    const data = await getPublicStats();
    res.json({ data });
  })
);
