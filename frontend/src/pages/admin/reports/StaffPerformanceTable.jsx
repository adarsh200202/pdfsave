import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search, Users, X } from 'lucide-react';
import EmptyState from '../../../components/EmptyState';
import StatusBadge from '../../../components/StatusBadge';
import { formatDateTime } from '../../../utils/formatters';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All Staff' },
  { value: 'active', label: 'Active' },
  { value: 'needs_attention', label: 'Pending / Reopened' },
  { value: 'completed_all', label: '100% Complete' },
  { value: 'inactive', label: 'Inactive' },
];

const SORTABLE_COLUMNS = [
  { key: 'name', label: 'Staff Member', align: 'left' },
  { key: 'status', label: 'Status', align: 'left' },
  { key: 'totalAssigned', label: 'Assigned', align: 'center' },
  { key: 'completed', label: 'Completed', align: 'center' },
  { key: 'pendingWork', label: 'Pending', align: 'center' },
  { key: 'reopened', label: 'Reopened', align: 'center' },
  { key: 'completionRate', label: 'Completion', align: 'left' },
  { key: 'avgTurnaroundHours', label: 'Turnaround', align: 'center' },
  { key: 'lastSubmittedAt', label: 'Last Submission', align: 'left' },
];

function getRateBarColor(rate, totalAssigned) {
  if (totalAssigned === 0) return 'bg-slate-300';
  if (rate >= 80) return 'bg-emerald-500';
  if (rate >= 40) return 'bg-brand-600';
  return 'bg-amber-500';
}

function getSortValue(row, key) {
  if (key === 'pendingWork') return (row.pending || 0) + (row.inProgress || 0);
  if (key === 'lastSubmittedAt') return row.lastSubmittedAt ? new Date(row.lastSubmittedAt).getTime() : -1;
  if (key === 'avgTurnaroundHours') {
    return row.avgTurnaroundHours !== null && row.avgTurnaroundHours !== undefined
      ? row.avgTurnaroundHours
      : Number.POSITIVE_INFINITY;
  }
  return row[key];
}

/**
 * Interactive, searchable, and sortable Staff Completion Performance table.
 */
export default function StaffPerformanceTable({ performance = [] }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortKey, setSortKey] = useState('completionRate');
  const [sortDir, setSortDir] = useState('desc');

  const handleToggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'status' || key === 'avgTurnaroundHours' ? 'asc' : 'desc');
    }
  };

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = performance.filter((row) => {
      const pendingWork = (row.pending || 0) + (row.inProgress || 0);
      if (statusFilter === 'active' && row.status !== 'active') return false;
      if (statusFilter === 'inactive' && row.status !== 'inactive') return false;
      if (statusFilter === 'needs_attention' && pendingWork === 0 && (row.reopened || 0) === 0) {
        return false;
      }
      if (
        statusFilter === 'completed_all' &&
        (row.totalAssigned === 0 || row.completionRate < 100)
      ) {
        return false;
      }

      if (!query) return true;
      return [row.name, row.email, row.department, row.jobTitle]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(query));
    });

    return [...list].sort((a, b) => {
      const valA = getSortValue(a, sortKey);
      const valB = getSortValue(b, sortKey);

      let cmp = 0;
      if (typeof valA === 'string' || typeof valB === 'string') {
        cmp = String(valA || '').localeCompare(String(valB || ''));
      } else {
        cmp = (valA ?? 0) - (valB ?? 0);
      }

      if (cmp === 0) {
        cmp = String(a.name || '').localeCompare(String(b.name || ''));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [performance, search, statusFilter, sortKey, sortDir]);

  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-5 border-b border-slate-200 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Staff Completion Performance</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Turnaround times, completion progress, reopens, and recent submission timestamps per
              staff account
            </p>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff, email, department..."
              aria-label="Search staff performance"
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-600"
                aria-label="Clear staff search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            Showing <strong className="text-slate-800">{filteredRows.length}</strong> of{' '}
            <strong className="text-slate-800">{performance.length}</strong> staff
          </span>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={Users}
            title={
              performance.length === 0
                ? 'No staff accounts yet'
                : 'No staff match your current filters'
            }
            description={
              performance.length === 0
                ? 'Create staff accounts under Staff Management to start tracking document completion metrics.'
                : 'Try adjusting your search keyword or switching the status filter.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100"
                >
                  Reset filters
                </button>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                {SORTABLE_COLUMNS.map((col) => {
                  const isSorted = sortKey === col.key;
                  const alignClass = col.align === 'center' ? 'text-center' : 'text-left';
                  return (
                    <th key={col.key} className={`py-3 px-3 ${alignClass} whitespace-nowrap`}>
                      <button
                        type="button"
                        onClick={() => handleToggleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-slate-800 transition-colors ${
                          isSorted ? 'text-slate-900' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-brand-600" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-brand-600" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-slate-300" />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRows.map((row) => {
                const pendingWork = (row.pending || 0) + (row.inProgress || 0);
                const roleLine = [row.department, row.jobTitle].filter(Boolean).join(' • ');
                return (
                  <tr key={row.staffId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0">
                          {row.name?.charAt(0)?.toUpperCase() || 'S'}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">{row.name}</p>
                          <p className="text-xs text-slate-500 truncate">{row.email}</p>
                          {roleLine ? (
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">{roleLine}</p>
                          ) : null}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <StatusBadge status={row.status} />
                    </td>

                    <td className="py-3.5 px-3 text-center font-medium text-slate-700 tabular-nums">
                      {row.totalAssigned}
                    </td>

                    <td className="py-3.5 px-3 text-center tabular-nums">
                      <span
                        className={`inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full text-xs font-semibold ${
                          row.completed > 0
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.completed}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 text-center tabular-nums">
                      <span
                        className={`inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full text-xs font-semibold ${
                          pendingWork > 0 ? 'bg-amber-50 text-amber-700' : 'text-slate-400'
                        }`}
                      >
                        {pendingWork}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 text-center tabular-nums">
                      <span
                        className={`inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full text-xs font-semibold ${
                          row.reopened > 0 ? 'bg-violet-50 text-violet-700' : 'text-slate-400'
                        }`}
                      >
                        {row.reopened}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 min-w-[140px]">
                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${getRateBarColor(
                              row.completionRate,
                              row.totalAssigned
                            )}`}
                            style={{ width: `${row.completionRate}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-slate-800 tabular-nums w-9 text-right">
                          {row.completionRate}%
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {row.avgTurnaroundHours !== null && row.avgTurnaroundHours !== undefined
                        ? `${row.avgTurnaroundHours} hrs`
                        : '—'}
                    </td>

                    <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      <p>{formatDateTime(row.lastSubmittedAt)}</p>
                      {row.totalDownloads > 0 ? (
                        <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          {row.totalDownloads} download{row.totalDownloads === 1 ? '' : 's'}
                        </p>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
