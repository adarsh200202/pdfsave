import mongoose from 'mongoose';
import { env, validateEnv } from './env.js';

const globalCache = globalThis.__docvaultDbCache || { conn: null, promise: null };
globalThis.__docvaultDbCache = globalCache;

/**
 * Connect to MongoDB with connection pooling/caching safe for serverless warm invocations.
 */
export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    globalCache.conn = mongoose.connection;
    return mongoose.connection;
  }

  validateEnv();

  if (!globalCache.promise) {
    mongoose.set('strictQuery', true);
    globalCache.promise = mongoose
      .connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 10000,
      })
      .then((mongooseInstance) => mongooseInstance.connection)
      .catch((err) => {
        globalCache.promise = null;
        throw err;
      });
  }

  globalCache.conn = await globalCache.promise;
  return globalCache.conn;
}

export async function disconnectDB() {
  globalCache.conn = null;
  globalCache.promise = null;
  await mongoose.disconnect();
}
