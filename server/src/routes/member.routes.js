import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import {
  cancelMyBorrowing,
  createBorrowRequest,
  getBorrowingOptions,
  listMyBorrowings,
  requestReturnMyBorrowing,
} from '../services/borrowings.service.js';
import {
  addBookToFavorites,
  listUserFavorites,
  removeBookFromFavorites,
} from '../services/favorites.service.js';
import {
  getUnreadNotificationCount,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notifications.service.js';
import {
  changeUserPassword,
  getUserProfile,
  updateUserProfile,
} from '../services/users.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  changePasswordSchema,
  createBorrowingSchema,
  updateProfileSchema,
} from '../validators/schemas.js';

export const memberRouter = Router();

// Favorites (member only)
memberRouter.get(
  '/favorites',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const result = await listUserFavorites(req.user.id, req.query);
    res.json(result);
  })
);

memberRouter.post(
  '/favorites/:bookId',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    await addBookToFavorites(req.user.id, req.params.bookId);
    res.status(201).json({ data: { ok: true } });
  })
);

memberRouter.delete(
  '/favorites/:bookId',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    await removeBookFromFavorites(req.user.id, req.params.bookId);
    res.status(204).end();
  })
);

// Borrowings (member only)
memberRouter.get(
  '/borrowings/options',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const data = await getBorrowingOptions(req.user.id);
    res.json({ data });
  })
);

memberRouter.get(
  '/borrowings/me',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const result = await listMyBorrowings(req.user.id, req.query);
    res.json(result);
  })
);

memberRouter.post(
  '/borrowings',
  authenticate,
  requireRole('user'),
  validate(createBorrowingSchema),
  asyncHandler(async (req, res) => {
    const data = await createBorrowRequest(req.user.id, req.body);
    res.status(201).json({ data });
  })
);

memberRouter.patch(
  '/borrowings/:id/cancel',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const data = await cancelMyBorrowing(req.user.id, req.params.id);
    res.json({ data });
  })
);

memberRouter.patch(
  '/borrowings/:id/request-return',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const data = await requestReturnMyBorrowing(req.user.id, req.params.id);
    res.json({ data });
  })
);

// Profile (any logged-in user)
memberRouter.get(
  '/users/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const data = await getUserProfile(req.user.id);
    res.json({ data });
  })
);

memberRouter.put(
  '/users/me',
  authenticate,
  validate(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const user = await updateUserProfile(req.user.id, req.body);
    res.json({ data: { user } });
  })
);

memberRouter.put(
  '/users/me/password',
  authenticate,
  validate(changePasswordSchema),
  asyncHandler(async (req, res) => {
    await changeUserPassword(req.user.id, req.body);
    res.json({ data: { ok: true } });
  })
);

// Notifications (member only)
memberRouter.get(
  '/notifications',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const result = await listUserNotifications(req.user.id, req.query);
    res.json(result);
  })
);

memberRouter.get(
  '/notifications/unread-count',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const data = await getUnreadNotificationCount(req.user.id);
    res.json({ data });
  })
);

memberRouter.patch(
  '/notifications/read-all',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    await markAllNotificationsRead(req.user.id);
    res.status(204).end();
  })
);

memberRouter.patch(
  '/notifications/:id/read',
  authenticate,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    await markNotificationRead(req.user.id, req.params.id);
    res.status(204).end();
  })
);
