import ActivityLog from '../models/ActivityLog.js';

export async function recordActivity({
  req = null,
  actor,
  documentId = null,
  assignmentId = null,
  targetStaff = null,
  action,
  details,
  fieldChanges = [],
  metadata = {},
}) {
  if (!actor) return null;

  const ipAddress =
    req?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
    req?.socket?.remoteAddress ||
    '';
  const userAgent = req?.headers?.['user-agent'] || '';

  return ActivityLog.create({
    documentId,
    assignmentId,
    actorId: actor._id,
    actorName: actor.name,
    actorEmail: actor.email || '',
    actorRole: actor.role,
    targetStaffId: targetStaff?._id || targetStaff || null,
    targetStaffName: targetStaff?.name || '',
    action,
    details,
    fieldChanges,
    metadata,
    ipAddress,
    userAgent,
  });
}
