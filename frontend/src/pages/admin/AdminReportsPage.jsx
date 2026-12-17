import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import StatCard from '../../components/StatCard';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage, reportsApi } from '../../services/api';
import { formatDateTime, getActionLabel } from '../../utils/formatters';
import StaffPerformanceTable from './reports/StaffPerformanceTable';
import StatusDonutCard from './reports/StatusDonutCard';
import SubmissionTrendCard from './reports/SubmissionTrendCard';

export default function AdminReportsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [overview, setOverview] = useState(null);
  const [performance, setPerformance] = useState([]);
  const [exportStatus, setExportStatus] = useState('all');

  const loadReports = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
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
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await reportsApi.exportCsv(exportStatus);
      toast.success('CSV submission report downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Export failed.'));
    } finally {
      setExporting(false);
    }
  };

  const totalAssignments = overview?.totalAssignments || 0;
  const breakdown = overview?.statusBreakdown || {};
  const completedCount = (breakdown.submitted || 0) + (breakdown.locked || 0);
  const pendingCount = breakdown.pending || 0;
  const inProgressCount = breakdown.in_progress || 0;
  const reopenedCount = breakdown.reopened || 0;

  const statusItems = useMemo(
    () => [
      {
        key: 'completed',
        label: 'Submitted & Locked',
        count: completedCount,
        dotClass: 'bg-emerald-500',
        barClass: 'bg-emerald-500',
        strokeClass: 'stroke-emerald-500',
      },
      {
        key: 'in_progress',
        label: 'In Progress',
        count: inProgressCount,
        dotClass: 'bg-sky-500',
        barClass: 'bg-sky-500',
        strokeClass: 'stroke-sky-500',
      },
      {
        key: 'pending',
        label: 'Pending',
        count: pendingCount,
        dotClass: 'bg-amber-500',
        barClass: 'bg-amber-500',
        strokeClass: 'stroke-amber-500',
      },
      {
        key: 'reopened',
        label: 'Reopened',
        count: reopenedCount,
        dotClass: 'bg-violet-500',
        barClass: 'bg-violet-500',
        strokeClass: 'stroke-violet-500',
      },
    ],
    [completedCount, inProgressCount, pendingCount, reopenedCount]
  );

  const exportOptions = useMemo(
    () => [
      { value: 'all', label: 'All Submissions', count: totalAssignments },
      { value: 'completed', label: 'Completed Only', count: completedCount },
      { value: 'pending', label: 'Pending Only', count: pendingCount },
      { value: 'in_progress', label: 'In Progress Only', count: inProgressCount },
      { value: 'reopened', label: 'Reopened Only', count: reopenedCount },
    ],
    [totalAssignments, completedCount, pendingCount, inProgressCount, reopenedCount]
  );

  const selectedExportOption =
    exportOptions.find((o) => o.value === exportStatus) || exportOptions[0];

  const kpiStats = useMemo(() => {
    const completionPct =
      totalAssignments > 0 ? Math.round((completedCount / totalAssignments) * 100) : 0;

    let weightedHours = 0;
    let completedWithTurnaround = 0;
    let contributorsWithCompletions = 0;

    for (const row of performance) {
      if ((row.completed || 0) > 0) {
        contributorsWithCompletions += 1;
        if (row.avgTurnaroundHours !== null && row.avgTurnaroundHours !== undefined) {
          weightedHours += row.avgTurnaroundHours * row.completed;
          completedWithTurnaround += row.completed;
        }
      }
    }

    const avgTurnaroundLabel =
      completedWithTurnaround > 0
        ? `${(weightedHours / completedWithTurnaround).toFixed(1)} hrs`
        : '—';

    return {
      completionPct,
      avgTurnaroundLabel,
      contributorsWithCompletions,
      openWorkload: pendingCount + inProgressCount + reopenedCount,
    };
  }, [totalAssignments, completedCount, pendingCount, inProgressCount, reopenedCount, performance]);

  const recentAuditItems = (overview?.recentActivity || []).slice(0, 6);

  if (loading && !overview) {
    return <LoadingSpinner label="Generating live database reports..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Performance</h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Live Data
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Real-time submission metrics across{' '}
            <span className="font-medium text-slate-700 tabular-nums">
              {overview?.totalDocuments ?? 0}
            </span>{' '}
            PDF templates and{' '}
            <span className="font-medium text-slate-700 tabular-nums">{totalAssignments}</span>{' '}
            staff assignments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadReports({ silent: true })}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60"
            title="Refresh live metrics"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 p-1 rounded-lg bg-slate-50 border border-slate-200">
            <div className="inline-flex items-center gap-1.5 pl-2 text-slate-500">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <select
                value={exportStatus}
                onChange={(e) => setExportStatus(e.target.value)}
                className="bg-transparent pr-2 py-1 text-sm font-medium text-slate-700 focus:outline-none cursor-pointer"
                aria-label="Select report export scope"
              >
                {exportOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-sm font-semibold text-white bg-brand-600 rounded-md hover:bg-brand-700 shadow-sm transition-colors disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Exporting...' : `Export CSV (${selectedExportOption.count})`}
            </button>
          </div>
        </div>
      </div>

      {/* Executive KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Overall Completion Rate"
          value={`${kpiStats.completionPct}%`}
          subtitle={`${completedCount} of ${totalAssignments} assignments locked`}
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          title="Average Turnaround"
          value={kpiStats.avgTurnaroundLabel}
          subtitle="From assignment to final submit"
          icon={Clock}
          tone="blue"
        />
        <StatCard
          title="Active Staff"
          value={`${overview?.activeStaff ?? 0} / ${overview?.totalStaff ?? 0}`}
          subtitle={`${kpiStats.contributorsWithCompletions} with completed submissions`}
          icon={Users}
          tone="sky"
        />
        <StatCard
          title="Open Workload"
          value={kpiStats.openWorkload}
          subtitle={`${pendingCount} pending • ${inProgressCount} active • ${reopenedCount} reopened`}
          icon={RotateCcw}
          tone="amber"
        />
      </div>

      {/* Analytics Row: Status Donut + 14-Day Trend */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5">
          <StatusDonutCard
            statusItems={statusItems}
            totalAssignments={totalAssignments}
            completedCount={completedCount}
          />
        </div>
        <div className="xl:col-span-7">
          <SubmissionTrendCard submissionTrend={overview?.submissionTrend || []} />
        </div>
      </div>

      {/* Interactive Staff Performance Table */}
      <StaffPerformanceTable performance={performance} />

      {/* Recent Audit Activity Snapshot */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-600">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Audit Activity</h2>
              <p className="text-xs text-slate-500">Latest immutable system &amp; document events</p>
            </div>
          </div>

          <Link
            to="/admin/documents"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
          >
            Inspect documents
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {recentAuditItems.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center bg-slate-50/70 rounded-lg border border-dashed border-slate-200">
            No audit activity recorded yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {recentAuditItems.map((log) => (
              <div
                key={log._id}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 text-xs space-y-1.5 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 truncate">
                    {getActionLabel(log.action)}
                  </span>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed line-clamp-2">{log.details}</p>
                {log.documentId?.title ? (
                  <p className="text-[11px] text-brand-700 font-medium truncate">
                    {log.documentId.title}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
