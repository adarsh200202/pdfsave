export function formatDate(value, fallback = '—') {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(value, fallback = '—') {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const num = bytes / 1024 ** idx;
  return `${num.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatFieldValueForDisplay(val, fieldType) {
  if (val === undefined || val === null || val === '') return '—';
  if (fieldType === 'checkbox') {
    return val === true || val === 'true' || val === 'Yes' || val === 'On' ? 'Checked' : 'Unchecked';
  }
  if (fieldType === 'signature' || (typeof val === 'string' && val.startsWith('data:image/'))) {
    return '[Signature Image]';
  }
  if (Array.isArray(val)) return val.join(', ') || '—';
  return String(val);
}

const STATUS_META = {
  pending: {
    label: 'Pending',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  in_progress: {
    label: 'In Progress',
    className: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  submitted: {
    label: 'Submitted',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  locked: {
    label: 'Submitted & Locked',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  completed: {
    label: 'Completed',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  reopened: {
    label: 'Reopened',
    className: 'bg-violet-50 text-violet-800 border-violet-200',
    dotClass: 'bg-violet-600',
  },
  unassigned: {
    label: 'Unassigned',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
  },
  active: {
    label: 'Active',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  inactive: {
    label: 'Inactive',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
  },
};

export function getStatusMeta(status) {
  return (
    STATUS_META[status] || {
      label: String(status || 'Unknown'),
      className: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400',
    }
  );
}

const ACTION_LABELS = {
  LOGIN: 'User Login',
  LOGOUT: 'User Logout',
  STAFF_CREATED: 'Staff Created',
  STAFF_UPDATED: 'Staff Updated',
  STAFF_STATUS_CHANGED: 'Staff Status Changed',
  STAFF_DELETED: 'Staff Deleted',
  DOCUMENT_UPLOADED: 'PDF Uploaded',
  DOCUMENT_DELETED: 'PDF Deleted',
  DOCUMENT_ASSIGNED: 'Document Assigned',
  REQUIRED_FIELDS_UPDATED: 'Required Fields Updated',
  DOCUMENT_OPENED: 'Opened in Editor',
  FIELD_UPDATED: 'Fields Modified',
  DRAFT_SAVED: 'Draft Saved',
  DOCUMENT_SUBMITTED: 'Submitted Final PDF',
  DOCUMENT_LOCKED: 'Document Locked',
  DOCUMENT_REOPENED: 'Document Reopened',
  PDF_PREVIEWED: 'PDF Previewed',
  PDF_DOWNLOADED: 'PDF Downloaded',
};

export function getActionLabel(action) {
  return ACTION_LABELS[action] || action;
}
