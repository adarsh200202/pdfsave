import express from 'express';
import {
  createStaff,
  deleteStaff,
  getStaffById,
  listStaff,
  updateStaff,
} from '../controllers/adminStaffController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(authenticate, requireRole('super_admin'));

router.post('/', createStaff);
router.get('/', listStaff);
router.get('/:id', getStaffById);
router.put('/:id', updateStaff);
router.delete('/:id', deleteStaff);

export default router;
