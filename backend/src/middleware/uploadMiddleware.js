import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const MAX_BYTES = env.maxFileSizeMb * 1024 * 1024;

const storage = multer.memoryStorage();

function pdfFileFilter(_req, file, cb) {
  const isPdfMime =
    file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
  const hasPdfExt = String(file.originalname || '').toLowerCase().endsWith('.pdf');

  if (!isPdfMime && !hasPdfExt) {
    return cb(new ApiError(400, 'Only PDF (.pdf) files are allowed.'));
  }
  return cb(null, true);
}

export const uploadPdfMiddleware = multer({
  storage,
  limits: {
    fileSize: MAX_BYTES,
    files: 1,
  },
  fileFilter: pdfFileFilter,
});

export function validatePdfBuffer(buffer) {
  if (!buffer || buffer.length < 5) {
    throw new ApiError(400, 'Uploaded file is empty or corrupted.');
  }
  const header = buffer.subarray(0, 1024).toString('latin1');
  if (!header.includes('%PDF-')) {
    throw new ApiError(400, 'Invalid file content: uploaded file is not a valid PDF document.');
  }
}
