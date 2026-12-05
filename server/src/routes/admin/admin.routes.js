import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/authenticate.js';
import { uploadCoverMiddleware } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import {
  createBook,
  deleteBookCover,
  getAdminBookById,
  listAdminBooks,
  softDeleteBook,
  updateBook,
  updateBookCover,
} from '../../services/books.service.js';
import {
  approveBorrowing,
  confirmBorrowingReturn,
  getAdminBorrowingById,
  listAdminBorrowings,
  markBorrowingPickedUp,
  rejectBorrowing,
} from '../../services/borrowings.service.js';
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from '../../services/categories.service.js';
import { getSettings, updateSettings } from '../../services/settings.service.js';
import { getAdminStats } from '../../services/stats.service.js';
import {
  createStaffAdmin,
  getMemberBorrowingsForAdmin,
  getMemberDetailsForAdmin,
  listMembersForAdmin,
  listStaffAdmins,
  setMemberStatus,
  setStaffAdminStatus,
} from '../../services/users.service.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  bookBodySchema,
  categoryBodySchema,
  createAdminSchema,
  rejectNoteSchema,
  settingsBodySchema,
  statusToggleSchema,
} from '../../validators/schemas.js';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('admin', 'super_admin'));

// Dashboard stats
adminRouter.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const data = await getAdminStats();
    res.json({ data });
  })
);

// Books CRUD + cover upload
adminRouter.get(
  '/books',
  asyncHandler(async (req, res) => {
    const result = await listAdminBooks(req.query);
    res.json(result);
  })
);

adminRouter.get(
  '/books/:id',
  asyncHandler(async (req, res) => {
    const data = await getAdminBookById(req.params.id);
    res.json({ data });
  })
);

adminRouter.post(
  '/books',
  validate(bookBodySchema),
  asyncHandler(async (req, res) => {
    const data = await createBook(req.body);
    res.status(201).json({ data });
  })
);

adminRouter.put(
  '/books/:id',
  validate(bookBodySchema),
  asyncHandler(async (req, res) => {
    const data = await updateBook(req.params.id, req.body);
    res.json({ data });
  })
);

adminRouter.delete(
  '/books/:id',
  asyncHandler(async (req, res) => {
    await softDeleteBook(req.user.id, req.params.id);
    res.status(204).end();
  })
);

adminRouter.post(
  '/books/:id/cover',
  uploadCoverMiddleware,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Cover image file is required', [
        { field: 'cover', code: 'REQUIRED' },
      ]);
    }
    const coverUrl = `/uploads/covers/${req.file.filename}`;
    const data = await updateBookCover(req.params.id, coverUrl);
    res.status(201).json({ data });
  })
);

adminRouter.delete(
  '/books/:id/cover',
  asyncHandler(async (req, res) => {
    await deleteBookCover(req.params.id);
    res.status(204).end();
  })
);

// Categories CRUD
adminRouter.post(
  '/categories',
  validate(categoryBodySchema),
  asyncHandler(async (req, res) => {
    const data = await createCategory(req.body);
    res.status(201).json({ data });
  })
);

adminRouter.put(
  '/categories/:id',
  validate(categoryBodySchema),
  asyncHandler(async (req, res) => {
    const data = await updateCategory(req.params.id, req.body);
    res.json({ data });
  })
);

adminRouter.delete(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    await deleteCategory(req.params.id);
    res.status(204).end();
  })
);

// Borrowings management
adminRouter.get(
  '/borrowings',
  asyncHandler(async (req, res) => {
    const result = await listAdminBorrowings(req.query);
    res.json(result);
  })
);

adminRouter.get(
  '/borrowings/:id',
  asyncHandler(async (req, res) => {
    const data = await getAdminBorrowingById(req.params.id);
    res.json({ data });
  })
);

adminRouter.patch(
  '/borrowings/:id/approve',
  asyncHandler(async (req, res) => {
    const data = await approveBorrowing(req.user.id, req.params.id);
    res.json({ data });
  })
);

adminRouter.patch(
  '/borrowings/:id/reject',
  validate(rejectNoteSchema),
  asyncHandler(async (req, res) => {
    const data = await rejectBorrowing(req.user.id, req.params.id, req.body.note);
    res.json({ data });
  })
);

adminRouter.patch(
  '/borrowings/:id/pickup',
  asyncHandler(async (req, res) => {
    const data = await markBorrowingPickedUp(req.user.id, req.params.id);
    res.json({ data });
  })
);

adminRouter.patch(
  '/borrowings/:id/confirm-return',
  validate(rejectNoteSchema),
  asyncHandler(async (req, res) => {
    const data = await confirmBorrowingReturn(req.user.id, req.params.id, req.body.note);
    res.json({ data });
  })
);

// Users management
adminRouter.get(
  '/users',
  asyncHandler(async (req, res) => {
    const result = await listMembersForAdmin(req.query);
    res.json(result);
  })
);

adminRouter.get(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const data = await getMemberDetailsForAdmin(req.params.id);
    res.json({ data });
  })
);

adminRouter.get(
  '/users/:id/borrowings',
  asyncHandler(async (req, res) => {
    const result = await getMemberBorrowingsForAdmin(req.params.id, req.query);
    res.json(result);
  })
);

adminRouter.patch(
  '/users/:id/status',
  validate(statusToggleSchema),
  asyncHandler(async (req, res) => {
    const data = await setMemberStatus(req.user.id, req.params.id, req.body.isActive);
    res.json({ data });
  })
);

// Super Admin: Admins & Settings
adminRouter.get(
  '/admins',
  requireRole('super_admin'),
  asyncHandler(async (_req, res) => {
    const data = await listStaffAdmins();
    res.json({ data });
  })
);

adminRouter.post(
  '/admins',
  requireRole('super_admin'),
  validate(createAdminSchema),
  asyncHandler(async (req, res) => {
    const data = await createStaffAdmin(req.user.id, req.body);
    res.status(201).json({ data });
  })
);

adminRouter.patch(
  '/admins/:id/status',
  requireRole('super_admin'),
  validate(statusToggleSchema),
  asyncHandler(async (req, res) => {
    const data = await setStaffAdminStatus(req.user.id, req.params.id, req.body.isActive);
    res.json({ data });
  })
);

adminRouter.get(
  '/settings',
  requireRole('super_admin'),
  asyncHandler(async (_req, res) => {
    const data = await getSettings();
    res.json({ data });
  })
);

adminRouter.put(
  '/settings',
  requireRole('super_admin'),
  validate(settingsBodySchema),
  asyncHandler(async (req, res) => {
    const data = await updateSettings(req.user.id, req.body);
    res.json({ data });
  })
);
