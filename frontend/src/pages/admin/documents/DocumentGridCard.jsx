import { ArrowUpRight, Calendar, Eye, Trash2, UserPlus } from 'lucide-react';
import StatusBadge from '../../../components/StatusBadge';
import { formatDate, formatDateTime } from '../../../utils/formatters';
import DocumentActionMenu from './DocumentActionMenu';
import { DocumentMetaBadges, DocumentTypeIcon } from './DocumentMetaBadges';
import DocumentProgressCell from './DocumentProgressCell';

export default function DocumentGridCard({
  doc,
  onInspect,
  onViewSubmissions,
  onPreviewOriginal,
  onPreviewCompleted,
  onDownloadOriginal,
  onDownloadCompleted,
  onAssign,
  onRequiredFields,
  onCompare,
  onActivity,
  onReopen,
  onDelete,
}) {
  return (
    <article className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:border-slate-300/90 transition-all flex flex-col justify-between">
      <div className="p-4 sm:p-5 space-y-3.5">
        {/* Top row: icon, status, overflow menu */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <DocumentTypeIcon doc={doc} size="lg" />
            <div className="min-w-0">
              <StatusBadge
                status={doc.aggregateStatus}
                showLockIcon={doc.aggregateStatus === 'completed'}
              />
            </div>
          </div>

          <DocumentActionMenu
            doc={doc}
            onInspect={onInspect}
            onPreviewOriginal={onPreviewOriginal}
            onPreviewCompleted={onPreviewCompleted}
            onDownloadOriginal={onDownloadOriginal}
            onDownloadCompleted={onDownloadCompleted}
            onAssign={onAssign}
            onRequiredFields={onRequiredFields}
            onCompare={onCompare}
            onActivity={onActivity}
            onReopen={onReopen}
            onDelete={onDelete}
          />
        </div>

        {/* Title & Description */}
        <div>
          <button
            type="button"
            onClick={() => onInspect(doc)}
            className="text-base font-semibold text-slate-900 hover:text-brand-600 transition-colors text-left line-clamp-2 leading-snug focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
          >
            {doc.title}
          </button>
          {doc.description ? (
            <p className="text-xs text-slate-500 line-clamp-2 mt-1 leading-relaxed">
              {doc.description}
            </p>
          ) : null}
        </div>

        {/* File & Form Metadata */}
        <DocumentMetaBadges
          doc={doc}
          onOpenRequiredFields={onRequiredFields}
          compact
        />

        {/* Staff Progress Box */}
        <div className="rounded-lg border border-slate-100 bg-slate-50/80 p-3 space-y-2.5">
          <DocumentProgressCell
            doc={doc}
            onAssign={onAssign}
            onViewSubmissions={onViewSubmissions}
            variant="card"
          />

          <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span
              className="inline-flex items-center gap-1"
              title={`Uploaded ${formatDateTime(doc.createdAt)}`}
            >
              <Calendar className="w-3 h-3 text-slate-400" />
              Uploaded {formatDate(doc.createdAt)}
            </span>
            <span
              className="truncate"
              title={
                doc.latestSubmittedAt
                  ? `Latest submission: ${formatDateTime(doc.latestSubmittedAt)}`
                  : `Last updated: ${formatDateTime(doc.latestUpdatedAt)}`
              }
            >
              {doc.latestSubmittedAt
                ? `Submitted ${formatDate(doc.latestSubmittedAt)}`
                : 'No submissions yet'}
            </span>
          </div>
        </div>
      </div>

      {/* Card Footer Quick Actions */}
      <div className="px-4 py-2.5 bg-slate-50/60 border-t border-slate-100 rounded-b-xl flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPreviewOriginal(doc)}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-slate-500" />
            Preview
          </button>
          <button
            type="button"
            onClick={() => onAssign(doc)}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-brand-200 bg-brand-50 text-xs font-medium text-brand-700 hover:bg-brand-100 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Assign
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(doc)}
              title={`Delete ${doc.title}`}
              aria-label={`Delete ${doc.title}`}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onInspect(doc)}
            className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs font-semibold text-slate-700 hover:text-brand-700 hover:bg-brand-50/70 transition-colors"
          >
            Details
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
