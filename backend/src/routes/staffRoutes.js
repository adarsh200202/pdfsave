import express from 'express';
import {
  getStaffDocumentFields,
  getStaffEditorData,
  listStaffDocuments,
  saveStaffDraft,
  submitStaffDocument,
} from '../controllers/staffDocumentController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(authenticate, requireRole('staff'));

router.get('/documents', listStaffDocuments);
router.get('/documents/:id/fields', getStaffDocumentFields);
router.get('/documents/:id/editor', getStaffEditorData);
router.post('/documents/:id/save-draft', saveStaffDraft);
router.post('/documents/:id/submit', submitStaffDocument);

export default router;
