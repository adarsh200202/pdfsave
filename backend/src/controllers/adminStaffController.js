import mongoose from 'mongoose';
import ActivityLog from '../models/ActivityLog.js';
import DocumentAssignment from '../models/DocumentAssignment.js';
import DocumentField from '../models/DocumentField.js';
import DocumentRevision from '../models/DocumentRevision.js';
import DocumentSubmission from '../models/DocumentSubmission.js';
import User from '../models/User.js';
import { fetchAssignmentFieldsAndRevisions } from '../services/assignmentSyncService.js';
import { recordActivity } from '../services/auditService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { deletePrivateFileIfExists } from '../utils/fileStorage.js';

export const createStaff = asyncHandler(async (req, res) => {
  const { name, email, password, department = '', jobTitle = '', status = 'active' } = req.body;

  if (!name || !email || !password) {
    throw new ApiError(400, 'Name, email, and password are required.');
  }
  if (String(password).length < 6) {
    throw new ApiError(400, 'Password must be at least 6 characters long.');
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(409, 'A user with this email already exists.');
  }

  const passwordHash = await User.hashPassword(String(password));
  const staff = await User.create({
    name: String(name).trim(),
    email: normalizedEmail,
    passwordHash,
    role: 'staff',
    department: String(department || '').trim(),
    jobTitle: String(jobTitle || '').trim(),
    status: status === 'inactive' ? 'inactive' : 'active',
    createdBy: req.user._id,
  });

  await recordActivity({
    req,
    actor: req.user,
    targetStaff: staff,
    action: 'STAFF_CREATED',
    details: `Created staff account for ${staff.name} (${staff.email}).`,
  });

  res.status(201).json({
    success: true,
    staff: staff.toJSON(),
  });
});

export const listStaff = asyncHandler(async (req, res) => {
  const { q = '', status = 'all', page = 1, limit = 20 } = req.query;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const filter = { role: 'staff' };
  if (status === 'active' || status === 'inactive') {
    filter.status = status;
  }
  if (String(q).trim()) {
    const regex = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { department: regex }, { jobTitle: regex }];
  }

  const [total, staffList] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
  ]);

  const staffIds = staffList.map((s) => s._id);
  const statsAgg = staffIds.length
    ? await DocumentAssignment.aggregate([
        { $match: { staffId: { $in: staffIds } } },
        {
          $group: {
            _id: '$staffId',
            assignedCount: { $sum: 1 },
            completedCount: {
              $sum: {
                $cond: [{ $in: ['$status', ['submitted', 'locked']] }, 1, 0],
              },
            },
            pendingCount: {
              $sum: {
                $cond: [{ $in: ['$status', ['pending', 'in_progress', 'reopened']] }, 1, 0],
              },
            },
            reopenedCount: {
              $sum: {
                $cond: [{ $eq: ['$status', 'reopened'] }, 1, 0],
              },
            },
          },
        },
      ])
    : [];

  const statsMap = new Map(statsAgg.map((row) => [row._id.toString(), row]));

  const items = staffList.map((s) => {
    const st = statsMap.get(s._id.toString()) || {
      assignedCount: 0,
      completedCount: 0,
      pendingCount: 0,
      reopenedCount: 0,
    };
    return {
      _id: s._id,
      name: s.name,
      email: s.email,
      role: s.role,
      department: s.department,
      jobTitle: s.jobTitle,
      status: s.status,
      lastLoginAt: s.lastLoginAt,
      createdAt: s.createdAt,
      assignedCount: st.assignedCount,
      completedCount: st.completedCount,
      pendingCount: st.pendingCount,
      reopenedCount: st.reopenedCount,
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

export const getStaffById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid staff ID.');
  }

  const staff = await User.findOne({ _id: id, role: 'staff' });
  if (!staff) {
    throw new ApiError(404, 'Staff member not found.');
  }

  const [assignments, recentActivity] = await Promise.all([
    DocumentAssignment.find({ staffId: staff._id })
      .populate(
        'documentId',
        'title originalFileName fileSize pageCount detectedFieldCount editabilityStatus isEditableAcroForm allowOverlayMode'
      )
      .populate('reopenedBy', 'name email')
      .sort({ updatedAt: -1, assignedAt: -1 }),
    ActivityLog.find({
      $or: [{ actorId: staff._id }, { targetStaffId: staff._id }],
    })
      .populate('documentId', 'title originalFileName')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
  ]);

  const { fieldsByAssignment, revisionsByAssignment } = await fetchAssignmentFieldsAndRevisions(
    assignments.map((a) => a._id)
  );

  const enrichedAssignments = assignments.map((a) => {
    const key = a._id.toString();
    return {
      ...a.toJSON(),
      hasWorkingFile: Boolean(a.workingFilePath),
      hasSubmittedFile: Boolean(a.submittedFilePath),
      fields: fieldsByAssignment.get(key) || [],
      revisions: revisionsByAssignment.get(key) || [],
    };
  });

  res.status(200).json({
    success: true,
    staff: staff.toJSON(),
    assignments: enrichedAssignments,
    recentActivity,
  });
});

export const updateStaff = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid staff ID.');
  }

  const staff = await User.findOne({ _id: id, role: 'staff' }).select('+passwordHash');
  if (!staff) {
    throw new ApiError(404, 'Staff member not found.');
  }

  const { name, email, department, jobTitle, status, password } = req.body;
  const previousStatus = staff.status;

  if (email !== undefined) {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (normalizedEmail !== staff.email) {
      const dup = await User.findOne({ email: normalizedEmail, _id: { $ne: staff._id } });
      if (dup) throw new ApiError(409, 'Email is already in use by another account.');
      staff.email = normalizedEmail;
    }
  }
  if (name !== undefined) staff.name = String(name).trim();
  if (department !== undefined) staff.department = String(department).trim();
  if (jobTitle !== undefined) staff.jobTitle = String(jobTitle).trim();
  if (status === 'active' || status === 'inactive') {
    staff.status = status;
  }
  if (password && String(password).trim()) {
    if (String(password).length < 6) {
      throw new ApiError(400, 'New password must be at least 6 characters long.');
    }
    staff.passwordHash = await User.hashPassword(String(password));
  }

  await staff.save();

  const statusChanged = status && previousStatus !== staff.status;
  await recordActivity({
    req,
    actor: req.user,
    targetStaff: staff,
    action: statusChanged ? 'STAFF_STATUS_CHANGED' : 'STAFF_UPDATED',
    details: statusChanged
      ? `Changed ${staff.name}'s account status from ${previousStatus} to ${staff.status}.`
      : `Updated staff profile for ${staff.name}.`,
  });

  res.status(200).json({
    success: true,
    staff: staff.toJSON(),
  });
});

export const deleteStaff = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid staff ID.');
  }

  const staff = await User.findOne({ _id: id, role: 'staff' });
  if (!staff) {
    throw new ApiError(404, 'Staff member not found.');
  }

  const assignments = await DocumentAssignment.find({ staffId: staff._id });
  const revisions = await DocumentRevision.find({ staffId: staff._id });
  const submissions = await DocumentSubmission.find({ staffId: staff._id });

  const filesToDelete = new Set();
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
    DocumentField.deleteMany({ staffId: staff._id, scope: 'assignment' }),
    DocumentRevision.deleteMany({ staffId: staff._id }),
    DocumentSubmission.deleteMany({ staffId: staff._id }),
    DocumentAssignment.deleteMany({ staffId: staff._id }),
  ]);

  await Promise.all([...filesToDelete].map((fp) => deletePrivateFileIfExists(fp)));
  await User.deleteOne({ _id: staff._id });

  await recordActivity({
    req,
    actor: req.user,
    targetStaff: staff,
    action: 'STAFF_DELETED',
    details: `Deleted staff account ${staff.name} (${staff.email}) and removed ${assignments.length} associated assignments.`,
  });

  res.status(200).json({
    success: true,
    message: `Staff member ${staff.name} deleted.`,
  });
});
