import mongoose from 'mongoose';

const submittedFieldValueSchema = new mongoose.Schema(
  {
    fieldName: { type: String, required: true },
    fieldLabel: { type: String, default: '' },
    fieldType: { type: String, required: true },
    pageNumber: { type: Number, required: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentSubmissionSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentAssignment',
      required: true,
      index: true,
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    revisionNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    submissionType: {
      type: String,
      enum: ['draft', 'final'],
      required: true,
    },
    status: {
      type: String,
      enum: ['draft', 'submitted', 'locked', 'reopened', 'superseded'],
      required: true,
      index: true,
    },
    fieldValues: {
      type: [submittedFieldValueSchema],
      default: [],
    },
    overlayElements: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    pdfFilePath: {
      type: String,
      required: true,
    },
    fileChecksum: {
      type: String,
      default: '',
    },
    isFlattened: {
      type: Boolean,
      default: false,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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
    notes: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.pdfFilePath;
        delete ret.__v;
        return ret;
      },
    },
  }
);

documentSubmissionSchema.index({ assignmentId: 1, revisionNumber: -1 });

const DocumentSubmission = mongoose.model('DocumentSubmission', documentSubmissionSchema);
export default DocumentSubmission;
