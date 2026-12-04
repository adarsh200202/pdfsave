import crypto from 'crypto';
import fs from 'fs/promises';
import mongoose from 'mongoose';
import path from 'path';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { ApiError } from './ApiError.js';

const SUBDIRS = ['originals', 'working', 'submitted', 'revisions'];
const GRIDFS_BUCKET_NAME = 'pdfFiles';

function isGridFsDriver() {
  return env.storageDriver === 'gridfs';
}

function normalizeStorageKey(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') {
    throw new ApiError(400, 'Invalid storage path');
  }
  const slashNormalized = relativePath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  const posixNormalized = path.posix.normalize(slashNormalized);
  if (!posixNormalized || posixNormalized === '.' || posixNormalized === '..' || posixNormalized.startsWith('../')) {
    throw new ApiError(403, 'Access to requested file path is forbidden');
  }
  return posixNormalized;
}

async function getGridFsBucket() {
  const conn = await connectDB();
  return new mongoose.mongo.GridFSBucket(conn.db, { bucketName: GRIDFS_BUCKET_NAME });
}

function isGridFsNotFoundError(err) {
  return err?.code === 'FileNotFound' || /FileNotFound|File not found/i.test(err?.message || '');
}

async function deleteGridFsDocs(bucket, files) {
  await Promise.all(
    files.map((file) =>
      bucket.delete(file._id).catch((err) => {
        if (!isGridFsNotFoundError(err)) {
          throw err;
        }
      })
    )
  );
}

/**
 * Ensure private upload directories exist when using the local disk storage driver.
 */
export async function ensureUploadDirectories() {
  if (isGridFsDriver()) {
    return;
  }
  await fs.mkdir(env.uploadsRoot, { recursive: true });
  await Promise.all(
    SUBDIRS.map((dir) => fs.mkdir(path.join(env.uploadsRoot, dir), { recursive: true }))
  );
}

export function resolvePrivateUploadPath(relativePath) {
  const safeKey = normalizeStorageKey(relativePath);
  const fullPath = path.resolve(env.uploadsRoot, ...safeKey.split('/'));
  const rootWithSep = env.uploadsRoot.endsWith(path.sep)
    ? env.uploadsRoot
    : `${env.uploadsRoot}${path.sep}`;

  if (!fullPath.startsWith(rootWithSep)) {
    throw new ApiError(403, 'Access to requested file path is forbidden');
  }
  return fullPath;
}

export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function tryReadGridFsFile(key) {
  const bucket = await getGridFsBucket();
  const files = await bucket
    .find({ filename: key })
    .sort({ uploadDate: -1 })
    .limit(1)
    .toArray();

  if (!files.length) {
    return null;
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    const downloadStream = bucket.openDownloadStream(files[0]._id);
    downloadStream.on('data', (chunk) => chunks.push(chunk));
    downloadStream.on('error', (err) => {
      if (isGridFsNotFoundError(err)) {
        resolve(null);
      } else {
        reject(err);
      }
    });
    downloadStream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

async function tryReadLocalFile(relativePath) {
  const fullPath = resolvePrivateUploadPath(relativePath);
  try {
    return await fs.readFile(fullPath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

/**
 * Store a private PDF buffer in MongoDB GridFS under normalized relativePath.
 */
export async function writeGridFsFile(relativePath, dataBuffer) {
  const key = normalizeStorageKey(relativePath);
  const bucket = await getGridFsBucket();

  const uploadedId = await new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(key, {
      metadata: { key, contentType: 'application/pdf' },
    });
    uploadStream.on('error', reject);
    uploadStream.on('finish', () => resolve(uploadStream.id));
    uploadStream.end(dataBuffer);
  });

  const staleFiles = await bucket.find({ filename: key, _id: { $ne: uploadedId } }).toArray();
  if (staleFiles.length > 0) {
    await deleteGridFsDocs(bucket, staleFiles);
  }
  return relativePath;
}

/**
 * Read a private PDF buffer directly from MongoDB GridFS, or throw 404 if missing.
 */
export async function readGridFsFile(relativePath) {
  const key = normalizeStorageKey(relativePath);
  const buffer = await tryReadGridFsFile(key);
  if (!buffer) {
    throw new ApiError(404, 'Stored PDF file not found on server');
  }
  return buffer;
}

/**
 * Delete a stored PDF from MongoDB GridFS if present.
 */
export async function deleteGridFsFileIfExists(relativePath) {
  if (!relativePath) return;
  const key = normalizeStorageKey(relativePath);
  const bucket = await getGridFsBucket();
  const files = await bucket.find({ filename: key }).toArray();
  if (files.length > 0) {
    await deleteGridFsDocs(bucket, files);
  }
}

/**
 * Store a private PDF buffer under relativePath using either MongoDB GridFS or local disk.
 */
export async function writePrivateFile(relativePath, dataBuffer) {
  if (isGridFsDriver()) {
    return writeGridFsFile(relativePath, dataBuffer);
  }

  await ensureUploadDirectories();
  const fullPath = resolvePrivateUploadPath(relativePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, dataBuffer);
  return relativePath;
}

/**
 * Read a private PDF buffer from relativePath using the active driver, with cross-driver read fallback.
 */
export async function readPrivateFile(relativePath) {
  const key = normalizeStorageKey(relativePath);

  if (isGridFsDriver()) {
    const gridBuffer = await tryReadGridFsFile(key);
    if (gridBuffer) {
      return gridBuffer;
    }
    const localFallback = await tryReadLocalFile(key);
    if (localFallback) {
      return localFallback;
    }
    throw new ApiError(404, 'Stored PDF file not found on server');
  }

  const localBuffer = await tryReadLocalFile(key);
  if (localBuffer) {
    return localBuffer;
  }

  // Fallback to GridFS when running locally against a shared MongoDB database
  if (mongoose.connection.readyState === 1) {
    const gridFallback = await tryReadGridFsFile(key);
    if (gridFallback) {
      return gridFallback;
    }
  }

  throw new ApiError(404, 'Stored PDF file not found on server');
}

export async function copyPrivateFile(sourceRelativePath, targetRelativePath) {
  const buffer = await readPrivateFile(sourceRelativePath);
  await writePrivateFile(targetRelativePath, buffer);
  return { relativePath: targetRelativePath, checksum: computeSha256(buffer) };
}

/**
 * Delete a stored PDF at relativePath if it exists in the active storage driver.
 */
export async function deletePrivateFileIfExists(relativePath) {
  if (!relativePath) return;

  if (isGridFsDriver()) {
    await deleteGridFsFileIfExists(relativePath);
    return;
  }

  try {
    const fullPath = resolvePrivateUploadPath(relativePath);
    await fs.unlink(fullPath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw err;
    }
  }
}
