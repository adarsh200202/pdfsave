import { UserPlus } from 'lucide-react';
import { getStatusMeta } from '../../../utils/formatters';

function getInitials(name) {
  const parts = String(name || 'S')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function DocumentProgressCell({
  doc,
  onAssign,
  onViewSubmissions,
  variant = 'table',
}) {
  const assignments = doc.assignments || [];
  const totalAssigned = doc.totalAssigned ?? assignments.length;

  if (totalAssigned === 0) {
    return (
      <div className={variant === 'card' ? 'flex items-center justify-between gap-2' : 'space-y-1'}>
        <span className="text-xs text-slate-400">No staff assigned</span>
        <button
          type="button"
          onClick={() => onAssign?.(doc)}
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
        >
          <UserPlus className="w-3.5 h-3.5" />
          Assign staff
        </button>
      </div>
    );
  }

  const completedCount = doc.completedCount ?? 0;
  const reopenedCount = doc.reopenedCount ?? 0;
  const inProgressCount = assignments.filter((a) => a.status === 'in_progress').length;

  const completedPct = Math.round((completedCount / totalAssigned) * 100);
  const completedWidth = (completedCount / totalAssigned) * 100;
  const reopenedWidth = (reopenedCount / totalAssigned) * 100;
  const inProgressWidth = (inProgressCount / totalAssigned) * 100;

  const visibleAvatars = assignments.slice(0, 4);
  const extraCount = Math.max(0, assignments.length - visibleAvatars.length);

  const summaryNames =
    assignments.length === 1
      ? assignments[0].staff?.name || 'Staff'
      : assignments.length === 2
      ? assignments.map((a) => (a.staff?.name || 'Staff').split(' ')[0]).join(', ')
      : `${assignments
          .slice(0, 2)
          .map((a) => (a.staff?.name || 'Staff').split(' ')[0])
          .join(', ')} +${assignments.length - 2}`;

  const fullTooltip = assignments
    .map((a) => `${a.staff?.name || 'Staff'} (${getStatusMeta(a.status).label})`)
    .join('\n');

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="tabular-nums text-slate-700">
          <span className="font-semibold text-slate-900">{completedCount}</span>
          <span className="text-slate-400"> / {totalAssigned}</span>{' '}
          <span className="text-slate-500">completed</span>
        </span>
        {reopenedCount > 0 ? (
          <span className="text-[11px] font-medium text-violet-700 bg-violet-50 border border-violet-200/70 px-1.5 py-0.5 rounded-md tabular-nums">
            {reopenedCount} reopened
          </span>
        ) : completedCount === totalAssigned ? (
          <span className="text-[11px] font-medium text-emerald-700 tabular-nums">100%</span>
        ) : null}
      </div>

      {/* Multi-segment progress bar */}
      <div
        className={`h-1.5 w-full rounded-full bg-slate-200/70 overflow-hidden flex ${
          variant === 'table' ? 'max-w-[190px]' : ''
        }`}
        role="progressbar"
        aria-valuenow={completedPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${completedCount} of ${totalAssigned} staff submissions completed`}
      >
        {completedWidth > 0 ? (
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${completedWidth}%` }}
          />
        ) : null}
        {reopenedWidth > 0 ? (
          <div
            className="h-full bg-violet-500 transition-all duration-300"
            style={{ width: `${reopenedWidth}%` }}
          />
        ) : null}
        {inProgressWidth > 0 ? (
          <div
            className="h-full bg-sky-500 transition-all duration-300"
            style={{ width: `${inProgressWidth}%` }}
          />
        ) : null}
      </div>

      {/* Staff avatar stack + concise names */}
      <button
        type="button"
        onClick={() => onViewSubmissions?.(doc)}
        title={fullTooltip}
        className="group flex items-center gap-2 text-left max-w-full rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <div className="flex items-center -space-x-1.5 shrink-0">
          {visibleAvatars.map((a) => {
            const meta = getStatusMeta(a.status);
            return (
              <span
                key={a._id}
                className="relative inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 border-2 border-white ring-1 ring-slate-200/80 text-[10px] font-semibold text-slate-700"
              >
                {getInitials(a.staff?.name)}
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-1 ring-white ${meta.dotClass}`}
                />
              </span>
            );
          })}
          {extraCount > 0 ? (
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 border-2 border-white text-[10px] font-semibold text-slate-700 tabular-nums">
              +{extraCount}
            </span>
          ) : null}
        </div>
        <span className="text-xs text-slate-600 group-hover:text-brand-600 truncate transition-colors">
          {summaryNames}
        </span>
      </button>
    </div>
  );
}
