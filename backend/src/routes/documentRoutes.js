import express from 'express';
import { streamDocumentPdf } from '../controllers/documentStreamController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authenticate);
router.get('/:id/pdf', streamDocumentPdf);

export default router;
