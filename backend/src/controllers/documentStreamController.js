import mongoose from 'mongoose';
import Document from '../models/Document.js';
import DocumentAssignment from '../models/DocumentAssignment.js';
import DocumentRevision from '../models/DocumentRevision.js';
import { recordActivity } from '../services/auditService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { readPrivateFile } from '../utils/fileStorage.js';

function safeDownloadName(name) {
  return String(name || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
}

export const streamDocumentPdf = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid ID.');
  }

  const { version = 'auto', assignmentId, revisionId, download = '0', track = '0' } = req.query;
  const isDownload = download === '1' || download === 'true';
  const shouldTrackPreview = track === '1' || track === 'true';

  let fileRelativePath = null;
  let downloadFileName = 'document.pdf';
  let targetDocId = null;
  let targetAssignment = null;

  if (req.user.role === 'staff') {
    // Staff can ONLY stream documents assigned directly to them
    const queryFilter = {
      staffId: req.user._id,
      $or: [{ _id: id }, { documentId: id }],
    };
    if (assignmentId) {
      if (!mongoose.Types.ObjectId.isValid(assignmentId)) {
        throw new ApiError(400, 'Invalid assignmentId.');
      }
      queryFilter._id = assignmentId;
    }

    targetAssignment = await DocumentAssignment.findOne(queryFilter).populate('documentId');
    if (!targetAssignment || !targetAssignment.documentId) {
      const existsOther = await DocumentAssignment.exists({
        $or: [{ _id: id }, { documentId: id }, ...(assignmentId ? [{ _id: assignmentId }] : [])],
      });
      if (existsOther) {
        throw new ApiError(403, 'Access denied: you can only access PDFs assigned to you.');
      }
      throw new ApiError(404, 'Assigned document not found.');
    }

    targetDocId = targetAssignment.documentId._id;
    const baseName = targetAssignment.documentId.originalFileName.replace(/\.pdf$/i, '');

    if (version === 'submitted') {
      if (!targetAssignment.submittedFilePath) {
        throw new ApiError(404, 'Submitted PDF does not exist yet for this assignment.');
      }
      fileRelativePath = targetAssignment.submittedFilePath;
      downloadFileName = `${baseName}_submitted.pdf`;
    } else if (version === 'working') {
      fileRelativePath = targetAssignment.workingFilePath;
      downloadFileName = `${baseName}_working.pdf`;
    } else if (version === 'original') {
      fileRelativePath = targetAssignment.documentId.storedOriginalPath;
      downloadFileName = targetAssignment.documentId.originalFileName;
    } else {
      // auto
      if (targetAssignment.isLocked && targetAssignment.submittedFilePath) {
        fileRelativePath = targetAssignment.submittedFilePath;
        downloadFileName = `${baseName}_submitted.pdf`;
      } else {
        fileRelativePath = targetAssignment.workingFilePath;
        downloadFileName = `${baseName}_working.pdf`;
      }
    }
  } else if (req.user.role === 'super_admin') {
    if (revisionId) {
      if (!mongoose.Types.ObjectId.isValid(revisionId)) {
        throw new ApiError(400, 'Invalid revisionId.');
      }
      const rev = await DocumentRevision.findById(revisionId).populate('documentId');
      if (!rev || !rev.documentId) throw new ApiError(404, 'Revision not found.');
      fileRelativePath = rev.filePath;
      targetDocId = rev.documentId._id;
      targetAssignment = await DocumentAssignment.findById(rev.assignmentId).populate('staffId', 'name');
      downloadFileName = `${rev.documentId.originalFileName.replace(/\.pdf$/i, '')}_rev${rev.revisionNumber}.pdf`;
    } else if (assignmentId || version === 'working' || version === 'submitted') {
      const lookupId = assignmentId || id;
      if (!mongoose.Types.ObjectId.isValid(lookupId)) {
        throw new ApiError(400, 'Invalid assignmentId.');
      }
      targetAssignment = await DocumentAssignment.findOne({
        $or: [{ _id: lookupId }, { documentId: id, ...(assignmentId ? { _id: assignmentId } : {}) }],
      })
        .populate('documentId')
        .populate('staffId', 'name');

      if (!targetAssignment || !targetAssignment.documentId) {
        throw new ApiError(404, 'Assignment not found.');
      }
      targetDocId = targetAssignment.documentId._id;
      const baseName = targetAssignment.documentId.originalFileName.replace(/\.pdf$/i, '');
      const staffSlug = safeDownloadName(targetAssignment.staffId?.name || 'staff');

      if (version === 'submitted') {
        if (!targetAssignment.submittedFilePath) {
          throw new ApiError(404, 'Staff has not submitted this PDF yet.');
        }
        fileRelativePath = targetAssignment.submittedFilePath;
        downloadFileName = `${baseName}_${staffSlug}_submitted.pdf`;
      } else if (version === 'working') {
        fileRelativePath = targetAssignment.workingFilePath;
        downloadFileName = `${baseName}_${staffSlug}_working.pdf`;
      } else if (version === 'original') {
        fileRelativePath = targetAssignment.documentId.storedOriginalPath;
        downloadFileName = targetAssignment.documentId.originalFileName;
      } else {
        fileRelativePath = targetAssignment.submittedFilePath || targetAssignment.workingFilePath;
        downloadFileName = `${baseName}_${staffSlug}.pdf`;
      }
    } else {
      const doc = await Document.findById(id);
      if (!doc) {
        throw new ApiError(404, 'Document not found.');
      }
      targetDocId = doc._id;
      fileRelativePath = doc.storedOriginalPath;
      downloadFileName = doc.originalFileName;
    }
  } else {
    throw new ApiError(403, 'Unauthorized role.');
  }

  const pdfBuffer = await readPrivateFile(fileRelativePath);

  if (isDownload) {
    if (targetAssignment) {
      await DocumentAssignment.updateOne(
        { _id: targetAssignment._id },
        { $inc: { downloadCount: 1 }, $set: { lastDownloadedAt: new Date() } }
      );
    }
    await recordActivity({
      req,
      actor: req.user,
      documentId: targetDocId,
      assignmentId: targetAssignment?._id || null,
      targetStaff: targetAssignment?.staffId?._id || targetAssignment?.staffId || null,
      action: 'PDF_DOWNLOADED',
      details: `${req.user.name} downloaded ${version} PDF (${downloadFileName}).`,
      metadata: { version, fileName: downloadFileName },
    });
  } else if (shouldTrackPreview) {
    await recordActivity({
      req,
      actor: req.user,
      documentId: targetDocId,
      assignmentId: targetAssignment?._id || null,
      targetStaff: targetAssignment?.staffId?._id || targetAssignment?.staffId || null,
      action: 'PDF_PREVIEWED',
      details: `${req.user.name} previewed ${version} PDF (${downloadFileName}).`,
      metadata: { version },
    });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${isDownload ? 'attachment' : 'inline'}; filename="${safeDownloadName(downloadFileName)}"`
  );
  res.setHeader('Content-Length', String(pdfBuffer.length));
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  res.status(200).send(pdfBuffer);
});
