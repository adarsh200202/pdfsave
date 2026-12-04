import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  FolderOpen,
  RotateCcw,
  Upload,
  Users,
} from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import StatCard from '../../components/StatCard';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import {
  adminDocumentsApi,
  getErrorMessage,
  reportsApi,
} from '../../services/api';
import { formatDateTime, getActionLabel } from '../../utils/formatters';
import UploadPdfModal from './UploadPdfModal';

export default function AdminDashboardPage() {
  const toast = useToast();
  const [overview, setOverview] = useState(null);
  const [recentDocs, setRecentDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, docsRes] = await Promise.all([
        reportsApi.overview(),
        adminDocumentsApi.list({ page: 1, limit: 6 }),
      ]);
      setOverview(ovRes.overview);
      setRecentDocs(docsRes.items || []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load dashboard overview.'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleExportCsv = async () => {
    try {
      await reportsApi.exportCsv('all');
      toast.success('Submission report exported.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to export CSV report.'));
    }
  };

  if (loading && !overview) {
    return <LoadingSpinner label="Loading Super Admin dashboard..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Super Admin Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor editable PDF templates, staff submissions, and live audit activity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-sm"
          >
            <Download className="w-4 h-4" />
            Export Report
          </button>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 shadow-sm"
          >
            <Upload className="w-4 h-4" />
            Upload PDF
          </button>
        </div>
      </div>

      {/* 6 Required Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
        <StatCard
          title="Total Staff"
          value={overview?.totalStaff ?? 0}
          subtitle={`${overview?.activeStaff ?? 0} active`}
          icon={Users}
          tone="blue"
        />
        <StatCard
          title="Total PDF Documents"
          value={overview?.totalDocuments ?? 0}
          subtitle="Master templates"
          icon={FileText}
          tone="slate"
        />
        <StatCard
          title="Assigned Documents"
          value={overview?.totalAssignments ?? 0}
          subtitle={`Across ${overview?.assignedDocuments ?? 0} PDFs`}
          icon={FolderOpen}
          tone="sky"
        />
        <StatCard
          title="Pending Documents"
          value={overview?.pendingDocuments ?? 0}
          subtitle={`${overview?.inProgressDocuments ?? 0} in progress`}
          icon={Clock}
          tone="amber"
        />
        <StatCard
          title="Completed Documents"
          value={overview?.completedDocuments ?? 0}
          subtitle="Submitted & locked"
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          title="Reopened Documents"
          value={overview?.reopenedDocuments ?? 0}
          subtitle="Awaiting revision"
          icon={RotateCcw}
          tone="violet"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Documents Table */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent PDF Documents</h2>
              <p className="text-xs text-slate-500">Latest uploaded documents and assignment progress</p>
            </div>
            <Link
              to="/admin/documents"
              className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
            >
              View all
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Assigned Staff</th>
                  <th className="py-3 px-4">Completed</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentDocs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No PDF documents uploaded yet. Click &ldquo;Upload PDF&rdquo; to begin.
                    </td>
                  </tr>
                ) : (
                  recentDocs.map((doc) => (
                    <tr key={doc._id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 truncate max-w-[220px]">{doc.title}</p>
                        <p className="text-xs text-slate-500">
                          {doc.pageCount}p • {doc.detectedFieldCount} fields
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {doc.totalAssigned === 0 ? (
                          <span className="text-xs text-slate-400">Not assigned</span>
                        ) : (
                          <span className="text-xs font-medium">
                            {doc.totalAssigned} staff member{doc.totalAssigned === 1 ? '' : 's'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700 tabular-nums text-xs">
                        {doc.completedCount} / {doc.totalAssigned}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={doc.aggregateStatus} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          to={`/admin/documents/${doc._id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100"
                        >
                          <FileCheck className="w-3.5 h-3.5" />
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Audit Trail */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Recent Audit Trail</h2>
            <p className="text-xs text-slate-500">Immutable system activity feed</p>
          </div>
          <div className="p-4 space-y-3 max-h-[420px] overflow-y-auto doc-scroll flex-1">
            {(overview?.recentActivity || []).length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">No recorded activity yet.</p>
            ) : (
              overview.recentActivity.map((log) => (
                <div
                  key={log._id}
                  className="rounded-lg border border-slate-100 bg-slate-50/60 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">{getActionLabel(log.action)}</span>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{log.details}</p>
                  {log.fieldChanges?.length > 0 ? (
                    <p className="text-[11px] text-brand-700 font-medium">
                      {log.fieldChanges.length} field change{log.fieldChanges.length === 1 ? '' : 's'} tracked
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <UploadPdfModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={loadDashboard}
      />
    </div>
  );
}
