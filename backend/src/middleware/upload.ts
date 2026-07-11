import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import type { Request } from 'express';

/**
 * Shared avatar-upload middleware for the profile switcher.
 *
 * Photos are stored on disk (not base64 in the DB — keeps rows small and lets
 * express.static/nginx serve them directly) under backend/uploads/avatars/.
 * The directory is a sibling of dist/, so the rsync deploy (which only targets
 * dist/) never wipes it; we mkdir it at import time so a fresh server has it.
 *
 * Filenames are a fresh UUID + safe extension — never the client-supplied
 * name — to avoid path traversal. Only jpeg/png/webp, max 2MB.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// __dirname is backend/dist/middleware (compiled) or backend/src/middleware
// (tsx dev). uploads/ lives at backend/uploads in both — walk up to backend/.
export const AVATARS_DIR = path.resolve(__dirname, '..', '..', 'uploads', 'avatars');

// Ensure the directory exists before multer tries to write into it.
fs.mkdirSync(AVATARS_DIR, { recursive: true });

/** Public URL path a stored file is reachable at (see server.ts static mount). */
export const avatarPublicPath = (filename: string): string => `/api/uploads/avatars/${filename}`;

const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME[file.mimetype] ?? '.jpg';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  if (ALLOWED_MIME[file.mimetype]) {
    cb(null, true);
  } else {
    cb(new Error('Formato no permitido. Usa JPG, PNG o WebP.'));
  }
};

export const uploadAvatar = multer({
  storage,
  fileFilter,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 }, // 2MB, single file
}).single('avatar');

/**
 * Deletes a previously stored avatar file, given the public path we saved in
 * the DB. No-ops (and never throws) if the path isn't one of ours or the file
 * is already gone — avatar cleanup must never break the request.
 */
export const deleteAvatarFile = (publicPath: string | null | undefined): void => {
  if (!publicPath) return;
  const prefix = '/api/uploads/avatars/';
  if (!publicPath.startsWith(prefix)) return; // external URL or unexpected shape
  const filename = path.basename(publicPath.slice(prefix.length));
  fs.promises.unlink(path.join(AVATARS_DIR, filename)).catch(() => {
    /* already gone or not ours — ignore */
  });
};
