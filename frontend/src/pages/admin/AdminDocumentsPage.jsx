import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  LayoutGrid,
  LayoutList,
  ListChecks,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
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
  downloadProtectedFile,
  getErrorMessage,
  reportsApi,
} from '../../services/api';
import { formatDate, formatDateTime } from '../../utils/formatters';
import AssignStaffModal from './AssignStaffModal';
import RequiredFieldsModal from './RequiredFieldsModal';
import UploadPdfModal from './UploadPdfModal';
import DocumentActionMenu from './documents/DocumentActionMenu';
import DocumentGridCard from './documents/DocumentGridCard';
import { DocumentMetaBadges, DocumentTypeIcon } from './documents/DocumentMetaBadges';
import DocumentPreviewModal from './documents/DocumentPreviewModal';
import DocumentProgressCell from './documents/DocumentProgressCell';

const VIEW_STORAGE_KEY = 'docvault_admin_docs_view';

const STATUS_TABS = [
  { value: 'all', label: 'All Documents', dotClass: null },
  { value: 'assigned', label: 'Assigned', dotClass: 'bg-sky-400' },
  { value: 'attention', label: 'Awaiting Completion', dotClass: 'bg-amber-400' },
  { value: 'pending', label: 'Pending', dotClass: 'bg-amber-500' },
  { value: 'in_progress', label: 'In Progress', dotClass: 'bg-sky-500' },
  { value: 'completed', label: 'Completed', dotClass: 'bg-emerald-500' },
  { value: 'reopened', label: 'Reopened', dotClass: 'bg-violet-600' },
  { value: 'unassigned', label: 'Unassigned', dotClass: 'bg-slate-400' },
];

const VALID_STATUS_VALUES = new Set([...STATUS_TABS.map((t) => t.value), 'awaiting']);

function readSavedViewMode() {
  try {
    const saved = localStorage.getItem(VIEW_STORAGE_KEY);
    return saved === 'grid' ? 'grid' : 'table';
  } catch {
    return 'table';
  }
}

export default function AdminDocumentsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawStatusParam = searchParams.get('status');
  const statusFilter = VALID_STATUS_VALUES.has(rawStatusParam) ? rawStatusParam : 'all';
  const staffFilter = searchParams.get('staffId') || '';

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [overview, setOverview] = useState(null);
  const [staffOptions, setStaffOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(12);
  const [viewMode, setViewMode] = useState(readSavedViewMode);

  const updateUrlFilters = useCallback(
    ({ status = statusFilter, staffId = staffFilter } = {}) => {
      const nextParams = new URLSearchParams();
      if (status && status !== 'all') nextParams.set('status', status);
      if (staffId) nextParams.set('staffId', staffId);
      setSearchParams(nextParams, { replace: true });
    },
    [statusFilter, staffFilter, setSearchParams]
  );

  const setStatusFilter = useCallback(
    (nextOrUpdater) => {
      const nextStatus =
        typeof nextOrUpdater === 'function' ? nextOrUpdater(statusFilter) : nextOrUpdater;
      updateUrlFilters({ status: nextStatus });
    },
    [statusFilter, updateUrlFilters]
  );

  const setStaffFilter = useCallback(
    (nextStaffId) => {
      updateUrlFilters({ staffId: nextStaffId });
    },
    [updateUrlFilters]
  );

  const debouncedSearch = useDebounce(search, 300);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [assignDoc, setAssignDoc] = useState(null);
  const [requiredFieldsDoc, setRequiredFieldsDoc] = useState(null);
  const [previewState, setPreviewState] = useState(null); // { doc, mode, assignmentId }
  const [reopenTarget, setReopenTarget] = useState(null); // { doc, assignment }
  const [reopening, setReopening] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const handleChangeViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  };

  const loadOverview = useCallback(async () => {
    try {
      const res = await reportsApi.overview();
      setOverview(res.overview || null);
    } catch {
      // Overview strip is supplementary; fail quietly without disrupting document list
    }
  }, []);

  const loadStaffOptions = useCallback(async () => {
    try {
      const res = await adminStaffApi.list({ status: 'all', page: 1, limit: 100 });
      setStaffOptions(res.items || []);
    } catch {
      // Staff filter dropdown is supplementary; fail quietly
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminDocumentsApi.list({
        q: debouncedSearch,
        status: statusFilter,
        staffId: staffFilter,
        page,
        limit,
      });
      setItems(res.items || []);
      setPagination(res.pagination || { page: 1, limit, total: 0, totalPages: 1 });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load PDF documents.'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, staffFilter, page, limit, toast]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    loadOverview();
    loadStaffOptions();
  }, [loadOverview, loadStaffOptions]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, staffFilter, limit]);

  const refreshAll = useCallback(() => {
    loadDocuments();
    loadOverview();
  }, [loadDocuments, loadOverview]);

  const handleResetFilters = () => {
    setSearch('');
    updateUrlFilters({ status: 'all', staffId: '' });
    setPage(1);
  };

  const handleDownloadOriginal = async (doc) => {
    try {
      await downloadProtectedFile(
        `/documents/${doc._id}/pdf?version=original&download=1`,
        doc.originalFileName
      );
      toast.success('Original PDF downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Download failed.'));
    }
  };

  const handleDownloadCompleted = async (doc, assignment) => {
    if (!assignment) return;
    try {
      await downloadProtectedFile(
        `/documents/${doc._id}/pdf?assignmentId=${assignment._id}&version=submitted&download=1`,
        `${doc.originalFileName.replace(/\.pdf$/i, '')}_${
          assignment.staff?.name || 'staff'
        }_submitted.pdf`
      );
      toast.success('Completed PDF downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Download failed.'));
    }
  };

  const handleReopenRequest = (doc, lockedAssignments) => {
    if (lockedAssignments.length === 1) {
      setReopenTarget({ doc, assignment: lockedAssignments[0] });
    } else if (lockedAssignments.length > 1) {
      navigate(`/admin/documents/${doc._id}?tab=submissions`);
    }
  };

  const handleConfirmReopen = async (reason) => {
    if (!reopenTarget) return;
    setReopening(true);
    try {
      await adminDocumentsApi.reopen(reopenTarget.doc._id, {
        assignmentId: reopenTarget.assignment._id,
        reason,
      });
      toast.success(
        `Reopened "${reopenTarget.doc.title}" for ${
          reopenTarget.assignment.staff?.name || 'staff'
        }.`
      );
      setReopenTarget(null);
      refreshAll();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to reopen document.'));
    } finally {
      setReopening(false);
    }
  };

  const handleConfirmDelete = async () => {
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

  const hasActiveFilters =
    Boolean(search.trim()) || statusFilter !== 'all' || Boolean(staffFilter);
  const attentionCount = (overview?.pendingDocuments ?? 0) + (overview?.reopenedDocuments ?? 0);

  const visibleStatusTabs =
    statusFilter === 'awaiting'
      ? [
          ...STATUS_TABS,
          { value: 'awaiting', label: 'Pending & In Progress', dotClass: 'bg-amber-400' },
        ]
      : STATUS_TABS;

  const rowCallbacks = {
    onInspect: (doc) => navigate(`/admin/documents/${doc._id}`),
    onViewSubmissions: (doc) => navigate(`/admin/documents/${doc._id}?tab=submissions`),
    onPreviewOriginal: (doc) =>
      setPreviewState({ doc, mode: 'original', assignmentId: null }),
    onPreviewCompleted: (doc, assignment) =>
      setPreviewState({ doc, mode: 'submitted', assignmentId: assignment._id }),
    onDownloadOriginal: handleDownloadOriginal,
    onDownloadCompleted: handleDownloadCompleted,
    onAssign: (doc) => setAssignDoc(doc),
    onRequiredFields: (doc) => setRequiredFieldsDoc(doc),
    onCompare: (doc) => navigate(`/admin/documents/${doc._id}?tab=compare`),
    onActivity: (doc) => navigate(`/admin/documents/${doc._id}?tab=activity`),
    onReopen: handleReopenRequest,
    onDelete: (doc) => setDeleteTarget(doc),
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">PDF Document Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Upload AcroForm or flat PDFs, track staff completion progress, configure required
            fields, and audit submissions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/admin/required-fields"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-sm transition-colors"
          >
            <ListChecks className="w-4 h-4 text-slate-500" />
            Required Fields
          </Link>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 shadow-sm transition-colors"
          >
            <Upload className="w-4 h-4" />
            Upload PDF
          </button>
        </div>
      </div>

      {/* Filterable Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Master PDFs"
          value={overview?.totalDocuments ?? pagination.total}
          subtitle={`${overview?.assignedDocuments ?? 0} assigned to staff`}
          icon={FileText}
          tone="slate"
          active={statusFilter === 'all' && !staffFilter && !search.trim()}
          onClick={handleResetFilters}
        />
        <StatCard
          title="Active Staff Copies"
          value={overview?.totalAssignments ?? 0}
          subtitle="Isolated per-staff documents"
          icon={Users}
          tone="sky"
          active={statusFilter === 'assigned'}
          onClick={() => setStatusFilter((prev) => (prev === 'assigned' ? 'all' : 'assigned'))}
        />
        <StatCard
          title="Completed Copies"
          value={overview?.completedDocuments ?? 0}
          subtitle="Submitted & locked"
          icon={CheckCircle2}
          tone="emerald"
          active={statusFilter === 'completed'}
          onClick={() => setStatusFilter((prev) => (prev === 'completed' ? 'all' : 'completed'))}
        />
        <StatCard
          title="Awaiting Completion"
          value={attentionCount}
          subtitle={`${overview?.inProgressDocuments ?? 0} in progress • ${
            overview?.reopenedDocuments ?? 0
          } reopened`}
          icon={overview?.reopenedDocuments > 0 ? RotateCcw : Clock}
          tone={overview?.reopenedDocuments > 0 ? 'violet' : 'amber'}
          active={['attention', 'awaiting'].includes(statusFilter)}
          onClick={() => setStatusFilter((prev) => (prev === 'attention' ? 'all' : 'attention'))}
        />
      </div>

      {/* Unified Filter & View Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Segmented Status Filter Pills */}
          <div
            role="tablist"
            aria-label="Filter documents by status"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
          >
            {visibleStatusTabs.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  {tab.dotClass ? (
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tab.dotClass}`} />
                  ) : null}
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-3 text-xs text-slate-500">
            <span className="tabular-nums">
              <strong className="font-semibold text-slate-900">{pagination.total}</strong>{' '}
              document{pagination.total === 1 ? '' : 's'}
            </span>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
              >
                <X className="w-3.5 h-3.5" />
                Reset filters
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by document title, filename, or description..."
              aria-label="Search documents"
              className="w-full h-9 rounded-lg border border-slate-300 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          {/* Right Controls: Staff filter, Page size, View toggle, Refresh */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              aria-label="Filter documents by staff member"
              className="h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-medium bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500 max-w-[180px]"
            >
              <option value="">All Staff Members</option>
              {staffOptions.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              aria-label="Documents per page"
              className="h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-medium bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value={12}>12 / page</option>
              <option value={24}>24 / page</option>
              <option value={48}>48 / page</option>
            </select>

            <div
              className="hidden md:inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 h-9"
              role="group"
              aria-label="Switch layout view"
            >
              <button
                type="button"
                onClick={() => handleChangeViewMode('table')}
                title="Table view"
                aria-pressed={viewMode === 'table'}
                className={`inline-flex items-center justify-center w-8 h-7 rounded-md transition-colors ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutList className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('grid')}
                title="Card grid view"
                aria-pressed={viewMode === 'grid'}
                className={`inline-flex items-center justify-center w-8 h-7 rounded-md transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={refreshAll}
              disabled={loading}
              title="Refresh document list"
              aria-label="Refresh document list"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-brand-600' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Document List / Grid / Empty State */}
      {loading && items.length === 0 ? (
        <LoadingSpinner label="Loading PDF documents..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No PDF documents found"
          description={
            hasActiveFilters
              ? 'No documents match your current search or status filter.'
              : 'Upload your first editable AcroForm or flat PDF to start assigning tasks to staff.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <X className="w-4 h-4" />
                Clear Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
              >
                <Upload className="w-4 h-4" />
                Upload PDF
              </button>
            )
          }
        />
      ) : (
        <div className={loading ? 'opacity-65 pointer-events-none transition-opacity' : 'transition-opacity'}>
          {/* Desktop Table View */}
          {viewMode === 'table' ? (
            <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-3.5 px-4">Document</th>
                      <th className="py-3.5 px-4">Staff &amp; Progress</th>
                      <th className="py-3.5 px-4">Timeline</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {items.map((doc) => (
                      <tr
                        key={doc._id}
                        className="group hover:bg-slate-50/80 transition-colors align-middle"
                      >
                        {/* Document Identity */}
                        <td className="py-3.5 px-4 min-w-[290px]">
                          <div className="flex items-start gap-3">
                            <DocumentTypeIcon doc={doc} />
                            <div className="min-w-0 flex-1 space-y-1">
                              <button
                                type="button"
                                onClick={() => rowCallbacks.onInspect(doc)}
                                className="font-semibold text-slate-900 hover:text-brand-600 transition-colors text-left line-clamp-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
                                title={doc.title}
                              >
                                {doc.title}
                              </button>
                              {doc.description ? (
                                <p className="text-xs text-slate-500 line-clamp-1">
                                  {doc.description}
                                </p>
                              ) : null}
                              <DocumentMetaBadges
                                doc={doc}
                                onOpenRequiredFields={rowCallbacks.onRequiredFields}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Staff & Completion Progress */}
                        <td className="py-3.5 px-4 min-w-[200px]">
                          <DocumentProgressCell
                            doc={doc}
                            onAssign={rowCallbacks.onAssign}
                            onViewSubmissions={rowCallbacks.onViewSubmissions}
                            variant="table"
                          />
                        </td>

                        {/* Timeline (Uploaded & Submitted) */}
                        <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                          <div
                            className="font-medium text-slate-800"
                            title={`Uploaded ${formatDateTime(doc.createdAt)}`}
                          >
                            {formatDate(doc.createdAt)}
                          </div>
                          <div
                            className="text-[11px] text-slate-500 mt-0.5"
                            title={
                              doc.latestSubmittedAt
                                ? `Latest submission: ${formatDateTime(doc.latestSubmittedAt)}`
                                : `Last updated: ${formatDateTime(doc.latestUpdatedAt)}`
                            }
                          >
                            {doc.latestSubmittedAt ? (
                              <span className="text-emerald-700 font-medium">
                                Submitted {formatDate(doc.latestSubmittedAt)}
                              </span>
                            ) : (
                              <span>Updated {formatDate(doc.latestUpdatedAt)}</span>
                            )}
                          </div>
                        </td>

                        {/* Aggregate Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge
                            status={doc.aggregateStatus}
                            showLockIcon={doc.aggregateStatus === 'completed'}
                          />
                        </td>

                        {/* Clean Unified Action Bar */}
                        <td className="py-3.5 px-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => rowCallbacks.onPreviewOriginal(doc)}
                              title="Preview PDF (Original & Completed versions)"
                              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              Preview
                            </button>

                            <button
                              type="button"
                              onClick={() => rowCallbacks.onAssign(doc)}
                              title="Assign to Staff"
                              aria-label={`Assign ${doc.title} to staff`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100 transition-colors"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => rowCallbacks.onInspect(doc)}
                              title="Open Document Details & Submissions"
                              aria-label={`Inspect ${doc.title}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-brand-600 transition-colors"
                            >
                              <ArrowUpRight className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => rowCallbacks.onDelete(doc)}
                              title={`Delete ${doc.title}`}
                              aria-label={`Delete ${doc.title}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>

                            <DocumentActionMenu
                              doc={doc}
                              onInspect={rowCallbacks.onInspect}
                              onPreviewOriginal={rowCallbacks.onPreviewOriginal}
                              onPreviewCompleted={rowCallbacks.onPreviewCompleted}
                              onDownloadOriginal={rowCallbacks.onDownloadOriginal}
                              onDownloadCompleted={rowCallbacks.onDownloadCompleted}
                              onAssign={rowCallbacks.onAssign}
                              onRequiredFields={rowCallbacks.onRequiredFields}
                              onCompare={rowCallbacks.onCompare}
                              onActivity={rowCallbacks.onActivity}
                              onReopen={rowCallbacks.onReopen}
                              onDelete={rowCallbacks.onDelete}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pagination.totalPages > 1 ? (
                <Pagination
                  page={pagination.page}
                  totalPages={pagination.totalPages}
                  total={pagination.total}
                  limit={pagination.limit}
                  onPageChange={setPage}
                />
              ) : (
                <div className="px-4 py-3 border-t border-slate-200 bg-white text-xs text-slate-500">
                  Showing <span className="font-medium text-slate-900">1</span> to{' '}
                  <span className="font-medium text-slate-900">{items.length}</span> of{' '}
                  <span className="font-medium text-slate-900">{pagination.total}</span>{' '}
                  document{pagination.total === 1 ? '' : 's'}
                </div>
              )}
            </div>
          ) : null}

          {/* Card Grid View (always on mobile < md, or when grid mode selected on desktop) */}
          <div className={viewMode === 'grid' ? 'block space-y-4' : 'md:hidden space-y-4'}>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {items.map((doc) => (
                <DocumentGridCard
                  key={doc._id}
                  doc={doc}
                  {...rowCallbacks}
                />
              ))}
            </div>

            {pagination.totalPages > 1 ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <Pagination
                  page={pagination.page}
                  totalPages={pagination.totalPages}
                  total={pagination.total}
                  limit={pagination.limit}
                  onPageChange={setPage}
                />
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Upload Modal */}
      <UploadPdfModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={refreshAll}
      />

      {/* Assign Staff Modal */}
      <AssignStaffModal
        isOpen={Boolean(assignDoc)}
        onClose={() => setAssignDoc(null)}
        documentItem={assignDoc}
        onAssigned={refreshAll}
      />

      {/* Configure Required Fields Modal */}
      <RequiredFieldsModal
        isOpen={Boolean(requiredFieldsDoc)}
        onClose={() => setRequiredFieldsDoc(null)}
        documentItem={requiredFieldsDoc}
        onSaved={refreshAll}
      />

      {/* Enhanced PDF Preview Modal with Version Switcher */}
      <DocumentPreviewModal
        previewState={previewState}
        onClose={() => setPreviewState(null)}
      />

      {/* Reopen Locked Document Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(reopenTarget)}
        onClose={() => setReopenTarget(null)}
        onConfirm={handleConfirmReopen}
        title="Reopen Locked Document"
        variant="violet"
        confirmLabel="Reopen Document"
        loading={reopening}
        showReasonInput
        reasonLabel="Reason for reopening (logged in audit history)"
        reasonPlaceholder="e.g., Please correct signature date on page 2."
        reasonRequired
        message={
          reopenTarget
            ? `Unlock "${reopenTarget.doc.title}" for ${
                reopenTarget.assignment.staff?.name || 'this staff member'
              }? They will be able to edit their previously saved values and re-submit.`
            : ''
        }
      />
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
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
    </div>
  );
}
