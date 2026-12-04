import ActivityLog from '../models/ActivityLog.js';
import Document from '../models/Document.js';
import DocumentAssignment from '../models/DocumentAssignment.js';
import User from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function escapeCsvCell(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const getReportsOverview = asyncHandler(async (_req, res) => {
  const [
    totalStaff,
    activeStaff,
    totalDocuments,
    assignedDocsDistinct,
    assignmentCounts,
    recentActivity,
    submissionTrend,
  ] = await Promise.all([
    User.countDocuments({ role: 'staff' }),
    User.countDocuments({ role: 'staff', status: 'active' }),
    Document.countDocuments({ status: 'active' }),
    DocumentAssignment.distinct('documentId'),
    DocumentAssignment.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
    ActivityLog.find({})
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('documentId', 'title')
      .lean(),
    DocumentAssignment.aggregate([
      {
        $match: {
          submittedAt: {
            $ne: null,
            $gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
          },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$submittedAt' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const statusMap = {
    pending: 0,
    in_progress: 0,
    submitted: 0,
    locked: 0,
    reopened: 0,
  };
  for (const row of assignmentCounts) {
    if (Object.prototype.hasOwnProperty.call(statusMap, row._id)) {
      statusMap[row._id] = row.count;
    }
  }

  const totalAssignments = Object.values(statusMap).reduce((sum, v) => sum + v, 0);
  const completedDocuments = statusMap.submitted + statusMap.locked;
  const pendingDocuments = statusMap.pending + statusMap.in_progress;

  res.status(200).json({
    success: true,
    overview: {
      totalStaff,
      activeStaff,
      totalDocuments,
      assignedDocuments: assignedDocsDistinct.length,
      totalAssignments,
      pendingDocuments,
      inProgressDocuments: statusMap.in_progress,
      completedDocuments,
      reopenedDocuments: statusMap.reopened,
      statusBreakdown: statusMap,
      submissionTrend,
      recentActivity,
    },
  });
});

export const getStaffPerformance = asyncHandler(async (_req, res) => {
  const [staffMembers, agg] = await Promise.all([
    User.find({ role: 'staff' }).sort({ name: 1 }).lean(),
    DocumentAssignment.aggregate([
      {
        $group: {
          _id: '$staffId',
          totalAssigned: { $sum: 1 },
          pending: {
            $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] },
          },
          inProgress: {
            $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] },
          },
          completed: {
            $sum: { $cond: [{ $in: ['$status', ['submitted', 'locked']] }, 1, 0] },
          },
          reopened: {
            $sum: { $cond: [{ $eq: ['$status', 'reopened'] }, 1, 0] },
          },
          totalReopenCount: { $sum: '$reopenCount' },
          totalDownloads: { $sum: '$downloadCount' },
          lastSubmittedAt: { $max: '$submittedAt' },
          lastSavedAt: { $max: '$lastSavedAt' },
          avgTurnaroundMs: {
            $avg: {
              $cond: [
                { $and: [{ $ne: ['$submittedAt', null] }, { $ne: ['$assignedAt', null] }] },
                { $subtract: ['$submittedAt', '$assignedAt'] },
                null,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const aggMap = new Map(agg.map((a) => [a._id.toString(), a]));

  const performance = staffMembers.map((staff) => {
    const metrics = aggMap.get(staff._id.toString()) || {
      totalAssigned: 0,
      pending: 0,
      inProgress: 0,
      completed: 0,
      reopened: 0,
      totalReopenCount: 0,
      totalDownloads: 0,
      lastSubmittedAt: null,
      lastSavedAt: null,
      avgTurnaroundMs: null,
    };

    const completionRate =
      metrics.totalAssigned > 0
        ? Math.round((metrics.completed / metrics.totalAssigned) * 100)
        : 0;
    const avgTurnaroundHours =
      metrics.avgTurnaroundMs != null
        ? Number((metrics.avgTurnaroundMs / (1000 * 60 * 60)).toFixed(1))
        : null;

    return {
      staffId: staff._id,
      name: staff.name,
      email: staff.email,
      department: staff.department,
      jobTitle: staff.jobTitle,
      status: staff.status,
      lastLoginAt: staff.lastLoginAt,
      totalAssigned: metrics.totalAssigned,
      pending: metrics.pending,
      inProgress: metrics.inProgress,
      completed: metrics.completed,
      reopened: metrics.reopened,
      completionRate,
      avgTurnaroundHours,
      totalReopenCount: metrics.totalReopenCount,
      totalDownloads: metrics.totalDownloads,
      lastSubmittedAt: metrics.lastSubmittedAt,
      lastSavedAt: metrics.lastSavedAt,
    };
  });

  res.status(200).json({
    success: true,
    performance,
  });
});

export const exportSubmissionReport = asyncHandler(async (req, res) => {
  const { status = 'all' } = req.query;
  const filter = {};
  if (status !== 'all') {
    if (status === 'completed') {
      filter.status = { $in: ['submitted', 'locked'] };
    } else {
      filter.status = status;
    }
  }

  const assignments = await DocumentAssignment.find(filter)
    .populate('documentId', 'title originalFileName detectedFieldCount editabilityStatus')
    .populate('staffId', 'name email department jobTitle')
    .populate('reopenedBy', 'name email')
    .sort({ updatedAt: -1 })
    .lean();

  const headers = [
    'Assignment ID',
    'Document Title',
    'Original PDF File',
    'Staff Name',
    'Staff Email',
    'Department',
    'Status',
    'Locked',
    'Assigned Date',
    'Due Date',
    'Last Saved Date',
    'Submitted Date',
    'Locked Date',
    'Filled Fields',
    'Total Fields',
    'Revisions',
    'Reopen Count',
    'Reopened By',
    'Reopen Reason',
  ];

  const rows = assignments.map((a) => [
    a._id,
    a.documentId?.title || '',
    a.documentId?.originalFileName || '',
    a.staffId?.name || '',
    a.staffId?.email || '',
    a.staffId?.department || '',
    a.status,
    a.isLocked ? 'Yes' : 'No',
    a.assignedAt ? new Date(a.assignedAt).toISOString() : '',
    a.dueDate ? new Date(a.dueDate).toISOString() : '',
    a.lastSavedAt ? new Date(a.lastSavedAt).toISOString() : '',
    a.submittedAt ? new Date(a.submittedAt).toISOString() : '',
    a.lockedAt ? new Date(a.lockedAt).toISOString() : '',
    a.filledFieldsCount ?? 0,
    a.totalFieldsCount ?? 0,
    a.currentRevision ?? 0,
    a.reopenCount ?? 0,
    a.reopenedBy?.name || '',
    a.reopenReason || '',
  ]);

  const csvLines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  const csvContent = csvLines.join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="docvault-submissions-report-${new Date().toISOString().slice(0, 10)}.csv"`
  );
  res.status(200).send(csvContent);
});
