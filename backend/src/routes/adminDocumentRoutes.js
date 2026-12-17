import express from 'express';
import {
  assignDocumentToStaff,
  deleteAdminDocument,
  getAdminDocumentDetail,
  getDocumentActivity,
  getDocumentSubmissions,
  inspectUploadedPdf,
  listAdminDocuments,
  reopenDocumentAssignment,
  updateDocumentRequiredFields,
  uploadDocument,
} from '../controllers/adminDocumentController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/roleMiddleware.js';
import { uploadPdfMiddleware } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.use(authenticate, requireRole('super_admin'));

router.post('/inspect', uploadPdfMiddleware.single('file'), inspectUploadedPdf);
router.post('/upload', uploadPdfMiddleware.single('file'), uploadDocument);
router.get('/', listAdminDocuments);
router.get('/:id', getAdminDocumentDetail);
router.delete('/:id', deleteAdminDocument);
router.put('/:id/required-fields', updateDocumentRequiredFields);
router.post('/:id/assign', assignDocumentToStaff);
router.get('/:id/submissions', getDocumentSubmissions);
router.get('/:id/activity', getDocumentActivity);
router.post('/:id/reopen', reopenDocumentAssignment);

export default router;
