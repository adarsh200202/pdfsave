import { useEffect } from 'react';
import { X } from 'lucide-react';

export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  fullScreen = false,
  bodyClassName = '',
  children,
  footer,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] ${
        fullScreen ? 'p-1.5 sm:p-2.5' : 'p-4'
      }`}
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col ${
          fullScreen
            ? 'max-w-none h-[calc(100vh-0.75rem)] sm:h-[calc(100vh-1.25rem)]'
            : `${maxWidth} max-h-[90vh]`
        }`}
      >
        <div
          className={`flex items-start justify-between gap-4 border-b border-slate-200 shrink-0 ${
            fullScreen ? 'px-5 py-3' : 'px-6 py-4'
          }`}
        >
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-semibold text-slate-900 truncate">{title}</h3>
            {subtitle ? <p className="mt-0.5 text-xs sm:text-sm text-slate-500">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          className={
            bodyClassName ||
            (fullScreen
              ? 'px-4 py-3 overflow-hidden flex-1 min-h-0 flex flex-col'
              : 'px-6 py-4 overflow-y-auto flex-1 doc-scroll')
          }
        >
          {children}
        </div>

        {footer ? (
          <div
            className={`border-t border-slate-200 bg-slate-50 rounded-b-xl flex items-center justify-end gap-3 shrink-0 ${
              fullScreen ? 'px-5 py-3' : 'px-6 py-3.5'
            }`}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
