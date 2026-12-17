import mongoose from 'mongoose';

const fieldChangeSchema = new mongoose.Schema(
  {
    fieldName: { type: String, required: true },
    fieldType: { type: String, default: 'text' },
    pageNumber: { type: Number, default: 1 },
    oldValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const activityLogSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
      index: true,
    },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentAssignment',
      default: null,
      index: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    actorName: {
      type: String,
      required: true,
    },
    actorEmail: {
      type: String,
      default: '',
    },
    actorRole: {
      type: String,
      enum: ['super_admin', 'staff'],
      required: true,
    },
    targetStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    targetStaffName: {
      type: String,
      default: '',
    },
    action: {
      type: String,
      required: true,
      enum: [
        'LOGIN',
        'LOGOUT',
        'STAFF_CREATED',
        'STAFF_UPDATED',
        'STAFF_STATUS_CHANGED',
        'STAFF_DELETED',
        'DOCUMENT_UPLOADED',
        'DOCUMENT_DELETED',
        'DOCUMENT_ASSIGNED',
        'REQUIRED_FIELDS_UPDATED',
        'DOCUMENT_OPENED',
        'FIELD_UPDATED',
        'DRAFT_SAVED',
        'DOCUMENT_SUBMITTED',
        'DOCUMENT_LOCKED',
        'DOCUMENT_REOPENED',
        'PDF_PREVIEWED',
        'PDF_DOWNLOADED',
      ],
      index: true,
    },
    details: {
      type: String,
      required: true,
    },
    fieldChanges: {
      type: [fieldChangeSchema],
      default: [],
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

function blockAuditMutation() {
  throw new Error('ActivityLog entries are immutable and cannot be modified or deleted.');
}

activityLogSchema.pre('updateOne', blockAuditMutation);
activityLogSchema.pre('updateMany', blockAuditMutation);
activityLogSchema.pre('findOneAndUpdate', blockAuditMutation);
activityLogSchema.pre('deleteOne', blockAuditMutation);
activityLogSchema.pre('deleteMany', blockAuditMutation);
activityLogSchema.pre('findOneAndDelete', blockAuditMutation);

activityLogSchema.index({ documentId: 1, createdAt: -1 });
activityLogSchema.index({ assignmentId: 1, createdAt: -1 });

const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
export default ActivityLog;
