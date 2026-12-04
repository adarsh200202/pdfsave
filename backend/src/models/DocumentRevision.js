import mongoose from 'mongoose';

const documentRevisionSchema = new mongoose.Schema(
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
      min: 0,
    },
    actionType: {
      type: String,
      enum: ['initial_copy', 'draft_saved', 'submitted', 'reopened'],
      required: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    isFlattened: {
      type: Boolean,
      default: false,
    },
    fieldSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    overlaySnapshot: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    changedFieldsCount: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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
        delete ret.filePath;
        delete ret.__v;
        return ret;
      },
    },
  }
);

documentRevisionSchema.index({ assignmentId: 1, createdAt: -1 });

const DocumentRevision = mongoose.model('DocumentRevision', documentRevisionSchema);
export default DocumentRevision;
