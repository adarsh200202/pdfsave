import mongoose from 'mongoose';

const widgetSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, required: true, min: 1 },
    rect: {
      x: { type: Number, required: true },
      y: { type: Number, required: true },
      width: { type: Number, required: true },
      height: { type: Number, required: true },
    },
    exportValue: { type: String, default: '' },
  },
  { _id: false }
);

const fieldChangeEntrySchema = new mongoose.Schema(
  {
    oldValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, default: 'updated' },
  },
  { _id: false }
);

const documentFieldSchema = new mongoose.Schema(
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
      default: null,
      index: true,
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    scope: {
      type: String,
      enum: ['master', 'assignment'],
      required: true,
      default: 'master',
      index: true,
    },
    fieldName: {
      type: String,
      required: true,
      trim: true,
    },
    fieldLabel: {
      type: String,
      default: '',
      trim: true,
    },
    fieldType: {
      type: String,
      enum: ['text', 'date', 'checkbox', 'radio', 'dropdown', 'signature'],
      required: true,
    },
    nativePdfType: {
      type: String,
      default: '',
    },
    pageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    widgets: {
      type: [widgetSchema],
      default: [],
    },
    options: {
      type: [String],
      default: [],
    },
    defaultValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isReadOnly: {
      type: Boolean,
      default: false,
    },
    isRequired: {
      type: Boolean,
      default: false,
    },
    isMultiline: {
      type: Boolean,
      default: false,
    },
    maxLength: {
      type: Number,
      default: null,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    value: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    previousValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isFilled: {
      type: Boolean,
      default: false,
    },
    lastChangedAt: {
      type: Date,
      default: null,
    },
    lastChangedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    changeCount: {
      type: Number,
      default: 0,
    },
    changeHistory: {
      type: [fieldChangeEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

documentFieldSchema.index({ documentId: 1, scope: 1, sortOrder: 1 });
documentFieldSchema.index(
  { assignmentId: 1, fieldName: 1 },
  {
    unique: true,
    partialFilterExpression: { assignmentId: { $type: 'objectId' } },
  }
);

const DocumentField = mongoose.model('DocumentField', documentFieldSchema);
export default DocumentField;
