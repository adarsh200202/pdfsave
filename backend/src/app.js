import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import adminDocumentRoutes from './routes/adminDocumentRoutes.js';
import adminStaffRoutes from './routes/adminStaffRoutes.js';
import authRoutes from './routes/authRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import staffRoutes from './routes/staffRoutes.js';
import { asyncHandler } from './utils/asyncHandler.js';
import { ensureUploadDirectories } from './utils/fileStorage.js';
import { ensureInitialSeed } from './utils/seedAdmin.js';

const app = express();

// Trust the first reverse proxy hop (Render, Railway, Fly.io, Nginx) for accurate rate limiting
app.set('trust proxy', 1);

const allowedOrigins = env.clientUrl
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    exposedHeaders: ['Content-Disposition'],
  })
);
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(cookieParser());

if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    service: 'DocVault API',
    timestamp: new Date().toISOString(),
  });
});

// Ensure MongoDB connection, storage setup, and optional initial seeding for serverless invocations
const ensureRuntimeReady = asyncHandler(async (_req, _res, next) => {
  await connectDB();
  await ensureUploadDirectories();
  await ensureInitialSeed();
  next();
});

app.use('/api', ensureRuntimeReady);

app.use('/api/auth', authRoutes);
app.use('/api/admin/staff', adminStaffRoutes);
app.use('/api/admin/documents', adminDocumentRoutes);
app.use('/api/admin/reports', reportRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/documents', documentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
