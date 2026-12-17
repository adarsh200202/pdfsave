import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Eye,
  FileText,
  GitCompare,
  History,
  ListChecks,
  RotateCcw,
  Trash2,
  UserPlus,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import PdfCanvasViewer from '../../components/PdfCanvasViewer';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import {
  adminDocumentsApi,
  downloadProtectedFile,
  getErrorMessage,
} from '../../services/api';
import {
  formatDateTime,
  formatFieldValueForDisplay,
  formatFileSize,
  getActionLabel,
} from '../../utils/formatters';
import AssignStaffModal from './AssignStaffModal';
import RequiredFieldsModal from './RequiredFieldsModal';

export default function AdminDocumentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  const activeTab = searchParams.get('tab') || 'submissions';

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null); // { document, masterFields, assignments }
  const [activity, setActivity] = useState({ logs: [], revisions: [] });
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [activityStaffFilter, setActivityStaffFilter] = useState('all');
  const [compareScale, setCompareScale] = useState(0.9);
  const [assignOpen, setAssignOpen] = useState(false);
  const [requiredFieldsOpen, setRequiredFieldsOpen] = useState(false);
  const [previewConfig, setPreviewConfig] = useState(null);
  const [reopenTarget, setReopenTarget] = useState(null);
  const [reopening, setReopening] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [subsRes, actRes] = await Promise.all([
        adminDocumentsApi.getSubmissions(id),
        adminDocumentsApi.getActivity(id),
      ]);
      setData(subsRes);
      setActivity({ logs: actRes.logs || [], revisions: actRes.revisions || [] });

      if (subsRes.assignments?.length) {
        setSelectedAssignmentId((prev) => {
          if (prev && subsRes.assignments.some((a) => a._id === prev)) return prev;
          const completed = subsRes.assignments.find((a) =>
            ['submitted', 'locked'].includes(a.status)
          );
          return (completed || subsRes.assignments[0])._id;
        });
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load document details.'));
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const setTab = (tab) => {
    setSearchParams({ tab });
  };

  const selectedAssignment = useMemo(
    () => data?.assignments?.find((a) => a._id === selectedAssignmentId) || null,
    [data, selectedAssignmentId]
  );

  const filteredLogs = useMemo(() => {
    if (activityStaffFilter === 'all') return activity.logs;
    return activity.logs.filter(
      (log) =>
        log.actorId === activityStaffFilter || log.targetStaffId === activityStaffFilter
    );
  }, [activity.logs, activityStaffFilter]);

  const handleConfirmReopen = async (reason) => {
    if (!reopenTarget) return;
    setReopening(true);
    try {
      await adminDocumentsApi.reopen(id, { assignmentId: reopenTarget._id, reason });
      toast.success(`Reopened document for ${reopenTarget.staffId?.name || 'staff'}.`);
      setReopenTarget(null);
      loadAll();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to reopen assignment.'));
    } finally {
      setReopening(false);
    }
  };

  const handleConfirmDeleteDocument = async () => {
    setDeleting(true);
    try {
      await adminDocumentsApi.remove(id);
      toast.success(`Deleted PDF "${data?.document?.title || 'document'}".`);
      navigate('/admin/documents', { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete PDF document.'));
      setDeleting(false);
    }
  };

  if (loading && !data) {
    return <LoadingSpinner label="Loading document inspection & audit data..." />;
  }

  if (!data?.document) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
        <p className="text-slate-600">Document not found.</p>
        <Link to="/admin/documents" className="text-sm font-semibold text-brand-600 mt-2 inline-block">
          Back to documents
        </Link>
      </div>
    );
  }

  const { document: doc, masterFields = [], assignments = [] } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/admin/documents"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to PDF Documents
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">{doc.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono">{doc.originalFileName}</span>
            <span>•</span>
            <span>{formatFileSize(doc.fileSize)}</span>
            <span>•</span>
            <span>{doc.pageCount} page(s)</span>
            <span>•</span>
            <span>{doc.detectedFieldCount} detected form fields</span>
            <span>•</span>
            <span>Uploaded {formatDateTime(doc.createdAt)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Eye className="w-3.5 h-3.5" />
            View Original PDF
          </button>
          <button
            type="button"
            onClick={() =>
              downloadProtectedFile(
                `/documents/${doc._id}/pdf?version=original&download=1`,
                doc.originalFileName
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download Original
          </button>
          <button
            type="button"
            onClick={() => setAssignOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 shadow-sm"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Assign Staff
          </button>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete PDF
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex flex-wrap gap-1">
        {[
          { id: 'submissions', label: `Staff Submissions (${assignments.length})`, icon: FileText },
          { id: 'compare', label: 'Compare Original vs Completed', icon: GitCompare },
          { id: 'fields', label: `PDF Form Fields (${masterFields.length})`, icon: FileText },
          { id: 'activity', label: `Audit History & Revisions (${activity.logs.length})`, icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Staff Submissions */}
      {activeTab === 'submissions' ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {assignments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No staff members assigned yet. Click &ldquo;Assign Staff&rdquo; above to send copies.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Fields Filled</th>
                    <th className="py-3 px-4">Last Saved</th>
                    <th className="py-3 px-4">Submitted Date</th>
                    <th className="py-3 px-4">Revisions</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {assignments.map((a) => {
                    const pdfVer = a.hasSubmittedFile ? 'submitted' : 'working';
                    return (
                      <tr key={a._id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900">{a.staffId?.name || 'Unknown'}</p>
                          <p className="text-xs text-slate-500">{a.staffId?.email}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={a.status} showLockIcon={a.isLocked} />
                          {a.reopenCount > 0 ? (
                            <p className="text-[11px] text-violet-700 mt-1">
                              Reopened {a.reopenCount}x
                            </p>
                          ) : null}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-700 tabular-nums">
                          {a.filledFieldsCount} / {a.totalFieldsCount}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          {formatDateTime(a.lastSavedAt)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          {formatDateTime(a.submittedAt)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums">
                          v{a.currentRevision}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewConfig({
                                  title: `${a.hasSubmittedFile ? 'Submitted' : 'Working'} PDF — ${
                                    a.staffId?.name
                                  }`,
                                  subtitle: doc.title,
                                  apiPath: `/documents/${doc._id}/pdf?assignmentId=${a._id}&version=${pdfVer}&track=1`,
                                  downloadPath: `/documents/${doc._id}/pdf?assignmentId=${a._id}&version=${pdfVer}&download=1`,
                                  downloadName: `${doc.originalFileName.replace(/\.pdf$/i, '')}_${
                                    a.staffId?.name || 'staff'
                                  }_${pdfVer}.pdf`,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadProtectedFile(
                                  `/documents/${doc._id}/pdf?assignmentId=${a._id}&version=${pdfVer}&download=1`,
                                  `${doc.originalFileName.replace(/\.pdf$/i, '')}_${
                                    a.staffId?.name || 'staff'
                                  }_${pdfVer}.pdf`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAssignmentId(a._id);
                                setTab('compare');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-xs font-medium text-brand-700 hover:bg-brand-100"
                            >
                              <GitCompare className="w-3.5 h-3.5" />
                              Compare
                            </button>
                            {a.isLocked || ['submitted', 'locked'].includes(a.status) ? (
                              <button
                                type="button"
                                onClick={() => setReopenTarget(a)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-violet-200 bg-violet-50 text-xs font-medium text-violet-700 hover:bg-violet-100"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reopen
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
          )}
        </div>
      ) : null}

      {/* TAB 2: Side-by-Side PDF Comparison */}
      {activeTab === 'compare' ? (
        <div className="space-y-6">
          {assignments.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Assign this document to at least one staff member to compare original and completed PDFs.
            </div>
          ) : (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    Comparing Staff Submission:
                  </label>
                  <select
                    value={selectedAssignmentId}
                    onChange={(e) => setSelectedAssignmentId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    {assignments.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.staffId?.name} ({a.status})
                      </option>
                    ))}
                  </select>
                  {selectedAssignment ? <StatusBadge status={selectedAssignment.status} /> : null}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Synced Zoom:</span>
                  <button
                    type="button"
                    onClick={() => setCompareScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-medium w-12 text-center tabular-nums">
                    {Math.round(compareScale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setCompareScale((s) => Math.min(1.8, Number((s + 0.15).toFixed(2))))}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedAssignment ? (
                <>
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <PdfCanvasViewer
                      apiPath={`/documents/${doc._id}/pdf?version=original`}
                      title="Original Uploaded PDF"
                      externalScale={compareScale}
                      containerHeight="h-[60vh]"
                    />
                    <PdfCanvasViewer
                      apiPath={`/documents/${doc._id}/pdf?assignmentId=${selectedAssignment._id}&version=${
                        selectedAssignment.hasSubmittedFile ? 'submitted' : 'working'
                      }`}
                      title={`${
                        selectedAssignment.hasSubmittedFile ? 'Submitted' : 'Working Draft'
                      } PDF — ${selectedAssignment.staffId?.name || 'Staff'}`}
                      externalScale={compareScale}
                      containerHeight="h-[60vh]"
                    />
                  </div>

                  {/* Field-Level Comparison Matrix */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Field-by-Field Values Comparison ({selectedAssignment.staffId?.name})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Exact AcroForm values entered vs original PDF defaults
                        </p>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                            <th className="py-2.5 px-4">PDF Field Name</th>
                            <th className="py-2.5 px-4">Type</th>
                            <th className="py-2.5 px-4">Page</th>
                            <th className="py-2.5 px-4">Original Default</th>
                            <th className="py-2.5 px-4">Staff Entered Value</th>
                            <th className="py-2.5 px-4">Last Modified</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {selectedAssignment.fields?.map((f) => {
                            const val = f.value;
                            const isSig =
                              f.fieldType === 'signature' ||
                              (typeof val === 'string' && val.startsWith('data:image/'));
                            return (
                              <tr key={f._id || f.fieldName} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-4">
                                  <span className="font-mono text-xs font-medium text-slate-900">
                                    {f.fieldName}
                                  </span>
                                  {f.fieldLabel && f.fieldLabel !== f.fieldName ? (
                                    <p className="text-[11px] text-slate-500">{f.fieldLabel}</p>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-4 text-xs text-slate-600 capitalize">
                                  {f.fieldType}
                                </td>
                                <td className="py-2.5 px-4 text-xs text-slate-600">
                                  Page {f.pageNumber}
                                </td>
                                <td className="py-2.5 px-4 text-xs text-slate-500">
                                  {formatFieldValueForDisplay(f.defaultValue, f.fieldType)}
                                </td>
                                <td className="py-2.5 px-4 text-sm font-medium text-slate-900">
                                  {isSig && typeof val === 'string' && val.startsWith('data:image/') ? (
                                    <img
                                      src={val}
                                      alt="Staff signature"
                                      className="h-9 max-w-[140px] object-contain border border-slate-200 rounded bg-white p-0.5"
                                    />
                                  ) : (
                                    formatFieldValueForDisplay(val, f.fieldType)
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-xs text-slate-500">
                                  {formatDateTime(f.lastChangedAt)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* TAB 3: Master PDF Form Fields */}
      {activeTab === 'fields' ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Master PDF Form Fields ({masterFields.length})
              </h3>
              <p className="text-xs text-slate-500">
                {masterFields.filter((f) => f.isRequired).length} required before submission
              </p>
            </div>
            {masterFields.length > 0 ? (
              <button
                type="button"
                onClick={() => setRequiredFieldsOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
              >
                <ListChecks className="w-3.5 h-3.5" />
                Configure Required Fields
              </button>
            ) : null}
          </div>
          {masterFields.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No native AcroForm fields were detected in this PDF.{' '}
              {doc.allowOverlayMode ? 'Optional Overlay Mode is enabled for staff.' : ''}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Exact Field Name</th>
                    <th className="py-3 px-4">Label</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Page</th>
                    <th className="py-3 px-4">Requirement</th>
                    <th className="py-3 px-4">Options / Constraints</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {masterFields.map((f, idx) => (
                    <tr key={f._id || f.fieldName} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900">
                        {f.fieldName}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">{f.fieldLabel}</td>
                      <td className="py-2.5 px-4 text-xs capitalize text-slate-700">{f.fieldType}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">Page {f.pageNumber}</td>
                      <td className="py-2.5 px-4 text-xs">
                        {f.isRequired ? (
                          <span className="inline-flex px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-[11px]">
                            Required
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
                            Optional
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">
                        {f.options?.length ? `Options: ${f.options.join(', ')}` : ''}
                        {f.isReadOnly ? ' • Read-only' : ''}
                        {!f.options?.length && !f.isReadOnly ? 'Standard' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 4: Audit History & Revisions */}
      {activeTab === 'activity' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Immutable Document Audit Log
                </h3>
                <p className="text-xs text-slate-500">
                  Tracks uploads, assignments, openings, field-level value changes, saves,
                  submissions, locks, downloads, and reopens.
                </p>
              </div>
              {assignments.length > 0 ? (
                <select
                  value={activityStaffFilter}
                  onChange={(e) => setActivityStaffFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white text-slate-700"
                  aria-label="Filter audit logs by staff member"
                >
                  <option value="all">All Staff &amp; Admin</option>
                  {assignments.map((a) => (
                    <option key={a._id} value={a.staffId?._id}>
                      {a.staffId?.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto doc-scroll">
              {filteredLogs.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">No audit entries recorded yet.</p>
              ) : (
                filteredLogs.map((log) => (
                  <div key={log._id} className="p-4 space-y-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-xs font-semibold">
                          {getActionLabel(log.action)}
                        </span>
                        <span className="text-xs font-medium text-slate-700">
                          by {log.actorName} ({log.actorRole === 'super_admin' ? 'Super Admin' : 'Staff'})
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 font-mono">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{log.details}</p>

                    {log.fieldChanges?.length > 0 ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          Field Changes
                        </p>
                        {log.fieldChanges.map((fc, i) => (
                          <div
                            key={`${log._id}_${fc.fieldName}_${i}`}
                            className="text-xs flex flex-wrap items-center gap-1.5"
                          >
                            <span className="font-mono font-semibold text-slate-800">
                              {fc.fieldName}
                            </span>
                            <span className="text-slate-400">(p.{fc.pageNumber}):</span>
                            <span className="line-through text-red-600 bg-red-50 px-1.5 py-0.5 rounded">
                              {formatFieldValueForDisplay(fc.oldValue, fc.fieldType)}
                            </span>
                            <span className="text-slate-400">→</span>
                            <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-medium">
                              {formatFieldValueForDisplay(fc.newValue, fc.fieldType)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Revision Snapshots</h3>
              <p className="text-xs text-slate-500">Preserved working &amp; submitted PDF versions</p>
            </div>
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto doc-scroll">
              {activity.revisions.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">No revisions yet.</p>
              ) : (
                activity.revisions.map((rev) => (
                  <div key={rev._id} className="p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        v{rev.revisionNumber} • {rev.actionType.replace(/_/g, ' ')}
                      </span>
                      {rev.isFlattened ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-medium">
                          Flattened
                        </span>
                      ) : null}
                    </div>
                    <p className="text-slate-600">
                      Staff: {rev.staffId?.name || 'Unknown'} • {formatDateTime(rev.createdAt)}
                    </p>
                    {rev.notes ? <p className="text-slate-500">{rev.notes}</p> : null}
                    <div className="pt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewConfig({
                            title: `Revision v${rev.revisionNumber} — ${rev.staffId?.name || 'Staff'}`,
                            subtitle: doc.title,
                            apiPath: `/documents/${doc._id}/pdf?revisionId=${rev._id}`,
                            downloadPath: `/documents/${doc._id}/pdf?revisionId=${rev._id}&download=1`,
                            downloadName: `${doc.originalFileName.replace(/\.pdf$/i, '')}_v${
                              rev.revisionNumber
                            }.pdf`,
                          })
                        }
                        className="text-brand-600 hover:underline font-medium"
                      >
                        Preview PDF
                      </button>
                      <span className="text-slate-300">•</span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadProtectedFile(
                            `/documents/${doc._id}/pdf?revisionId=${rev._id}&download=1`,
                            `${doc.originalFileName.replace(/\.pdf$/i, '')}_v${
                              rev.revisionNumber
                            }.pdf`
                          )
                        }
                        className="text-slate-600 hover:underline font-medium"
                      >
                        Download
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      <AssignStaffModal
        isOpen={assignOpen}
        onClose={() => setAssignOpen(false)}
        documentItem={{ ...doc, assignments }}
        onAssigned={loadAll}
      />

      <RequiredFieldsModal
        isOpen={requiredFieldsOpen}
        onClose={() => setRequiredFieldsOpen(false)}
        documentItem={doc}
        onSaved={loadAll}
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
          <PdfCanvasViewer apiPath={previewConfig.apiPath} title={previewConfig.title} />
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
        reasonLabel="Reason for reopening (recorded in audit history)"
        reasonPlaceholder="e.g., Signature missing or value correction needed."
        reasonRequired
        message={
          reopenTarget
            ? `Unlock "${doc.title}" for ${reopenTarget.staffId?.name || 'this staff member'}?`
            : ''
        }
      />

      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleConfirmDeleteDocument}
        title="Delete PDF Document"
        variant="danger"
        confirmLabel="Delete PDF"
        loading={deleting}
        message={`Permanently delete "${doc.title}" (${doc.originalFileName}) along with ${assignments.length} staff assignment copy/copies and all saved revisions? Historical audit logs will remain preserved.`}
      />
    </div>
  );
}
