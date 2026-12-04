import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  Eye,
  FileCheck2,
  FileText,
  GitCompare,
  History,
  RotateCcw,
  Search,
  Upload,
  UserPlus,
} from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import PdfCanvasViewer from '../../components/PdfCanvasViewer';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import {
  adminDocumentsApi,
  downloadProtectedFile,
  getErrorMessage,
} from '../../services/api';
import { formatDate, formatDateTime, formatFileSize } from '../../utils/formatters';
import AssignStaffModal from './AssignStaffModal';
import UploadPdfModal from './UploadPdfModal';

export default function AdminDocumentsPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebounce(search, 300);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [assignDoc, setAssignDoc] = useState(null);
  const [previewConfig, setPreviewConfig] = useState(null); // { title, subtitle, apiPath, downloadPath, downloadName }
  const [reopenTarget, setReopenTarget] = useState(null); // { doc, assignment }
  const [reopening, setReopening] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminDocumentsApi.list({
        q: debouncedSearch,
        status: statusFilter,
        page,
        limit: 10,
      });
      setItems(res.items || []);
      setPagination(res.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load PDF documents.'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page, toast]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter]);

  const getPrimaryCompletedAssignment = (doc) =>
    doc.assignments?.find((a) => ['submitted', 'locked'].includes(a.status)) || null;

  const handleDownloadPdf = async (doc, assignment = null) => {
    try {
      if (assignment && ['submitted', 'locked'].includes(assignment.status)) {
        await downloadProtectedFile(
          `/documents/${doc._id}/pdf?assignmentId=${assignment._id}&version=submitted&download=1`,
          `${doc.originalFileName.replace(/\.pdf$/i, '')}_${assignment.staff?.name || 'staff'}_submitted.pdf`
        );
      } else {
        await downloadProtectedFile(
          `/documents/${doc._id}/pdf?version=original&download=1`,
          doc.originalFileName
        );
      }
      toast.success('PDF downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Download failed.'));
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
        `Reopened "${reopenTarget.doc.title}" for ${reopenTarget.assignment.staff?.name || 'staff'}.`
      );
      setReopenTarget(null);
      loadDocuments();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to reopen document.'));
    } finally {
      setReopening(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">PDF Document Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Upload editable AcroForm PDFs, assign independent copies to staff, compare submissions,
            and manage lock states.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 shadow-sm shrink-0"
        >
          <Upload className="w-4 h-4" />
          Upload PDF
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by document title or filename..."
            className="w-full rounded-lg border border-slate-300 pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
          aria-label="Filter documents by status"
        >
          <option value="all">All Statuses</option>
          <option value="unassigned">Unassigned</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed (Submitted &amp; Locked)</option>
          <option value="reopened">Reopened</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <LoadingSpinner label="Loading PDF documents..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No PDF documents found"
          description={
            search || statusFilter !== 'all'
              ? 'Try clearing your search or status filter.'
              : 'Upload your first editable AcroForm PDF to start assigning tasks to staff.'
          }
          action={
            !search && statusFilter === 'all' ? (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
              >
                <Upload className="w-4 h-4" />
                Upload PDF
              </button>
            ) : null
          }
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-3">Document Name</th>
                  <th className="py-3 px-3">Assigned Staff</th>
                  <th className="py-3 px-3">Upload Date</th>
                  <th className="py-3 px-3">Submission Date</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((doc) => {
                  const completedAssignment = getPrimaryCompletedAssignment(doc);
                  const lockedAssignments = (doc.assignments || []).filter(
                    (a) => a.isLocked || ['submitted', 'locked'].includes(a.status)
                  );
                  return (
                    <tr key={doc._id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3.5 px-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/documents/${doc._id}`)}
                          className="font-semibold text-slate-900 hover:text-brand-600 text-left"
                        >
                          {doc.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-slate-500">
                          <span className="font-mono text-[11px] truncate max-w-[140px]">
                            {doc.originalFileName}
                          </span>
                          <span>•</span>
                          <span>{formatFileSize(doc.fileSize)}</span>
                          <span>•</span>
                          <span>{doc.pageCount}p</span>
                          {doc.isEditableAcroForm ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-medium">
                              AcroForm ({doc.detectedFieldCount} fields)
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[11px] font-medium">
                              {doc.allowOverlayMode ? 'Overlay Mode' : 'Non-Editable'}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        {doc.assignments?.length ? (
                          <div className="space-y-1">
                            {doc.assignments.slice(0, 3).map((a) => (
                              <div key={a._id} className="flex items-center gap-1.5 text-xs">
                                <span className="font-medium text-slate-800 truncate max-w-[100px]">
                                  {a.staff?.name || 'Staff'}
                                </span>
                                <StatusBadge status={a.status} />
                              </div>
                            ))}
                            {doc.assignments.length > 3 ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/documents/${doc._id}`)}
                                className="text-[11px] font-medium text-brand-600 hover:underline"
                              >
                                +{doc.assignments.length - 3} more staff
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No staff assigned</span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        <div>{formatDate(doc.createdAt)}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Updated {formatDate(doc.latestUpdatedAt)}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {doc.latestSubmittedAt ? (
                          <div>{formatDateTime(doc.latestSubmittedAt)}</div>
                        ) : (
                          <span className="text-slate-400">Not submitted</span>
                        )}
                      </td>

                      <td className="py-3.5 px-3">
                        <StatusBadge status={doc.aggregateStatus} />
                      </td>

                      <td className="py-3.5 px-3 w-[230px]">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewConfig({
                                title: `Original PDF: ${doc.title}`,
                                subtitle: doc.originalFileName,
                                apiPath: `/documents/${doc._id}/pdf?version=original&track=1`,
                                downloadPath: `/documents/${doc._id}/pdf?version=original&download=1`,
                                downloadName: doc.originalFileName,
                              })
                            }
                            title="View Original PDF"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Original
                          </button>

                          <button
                            type="button"
                            onClick={() => setAssignDoc(doc)}
                            title="Assign to Staff"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-xs font-medium text-brand-700 hover:bg-brand-100"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Assign
                          </button>

                          {completedAssignment ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewConfig({
                                  title: `Completed PDF: ${doc.title}`,
                                  subtitle: `Submitted by ${completedAssignment.staff?.name || 'Staff'}`,
                                  apiPath: `/documents/${doc._id}/pdf?assignmentId=${completedAssignment._id}&version=submitted&track=1`,
                                  downloadPath: `/documents/${doc._id}/pdf?assignmentId=${completedAssignment._id}&version=submitted&download=1`,
                                  downloadName: `${doc.originalFileName.replace(/\.pdf$/i, '')}_${
                                    completedAssignment.staff?.name || 'staff'
                                  }_submitted.pdf`,
                                })
                              }
                              title="View Completed PDF"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              Completed
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(doc, completedAssignment)}
                            title={completedAssignment ? 'Download Completed PDF' : 'Download Original PDF'}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => navigate(`/admin/documents/${doc._id}?tab=compare`)}
                            title="Compare Original vs Completed PDF"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <GitCompare className="w-3.5 h-3.5" />
                            Compare
                          </button>

                          <button
                            type="button"
                            onClick={() => navigate(`/admin/documents/${doc._id}?tab=activity`)}
                            title="View Activity & Field History"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <History className="w-3.5 h-3.5" />
                            Activity
                          </button>

                          {lockedAssignments.length === 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setReopenTarget({ doc, assignment: lockedAssignments[0] })
                              }
                              title="Reopen Locked Document"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-violet-200 bg-violet-50 text-xs font-medium text-violet-700 hover:bg-violet-100"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reopen
                            </button>
                          ) : lockedAssignments.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/admin/documents/${doc._id}?tab=submissions`)}
                              title="Select submission to reopen"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-violet-200 bg-violet-50 text-xs font-medium text-violet-700 hover:bg-violet-100"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reopen ({lockedAssignments.length})
                            </button>
                          ) : null}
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

      <UploadPdfModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={loadDocuments}
      />

      <AssignStaffModal
        isOpen={Boolean(assignDoc)}
        onClose={() => setAssignDoc(null)}
        documentItem={assignDoc}
        onAssigned={loadDocuments}
      />

      <Modal
        isOpen={Boolean(previewConfig)}
        onClose={() => setPreviewConfig(null)}
        title={previewConfig?.title || 'PDF Preview'}
        subtitle={previewConfig?.subtitle || ''}
        maxWidth="max-w-5xl"
        footer={
          previewConfig ? (
            <>
              <button
                type="button"
                onClick={() => setPreviewConfig(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadProtectedFile(previewConfig.downloadPath, previewConfig.downloadName)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
              >
                <Download className="w-4 h-4" />
                Download PDF
              </button>
            </>
          ) : null
        }
      >
        {previewConfig ? (
          <PdfCanvasViewer
            apiPath={previewConfig.apiPath}
            title={previewConfig.title}
            containerHeight="h-[68vh]"
          />
        ) : null}
      </Modal>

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
    </div>
  );
}
