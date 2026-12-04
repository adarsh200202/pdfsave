import fs from 'fs/promises';
import mongoose from 'mongoose';
import path from 'path';
import { pathToFileURL } from 'url';
import { connectDB, disconnectDB } from '../config/db.js';
import { env, validateEnv } from '../config/env.js';
import Document from '../models/Document.js';
import DocumentAssignment from '../models/DocumentAssignment.js';
import DocumentRevision from '../models/DocumentRevision.js';
import DocumentSubmission from '../models/DocumentSubmission.js';
import { writeGridFsFile } from './fileStorage.js';

const GRIDFS_BUCKET_NAME = 'pdfFiles';
const UPLOAD_SUBDIRS = ['originals', 'working', 'submitted', 'revisions'];

function toNormalizedKey(relativePath) {
  return path.posix.normalize(String(relativePath || '').trim().replace(/\\/g, '/').replace(/^\/+/, ''));
}

async function listLocalPdfKeys() {
  const keys = [];
  for (const subdir of UPLOAD_SUBDIRS) {
    const dirPath = path.join(env.uploadsRoot, subdir);
    let entries = [];
    try {
      entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }

    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        keys.push(`${subdir}/${entry.name}`);
      }
    }
  }
  return keys;
}

/**
 * Migrate any PDF files present in local disk storage (backend/uploads) into MongoDB GridFS
 * so serverless deployments (e.g., Vercel) share the exact same stored PDF files.
 */
export async function migrateLocalFilesToGridfs({ force = false } = {}) {
  const conn = await connectDB();
  const bucket = new mongoose.mongo.GridFSBucket(conn.db, { bucketName: GRIDFS_BUCKET_NAME });

  const [docs, assignments, revisions, submissions, localDiskKeys] = await Promise.all([
    Document.find({}, 'storedOriginalPath').lean(),
    DocumentAssignment.find({}, 'workingFilePath submittedFilePath').lean(),
    DocumentRevision.find({}, 'filePath').lean(),
    DocumentSubmission.find({}, 'pdfFilePath').lean(),
    listLocalPdfKeys(),
  ]);

  const referencedKeys = new Set();
  for (const d of docs) {
    if (d.storedOriginalPath) referencedKeys.add(toNormalizedKey(d.storedOriginalPath));
  }
  for (const a of assignments) {
    if (a.workingFilePath) referencedKeys.add(toNormalizedKey(a.workingFilePath));
    if (a.submittedFilePath) referencedKeys.add(toNormalizedKey(a.submittedFilePath));
  }
  for (const r of revisions) {
    if (r.filePath) referencedKeys.add(toNormalizedKey(r.filePath));
  }
  for (const s of submissions) {
    if (s.pdfFilePath) referencedKeys.add(toNormalizedKey(s.pdfFilePath));
  }

  const allCandidateKeys = new Set([...referencedKeys, ...localDiskKeys]);
  const summary = {
    totalKeysChecked: allCandidateKeys.size,
    uploaded: [],
    alreadyInGridFs: [],
    missingEverywhere: [],
  };

  for (const key of allCandidateKeys) {
    const existing = await bucket.find({ filename: key }).sort({ uploadDate: -1 }).limit(1).toArray();
    const localPath = path.join(env.uploadsRoot, ...key.split('/'));

    let localBuffer = null;
    try {
      localBuffer = await fs.readFile(localPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }

    if (localBuffer) {
      const alreadySynced = !force && existing.length > 0 && existing[0].length === localBuffer.length;
      if (alreadySynced) {
        summary.alreadyInGridFs.push(key);
      } else {
        await writeGridFsFile(key, localBuffer);
        summary.uploaded.push({ key, bytes: localBuffer.length });
      }
      continue;
    }

    if (existing.length > 0) {
      summary.alreadyInGridFs.push(key);
    } else if (referencedKeys.has(key)) {
      summary.missingEverywhere.push(key);
    }
  }

  return summary;
}

const isMainModule =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMainModule) {
  (async () => {
    try {
      validateEnv();
      const force = process.argv.includes('--force');
      const result = await migrateLocalFilesToGridfs({ force });
      console.log('GridFS Migration Summary:', JSON.stringify(result, null, 2));
      await disconnectDB();
      process.exit(result.missingEverywhere.length > 0 ? 1 : 0);
    } catch (err) {
      console.error('GridFS migration failed:', err);
      await disconnectDB().catch(() => {});
      process.exit(1);
    }
  })();
}
