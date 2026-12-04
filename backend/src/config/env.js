import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(backendRoot, '.env') });

const parsePositiveInt = (val, fallback) => {
  const num = Number.parseInt(val, 10);
  return Number.isFinite(num) && num > 0 ? num : fallback;
};

const rawStorageDriver = String(process.env.STORAGE_DRIVER || '').trim().toLowerCase();
const defaultStorageDriver = process.env.VERCEL ? 'gridfs' : 'local';

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parsePositiveInt(process.env.PORT, 5000),
  mongodbUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  maxFileSizeMb: parsePositiveInt(process.env.MAX_FILE_SIZE_MB, 20),
  autoSeedAdmin: String(process.env.AUTO_SEED_ADMIN || 'false').toLowerCase() === 'true',
  autoSeedStaff: String(process.env.AUTO_SEED_STAFF || 'false').toLowerCase() === 'true',
  adminSeedName: process.env.ADMIN_SEED_NAME || 'Super Admin',
  adminSeedEmail: process.env.ADMIN_SEED_EMAIL || 'admin@docvault.local',
  adminSeedPassword: process.env.ADMIN_SEED_PASSWORD || '',
  staffSeedPassword: process.env.STAFF_SEED_PASSWORD || '',
  storageDriver: rawStorageDriver || defaultStorageDriver,
  backendRoot,
  uploadsRoot: process.env.UPLOADS_DIR
    ? path.resolve(process.env.UPLOADS_DIR)
    : path.join(backendRoot, 'uploads'),
};

export function validateEnv() {
  const missing = [];
  if (!env.mongodbUri) missing.push('MONGODB_URI');
  if (!env.jwtSecret || env.jwtSecret.length < 32) missing.push('JWT_SECRET (>= 32 chars)');
  if (!['local', 'gridfs'].includes(env.storageDriver)) {
    missing.push('STORAGE_DRIVER (must be "local" or "gridfs")');
  }
  if (missing.length > 0) {
    throw new Error(`Missing or invalid required environment variables: ${missing.join(', ')}`);
  }
}
