import mongoose from 'mongoose';

const overlayElementSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    type: {
      type: String,
      enum: ['text', 'date', 'checkbox', 'signature'],
      required: true,
    },
    label: { type: String, default: '' },
    pageNumber: { type: Number, required: true, min: 1 },
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    value: { type: mongoose.Schema.Types.Mixed, default: '' },
    fontSize: { type: Number, default: 12 },
    color: { type: String, default: '#0f172a' },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentAssignmentSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignedAt: {
      type: Date,
      default: Date.now,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    instructions: {
      type: String,
      trim: true,
      default: '',
      maxlength: 4000,
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'submitted', 'locked', 'reopened'],
      default: 'pending',
      index: true,
    },
    isLocked: {
      type: Boolean,
      default: false,
      index: true,
    },
    workingFilePath: {
      type: String,
      required: true,
    },
    submittedFilePath: {
      type: String,
      default: null,
    },
    currentRevision: {
      type: Number,
      default: 0,
    },
    draftValues: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    overlayElements: {
      type: [overlayElementSchema],
      default: [],
    },
    filledFieldsCount: {
      type: Number,
      default: 0,
    },
    totalFieldsCount: {
      type: Number,
      default: 0,
    },
    lastOpenedAt: {
      type: Date,
      default: null,
    },
    lastSavedAt: {
      type: Date,
      default: null,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    reopenedAt: {
      type: Date,
      default: null,
    },
    reopenedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reopenReason: {
      type: String,
      default: '',
    },
    reopenCount: {
      type: Number,
      default: 0,
    },
    downloadCount: {
      type: Number,
      default: 0,
    },
    lastDownloadedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.workingFilePath;
        delete ret.submittedFilePath;
        delete ret.__v;
        return ret;
      },
    },
  }
);

documentAssignmentSchema.index({ documentId: 1, staffId: 1 }, { unique: true });

const DocumentAssignment = mongoose.model('DocumentAssignment', documentAssignmentSchema);
export default DocumentAssignment;
