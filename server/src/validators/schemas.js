import { z } from 'zod';
import { isStrongPassword } from '../utils/password.js';

const strongPasswordSchema = z
  .string()
  .min(8, 'PASSWORD_TOO_SHORT')
  .max(128, 'PASSWORD_TOO_LONG')
  .refine(isStrongPassword, 'WEAK_PASSWORD');

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'INVALID_FULL_NAME').max(100, 'INVALID_FULL_NAME'),
  email: z.string().trim().email('INVALID_EMAIL').max(150).transform((v) => v.toLowerCase()),
  password: strongPasswordSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().email('INVALID_EMAIL').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'REQUIRED'),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'INVALID_FULL_NAME').max(100, 'INVALID_FULL_NAME'),
  email: z.string().trim().email('INVALID_EMAIL').max(150).transform((v) => v.toLowerCase()),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'REQUIRED'),
  newPassword: strongPasswordSchema,
});

export const createBorrowingSchema = z.object({
  bookId: z.coerce.number().int().positive('INVALID_BOOK_ID'),
  durationDays: z.coerce.number().int().min(1).max(60),
});

export const bookBodySchema = z.object({
  title: z.string().trim().min(1, 'REQUIRED').max(255),
  author: z.string().trim().min(1, 'REQUIRED').max(255),
  categoryId: z.coerce.number().int().positive('INVALID_CATEGORY'),
  isbn: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
  description: z
    .string()
    .trim()
    .max(5000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
  publisher: z
    .string()
    .trim()
    .max(150)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
  publishYear: z
    .union([z.coerce.number().int().min(500).max(new Date().getFullYear() + 1), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined || v === null ? null : Number(v))),
  pages: z
    .union([z.coerce.number().int().positive().max(20000), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined || v === null ? null : Number(v))),
  language: z.enum(['ar', 'en', 'fr', 'other']).default('en'),
  shelfLocation: z
    .string()
    .trim()
    .max(50)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
  totalCopies: z.coerce.number().int().min(0).max(1000),
  isFeatured: z.coerce.boolean().optional().default(false),
});

export const categoryBodySchema = z.object({
  name: z.string().trim().min(1, 'REQUIRED').max(80),
  nameAr: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
  icon: z
    .enum(['book', 'clock', 'spark', 'code', 'leaf', 'sun', 'heart', 'globe'])
    .optional()
    .default('book'),
  description: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
  descriptionAr: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
});

export const rejectNoteSchema = z.object({
  note: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null)),
});

export const statusToggleSchema = z.object({
  isActive: z.boolean(),
});

export const createAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'INVALID_FULL_NAME').max(100, 'INVALID_FULL_NAME'),
  email: z.string().trim().email('INVALID_EMAIL').max(150).transform((v) => v.toLowerCase()),
  password: strongPasswordSchema,
});

export const settingsBodySchema = z.object({
  maxActiveBorrowings: z.coerce.number().int().min(1).max(10),
  borrowDurationOptions: z
    .array(z.coerce.number().int().min(1).max(60))
    .min(1)
    .max(5)
    .transform((arr) => [...new Set(arr)].sort((a, b) => a - b)),
  pickupDeadlineDays: z.coerce.number().int().min(1).max(14),
  dueReminderDays: z.coerce.number().int().min(0).max(7),
});
