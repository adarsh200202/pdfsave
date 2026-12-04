import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage, reportsApi } from '../../services/api';
import { formatDateTime } from '../../utils/formatters';

export default function AdminReportsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [performance, setPerformance] = useState([]);
  const [exportStatus, setExportStatus] = useState('all');

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, perfRes] = await Promise.all([
        reportsApi.overview(),
        reportsApi.staffPerformance(),
      ]);
      setOverview(ovRes.overview);
      setPerformance(perfRes.performance || []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load reports data.'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = async () => {
    try {
      await reportsApi.exportCsv(exportStatus);
      toast.success('CSV submission report downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Export failed.'));
    }
  };

  if (loading && !overview) {
    return <LoadingSpinner label="Generating live database reports..." />;
  }

  const totalAssignments = overview?.totalAssignments || 0;
  const breakdown = overview?.statusBreakdown || {};
  const statusItems = [
    { key: 'pending', label: 'Pending', count: breakdown.pending || 0, color: 'bg-amber-500' },
    { key: 'in_progress', label: 'In Progress', count: breakdown.in_progress || 0, color: 'bg-sky-500' },
    {
      key: 'completed',
      label: 'Submitted & Locked',
      count: (breakdown.submitted || 0) + (breakdown.locked || 0),
      color: 'bg-emerald-500',
    },
    { key: 'reopened', label: 'Reopened', count: breakdown.reopened || 0, color: 'bg-violet-500' },
  ];

  const maxTrend = Math.max(1, ...(overview?.submissionTrend || []).map((d) => d.count));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Performance</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time submission metrics aggregated from MongoDB records and exportable as CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={exportStatus}
            onChange={(e) => setExportStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white text-slate-700"
            aria-label="Select report export scope"
          >
            <option value="all">All Submissions</option>
            <option value="completed">Completed Only</option>
            <option value="pending">Pending Only</option>
            <option value="in_progress">In Progress Only</option>
            <option value="reopened">Reopened Only</option>
          </select>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 shadow-sm"
          >
            <Download className="w-4 h-4" />
            Export CSV Report
          </button>
        </div>
      </div>

      {/* Breakdown & Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Assignment Status Breakdown</h2>
              <p className="text-xs text-slate-500">
                Total assigned document copies: {totalAssignments}
              </p>
            </div>
            <FileSpreadsheet className="w-5 h-5 text-slate-400" />
          </div>

          <div className="space-y-3 pt-1">
            {statusItems.map((item) => {
              const pct = totalAssignments > 0 ? Math.round((item.count / totalAssignments) * 100) : 0;
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{item.label}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${item.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Submissions (Last 14 Days)</h2>
              <p className="text-xs text-slate-500">Daily final PDF completions</p>
            </div>
            <BarChart3 className="w-5 h-5 text-slate-400" />
          </div>

          {(overview?.submissionTrend || []).length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-sm text-slate-400">
              No completed submissions recorded in the past 14 days.
            </div>
          ) : (
            <div className="flex items-end gap-2 h-40 pt-4">
              {overview.submissionTrend.map((day) => {
                const heightPct = Math.max(10, Math.round((day.count / maxTrend) * 100));
                return (
                  <div key={day._id} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                    <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                      {day.count}
                    </span>
                    <div className="w-full flex items-end justify-center h-24">
                      <div
                        className="w-full max-w-[32px] bg-brand-600 rounded-t-md"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 truncate w-full text-center">
                      {day._id.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Staff Performance Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Staff Completion Performance</h2>
          <p className="text-xs text-slate-500">
            Turnaround times, completion rates, and reopen frequencies per staff account
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">Staff Member</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-2.5 text-center">Assigned</th>
                <th className="py-3 px-2.5 text-center">Completed</th>
                <th className="py-3 px-2.5 text-center">Pending</th>
                <th className="py-3 px-2.5 text-center">Reopened</th>
                <th className="py-3 px-2.5 text-center">Rate</th>
                <th className="py-3 px-2.5 text-center">Turnaround</th>
                <th className="py-3 px-3">Last Submission</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {performance.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No staff performance records available yet.
                  </td>
                </tr>
              ) : (
                performance.map((row) => (
                  <tr key={row.staffId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{row.name}</p>
                      <p className="text-xs text-slate-500">{row.email}</p>
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="py-3 px-2.5 text-center tabular-nums">{row.totalAssigned}</td>
                    <td className="py-3 px-2.5 text-center font-medium text-emerald-700 tabular-nums">
                      {row.completed}
                    </td>
                    <td className="py-3 px-2.5 text-center font-medium text-amber-700 tabular-nums">
                      {row.pending + row.inProgress}
                    </td>
                    <td className="py-3 px-2.5 text-center font-medium text-violet-700 tabular-nums">
                      {row.reopened}
                    </td>
                    <td className="py-3 px-2.5 text-center font-semibold text-slate-800 tabular-nums">
                      {row.completionRate}%
                    </td>
                    <td className="py-3 px-2.5 text-center text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {row.avgTurnaroundHours !== null ? `${row.avgTurnaroundHours} hrs` : '—'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTime(row.lastSubmittedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
