import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { env } from '../config/env.js';
import { ApiError } from './ApiError.js';

const SUBDIRS = ['originals', 'working', 'submitted', 'revisions'];

export async function ensureUploadDirectories() {
  await fs.mkdir(env.uploadsRoot, { recursive: true });
  await Promise.all(
    SUBDIRS.map((dir) => fs.mkdir(path.join(env.uploadsRoot, dir), { recursive: true }))
  );
}

export function resolvePrivateUploadPath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') {
    throw new ApiError(400, 'Invalid storage path');
  }
  const normalized = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(env.uploadsRoot, normalized);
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

export async function writePrivateFile(relativePath, dataBuffer) {
  await ensureUploadDirectories();
  const fullPath = resolvePrivateUploadPath(relativePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, dataBuffer);
  return relativePath;
}

export async function readPrivateFile(relativePath) {
  const fullPath = resolvePrivateUploadPath(relativePath);
  try {
    return await fs.readFile(fullPath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new ApiError(404, 'Stored PDF file not found on server');
    }
    throw err;
  }
}

export async function copyPrivateFile(sourceRelativePath, targetRelativePath) {
  const buffer = await readPrivateFile(sourceRelativePath);
  await writePrivateFile(targetRelativePath, buffer);
  return { relativePath: targetRelativePath, checksum: computeSha256(buffer) };
}

export async function deletePrivateFileIfExists(relativePath) {
  if (!relativePath) return;
  try {
    const fullPath = resolvePrivateUploadPath(relativePath);
    await fs.unlink(fullPath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw err;
    }
  }
}
