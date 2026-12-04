import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, ShieldCheck } from 'lucide-react';
import Modal from './Modal';

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  showReasonInput = false,
  reasonLabel = 'Reason / Notes',
  reasonPlaceholder = 'Enter reason...',
  reasonRequired = false,
  loading = false,
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen]);

  const btnStyles = {
    primary: 'bg-brand-600 hover:bg-brand-700 text-white',
    danger: 'bg-red-600 hover:bg-red-700 text-white',
    violet: 'bg-violet-600 hover:bg-violet-700 text-white',
  }[variant] || 'bg-brand-600 hover:bg-brand-700 text-white';

  const Icon = variant === 'danger' ? AlertTriangle : variant === 'violet' ? RotateCcw : ShieldCheck;
  const iconWrap = {
    primary: 'bg-blue-50 text-blue-600',
    danger: 'bg-red-50 text-red-600',
    violet: 'bg-violet-50 text-violet-600',
  }[variant] || 'bg-blue-50 text-blue-600';

  const canConfirm = !reasonRequired || reason.trim().length > 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? undefined : onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason.trim())}
            disabled={loading || !canConfirm}
            className={`px-4 py-2 text-sm font-medium rounded-lg shadow-sm disabled:opacity-50 inline-flex items-center gap-2 ${btnStyles}`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${iconWrap}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="flex-1 text-sm text-slate-600 leading-relaxed">{message}</div>
      </div>

      {showReasonInput ? (
        <div className="mt-4">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            {reasonLabel} {reasonRequired ? <span className="text-red-500">*</span> : null}
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={reasonPlaceholder}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
          />
        </div>
      ) : null}
    </Modal>
  );
}
