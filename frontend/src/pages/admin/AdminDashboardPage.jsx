import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileCheck,
  FileText,
  FolderOpen,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import Pagination from '../../components/Pagination';
import StatCard from '../../components/StatCard';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import {
  adminDocumentsApi,
  adminStaffApi,
  getErrorMessage,
  reportsApi,
} from '../../services/api';
import { formatDateTime, getActionLabel } from '../../utils/formatters';
import StaffPdfViewModal from './StaffPdfViewModal';
import UploadPdfModal from './UploadPdfModal';

const DOC_STATUS_LABELS = {
  all: 'All PDF Documents',
  assigned: 'Assigned PDF Documents',
  awaiting: 'Pending & In Progress Documents',
  pending: 'Pending Documents',
  in_progress: 'In Progress Documents',
  completed: 'Completed Documents',
  reopened: 'Reopened Documents',
  unassigned: 'Unassigned Documents',
};

export default function AdminDashboardPage() {
  const toast = useToast();
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Dashboard interactive filter state ('documents' or 'staff')
  const [panelView, setPanelView] = useState('documents');

  // Document filter state
  const [docStatus, setDocStatus] = useState('all');
  const [docSearch, setDocSearch] = useState('');
  const [staffFilter, setStaffFilter] = useState('');
  const [docPage, setDocPage] = useState(1);
  const [docs, setDocs] = useState([]);
  const [docPagination, setDocPagination] = useState({ page: 1, limit: 8, total: 0, totalPages: 1 });
  const [docsLoading, setDocsLoading] = useState(true);

  // Staff filter state (when clicking Total Staff card or populating staff dropdown)
  const [staffOptions, setStaffOptions] = useState([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffStatus, setStaffStatus] = useState('all');
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);

  // Delete PDF state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Staff PDF modal state (when inspecting staff from Total Staff panel)
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffModalLoading, setStaffModalLoading] = useState(false);
  const [staffDetail, setStaffDetail] = useState(null);

  const debouncedDocSearch = useDebounce(docSearch, 250);
  const debouncedStaffSearch = useDebounce(staffSearch, 250);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const ovRes = await reportsApi.overview();
      setOverview(ovRes.overview);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load dashboard overview.'));
    } finally {
      setLoadingOverview(false);
    }
  }, [toast]);

  const loadStaffOptions = useCallback(async () => {
    try {
      const res = await adminStaffApi.list({ status: 'all', page: 1, limit: 100 });
      setStaffOptions(res.items || []);
    } catch {
      // Supplementary dropdown; fail quietly
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    setDocsLoading(true);
    try {
      const res = await adminDocumentsApi.list({
        q: debouncedDocSearch,
        status: docStatus,
        staffId: staffFilter,
        page: docPage,
        limit: 8,
      });
      setDocs(res.items || []);
      setDocPagination(res.pagination || { page: 1, limit: 8, total: 0, totalPages: 1 });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load PDF documents.'));
    } finally {
      setDocsLoading(false);
    }
  }, [debouncedDocSearch, docStatus, staffFilter, docPage, toast]);

  const loadStaffPanel = useCallback(async () => {
    if (panelView !== 'staff') return;
    setStaffLoading(true);
    try {
      const res = await adminStaffApi.list({
        q: debouncedStaffSearch,
        status: staffStatus,
        page: 1,
        limit: 20,
      });
      setStaffList(res.items || []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load staff members.'));
    } finally {
      setStaffLoading(false);
    }
  }, [panelView, debouncedStaffSearch, staffStatus, toast]);

  useEffect(() => {
    loadOverview();
    loadStaffOptions();
  }, [loadOverview, loadStaffOptions]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    loadStaffPanel();
  }, [loadStaffPanel]);

  useEffect(() => {
    setDocPage(1);
  }, [debouncedDocSearch, docStatus, staffFilter]);

  const refreshAll = useCallback(() => {
    loadOverview();
    loadDocuments();
    loadStaffOptions();
    if (panelView === 'staff') {
      loadStaffPanel();
    }
  }, [loadOverview, loadDocuments, loadStaffOptions, loadStaffPanel, panelView]);

  const handleSelectDocStatCard = (targetStatus) => {
    setPanelView('documents');
    setDocStatus((prev) => {
      if (targetStatus === 'all') return 'all';
      return prev === targetStatus ? 'all' : targetStatus;
    });
  };

  const handleToggleStaffCard = () => {
    setPanelView((prev) => (prev === 'staff' ? 'documents' : 'staff'));
  };

  const handleResetDocumentFilters = () => {
    setDocSearch('');
    setDocStatus('all');
    setStaffFilter('');
    setDocPage(1);
  };

  const handleExportCsv = async () => {
    try {
      await reportsApi.exportCsv('all');
      toast.success('Submission report exported.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to export CSV report.'));
    }
  };

  const handleConfirmDeletePdf = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await adminDocumentsApi.remove(deleteTarget._id);
      toast.success(`Deleted PDF "${deleteTarget.title}".`);
      setDeleteTarget(null);
      refreshAll();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete PDF document.'));
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenStaffPdfView = async (staff) => {
    setStaffModalOpen(true);
    setStaffModalLoading(true);
    setStaffDetail(null);
    try {
      const res = await adminStaffApi.getById(staff._id);
      setStaffDetail(res);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load staff profile.'));
      setStaffModalOpen(false);
    } finally {
      setStaffModalLoading(false);
    }
  };

  const hasActiveDocFilters = useMemo(
    () => Boolean(docSearch.trim()) || docStatus !== 'all' || Boolean(staffFilter),
    [docSearch, docStatus, staffFilter]
  );

  const documentsPageLink = useMemo(() => {
    const params = new URLSearchParams();
    if (docStatus !== 'all') params.set('status', docStatus);
    if (staffFilter) params.set('staffId', staffFilter);
    const qs = params.toString();
    return qs ? `/admin/documents?${qs}` : '/admin/documents';
  }, [docStatus, staffFilter]);

  if (loadingOverview && !overview) {
    return <LoadingSpinner label="Loading Super Admin dashboard..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Super Admin Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Click any summary card below to filter staff or PDF documents, inspect changes, or
            manage files.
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

      {/* 6 Filterable Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
        <StatCard
          title="Total Staff"
          value={overview?.totalStaff ?? 0}
          subtitle={`${overview?.activeStaff ?? 0} active`}
          icon={Users}
          tone="blue"
          active={panelView === 'staff'}
          onClick={handleToggleStaffCard}
        />
        <StatCard
          title="Total PDF Documents"
          value={overview?.totalDocuments ?? 0}
          subtitle="Master templates"
          icon={FileText}
          tone="slate"
          active={panelView === 'documents' && docStatus === 'all' && !staffFilter && !docSearch.trim()}
          onClick={() => {
            setPanelView('documents');
            handleResetDocumentFilters();
          }}
        />
        <StatCard
          title="Assigned Documents"
          value={overview?.totalAssignments ?? 0}
          subtitle={`Across ${overview?.assignedDocuments ?? 0} PDFs`}
          icon={FolderOpen}
          tone="sky"
          active={panelView === 'documents' && docStatus === 'assigned'}
          onClick={() => handleSelectDocStatCard('assigned')}
        />
        <StatCard
          title="Pending Documents"
          value={overview?.pendingDocuments ?? 0}
          subtitle={`${overview?.inProgressDocuments ?? 0} in progress`}
          icon={Clock}
          tone="amber"
          active={
            panelView === 'documents' &&
            ['awaiting', 'pending', 'in_progress'].includes(docStatus)
          }
          onClick={() => handleSelectDocStatCard('awaiting')}
        />
        <StatCard
          title="Completed Documents"
          value={overview?.completedDocuments ?? 0}
          subtitle="Submitted & locked"
          icon={CheckCircle2}
          tone="emerald"
          active={panelView === 'documents' && docStatus === 'completed'}
          onClick={() => handleSelectDocStatCard('completed')}
        />
        <StatCard
          title="Reopened Documents"
          value={overview?.reopenedDocuments ?? 0}
          subtitle="Awaiting revision"
          icon={RotateCcw}
          tone="violet"
          active={panelView === 'documents' && docStatus === 'reopened'}
          onClick={() => handleSelectDocStatCard('reopened')}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Filterable Main Panel (PDF Documents or Staff Overview) */}
        {panelView === 'staff' ? (
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Staff Directory &amp; Workload
                </h2>
                <p className="text-xs text-slate-500">
                  Filter staff accounts or view their assigned PDFs and changes
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPanelView('documents')}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                >
                  Show Documents
                </button>
                <Link
                  to="/admin/staff"
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
                >
                  Manage staff
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Filter by staff name, email, or department..."
                  aria-label="Filter staff"
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 h-9 shrink-0">
                {[
                  { value: 'all', label: 'All' },
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStaffStatus(opt.value)}
                    className={`px-2.5 h-7 rounded-md text-xs font-medium transition-colors ${
                      staffStatus === opt.value
                        ? 'bg-brand-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {staffLoading ? (
              <LoadingSpinner label="Loading staff directory..." />
            ) : staffList.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={Users}
                  title="No matching staff members"
                  description="Try clearing your search or status filter."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Staff Member</th>
                      <th className="py-3 px-3 text-center">Assigned</th>
                      <th className="py-3 px-3 text-center">Completed</th>
                      <th className="py-3 px-3 text-center">Pending</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {staffList.map((staff) => (
                      <tr key={staff._id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{staff.name}</p>
                          <p className="text-xs text-slate-500">{staff.email}</p>
                        </td>
                        <td className="py-3 px-3 text-center text-xs font-medium text-slate-800 tabular-nums">
                          {staff.assignedCount}
                        </td>
                        <td className="py-3 px-3 text-center text-xs font-medium text-emerald-700 tabular-nums">
                          {staff.completedCount}
                        </td>
                        <td className="py-3 px-3 text-center text-xs font-medium text-amber-700 tabular-nums">
                          {staff.pendingCount}
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge status={staff.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenStaffPdfView(staff)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View PDFs
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {DOC_STATUS_LABELS[docStatus] || 'PDF Documents'}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold tabular-nums">
                    {docPagination.total}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Filter by status, staff member, or keyword, or delete master PDFs
                </p>
              </div>
              <div className="flex items-center gap-3">
                {hasActiveDocFilters ? (
                  <button
                    type="button"
                    onClick={handleResetDocumentFilters}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reset filter
                  </button>
                ) : null}
                <Link
                  to={documentsPageLink}
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
                >
                  View all
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Search PDF title or filename..."
                  aria-label="Search PDF documents"
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-8 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                {docSearch ? (
                  <button
                    type="button"
                    onClick={() => setDocSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>

              <select
                value={docStatus}
                onChange={(e) => setDocStatus(e.target.value)}
                aria-label="Filter documents by status"
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="all">All Statuses</option>
                <option value="assigned">Assigned</option>
                <option value="awaiting">Pending &amp; In Progress</option>
                <option value="pending">Pending Only</option>
                <option value="in_progress">In Progress Only</option>
                <option value="completed">Completed (Submitted &amp; Locked)</option>
                <option value="reopened">Reopened</option>
                <option value="unassigned">Unassigned</option>
              </select>

              <select
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                aria-label="Filter documents by staff member"
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="">All Staff</option>
                {staffOptions.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {docsLoading && docs.length === 0 ? (
              <LoadingSpinner label="Loading filtered PDF documents..." />
            ) : (
              <div className={docsLoading ? 'opacity-60 pointer-events-none' : ''}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Document</th>
                        <th className="py-3 px-4">Assigned Staff</th>
                        <th className="py-3 px-4">Completed</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {docs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-500 text-xs">
                            {hasActiveDocFilters
                              ? 'No PDF documents match your current filters.'
                              : 'No PDF documents uploaded yet. Click "Upload PDF" to begin.'}
                          </td>
                        </tr>
                      ) : (
                        docs.map((doc) => (
                          <tr key={doc._id} className="hover:bg-slate-50/80">
                            <td className="py-3 px-4">
                              <Link
                                to={`/admin/documents/${doc._id}`}
                                className="font-medium text-slate-900 hover:text-brand-600 truncate block max-w-[220px]"
                              >
                                {doc.title}
                              </Link>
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
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <Link
                                  to={`/admin/documents/${doc._id}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100"
                                >
                                  <FileCheck className="w-3.5 h-3.5" />
                                  Inspect
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(doc)}
                                  title={`Delete ${doc.title}`}
                                  aria-label={`Delete ${doc.title}`}
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {docPagination.totalPages > 1 ? (
                  <Pagination
                    page={docPagination.page}
                    totalPages={docPagination.totalPages}
                    total={docPagination.total}
                    limit={docPagination.limit}
                    onPageChange={setDocPage}
                  />
                ) : null}
              </div>
            )}
          </div>
        )}

        {/* Recent Audit Trail */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Recent Audit Trail</h2>
            <p className="text-xs text-slate-500">Immutable system activity feed</p>
          </div>
          <div className="p-4 space-y-3 max-h-[460px] overflow-y-auto doc-scroll flex-1">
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
        onUploaded={refreshAll}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeletePdf}
        title="Delete PDF Document"
        variant="danger"
        confirmLabel="Delete PDF"
        loading={deleting}
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" (${deleteTarget.originalFileName}) along with ${
                deleteTarget.totalAssigned || 0
              } staff assignment copy/copies and all saved revisions? Historical audit logs will remain preserved.`
            : ''
        }
      />

      <StaffPdfViewModal
        isOpen={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        loading={staffModalLoading}
        staffDetail={staffDetail}
      />
    </div>
  );
}
