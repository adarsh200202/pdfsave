import express from 'express';
import {
  exportSubmissionReport,
  getReportsOverview,
  getStaffPerformance,
} from '../controllers/reportController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(authenticate, requireRole('super_admin'));

router.get('/overview', getReportsOverview);
router.get('/staff-performance', getStaffPerformance);
router.get('/export', exportSubmissionReport);

export default router;
