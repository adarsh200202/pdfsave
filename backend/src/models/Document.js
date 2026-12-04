import mongoose from 'mongoose';

const pageSizeSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    rotation: { type: Number, default: 0 },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Document title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000,
    },
    instructions: {
      type: String,
      trim: true,
      default: '',
      maxlength: 4000,
    },
    originalFileName: {
      type: String,
      required: true,
    },
    storedOriginalPath: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
    },
    mimeType: {
      type: String,
      default: 'application/pdf',
    },
    fileChecksum: {
      type: String,
      required: true,
    },
    pageCount: {
      type: Number,
      required: true,
      min: 1,
    },
    pageSizes: {
      type: [pageSizeSchema],
      default: [],
    },
    hasAcroForm: {
      type: Boolean,
      default: false,
    },
    isEditableAcroForm: {
      type: Boolean,
      default: false,
    },
    hasXFA: {
      type: Boolean,
      default: false,
    },
    allowOverlayMode: {
      type: Boolean,
      default: false,
    },
    editabilityStatus: {
      type: String,
      enum: ['editable_acroform', 'non_editable_flat', 'xfa_unsupported'],
      required: true,
    },
    editabilityWarnings: {
      type: [String],
      default: [],
    },
    detectedFieldCount: {
      type: Number,
      default: 0,
    },
    fieldTypeCounts: {
      text: { type: Number, default: 0 },
      date: { type: Number, default: 0 },
      checkbox: { type: Number, default: 0 },
      radio: { type: Number, default: 0 },
      dropdown: { type: Number, default: 0 },
      signature: { type: Number, default: 0 },
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.storedOriginalPath;
        delete ret.__v;
        return ret;
      },
    },
  }
);

documentSchema.index({ title: 'text', description: 'text', originalFileName: 'text' });

const Document = mongoose.model('Document', documentSchema);
export default Document;
