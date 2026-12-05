import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function apiNotFound(_req, _res, next) {
  next(new ApiError(404, 'NOT_FOUND', 'Endpoint not found'));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details || [],
      },
    });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: {
          code: 'FILE_TOO_LARGE',
          message: `Image must be ${env.UPLOAD_MAX_MB} MB or smaller`,
          details: [],
        },
      });
    }
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: err.message,
        details: [],
      },
    });
  }

  // PostgreSQL constraint mappings
  if (err && typeof err.code === 'string') {
    if (err.code === '23505') {
      const constraint = String(err.constraint || '');
      let appCode = 'CONFLICT';
      if (constraint.includes('email')) appCode = 'EMAIL_TAKEN';
      else if (constraint.includes('isbn')) appCode = 'ISBN_TAKEN';
      else if (constraint.includes('categories')) appCode = 'CATEGORY_NAME_TAKEN';
      else if (constraint.includes('borrowings_unique_active')) appCode = 'DUPLICATE_REQUEST';

      return res.status(409).json({
        error: { code: appCode, message: 'Resource conflict', details: [] },
      });
    }
    if (err.code === '23503') {
      return res.status(409).json({
        error: { code: 'CONFLICT', message: 'Referenced record constraint violation', details: [] },
      });
    }
  }

  if (env.NODE_ENV !== 'test') {
    console.error('[Unhandled Error]', err);
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side',
      details: [],
    },
  });
}
