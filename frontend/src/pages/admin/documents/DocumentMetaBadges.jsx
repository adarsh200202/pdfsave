import { FileText, ListChecks } from 'lucide-react';
import { formatFileSize } from '../../../utils/formatters';

export function DocumentTypeIcon({ doc, size = 'md' }) {
  const isAcro = Boolean(doc.isEditableAcroForm);
  const isOverlay = !isAcro && Boolean(doc.allowOverlayMode);

  const toneClass = isAcro
    ? 'bg-brand-50 border-brand-200/80 text-brand-600'
    : isOverlay
    ? 'bg-amber-50 border-amber-200/80 text-amber-600'
    : 'bg-slate-100 border-slate-200 text-slate-500';

  const boxSize = size === 'lg' ? 'w-11 h-11 rounded-xl' : 'w-9 h-9 rounded-lg';
  const iconSize = size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <div
      className={`${boxSize} border flex items-center justify-center shrink-0 ${toneClass}`}
      aria-hidden="true"
    >
      <FileText className={iconSize} />
    </div>
  );
}

export function DocumentMetaBadges({ doc, onOpenRequiredFields, compact = false }) {
  const reqCount = doc.requiredFieldsCount || 0;

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
      <span
        className={`font-mono text-[11px] text-slate-600 bg-slate-100 border border-slate-200/70 px-1.5 py-0.5 rounded-md truncate ${
          compact ? 'max-w-[150px]' : 'max-w-[190px]'
        }`}
        title={doc.originalFileName}
      >
        {doc.originalFileName}
      </span>

      <span className="text-slate-400" aria-hidden="true">
        •
      </span>
      <span className="tabular-nums whitespace-nowrap">{formatFileSize(doc.fileSize)}</span>

      <span className="text-slate-400" aria-hidden="true">
        •
      </span>
      <span className="tabular-nums whitespace-nowrap">
        {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'}
      </span>

      {doc.isEditableAcroForm ? (
        <>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-blue-50 border border-blue-200/70 text-blue-700 text-[11px] font-medium whitespace-nowrap">
            AcroForm · {doc.detectedFieldCount}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenRequiredFields?.(doc);
            }}
            title="Configure which PDF fields are required for staff"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
              reqCount > 0
                ? 'bg-rose-50 border-rose-200/80 text-rose-700 hover:bg-rose-100'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-800'
            }`}
          >
            <ListChecks className="w-3 h-3 shrink-0" />
            {reqCount > 0 ? `${reqCount} required` : 'Set required'}
          </button>
        </>
      ) : (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-amber-800 text-[11px] font-medium whitespace-nowrap">
          {doc.allowOverlayMode ? 'Overlay Mode' : 'Non-Editable'}
        </span>
      )}
    </div>
  );
}
