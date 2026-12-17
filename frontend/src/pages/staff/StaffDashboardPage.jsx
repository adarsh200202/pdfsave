import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderCheck,
  Info,
  RotateCcw,
  Search,
} from 'lucide-react';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import StatCard from '../../components/StatCard';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { downloadProtectedFile, getErrorMessage, staffApi } from '../../services/api';
import { formatDate, formatDateTime } from '../../utils/formatters';

export default function StaffDashboardPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [stats, setStats] = useState({
    totalAssigned: 0,
    pending: 0,
    completed: 0,
    reopened: 0,
  });
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [detailItem, setDetailItem] = useState(null);

  const debouncedSearch = useDebounce(search, 300);

  const loadAssignedDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await staffApi.listDocuments({
        q: debouncedSearch,
        status: statusFilter,
        page,
        limit: 10,
      });
      setStats(res.stats || { totalAssigned: 0, pending: 0, completed: 0, reopened: 0 });
      setItems(res.items || []);
      setPagination(res.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load your assigned PDFs.'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page, toast]);

  useEffect(() => {
    loadAssignedDocuments();
  }, [loadAssignedDocuments]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter]);

  const handleDownloadSubmitted = async (item) => {
    try {
      await downloadProtectedFile(
        `/documents/${item._id}/pdf?version=submitted&download=1`,
        `${item.document.originalFileName.replace(/\.pdf$/i, '')}_submitted.pdf`
      );
      toast.success('Submitted PDF downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to download submitted PDF.'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Assigned Documents</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Open assigned editable PDFs in the online editor, save drafts anytime, and submit when
          complete.
        </p>
      </div>

      {/* Staff Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Total Assigned"
          value={stats.totalAssigned ?? 0}
          subtitle={stats.reopened > 0 ? `${stats.reopened} reopened for review` : 'Your document queue'}
          icon={FolderCheck}
          tone="blue"
          active={statusFilter === 'all'}
          onClick={() => setStatusFilter('all')}
        />
        <StatCard
          title="Pending"
          value={stats.pending ?? 0}
          subtitle="Awaiting completion or submission"
          icon={Clock}
          tone="amber"
          active={['awaiting', 'pending', 'in_progress', 'reopened'].includes(statusFilter)}
          onClick={() => setStatusFilter((prev) => (prev === 'awaiting' ? 'all' : 'awaiting'))}
        />
        <StatCard
          title="Completed"
          value={stats.completed ?? 0}
          subtitle="Submitted and locked"
          icon={CheckCircle2}
          tone="emerald"
          active={statusFilter === 'submitted'}
          onClick={() => setStatusFilter((prev) => (prev === 'submitted' ? 'all' : 'submitted'))}
        />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search assigned documents or instructions..."
            className="w-full rounded-lg border border-slate-300 pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
          aria-label="Filter assigned PDFs by status"
        >
          <option value="all">All Statuses</option>
          <option value="awaiting">All Pending (Queue)</option>
          <option value="pending">Pending (Not Started)</option>
          <option value="in_progress">In Progress</option>
          <option value="submitted">Submitted / Locked</option>
          <option value="reopened">Reopened</option>
        </select>
      </div>

      {/* Assigned Documents Table */}
      {loading ? (
        <LoadingSpinner label="Loading assigned PDFs..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No assigned documents"
          description={
            search || statusFilter !== 'all'
              ? 'No assigned PDFs match your current filter.'
              : 'You currently have no PDF documents assigned by Super Admin.'
          }
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">PDF Name</th>
                  <th className="py-3.5 px-4">Assigned Date</th>
                  <th className="py-3.5 px-4">Due Date</th>
                  <th className="py-3.5 px-4">Progress</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((item) => {
                  const locked = item.isLocked || ['submitted', 'locked'].includes(item.status);
                  return (
                    <tr key={item._id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">{item.document.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {item.document.pageCount} page(s) • {item.document.detectedFieldCount} form
                          fields
                          {item.status === 'reopened' && item.reopenReason ? (
                            <span className="ml-2 text-violet-700 font-medium inline-flex items-center gap-1">
                              <RotateCcw className="w-3 h-3" />
                              Reopened: {item.reopenReason}
                            </span>
                          ) : null}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(item.assignedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {item.dueDate ? formatDate(item.dueDate) : 'No due date'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 tabular-nums space-y-1">
                        <div>
                          {item.totalFieldsCount > 0
                            ? `${item.filledFieldsCount} / ${item.totalFieldsCount} fields`
                            : 'Overlay doc'}
                        </div>
                        {item.requiredFieldsCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/staff/required-fields?assignmentId=${item._id}`)}
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                              item.requiredFilledCount >= item.requiredFieldsCount
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                            title="View required fields highlighted on PDF"
                          >
                            Required: {item.requiredFilledCount ?? 0}/{item.requiredFieldsCount}
                          </button>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={item.status} showLockIcon={locked} />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailItem(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="View document details and instructions"
                          >
                            <Info className="w-3.5 h-3.5" />
                            Details
                          </button>

                          {locked ? (
                            <>
                              <button
                                type="button"
                                onClick={() => navigate(`/staff/editor/${item._id}`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                View
                              </button>
                              {item.hasSubmittedFile ? (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadSubmitted(item)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  Download
                                </button>
                              ) : null}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => navigate(`/staff/editor/${item._id}`)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 text-xs font-semibold text-white hover:bg-brand-700 shadow-sm"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              {item.status === 'reopened'
                                ? 'Edit & Resubmit'
                                : item.status === 'in_progress'
                                ? 'Continue Editing'
                                : 'Open Editor'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            limit={pagination.limit}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Document Instructions & Details Modal */}
      <Modal
        isOpen={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.document?.title || 'Document Details'}
        subtitle={detailItem?.document?.originalFileName || ''}
        maxWidth="max-w-lg"
        footer={
          detailItem ? (
            <>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = detailItem._id;
                  setDetailItem(null);
                  navigate(`/staff/editor/${id}`);
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
              >
                {detailItem.isLocked ? 'View Submitted PDF' : 'Open PDF Editor'}
              </button>
            </>
          ) : null
        }
      >
        {detailItem ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Current Status</span>
              <StatusBadge status={detailItem.status} showLockIcon={detailItem.isLocked} />
            </div>
            {detailItem.document.description ? (
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Description
                </p>
                <p className="mt-1 text-slate-700">{detailItem.document.description}</p>
              </div>
            ) : null}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Instructions from Super Admin
              </p>
              <p className="mt-1 text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                {detailItem.instructions || 'No special instructions provided. Fill all required fields.'}
              </p>
            </div>
            {detailItem.reopenReason ? (
              <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-violet-900">
                <p className="text-xs font-semibold uppercase tracking-wider">Reopen Note</p>
                <p className="mt-1 text-sm">{detailItem.reopenReason}</p>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-lg p-3 border border-slate-200">
              <div>
                <span className="text-slate-500 block">Assigned Date</span>
                <span className="font-medium text-slate-800">{formatDateTime(detailItem.assignedAt)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Due Date</span>
                <span className="font-medium text-slate-800">{formatDate(detailItem.dueDate)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Last Saved</span>
                <span className="font-medium text-slate-800">{formatDateTime(detailItem.lastSavedAt)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Submitted Date</span>
                <span className="font-medium text-slate-800">{formatDateTime(detailItem.submittedAt)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
