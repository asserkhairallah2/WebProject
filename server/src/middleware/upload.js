import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const coversDir = path.resolve(__dirname, '../../uploads/covers');
fs.mkdirSync(coversDir, { recursive: true });

const ALLOWED_MIMES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, coversDir),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIMES.get(file.mimetype) || '.jpg';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

export const uploadCoverMiddleware = multer({
  storage,
  limits: {
    fileSize: env.UPLOAD_MAX_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_MIMES.has(file.mimetype) || (ext && !ALLOWED_EXTS.has(ext))) {
      return cb(new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'Use a JPG, PNG, or WEBP image'));
    }
    cb(null, true);
  },
}).single('cover');

export function safeUnlinkCover(coverUrl) {
  if (!coverUrl || !coverUrl.startsWith('/uploads/covers/')) return;
  const filename = path.basename(coverUrl);
  const fullPath = path.join(coversDir, filename);
  if (fullPath.startsWith(coversDir)) {
    fs.unlink(fullPath, () => {});
  }
}
