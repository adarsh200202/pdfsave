import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import ActivityLog from '../models/ActivityLog.js';
import Document from '../models/Document.js';
import DocumentAssignment from '../models/DocumentAssignment.js';
import DocumentField from '../models/DocumentField.js';
import DocumentRevision from '../models/DocumentRevision.js';
import DocumentSubmission from '../models/DocumentSubmission.js';
import User from '../models/User.js';
import { validatePdfBuffer } from '../middleware/uploadMiddleware.js';
import {
  assignDocumentToStaffUsers,
  fetchAssignmentFieldsAndRevisions,
} from '../services/assignmentSyncService.js';
import { recordActivity } from '../services/auditService.js';
import { generateUpdatedPdfBuffer, inspectPdfBuffer } from '../services/pdfService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  computeSha256,
  deletePrivateFileIfExists,
  readPrivateFile,
  writePrivateFile,
} from '../utils/fileStorage.js';

function parseRequiredFieldNames(rawInput) {
  if (rawInput === undefined) return null;
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) return new Set();
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new ApiError(400, 'Invalid requiredFieldNames format.');
    }
  }
  if (!Array.isArray(parsed)) {
    throw new ApiError(400, 'requiredFieldNames must be an array of field names.');
  }
  return new Set(parsed.map((name) => String(name || '').trim()).filter(Boolean));
}

export const inspectUploadedPdf = asyncHandler(async (req, res) => {
  if (!req.file?.buffer) {
    throw new ApiError(400, 'Please select a PDF file to inspect.');
  }

  validatePdfBuffer(req.file.buffer);
  const inspection = await inspectPdfBuffer(req.file.buffer);

  res.status(200).json({
    success: true,
    fileName: req.file.originalname,
    fileSize: req.file.size,
    inspection: {
      pageCount: inspection.pageCount,
      pageSizes: inspection.pageSizes,
      hasAcroForm: inspection.hasAcroForm,
      isEditableAcroForm: inspection.isEditableAcroForm,
      hasXFA: inspection.hasXFA,
      editabilityStatus: inspection.editabilityStatus,
      editabilityWarnings: inspection.editabilityWarnings,
      detectedFieldCount: inspection.detectedFieldCount,
      fieldTypeCounts: inspection.fieldTypeCounts,
      fields: inspection.fields.map((f) => ({
        fieldName: f.fieldName,
        fieldLabel: f.fieldLabel,
        fieldType: f.fieldType,
        pageNumber: f.pageNumber,
        isRequired: f.isRequired,
        isReadOnly: f.isReadOnly,
        options: f.options,
        defaultValue: f.defaultValue,
        widgets: f.widgets,
      })),
    },
  });
});

export const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file?.buffer) {
    throw new ApiError(400, 'PDF file is required.');
  }

  validatePdfBuffer(req.file.buffer);
  const inspection = await inspectPdfBuffer(req.file.buffer);

  // If the PDF is not an AcroForm PDF, enable overlay mode by default unless explicitly disabled,
  // while still preserving and returning the explicit editability warning.
  let allowOverlayMode = false;
  if (req.body.allowOverlayMode === true || req.body.allowOverlayMode === 'true') {
    allowOverlayMode = true;
  } else if (req.body.allowOverlayMode === false || req.body.allowOverlayMode === 'false') {
    allowOverlayMode = false;
  } else {
    allowOverlayMode = !inspection.isEditableAcroForm;
  }

  // By default, assign every uploaded PDF to every active staff member unless explicitly disabled.
  const autoAssign = req.body.autoAssign !== 'false' && req.body.autoAssign !== false;
  const requiredFieldSet = parseRequiredFieldNames(req.body.requiredFieldNames);
  const parsedDueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
  if (parsedDueDate && Number.isNaN(parsedDueDate.getTime())) {
    throw new ApiError(400, 'Invalid due date format.');
  }

  const title =
    String(req.body.title || '').trim() ||
    req.file.originalname.replace(/\.pdf$/i, '') ||
    'Untitled Document';
  const description = String(req.body.description || '').trim();
  const instructions = String(req.body.instructions || '').trim();

  const fileId = uuidv4();
  const storedOriginalPath = `originals/${fileId}_original.pdf`;
  await writePrivateFile(storedOriginalPath, req.file.buffer);
  const fileChecksum = computeSha256(req.file.buffer);

  const doc = await Document.create({
    title,
    description,
    instructions,
    originalFileName: req.file.originalname,
    storedOriginalPath,
    fileSize: req.file.size,
    mimeType: 'application/pdf',
    fileChecksum,
    pageCount: inspection.pageCount,
    pageSizes: inspection.pageSizes,
    hasAcroForm: inspection.hasAcroForm,
    isEditableAcroForm: inspection.isEditableAcroForm,
    hasXFA: inspection.hasXFA,
    allowOverlayMode,
    editabilityStatus: inspection.editabilityStatus,
    editabilityWarnings: inspection.editabilityWarnings,
    detectedFieldCount: inspection.detectedFieldCount,
    fieldTypeCounts: inspection.fieldTypeCounts,
    uploadedBy: req.user._id,
  });

  let createdMasterFields = [];
  if (inspection.fields.length > 0) {
    createdMasterFields = await DocumentField.insertMany(
      inspection.fields.map((f) => ({
        documentId: doc._id,
        assignmentId: null,
        staffId: null,
        scope: 'master',
        fieldName: f.fieldName,
        fieldLabel: f.fieldLabel,
        fieldType: f.fieldType,
        nativePdfType: f.nativePdfType,
        pageNumber: f.pageNumber,
        widgets: f.widgets,
        options: f.options,
        defaultValue: f.defaultValue,
        isReadOnly: f.isReadOnly,
        isRequired: f.isReadOnly
          ? false
          : requiredFieldSet !== null
          ? requiredFieldSet.has(f.fieldName)
          : Boolean(f.isRequired),
        isMultiline: f.isMultiline,
        maxLength: f.maxLength,
        sortOrder: f.sortOrder,
      }))
    );
  }

  await recordActivity({
    req,
    actor: req.user,
    documentId: doc._id,
    action: 'DOCUMENT_UPLOADED',
    details: `Uploaded "${doc.title}" (${doc.pageCount} pages, ${doc.detectedFieldCount} detected form fields, status: ${doc.editabilityStatus}).`,
    metadata: {
      originalFileName: doc.originalFileName,
      detectedFieldCount: doc.detectedFieldCount,
      isEditableAcroForm: doc.isEditableAcroForm,
      editabilityStatus: doc.editabilityStatus,
      allowOverlayMode: doc.allowOverlayMode,
    },
  });

  let autoAssignedCount = 0;
  if (autoAssign) {
    const activeStaffUsers = await User.find({ role: 'staff', status: 'active' });
    if (activeStaffUsers.length > 0) {
      const assignRes = await assignDocumentToStaffUsers({
        doc,
        masterFields: createdMasterFields,
        staffUsers: activeStaffUsers,
        actor: req.user,
        dueDate: parsedDueDate,
        instructions: doc.instructions,
        req,
      });
      autoAssignedCount = assignRes.newlyAssigned.length;
    }
  }

  res.status(201).json({
    success: true,
    document: doc.toJSON(),
    warnings: doc.editabilityWarnings,
    fieldsCount: doc.detectedFieldCount,
    autoAssignedCount,
  });
});

export const listAdminDocuments = asyncHandler(async (req, res) => {
  const { q = '', status = 'all', staffId = '', page = 1, limit = 15 } = req.query;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 15));

  const docFilter = { status: 'active' };
  if (String(q).trim()) {
    const regex = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    docFilter.$or = [{ title: regex }, { originalFileName: regex }, { description: regex }];
  }

  const trimmedStaffId = String(staffId || '').trim();
  if (trimmedStaffId) {
    if (!mongoose.Types.ObjectId.isValid(trimmedStaffId)) {
      throw new ApiError(400, 'Invalid staffId filter.');
    }
  }

  const assignmentStatusMap = {
    completed: { $in: ['submitted', 'locked'] },
    awaiting: { $in: ['pending', 'in_progress'] },
    attention: { $in: ['pending', 'in_progress', 'reopened'] },
    pending: 'pending',
    in_progress: 'in_progress',
    reopened: 'reopened',
  };

  if (status === 'unassigned') {
    const assignedQuery = trimmedStaffId ? { staffId: trimmedStaffId } : {};
    const assignedIds = await DocumentAssignment.distinct('documentId', assignedQuery);
    docFilter._id = { $nin: assignedIds };
  } else if (
    (status && status !== 'all') ||
    trimmedStaffId
  ) {
    const assignmentMatch = {};
    if (trimmedStaffId) {
      assignmentMatch.staffId = trimmedStaffId;
    }
    if (status && status !== 'all' && status !== 'assigned') {
      if (Object.prototype.hasOwnProperty.call(assignmentStatusMap, status)) {
        assignmentMatch.status = assignmentStatusMap[status];
      } else {
        assignmentMatch.status = status;
      }
    }
    const matchingDocIds = await DocumentAssignment.distinct('documentId', assignmentMatch);
    docFilter._id = { $in: matchingDocIds };
  }

  const [total, documents] = await Promise.all([
    Document.countDocuments(docFilter),
    Document.find(docFilter)
      .populate('uploadedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
  ]);

  const docIds = documents.map((d) => d._id);
  const [assignments, requiredStats] = await Promise.all([
    docIds.length
      ? DocumentAssignment.find({ documentId: { $in: docIds } })
          .populate('staffId', 'name email department jobTitle status')
          .populate('reopenedBy', 'name email')
          .sort({ updatedAt: -1 })
          .lean()
      : Promise.resolve([]),
    docIds.length
      ? DocumentField.aggregate([
          { $match: { documentId: { $in: docIds }, scope: 'master', isRequired: true } },
          { $group: { _id: '$documentId', count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
  ]);

  const requiredCountByDoc = new Map(
    requiredStats.map((item) => [item._id.toString(), item.count])
  );

  const assignmentsByDoc = new Map();
  for (const a of assignments) {
    const key = a.documentId.toString();
    if (!assignmentsByDoc.has(key)) assignmentsByDoc.set(key, []);
    assignmentsByDoc.get(key).push({
      _id: a._id,
      staff: a.staffId,
      status: a.status,
      isLocked: a.isLocked,
      assignedAt: a.assignedAt,
      dueDate: a.dueDate,
      lastSavedAt: a.lastSavedAt,
      submittedAt: a.submittedAt,
      lockedAt: a.lockedAt,
      reopenedAt: a.reopenedAt,
      reopenedBy: a.reopenedBy,
      reopenReason: a.reopenReason,
      reopenCount: a.reopenCount,
      currentRevision: a.currentRevision,
      filledFieldsCount: a.filledFieldsCount,
      totalFieldsCount: a.totalFieldsCount,
      updatedAt: a.updatedAt,
    });
  }

  const items = documents.map((doc) => {
    const docAssignments = assignmentsByDoc.get(doc._id.toString()) || [];
    const completedCount = docAssignments.filter((a) =>
      ['submitted', 'locked'].includes(a.status)
    ).length;
    const pendingCount = docAssignments.filter((a) =>
      ['pending', 'in_progress'].includes(a.status)
    ).length;
    const reopenedCount = docAssignments.filter((a) => a.status === 'reopened').length;

    const latestSubmittedAt = docAssignments
      .map((a) => a.submittedAt)
      .filter(Boolean)
      .sort((a, b) => new Date(b) - new Date(a))[0] || null;

    const latestUpdatedAt = docAssignments
      .map((a) => a.updatedAt)
      .filter(Boolean)
      .sort((a, b) => new Date(b) - new Date(a))[0] || doc.updatedAt;

    let aggregateStatus = 'unassigned';
    if (docAssignments.length > 0) {
      if (reopenedCount > 0) aggregateStatus = 'reopened';
      else if (completedCount === docAssignments.length) aggregateStatus = 'completed';
      else if (docAssignments.some((a) => a.status === 'in_progress' || ['submitted', 'locked'].includes(a.status))) {
        aggregateStatus = 'in_progress';
      } else {
        aggregateStatus = 'pending';
      }
    }

    return {
      _id: doc._id,
      title: doc.title,
      description: doc.description,
      instructions: doc.instructions,
      originalFileName: doc.originalFileName,
      fileSize: doc.fileSize,
      pageCount: doc.pageCount,
      hasAcroForm: doc.hasAcroForm,
      isEditableAcroForm: doc.isEditableAcroForm,
      allowOverlayMode: doc.allowOverlayMode,
      editabilityStatus: doc.editabilityStatus,
      editabilityWarnings: doc.editabilityWarnings,
      detectedFieldCount: doc.detectedFieldCount,
      requiredFieldsCount: requiredCountByDoc.get(doc._id.toString()) || 0,
      fieldTypeCounts: doc.fieldTypeCounts,
      uploadedBy: doc.uploadedBy,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      aggregateStatus,
      totalAssigned: docAssignments.length,
      completedCount,
      pendingCount,
      reopenedCount,
      latestSubmittedAt,
      latestUpdatedAt,
      assignments: docAssignments,
    };
  });

  res.status(200).json({
    success: true,
    items,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

export const getAdminDocumentDetail = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }

  const doc = await Document.findById(id).populate('uploadedBy', 'name email');
  if (!doc) {
    throw new ApiError(404, 'Document not found.');
  }

  const [masterFields, assignments] = await Promise.all([
    DocumentField.find({ documentId: doc._id, scope: 'master' }).sort({ sortOrder: 1 }),
    DocumentAssignment.find({ documentId: doc._id })
      .populate('staffId', 'name email department jobTitle status')
      .populate('reopenedBy', 'name email')
      .sort({ assignedAt: -1 }),
  ]);

  res.status(200).json({
    success: true,
    document: doc.toJSON(),
    masterFields,
    assignments,
  });
});

export const assignDocumentToStaff = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }

  const { staffIds = [], dueDate = null, instructions } = req.body;
  if (!Array.isArray(staffIds) || staffIds.length === 0) {
    throw new ApiError(400, 'Please select at least one staff member to assign.');
  }

  const doc = await Document.findById(id);
  if (!doc) {
    throw new ApiError(404, 'Document not found.');
  }

  const uniqueStaffIds = [...new Set(staffIds.map(String))];
  const validObjectIds = uniqueStaffIds.filter((sid) => mongoose.Types.ObjectId.isValid(sid));
  if (validObjectIds.length !== uniqueStaffIds.length) {
    throw new ApiError(400, 'One or more staff IDs are invalid.');
  }

  const staffUsers = await User.find({
    _id: { $in: validObjectIds },
    role: 'staff',
  });

  if (staffUsers.length !== validObjectIds.length) {
    throw new ApiError(404, 'One or more selected staff accounts were not found.');
  }

  const inactiveStaff = staffUsers.filter((s) => s.status !== 'active');
  if (inactiveStaff.length > 0) {
    throw new ApiError(
      400,
      `Cannot assign document to inactive staff: ${inactiveStaff.map((s) => s.name).join(', ')}`
    );
  }

  const parsedDueDate = dueDate ? new Date(dueDate) : null;
  if (parsedDueDate && Number.isNaN(parsedDueDate.getTime())) {
    throw new ApiError(400, 'Invalid due date format.');
  }

  const masterFields = await DocumentField.find({
    documentId: doc._id,
    scope: 'master',
  }).sort({ sortOrder: 1 });

  const { newlyAssigned, alreadyAssigned } = await assignDocumentToStaffUsers({
    doc,
    masterFields,
    staffUsers,
    actor: req.user,
    dueDate: parsedDueDate,
    instructions,
    req,
  });

  res.status(201).json({
    success: true,
    newlyAssignedCount: newlyAssigned.length,
    alreadyAssignedCount: alreadyAssigned.length,
    newlyAssigned,
    alreadyAssigned,
  });
});

export const getDocumentSubmissions = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }

  const doc = await Document.findById(id).populate('uploadedBy', 'name email');
  if (!doc) {
    throw new ApiError(404, 'Document not found.');
  }

  const [masterFields, assignments, submissions] = await Promise.all([
    DocumentField.find({ documentId: doc._id, scope: 'master' }).sort({ sortOrder: 1 }).lean(),
    DocumentAssignment.find({ documentId: doc._id })
      .populate('staffId', 'name email department jobTitle status')
      .populate('reopenedBy', 'name email')
      .sort({ updatedAt: -1 }),
    DocumentSubmission.find({ documentId: doc._id })
      .populate('staffId', 'name email')
      .sort({ revisionNumber: -1, createdAt: -1 }),
  ]);

  const { fieldsByAssignment, revisionsByAssignment } = await fetchAssignmentFieldsAndRevisions(
    assignments.map((a) => a._id)
  );

  const submissionsByAssignment = new Map();
  for (const s of submissions) {
    const key = s.assignmentId.toString();
    if (!submissionsByAssignment.has(key)) submissionsByAssignment.set(key, []);
    submissionsByAssignment.get(key).push(s.toJSON());
  }

  const enrichedAssignments = assignments.map((a) => {
    const key = a._id.toString();
    const staffFields = fieldsByAssignment.get(key) || [];
    const staffSubmissions = submissionsByAssignment.get(key) || [];
    const latestFinalSubmission =
      staffSubmissions.find((s) => s.submissionType === 'final') || staffSubmissions[0] || null;

    return {
      ...a.toJSON(),
      hasWorkingFile: Boolean(a.workingFilePath),
      hasSubmittedFile: Boolean(a.submittedFilePath),
      fields: staffFields,
      latestSubmission: latestFinalSubmission,
      submissions: staffSubmissions,
      revisions: revisionsByAssignment.get(key) || [],
    };
  });

  res.status(200).json({
    success: true,
    document: doc.toJSON(),
    masterFields,
    assignments: enrichedAssignments,
  });
});

export const getDocumentActivity = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }

  const { assignmentId, staffId, limit = 100 } = req.query;
  const doc = await Document.findById(id).select('title originalFileName');
  if (!doc) {
    throw new ApiError(404, 'Document not found.');
  }

  const logFilter = { documentId: doc._id };
  if (assignmentId && mongoose.Types.ObjectId.isValid(assignmentId)) {
    logFilter.assignmentId = assignmentId;
  }
  if (staffId && mongoose.Types.ObjectId.isValid(staffId)) {
    logFilter.$or = [{ actorId: staffId }, { targetStaffId: staffId }];
  }

  const revFilter = { documentId: doc._id };
  if (assignmentId && mongoose.Types.ObjectId.isValid(assignmentId)) {
    revFilter.assignmentId = assignmentId;
  }
  if (staffId && mongoose.Types.ObjectId.isValid(staffId)) {
    revFilter.staffId = staffId;
  }

  const [logs, revisions] = await Promise.all([
    ActivityLog.find(logFilter)
      .sort({ createdAt: -1 })
      .limit(Math.min(250, parseInt(limit, 10) || 100))
      .lean(),
    DocumentRevision.find(revFilter)
      .populate('staffId', 'name email')
      .populate('createdBy', 'name email role')
      .sort({ createdAt: -1 })
      .limit(100),
  ]);

  res.status(200).json({
    success: true,
    document: doc,
    logs,
    revisions: revisions.map((r) => r.toJSON()),
  });
});

export const reopenDocumentAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }

  const { assignmentId, staffId, reason = '' } = req.body;
  const doc = await Document.findById(id);
  if (!doc) {
    throw new ApiError(404, 'Document not found.');
  }

  let assignment = null;
  if (assignmentId) {
    if (!mongoose.Types.ObjectId.isValid(assignmentId)) {
      throw new ApiError(400, 'Invalid assignmentId.');
    }
    assignment = await DocumentAssignment.findOne({ _id: assignmentId, documentId: doc._id }).populate(
      'staffId',
      'name email'
    );
  } else if (staffId) {
    if (!mongoose.Types.ObjectId.isValid(staffId)) {
      throw new ApiError(400, 'Invalid staffId.');
    }
    assignment = await DocumentAssignment.findOne({ documentId: doc._id, staffId }).populate(
      'staffId',
      'name email'
    );
  } else {
    // Convenience fallback when document has only a single locked assignment
    const lockedAssignments = await DocumentAssignment.find({
      documentId: doc._id,
      $or: [{ isLocked: true }, { status: { $in: ['submitted', 'locked'] } }],
    }).populate('staffId', 'name email');

    if (lockedAssignments.length === 1) {
      [assignment] = lockedAssignments;
    } else if (lockedAssignments.length > 1) {
      throw new ApiError(
        400,
        'Multiple staff submissions exist for this document. Specify assignmentId or staffId to reopen.'
      );
    }
  }

  if (!assignment) {
    throw new ApiError(404, 'Matching document assignment not found.');
  }

  if (!assignment.isLocked && !['submitted', 'locked'].includes(assignment.status)) {
    throw new ApiError(400, 'This assignment is not currently locked or submitted.');
  }

  const [originalBuffer, masterFields] = await Promise.all([
    readPrivateFile(doc.storedOriginalPath),
    DocumentField.find({ documentId: doc._id, scope: 'master' }).sort({ sortOrder: 1 }).lean(),
  ]);

  // Reconstruct editable unflattened working PDF from original + latest saved values
  const workingBuffer = await generateUpdatedPdfBuffer(originalBuffer, {
    masterFields,
    fieldValues: assignment.draftValues || {},
    overlayElements: assignment.overlayElements || [],
    flatten: false,
  });

  const workingPath = assignment.workingFilePath || `working/${assignment._id.toString()}_working.pdf`;
  await writePrivateFile(workingPath, workingBuffer);

  const now = new Date();
  const nextRevision = (assignment.currentRevision || 0) + 1;
  const revisionFilePath = `revisions/${assignment._id.toString()}_rev${nextRevision}_reopened.pdf`;
  await writePrivateFile(revisionFilePath, workingBuffer);

  const cleanReason = String(reason || '').trim() || 'Reopened by Super Admin for revision';

  assignment.isLocked = false;
  assignment.status = 'reopened';
  assignment.reopenedAt = now;
  assignment.reopenedBy = req.user._id;
  assignment.reopenReason = cleanReason;
  assignment.reopenCount = (assignment.reopenCount || 0) + 1;
  assignment.currentRevision = nextRevision;
  assignment.workingFilePath = workingPath;
  await assignment.save();

  await DocumentSubmission.updateMany(
    { assignmentId: assignment._id, status: { $in: ['submitted', 'locked'] } },
    { $set: { status: 'reopened', reopenedAt: now, reopenedBy: req.user._id } }
  );

  await DocumentRevision.create({
    documentId: doc._id,
    assignmentId: assignment._id,
    staffId: assignment.staffId._id || assignment.staffId,
    revisionNumber: nextRevision,
    actionType: 'reopened',
    filePath: revisionFilePath,
    isFlattened: false,
    fieldSnapshot: assignment.draftValues || {},
    overlaySnapshot: assignment.overlayElements || [],
    createdBy: req.user._id,
    notes: cleanReason,
  });

  await recordActivity({
    req,
    actor: req.user,
    documentId: doc._id,
    assignmentId: assignment._id,
    targetStaff: assignment.staffId,
    action: 'DOCUMENT_REOPENED',
    details: `Reopened "${doc.title}" for ${assignment.staffId?.name || 'staff'}. Reason: ${cleanReason}`,
    metadata: {
      reopenCount: assignment.reopenCount,
      reason: cleanReason,
      revisionNumber: nextRevision,
    },
  });

  res.status(200).json({
    success: true,
    message: 'Document unlocked and reopened for staff correction.',
    assignment: assignment.toJSON(),
  });
});

export const updateDocumentRequiredFields = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }

  const requiredFieldSet = parseRequiredFieldNames(req.body.requiredFieldNames);
  if (requiredFieldSet === null) {
    throw new ApiError(400, 'requiredFieldNames is required.');
  }

  const doc = await Document.findById(id);
  if (!doc) {
    throw new ApiError(404, 'Document not found.');
  }

  const masterFields = await DocumentField.find({
    documentId: doc._id,
    scope: 'master',
  }).sort({ sortOrder: 1 });

  if (masterFields.length === 0) {
    throw new ApiError(
      400,
      'This document does not contain native AcroForm fields to mark as required.'
    );
  }

  const masterOps = [];
  const assignmentOps = [];
  const changedFields = [];
  let requiredCount = 0;

  for (const field of masterFields) {
    const nextRequired = field.isReadOnly ? false : requiredFieldSet.has(field.fieldName);
    if (nextRequired) {
      requiredCount += 1;
    }

    const prevRequired = Boolean(field.isRequired);
    if (prevRequired !== nextRequired) {
      changedFields.push({
        fieldName: field.fieldName,
        fieldType: field.fieldType,
        pageNumber: field.pageNumber || 1,
        oldValue: prevRequired ? 'Required' : 'Optional',
        newValue: nextRequired ? 'Required' : 'Optional',
      });
    }

    masterOps.push({
      updateOne: {
        filter: { _id: field._id },
        update: { $set: { isRequired: nextRequired } },
      },
    });
    assignmentOps.push({
      updateMany: {
        filter: { documentId: doc._id, scope: 'assignment', fieldName: field.fieldName },
        update: { $set: { isRequired: nextRequired } },
      },
    });
  }

  if (masterOps.length > 0) {
    await Promise.all([
      DocumentField.bulkWrite(masterOps),
      DocumentField.bulkWrite(assignmentOps),
    ]);
  }

  const updatedMasterFields = await DocumentField.find({
    documentId: doc._id,
    scope: 'master',
  })
    .sort({ sortOrder: 1 })
    .lean();

  if (changedFields.length > 0) {
    await recordActivity({
      req,
      actor: req.user,
      documentId: doc._id,
      action: 'REQUIRED_FIELDS_UPDATED',
      details: `Updated required fields for "${doc.title}": ${requiredCount} of ${updatedMasterFields.length} field(s) marked required (${changedFields.length} updated).`,
      fieldChanges: changedFields,
      metadata: {
        requiredCount,
        totalFieldsCount: updatedMasterFields.length,
        changedCount: changedFields.length,
      },
    });
  }

  res.status(200).json({
    success: true,
    message: `Saved required field settings (${requiredCount} required).`,
    documentId: doc._id,
    requiredCount,
    totalFieldsCount: updatedMasterFields.length,
    masterFields: updatedMasterFields,
  });
});

export const deleteAdminDocument = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }

  const doc = await Document.findById(id);
  if (!doc) {
    throw new ApiError(404, 'Document not found.');
  }

  const [assignments, revisions, submissions] = await Promise.all([
    DocumentAssignment.find({ documentId: doc._id }),
    DocumentRevision.find({ documentId: doc._id }),
    DocumentSubmission.find({ documentId: doc._id }),
  ]);

  const filesToDelete = new Set();
  if (doc.storedOriginalPath) filesToDelete.add(doc.storedOriginalPath);
  for (const a of assignments) {
    if (a.workingFilePath) filesToDelete.add(a.workingFilePath);
    if (a.submittedFilePath) filesToDelete.add(a.submittedFilePath);
  }
  for (const r of revisions) {
    if (r.filePath) filesToDelete.add(r.filePath);
  }
  for (const s of submissions) {
    if (s.pdfFilePath) filesToDelete.add(s.pdfFilePath);
  }

  await Promise.all([
    DocumentField.deleteMany({ documentId: doc._id }),
    DocumentRevision.deleteMany({ documentId: doc._id }),
    DocumentSubmission.deleteMany({ documentId: doc._id }),
    DocumentAssignment.deleteMany({ documentId: doc._id }),
  ]);
  await Document.deleteOne({ _id: doc._id });

  await Promise.all([...filesToDelete].map((fp) => deletePrivateFileIfExists(fp)));

  await recordActivity({
    req,
    actor: req.user,
    documentId: doc._id,
    action: 'DOCUMENT_DELETED',
    details: `Deleted PDF "${doc.title}" (${doc.originalFileName}) and removed ${assignments.length} staff assignment(s).`,
    metadata: {
      title: doc.title,
      originalFileName: doc.originalFileName,
      removedAssignmentsCount: assignments.length,
      removedRevisionsCount: revisions.length,
    },
  });

  res.status(200).json({
    success: true,
    message: `PDF "${doc.title}" deleted.`,
    deletedDocumentId: doc._id,
    removedAssignmentsCount: assignments.length,
  });
});
