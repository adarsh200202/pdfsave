import mongoose from 'mongoose';
import DocumentAssignment from '../models/DocumentAssignment.js';
import DocumentField from '../models/DocumentField.js';
import DocumentRevision from '../models/DocumentRevision.js';
import { recordActivity } from './auditService.js';
import { copyPrivateFile } from '../utils/fileStorage.js';

export function normalizeComparableValue(val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (Array.isArray(val)) return JSON.stringify(val);
  return String(val);
}

export function isValueFilled(val, fieldType) {
  if (val === undefined || val === null) return false;
  if (fieldType === 'checkbox') {
    return val === true || val === 'true' || val === 'Yes' || val === 'On' || val === '1';
  }
  if (Array.isArray(val)) return val.length > 0;
  return String(val).trim().length > 0;
}

export function countFilledFields(masterFields = [], fieldValues = {}, overlayElements = []) {
  let count = 0;
  for (const f of masterFields) {
    if (isValueFilled(fieldValues[f.fieldName], f.fieldType)) {
      count += 1;
    }
  }
  if (masterFields.length === 0 && Array.isArray(overlayElements)) {
    count = overlayElements.filter((el) => isValueFilled(el.value, el.type)).length;
  }
  return count;
}

export function computeFieldDiffs(masterFields = [], previousValues = {}, nextValues = {}) {
  const diffs = [];
  const fieldMetaMap = new Map(masterFields.map((f) => [f.fieldName, f]));

  const allKeys = new Set([
    ...masterFields.map((f) => f.fieldName),
    ...Object.keys(nextValues || {}),
  ]);

  for (const fieldName of allKeys) {
    const meta = fieldMetaMap.get(fieldName);
    if (!meta) continue;

    const prevRaw = Object.prototype.hasOwnProperty.call(previousValues || {}, fieldName)
      ? previousValues[fieldName]
      : meta.defaultValue ?? '';
    const nextRaw = Object.prototype.hasOwnProperty.call(nextValues || {}, fieldName)
      ? nextValues[fieldName]
      : prevRaw;

    if (normalizeComparableValue(prevRaw) !== normalizeComparableValue(nextRaw)) {
      diffs.push({
        fieldName,
        fieldLabel: meta.fieldLabel || fieldName,
        fieldType: meta.fieldType,
        pageNumber: meta.pageNumber || 1,
        oldValue: prevRaw === undefined ? null : prevRaw,
        newValue: nextRaw === undefined ? null : nextRaw,
      });
    }
  }

  return diffs;
}

export async function syncAssignmentFieldRecords({
  assignment,
  masterFields,
  nextValues,
  diffs,
  actorId,
  actionLabel,
  now = new Date(),
}) {
  const diffMap = new Map(diffs.map((d) => [d.fieldName, d]));

  const ops = masterFields.map((f) => {
    const val = Object.prototype.hasOwnProperty.call(nextValues, f.fieldName)
      ? nextValues[f.fieldName]
      : f.defaultValue ?? null;
    const filled = isValueFilled(val, f.fieldType);
    const diff = diffMap.get(f.fieldName);

    const update = {
      $set: {
        value: val,
        isFilled: filled,
        isRequired: Boolean(f.isRequired),
        fieldLabel: f.fieldLabel || f.fieldName,
        fieldType: f.fieldType,
        pageNumber: f.pageNumber,
        sortOrder: f.sortOrder,
      },
      $setOnInsert: {
        documentId: assignment.documentId,
        assignmentId: assignment._id,
        staffId: assignment.staffId,
        scope: 'assignment',
        fieldName: f.fieldName,
        nativePdfType: f.nativePdfType,
        widgets: f.widgets,
        options: f.options,
        defaultValue: f.defaultValue,
        isReadOnly: f.isReadOnly,
        isMultiline: f.isMultiline,
        maxLength: f.maxLength,
      },
    };

    if (diff) {
      update.$set.previousValue = diff.oldValue;
      update.$set.lastChangedAt = now;
      update.$set.lastChangedBy = actorId;
      update.$inc = { changeCount: 1 };
      update.$push = {
        changeHistory: {
          oldValue: diff.oldValue,
          newValue: diff.newValue,
          changedAt: now,
          changedBy: actorId,
          action: actionLabel,
        },
      };
    }

    return {
      updateOne: {
        filter: { assignmentId: assignment._id, fieldName: f.fieldName },
        update,
        upsert: true,
      },
    };
  });

  if (ops.length > 0) {
    await DocumentField.bulkWrite(ops);
  }
}

export function buildSubmissionFieldValues(masterFields = [], valuesMap = {}, existingFields = [], now = new Date()) {
  const existingMap = new Map(existingFields.map((ef) => [ef.fieldName, ef]));
  return masterFields.map((f) => {
    const existing = existingMap.get(f.fieldName);
    const val = Object.prototype.hasOwnProperty.call(valuesMap, f.fieldName)
      ? valuesMap[f.fieldName]
      : f.defaultValue ?? null;
    return {
      fieldName: f.fieldName,
      fieldLabel: f.fieldLabel || f.fieldName,
      fieldType: f.fieldType,
      pageNumber: f.pageNumber,
      value: val,
      updatedAt: existing?.lastChangedAt || now,
    };
  });
}

/**
 * Load and group assignment-scoped PDF fields and safe revision summaries by assignment ID.
 */
export async function fetchAssignmentFieldsAndRevisions(assignmentIds = []) {
  const fieldsByAssignment = new Map();
  const revisionsByAssignment = new Map();

  if (!assignmentIds.length) {
    return { fieldsByAssignment, revisionsByAssignment };
  }

  const [assignmentFields, revisions] = await Promise.all([
    DocumentField.find({ assignmentId: { $in: assignmentIds }, scope: 'assignment' })
      .sort({ sortOrder: 1 })
      .lean(),
    DocumentRevision.find({ assignmentId: { $in: assignmentIds } })
      .populate('createdBy', 'name email role')
      .sort({ createdAt: -1 }),
  ]);

  for (const af of assignmentFields) {
    const key = af.assignmentId.toString();
    if (!fieldsByAssignment.has(key)) fieldsByAssignment.set(key, []);
    fieldsByAssignment.get(key).push(af);
  }

  for (const rev of revisions) {
    const key = rev.assignmentId.toString();
    if (!revisionsByAssignment.has(key)) revisionsByAssignment.set(key, []);
    revisionsByAssignment.get(key).push({
      _id: rev._id,
      revisionNumber: rev.revisionNumber,
      actionType: rev.actionType,
      isFlattened: rev.isFlattened,
      changedFieldsCount: rev.changedFieldsCount,
      createdBy: rev.createdBy,
      notes: rev.notes,
      createdAt: rev.createdAt,
    });
  }

  return { fieldsByAssignment, revisionsByAssignment };
}

export async function assignDocumentToStaffUsers({
  doc,
  masterFields = [],
  staffUsers = [],
  actor,
  dueDate = null,
  instructions,
  req = null,
}) {
  if (!staffUsers.length) {
    return { newlyAssigned: [], alreadyAssigned: [] };
  }

  const defaultValuesMap = {};
  for (const f of masterFields) {
    defaultValuesMap[f.fieldName] = f.defaultValue ?? (f.fieldType === 'checkbox' ? false : '');
  }

  const staffIds = staffUsers.map((s) => s._id);
  const existingAssignments = await DocumentAssignment.find({
    documentId: doc._id,
    staffId: { $in: staffIds },
  });
  const existingStaffSet = new Set(existingAssignments.map((a) => a.staffId.toString()));

  const newlyAssigned = [];
  const alreadyAssigned = [];
  const effectiveInstructions =
    instructions !== undefined ? String(instructions).trim() : doc.instructions;

  for (const staff of staffUsers) {
    if (existingStaffSet.has(staff._id.toString())) {
      alreadyAssigned.push({ staffId: staff._id, name: staff.name, email: staff.email });
      continue;
    }

    const assignmentId = new mongoose.Types.ObjectId();
    const workingFilePath = `working/${assignmentId.toString()}_working.pdf`;
    await copyPrivateFile(doc.storedOriginalPath, workingFilePath);

    const assignment = await DocumentAssignment.create({
      _id: assignmentId,
      documentId: doc._id,
      staffId: staff._id,
      assignedBy: actor._id,
      assignedAt: new Date(),
      dueDate,
      instructions: effectiveInstructions,
      status: 'pending',
      isLocked: false,
      workingFilePath,
      currentRevision: 0,
      draftValues: defaultValuesMap,
      totalFieldsCount: masterFields.length,
      filledFieldsCount: 0,
    });

    if (masterFields.length > 0) {
      await DocumentField.insertMany(
        masterFields.map((f) => ({
          documentId: doc._id,
          assignmentId: assignment._id,
          staffId: staff._id,
          scope: 'assignment',
          fieldName: f.fieldName,
          fieldLabel: f.fieldLabel,
          fieldType: f.fieldType,
          nativePdfType: f.nativePdfType,
          pageNumber: f.pageNumber,
          widgets: f.widgets,
          options: f.options,
          defaultValue: f.defaultValue,
          isReadOnly: f.isReadOnly,
          isRequired: f.isRequired,
          isMultiline: f.isMultiline,
          maxLength: f.maxLength,
          sortOrder: f.sortOrder,
          value: f.defaultValue ?? null,
          isFilled: false,
        }))
      );
    }

    await DocumentRevision.create({
      documentId: doc._id,
      assignmentId: assignment._id,
      staffId: staff._id,
      revisionNumber: 0,
      actionType: 'initial_copy',
      filePath: workingFilePath,
      isFlattened: false,
      fieldSnapshot: defaultValuesMap,
      createdBy: actor._id,
      notes: 'Independent working copy created upon assignment.',
    });

    await recordActivity({
      req,
      actor,
      documentId: doc._id,
      assignmentId: assignment._id,
      targetStaff: staff,
      action: 'DOCUMENT_ASSIGNED',
      details: `Assigned "${doc.title}" to ${staff.name} (${staff.email}).`,
      metadata: { dueDate },
    });

    newlyAssigned.push(assignment.toJSON());
  }

  return { newlyAssigned, alreadyAssigned };
}
