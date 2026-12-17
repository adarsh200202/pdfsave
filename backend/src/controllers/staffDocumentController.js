import mongoose from 'mongoose';
import Document from '../models/Document.js';
import DocumentAssignment from '../models/DocumentAssignment.js';
import DocumentField from '../models/DocumentField.js';
import DocumentRevision from '../models/DocumentRevision.js';
import DocumentSubmission from '../models/DocumentSubmission.js';
import {
  buildSubmissionFieldValues,
  computeFieldDiffs,
  countFilledFields,
  isValueFilled,
  syncAssignmentFieldRecords,
} from '../services/assignmentSyncService.js';
import { recordActivity } from '../services/auditService.js';
import { generateUpdatedPdfBuffer } from '../services/pdfService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  computeSha256,
  readPrivateFile,
  writePrivateFile,
} from '../utils/fileStorage.js';

async function resolveStaffAssignment(id, staffId) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document or assignment ID.');
  }

  const assignment = await DocumentAssignment.findOne({
    staffId,
    $or: [{ _id: id }, { documentId: id }],
  })
    .populate('documentId')
    .populate('reopenedBy', 'name email');

  if (!assignment) {
    // Check if document/assignment exists at all to return clear 403 vs 404
    const existsAny = await DocumentAssignment.exists({ $or: [{ _id: id }, { documentId: id }] });
    if (existsAny) {
      throw new ApiError(403, 'You are not authorized to access this document.');
    }
    throw new ApiError(404, 'Assigned document not found.');
  }

  return assignment;
}

export const listStaffDocuments = asyncHandler(async (req, res) => {
  const { q = '', status = 'all', page = 1, limit = 15 } = req.query;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 15));

  const allAssignments = await DocumentAssignment.find({ staffId: req.user._id })
    .populate('documentId')
    .populate('assignedBy', 'name email')
    .populate('reopenedBy', 'name email')
    .sort({ assignedAt: -1 })
    .lean();

  const stats = {
    totalAssigned: allAssignments.length,
    pending: allAssignments.filter((a) => ['pending', 'in_progress', 'reopened'].includes(a.status)).length,
    inProgress: allAssignments.filter((a) => a.status === 'in_progress').length,
    completed: allAssignments.filter((a) => ['submitted', 'locked'].includes(a.status)).length,
    reopened: allAssignments.filter((a) => a.status === 'reopened').length,
  };

  let filtered = allAssignments.filter((a) => a.documentId);
  if (status && status !== 'all') {
    if (status === 'submitted' || status === 'completed') {
      filtered = filtered.filter((a) => ['submitted', 'locked'].includes(a.status));
    } else if (status === 'awaiting') {
      filtered = filtered.filter((a) => ['pending', 'in_progress', 'reopened'].includes(a.status));
    } else {
      filtered = filtered.filter((a) => a.status === status);
    }
  }

  const search = String(q).trim().toLowerCase();
  if (search) {
    filtered = filtered.filter(
      (a) =>
        a.documentId?.title?.toLowerCase().includes(search) ||
        a.documentId?.originalFileName?.toLowerCase().includes(search) ||
        a.instructions?.toLowerCase().includes(search)
    );
  }

  const total = filtered.length;
  const pagedAssignments = filtered.slice((pageNum - 1) * limitNum, pageNum * limitNum);
  const pagedDocIds = [...new Set(pagedAssignments.map((a) => a.documentId._id))];

  const requiredMasterFields = pagedDocIds.length
    ? await DocumentField.find({
        documentId: { $in: pagedDocIds },
        scope: 'master',
        isRequired: true,
      })
        .select('documentId fieldName fieldLabel fieldType pageNumber isReadOnly sortOrder')
        .sort({ sortOrder: 1 })
        .lean()
    : [];

  const reqFieldsByDoc = new Map();
  for (const f of requiredMasterFields) {
    const key = f.documentId.toString();
    if (!reqFieldsByDoc.has(key)) reqFieldsByDoc.set(key, []);
    reqFieldsByDoc.get(key).push(f);
  }

  const paged = pagedAssignments.map((a) => {
    const docRequiredFields = reqFieldsByDoc.get(a.documentId._id.toString()) || [];
    const reqSummary = docRequiredFields.map((f) => ({
      fieldName: f.fieldName,
      fieldLabel: f.fieldLabel || f.fieldName,
      fieldType: f.fieldType,
      pageNumber: f.pageNumber,
      isFilled: isValueFilled(a.draftValues?.[f.fieldName], f.fieldType),
    }));
    const requiredFilledCount = reqSummary.filter((rf) => rf.isFilled).length;

    return {
      _id: a._id,
      documentId: a.documentId._id,
      document: {
        _id: a.documentId._id,
        title: a.documentId.title,
        description: a.documentId.description,
        originalFileName: a.documentId.originalFileName,
        pageCount: a.documentId.pageCount,
        isEditableAcroForm: a.documentId.isEditableAcroForm,
        allowOverlayMode: a.documentId.allowOverlayMode,
        editabilityStatus: a.documentId.editabilityStatus,
        detectedFieldCount: a.documentId.detectedFieldCount,
      },
      assignedBy: a.assignedBy,
      assignedAt: a.assignedAt,
      dueDate: a.dueDate,
      instructions: a.instructions || a.documentId.instructions,
      status: a.status,
      isLocked: a.isLocked,
      filledFieldsCount: a.filledFieldsCount,
      totalFieldsCount: a.totalFieldsCount,
      requiredFieldsCount: reqSummary.length,
      requiredFilledCount,
      requiredFields: reqSummary,
      currentRevision: a.currentRevision,
      lastSavedAt: a.lastSavedAt,
      submittedAt: a.submittedAt,
      lockedAt: a.lockedAt,
      reopenedAt: a.reopenedAt,
      reopenedBy: a.reopenedBy,
      reopenReason: a.reopenReason,
      reopenCount: a.reopenCount,
      hasSubmittedFile: Boolean(a.submittedFilePath),
    };
  });

  res.status(200).json({
    success: true,
    stats,
    items: paged,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

export const getStaffDocumentFields = asyncHandler(async (req, res) => {
  const assignment = await resolveStaffAssignment(req.params.id, req.user._id);
  const doc = assignment.documentId;

  const [masterFields, fieldStates] = await Promise.all([
    DocumentField.find({ documentId: doc._id, scope: 'master' }).sort({ sortOrder: 1 }).lean(),
    DocumentField.find({ assignmentId: assignment._id, scope: 'assignment' })
      .sort({ sortOrder: 1 })
      .lean(),
  ]);

  res.status(200).json({
    success: true,
    assignment: {
      ...assignment.toJSON(),
      hasSubmittedFile: Boolean(assignment.submittedFilePath),
      document: doc.toJSON(),
    },
    masterFields,
    fieldStates,
  });
});

export const getStaffEditorData = asyncHandler(async (req, res) => {
  const assignment = await resolveStaffAssignment(req.params.id, req.user._id);
  const doc = assignment.documentId;

  const [masterFields, assignmentFields, revisions] = await Promise.all([
    DocumentField.find({ documentId: doc._id, scope: 'master' }).sort({ sortOrder: 1 }).lean(),
    DocumentField.find({ assignmentId: assignment._id, scope: 'assignment' })
      .sort({ sortOrder: 1 })
      .lean(),
    DocumentRevision.find({ assignmentId: assignment._id })
      .sort({ createdAt: -1 })
      .limit(25),
  ]);

  const now = new Date();
  const isFirstOpen = !assignment.lastOpenedAt;
  assignment.lastOpenedAt = now;
  await assignment.save();

  await recordActivity({
    req,
    actor: req.user,
    documentId: doc._id,
    assignmentId: assignment._id,
    action: 'DOCUMENT_OPENED',
    details: `${req.user.name} ${isFirstOpen ? 'opened' : 're-visited'} "${doc.title}" in the PDF editor (${assignment.isLocked ? 'read-only locked' : 'editable'}).`,
  });

  res.status(200).json({
    success: true,
    assignment: {
      ...assignment.toJSON(),
      hasSubmittedFile: Boolean(assignment.submittedFilePath),
      document: doc.toJSON(),
    },
    masterFields,
    fieldStates: assignmentFields,
    revisions: revisions.map((r) => r.toJSON()),
  });
});

export const saveStaffDraft = asyncHandler(async (req, res) => {
  const assignment = await resolveStaffAssignment(req.params.id, req.user._id);
  if (assignment.isLocked || ['locked', 'submitted'].includes(assignment.status)) {
    throw new ApiError(
      403,
      'This document has been submitted and locked. Only Super Admin can reopen it.'
    );
  }

  const doc = assignment.documentId;
  const incomingValues = req.body.fieldValues && typeof req.body.fieldValues === 'object'
    ? req.body.fieldValues
    : {};
  const incomingOverlays = Array.isArray(req.body.overlayElements)
    ? req.body.overlayElements
    : assignment.overlayElements || [];

  if (incomingOverlays.length > 0 && !doc.allowOverlayMode && doc.isEditableAcroForm) {
    // Allow optional overlay elements only if document allows overlay mode
    if (!doc.allowOverlayMode) {
      throw new ApiError(400, 'Overlay elements are not enabled on this native AcroForm document.');
    }
  }

  const [masterFields, existingAssignmentFields, originalBuffer] = await Promise.all([
    DocumentField.find({ documentId: doc._id, scope: 'master' }).sort({ sortOrder: 1 }).lean(),
    DocumentField.find({ assignmentId: assignment._id, scope: 'assignment' }).lean(),
    readPrivateFile(doc.storedOriginalPath),
  ]);

  const mergedValues = {
    ...(assignment.draftValues || {}),
    ...incomingValues,
  };

  const diffs = computeFieldDiffs(masterFields, assignment.draftValues || {}, mergedValues);
  const now = new Date();

  const workingBuffer = await generateUpdatedPdfBuffer(originalBuffer, {
    masterFields,
    fieldValues: mergedValues,
    overlayElements: doc.allowOverlayMode ? incomingOverlays : [],
    flatten: false,
  });

  const workingPath = assignment.workingFilePath || `working/${assignment._id.toString()}_working.pdf`;
  await writePrivateFile(workingPath, workingBuffer);

  const nextRevision = (assignment.currentRevision || 0) + 1;
  const revisionFilePath = `revisions/${assignment._id.toString()}_rev${nextRevision}_draft.pdf`;
  await writePrivateFile(revisionFilePath, workingBuffer);

  await syncAssignmentFieldRecords({
    assignment,
    masterFields,
    nextValues: mergedValues,
    diffs,
    actorId: req.user._id,
    actionLabel: 'draft_saved',
    now,
  });

  const filledFieldsCount = countFilledFields(masterFields, mergedValues, incomingOverlays);

  assignment.draftValues = mergedValues;
  assignment.overlayElements = doc.allowOverlayMode ? incomingOverlays : [];
  assignment.workingFilePath = workingPath;
  assignment.currentRevision = nextRevision;
  assignment.filledFieldsCount = filledFieldsCount;
  assignment.totalFieldsCount = masterFields.length;
  assignment.lastSavedAt = now;
  assignment.status = assignment.status === 'reopened' ? 'reopened' : 'in_progress';
  await assignment.save();

  const updatedFields = await DocumentField.find({
    assignmentId: assignment._id,
    scope: 'assignment',
  }).lean();

  await DocumentSubmission.create({
    documentId: doc._id,
    assignmentId: assignment._id,
    staffId: req.user._id,
    revisionNumber: nextRevision,
    submissionType: 'draft',
    status: 'draft',
    fieldValues: buildSubmissionFieldValues(masterFields, mergedValues, updatedFields, now),
    overlayElements: assignment.overlayElements,
    pdfFilePath: workingPath,
    fileChecksum: computeSha256(workingBuffer),
    isFlattened: false,
    submittedBy: req.user._id,
    notes: 'Draft saved by staff.',
  });

  await DocumentRevision.create({
    documentId: doc._id,
    assignmentId: assignment._id,
    staffId: req.user._id,
    revisionNumber: nextRevision,
    actionType: 'draft_saved',
    filePath: revisionFilePath,
    isFlattened: false,
    fieldSnapshot: mergedValues,
    overlaySnapshot: assignment.overlayElements,
    changedFieldsCount: diffs.length,
    createdBy: req.user._id,
    notes: `Draft saved (${diffs.length} field change${diffs.length === 1 ? '' : 's'}).`,
  });

  if (diffs.length > 0) {
    await recordActivity({
      req,
      actor: req.user,
      documentId: doc._id,
      assignmentId: assignment._id,
      action: 'FIELD_UPDATED',
      details: `${req.user.name} updated ${diffs.length} field(s) in "${doc.title}".`,
      fieldChanges: diffs.map((d) => ({
        fieldName: d.fieldName,
        fieldType: d.fieldType,
        pageNumber: d.pageNumber,
        oldValue: d.oldValue,
        newValue: d.newValue,
      })),
    });
  }

  await recordActivity({
    req,
    actor: req.user,
    documentId: doc._id,
    assignmentId: assignment._id,
    action: 'DRAFT_SAVED',
    details: `${req.user.name} saved draft revision v${nextRevision} for "${doc.title}".`,
    metadata: { revisionNumber: nextRevision, filledFieldsCount, totalFieldsCount: masterFields.length },
  });

  res.status(200).json({
    success: true,
    message: 'Draft saved successfully.',
    assignment: assignment.toJSON(),
    diffsCount: diffs.length,
  });
});

export const submitStaffDocument = asyncHandler(async (req, res) => {
  const assignment = await resolveStaffAssignment(req.params.id, req.user._id);
  if (assignment.isLocked || ['locked', 'submitted'].includes(assignment.status)) {
    throw new ApiError(
      403,
      'This document has already been submitted and locked. Editing is disabled.'
    );
  }

  const doc = assignment.documentId;
  const incomingValues = req.body.fieldValues && typeof req.body.fieldValues === 'object'
    ? req.body.fieldValues
    : {};
  const incomingOverlays = Array.isArray(req.body.overlayElements)
    ? req.body.overlayElements
    : assignment.overlayElements || [];

  const [masterFields, originalBuffer] = await Promise.all([
    DocumentField.find({ documentId: doc._id, scope: 'master' }).sort({ sortOrder: 1 }).lean(),
    readPrivateFile(doc.storedOriginalPath),
  ]);

  const finalValues = {
    ...(assignment.draftValues || {}),
    ...incomingValues,
  };

  // Validate required fields configured in PDF metadata or by Super Admin
  const missingRequired = masterFields.filter(
    (f) => f.isRequired && !isValueFilled(finalValues[f.fieldName], f.fieldType)
  );

  if (missingRequired.length > 0) {
    throw new ApiError(
      400,
      `Please fill required PDF fields before submitting: ${missingRequired
        .map((f) => f.fieldLabel || f.fieldName)
        .join(', ')}`
    );
  }

  const diffs = computeFieldDiffs(masterFields, assignment.draftValues || {}, finalValues);
  const now = new Date();
  const nextRevision = (assignment.currentRevision || 0) + 1;

  // 1) Update working PDF (unflattened snapshot) & 2) Generate final flattened & locked PDF
  const workingBuffer = await generateUpdatedPdfBuffer(originalBuffer, {
    masterFields,
    fieldValues: finalValues,
    overlayElements: doc.allowOverlayMode ? incomingOverlays : [],
    flatten: false,
  });
  const submittedBuffer = await generateUpdatedPdfBuffer(originalBuffer, {
    masterFields,
    fieldValues: finalValues,
    overlayElements: doc.allowOverlayMode ? incomingOverlays : [],
    flatten: true,
  });

  const workingPath = assignment.workingFilePath || `working/${assignment._id.toString()}_working.pdf`;
  const submittedPath = `submitted/${assignment._id.toString()}_v${nextRevision}_submitted.pdf`;
  const revisionPath = `revisions/${assignment._id.toString()}_rev${nextRevision}_submitted.pdf`;

  await Promise.all([
    writePrivateFile(workingPath, workingBuffer),
    writePrivateFile(submittedPath, submittedBuffer),
    writePrivateFile(revisionPath, submittedBuffer),
  ]);

  await syncAssignmentFieldRecords({
    assignment,
    masterFields,
    nextValues: finalValues,
    diffs,
    actorId: req.user._id,
    actionLabel: 'submitted',
    now,
  });

  const filledFieldsCount = countFilledFields(masterFields, finalValues, incomingOverlays);

  assignment.draftValues = finalValues;
  assignment.overlayElements = doc.allowOverlayMode ? incomingOverlays : [];
  assignment.workingFilePath = workingPath;
  assignment.submittedFilePath = submittedPath;
  assignment.currentRevision = nextRevision;
  assignment.filledFieldsCount = filledFieldsCount;
  assignment.totalFieldsCount = masterFields.length;
  assignment.lastSavedAt = now;
  assignment.submittedAt = now;
  assignment.lockedAt = now;
  assignment.isLocked = true;
  assignment.status = 'locked';
  await assignment.save();

  await DocumentSubmission.updateMany(
    { assignmentId: assignment._id, submissionType: 'final', status: { $in: ['submitted', 'locked', 'reopened'] } },
    { $set: { status: 'superseded' } }
  );

  const updatedFields = await DocumentField.find({
    assignmentId: assignment._id,
    scope: 'assignment',
  }).lean();

  const submission = await DocumentSubmission.create({
    documentId: doc._id,
    assignmentId: assignment._id,
    staffId: req.user._id,
    revisionNumber: nextRevision,
    submissionType: 'final',
    status: 'locked',
    fieldValues: buildSubmissionFieldValues(masterFields, finalValues, updatedFields, now),
    overlayElements: assignment.overlayElements,
    pdfFilePath: submittedPath,
    fileChecksum: computeSha256(submittedBuffer),
    isFlattened: true,
    submittedBy: req.user._id,
    submittedAt: now,
    lockedAt: now,
    notes: String(req.body.notes || '').trim() || 'Final PDF submitted and locked.',
  });

  await DocumentRevision.create({
    documentId: doc._id,
    assignmentId: assignment._id,
    staffId: req.user._id,
    revisionNumber: nextRevision,
    actionType: 'submitted',
    filePath: revisionPath,
    isFlattened: true,
    fieldSnapshot: finalValues,
    overlaySnapshot: assignment.overlayElements,
    changedFieldsCount: diffs.length,
    createdBy: req.user._id,
    notes: 'Final PDF submitted, flattened, and locked.',
  });

  if (diffs.length > 0) {
    await recordActivity({
      req,
      actor: req.user,
      documentId: doc._id,
      assignmentId: assignment._id,
      action: 'FIELD_UPDATED',
      details: `${req.user.name} updated ${diffs.length} field(s) upon submission of "${doc.title}".`,
      fieldChanges: diffs.map((d) => ({
        fieldName: d.fieldName,
        fieldType: d.fieldType,
        pageNumber: d.pageNumber,
        oldValue: d.oldValue,
        newValue: d.newValue,
      })),
    });
  }

  await recordActivity({
    req,
    actor: req.user,
    documentId: doc._id,
    assignmentId: assignment._id,
    action: 'DOCUMENT_SUBMITTED',
    details: `${req.user.name} submitted final completed PDF for "${doc.title}" (Revision v${nextRevision}).`,
    metadata: { revisionNumber: nextRevision, submissionId: submission._id },
  });

  await recordActivity({
    req,
    actor: req.user,
    documentId: doc._id,
    assignmentId: assignment._id,
    action: 'DOCUMENT_LOCKED',
    details: `Document "${doc.title}" automatically locked for ${req.user.name} after submission.`,
    metadata: { lockedAt: now },
  });

  res.status(200).json({
    success: true,
    message: 'Document submitted and locked successfully.',
    assignment: {
      ...assignment.toJSON(),
      hasSubmittedFile: true,
    },
    submission: submission.toJSON(),
  });
});
