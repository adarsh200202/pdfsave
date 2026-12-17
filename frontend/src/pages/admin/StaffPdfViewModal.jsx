import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  GitCompare,
  History,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import PdfCanvasViewer from '../../components/PdfCanvasViewer';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { downloadProtectedFile, getErrorMessage } from '../../services/api';
import {
  formatDateTime,
  formatFieldValueForDisplay,
  formatFileSize,
  getActionLabel,
} from '../../utils/formatters';

function normalizeFieldValue(val, fieldType) {
  if (fieldType === 'checkbox') {
    return val === true || val === 'true' || val === 'Yes' || val === 'On' || val === '1' || val === 1
      ? 'true'
      : 'false';
  }
  if (val === undefined || val === null || val === '') return '';
  if (Array.isArray(val)) return JSON.stringify(val);
  return String(val);
}

function getActivePdfVersion(assignment) {
  const isSubmittedOrLocked = Boolean(
    assignment?.isLocked || ['submitted', 'locked'].includes(assignment?.status)
  );
  return isSubmittedOrLocked && assignment?.hasSubmittedFile ? 'submitted' : 'working';
}

function analyzeAssignmentChanges(assignment) {
  if (!assignment) {
    return { allFields: [], changedFields: [], overlays: [], totalChangesCount: 0 };
  }

  const allFields = (assignment.fields || []).map((field) => {
    const hasDraftVal =
      assignment.draftValues &&
      Object.prototype.hasOwnProperty.call(assignment.draftValues, field.fieldName);
    const effectiveValue =
      field.value !== undefined && field.value !== null
        ? field.value
        : hasDraftVal
        ? assignment.draftValues[field.fieldName]
        : field.defaultValue ?? null;

    const valueDiffers =
      normalizeFieldValue(effectiveValue, field.fieldType) !==
      normalizeFieldValue(field.defaultValue, field.fieldType);
    const hasEditHistory =
      (field.changeCount || 0) > 0 || (field.changeHistory?.length || 0) > 0;

    return {
      ...field,
      effectiveValue,
      isChanged: hasEditHistory || valueDiffers,
    };
  });

  const changedFields = allFields.filter((f) => f.isChanged);
  const overlays = assignment.overlayElements || [];

  return {
    allFields,
    changedFields,
    overlays,
    totalChangesCount: changedFields.length + overlays.length,
  };
}

function buildDownloadFilename(doc, staffName, suffix) {
  const baseName = (doc?.originalFileName || doc?.title || 'document').replace(/\.pdf$/i, '');
  const cleanStaff = String(staffName || 'staff')
    .trim()
    .replace(/\s+/g, '_');
  return `${baseName}_${cleanStaff}_${suffix}.pdf`;
}

function FieldValueDisplay({ value, fieldType, alt = 'Staff signature' }) {
  const isSigImage =
    (fieldType === 'signature' || typeof value === 'string') &&
    typeof value === 'string' &&
    value.startsWith('data:image/');

  if (isSigImage) {
    return (
      <img
        src={value}
        alt={alt}
        className="h-10 max-w-[160px] object-contain border border-slate-200 rounded bg-white p-0.5"
      />
    );
  }

  return <span>{formatFieldValueForDisplay(value, fieldType)}</span>;
}

export default function StaffPdfViewModal({ isOpen, onClose, loading, staffDetail }) {
  const toast = useToast();

  const staff = staffDetail?.staff || null;
  const assignments = useMemo(() => staffDetail?.assignments || [], [staffDetail]);
  const recentActivity = useMemo(() => staffDetail?.recentActivity || [], [staffDetail]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [viewMode, setViewMode] = useState('pdf_and_changes'); // 'pdf_and_changes' | 'compare' | 'revisions'
  const [fieldFilter, setFieldFilter] = useState('changed'); // 'changed' | 'all'
  const [activityScope, setActivityScope] = useState('selected'); // 'selected' | 'all'
  const [compareScale, setCompareScale] = useState(0.75);
  const [previewRevision, setPreviewRevision] = useState(null);

  useEffect(() => {
    if (!isOpen || !staffDetail) return;

    if (assignments.length === 0) {
      setSelectedAssignmentId('');
      setFieldFilter('changed');
      setPreviewRevision(null);
      return;
    }

    const preferred =
      assignments.find((a) => {
        const itemAnalysis = analyzeAssignmentChanges(a);
        return (
          itemAnalysis.totalChangesCount > 0 ||
          ['submitted', 'locked', 'in_progress', 'reopened'].includes(a.status)
        );
      }) || assignments[0];

    const preferredAnalysis = analyzeAssignmentChanges(preferred);
    setSelectedAssignmentId(preferred._id);
    setViewMode('pdf_and_changes');
    setFieldFilter(preferredAnalysis.changedFields.length > 0 ? 'changed' : 'all');
    setActivityScope('selected');
    setPreviewRevision(null);
  }, [isOpen, staffDetail, assignments]);

  const handleSelectAssignment = (assignment) => {
    const itemAnalysis = analyzeAssignmentChanges(assignment);
    setSelectedAssignmentId(assignment._id);
    setFieldFilter(itemAnalysis.changedFields.length > 0 ? 'changed' : 'all');
    setPreviewRevision(null);
  };

  const selectedAssignment = useMemo(
    () => assignments.find((a) => a._id === selectedAssignmentId) || null,
    [assignments, selectedAssignmentId]
  );

  const selectedDoc = selectedAssignment?.documentId || null;

  const analysis = useMemo(
    () => analyzeAssignmentChanges(selectedAssignment),
    [selectedAssignment]
  );

  const activePdfVersion = selectedAssignment
    ? getActivePdfVersion(selectedAssignment)
    : 'working';

  const activePdfApiPath = useMemo(() => {
    if (!selectedAssignment || !selectedDoc?._id) return '';
    if (previewRevision?._id) {
      return `/documents/${selectedDoc._id}/pdf?revisionId=${previewRevision._id}&track=1`;
    }
    return `/documents/${selectedDoc._id}/pdf?assignmentId=${selectedAssignment._id}&version=${activePdfVersion}&track=1`;
  }, [selectedAssignment, selectedDoc, activePdfVersion, previewRevision]);

  const activePdfTitle = useMemo(() => {
    if (!selectedAssignment || !staff) return 'Staff PDF';
    if (previewRevision) {
      return `Revision v${previewRevision.revisionNumber} (${previewRevision.actionType.replace(/_/g, ' ')}) — ${staff.name}`;
    }
    if (activePdfVersion === 'submitted') {
      return `Submitted & Locked PDF — ${staff.name}`;
    }
    if (analysis.totalChangesCount > 0 || (selectedAssignment.currentRevision || 0) > 0) {
      return `Working Draft PDF — ${staff.name}`;
    }
    return `Assigned PDF Copy — ${staff.name}`;
  }, [selectedAssignment, staff, previewRevision, activePdfVersion, analysis.totalChangesCount]);

  const visibleLogs = useMemo(() => {
    if (activityScope === 'all' || !selectedAssignment) return recentActivity;
    return recentActivity.filter(
      (log) =>
        log.assignmentId === selectedAssignment._id ||
        log.documentId?._id === selectedDoc?._id ||
        log.documentId === selectedDoc?._id
    );
  }, [recentActivity, activityScope, selectedAssignment, selectedDoc]);

  const displayedFields =
    fieldFilter === 'changed' ? analysis.changedFields : analysis.allFields;

  const handleDownloadActivePdf = async () => {
    if (!selectedAssignment || !selectedDoc?._id) return;
    try {
      const path = previewRevision?._id
        ? `/documents/${selectedDoc._id}/pdf?revisionId=${previewRevision._id}&download=1`
        : `/documents/${selectedDoc._id}/pdf?assignmentId=${selectedAssignment._id}&version=${activePdfVersion}&download=1`;
      const suffix = previewRevision
        ? `v${previewRevision.revisionNumber}`
        : activePdfVersion;
      await downloadProtectedFile(path, buildDownloadFilename(selectedDoc, staff?.name, suffix));
      toast.success('PDF downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to download staff PDF.'));
    }
  };

  const subtitleText = staff
    ? [staff.email, staff.jobTitle, staff.department].filter(Boolean).join(' • ')
    : '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={staff ? `${staff.name} — Staff PDFs & Changes` : 'Staff PDFs & Changes'}
      subtitle={subtitleText}
      maxWidth="max-w-7xl"
      footer={
        <>
          {selectedAssignment && selectedDoc?._id ? (
            <button
              type="button"
              onClick={handleDownloadActivePdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
            >
              <Download className="w-4 h-4" />
              Download Staff PDF
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
        </>
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading staff PDFs and field changes..." />
      ) : !staffDetail ? null : assignments.length === 0 ? (
        <div className="space-y-6">
          <EmptyState
            icon={FileText}
            title="No PDF documents assigned yet"
            description={`${staff?.name || 'This staff member'} does not have any assigned PDF documents to inspect.`}
          />
          {recentActivity.length > 0 ? (
            <div>
              <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Recent Account Activity
              </h4>
              <div className="space-y-2 max-h-56 overflow-y-auto doc-scroll">
                {recentActivity.map((log) => (
                  <div
                    key={log._id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex justify-between gap-2 font-medium text-slate-800">
                      <span>{getActionLabel(log.action)}</span>
                      <span className="text-slate-400">{formatDateTime(log.createdAt)}</span>
                    </div>
                    <p className="text-slate-600 mt-1">{log.details}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left column: Assigned PDFs list */}
          <aside className="lg:col-span-3 flex flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Assigned PDFs ({assignments.length})
              </h4>
            </div>
            <div className="space-y-2 max-h-[64vh] overflow-y-auto doc-scroll pr-1">
              {assignments.map((a) => {
                const doc = a.documentId;
                const itemChanges = analyzeAssignmentChanges(a);
                const isSelected = a._id === selectedAssignmentId;
                return (
                  <button
                    key={a._id}
                    type="button"
                    onClick={() => handleSelectAssignment(a)}
                    className={`w-full text-left rounded-xl border p-3 transition-all space-y-2 ${
                      isSelected
                        ? 'border-brand-500 bg-brand-50/70 ring-1 ring-brand-500/30 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 line-clamp-2">
                        {doc?.title || 'Deleted Document'}
                      </p>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        v{a.currentRevision ?? 0}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={a.status} showLockIcon={a.isLocked} />
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          itemChanges.totalChangesCount > 0
                            ? 'bg-brand-100 text-brand-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {itemChanges.totalChangesCount > 0
                          ? `${itemChanges.totalChangesCount} changed`
                          : 'No edits yet'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {a.submittedAt
                        ? `Submitted ${formatDateTime(a.submittedAt)}`
                        : a.lastSavedAt
                        ? `Saved ${formatDateTime(a.lastSavedAt)}`
                        : `Assigned ${formatDateTime(a.assignedAt)}`}
                    </p>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right column: Actual Staff PDF & What They Changed */}
          <div className="lg:col-span-9 space-y-4 min-w-0">
            {selectedAssignment && selectedDoc ? (
              <>
                {/* Selected Assignment Toolbar */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-bold text-slate-900 truncate">
                        {selectedDoc.title}
                      </h4>
                      <StatusBadge
                        status={selectedAssignment.status}
                        showLockIcon={selectedAssignment.isLocked}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono truncate max-w-[220px]">
                        {selectedDoc.originalFileName}
                      </span>
                      {selectedDoc.fileSize ? (
                        <>
                          <span>•</span>
                          <span>{formatFileSize(selectedDoc.fileSize)}</span>
                        </>
                      ) : null}
                      <span>•</span>
                      <span>{selectedDoc.pageCount} page(s)</span>
                      <span>•</span>
                      <span>
                        {selectedAssignment.filledFieldsCount ?? 0} /{' '}
                        {selectedAssignment.totalFieldsCount ?? 0} fields filled
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {[
                      { id: 'pdf_and_changes', label: 'Staff PDF & Changes', icon: Eye },
                      { id: 'compare', label: 'Compare Original', icon: GitCompare },
                      { id: 'revisions', label: 'Revisions & Log', icon: History },
                    ].map((tab) => {
                      const Icon = tab.icon;
                      const active = viewMode === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setViewMode(tab.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            active
                              ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {tab.label}
                        </button>
                      );
                    })}

                    <Link
                      to={`/admin/documents/${selectedDoc._id}?tab=compare`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                      title="Open full document page"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Document
                    </Link>
                  </div>
                </div>

                {/* MODE 1: Actual Staff PDF + What They Changed */}
                {viewMode === 'pdf_and_changes' ? (
                  <div className="space-y-3">
                    {previewRevision ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-amber-900">
                        <span>
                          Previewing historical snapshot{' '}
                          <strong>
                            v{previewRevision.revisionNumber} (
                            {previewRevision.actionType.replace(/_/g, ' ')})
                          </strong>{' '}
                          saved {formatDateTime(previewRevision.createdAt)}.
                        </span>
                        <button
                          type="button"
                          onClick={() => setPreviewRevision(null)}
                          className="font-semibold text-amber-900 underline hover:no-underline shrink-0"
                        >
                          Back to Latest Staff PDF
                        </button>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                      {/* Actual Staff PDF Canvas */}
                      <div className="xl:col-span-7 min-w-0">
                        <PdfCanvasViewer
                          apiPath={activePdfApiPath}
                          title={activePdfTitle}
                          initialScale={0.78}
                          containerHeight="h-[54vh]"
                        />
                      </div>

                      {/* What Staff Changed Panel */}
                      <div className="xl:col-span-5 rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col overflow-hidden max-h-[68vh] xl:h-[calc(54vh+58px)]">
                        <div className="px-4 py-3 border-b border-slate-200 space-y-2 shrink-0">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <h5 className="text-sm font-semibold text-slate-900">
                                What {staff.name} Changed
                              </h5>
                              <p className="text-xs text-slate-500">
                                {analysis.totalChangesCount > 0
                                  ? `${analysis.changedFields.length} field(s) modified${
                                      analysis.overlays.length > 0
                                        ? ` • ${analysis.overlays.length} overlay(s) added`
                                        : ''
                                    }`
                                  : 'No edits recorded on this copy yet'}
                              </p>
                            </div>
                            {!previewRevision && activePdfVersion === 'submitted' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium">
                                <FileCheck2 className="w-3 h-3" />
                                Final PDF
                              </span>
                            ) : null}
                          </div>

                          {analysis.allFields.length > 0 ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setFieldFilter('changed')}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                                  fieldFilter === 'changed'
                                    ? 'bg-brand-600 text-white'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                Changed Only ({analysis.changedFields.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setFieldFilter('all')}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                                  fieldFilter === 'all'
                                    ? 'bg-brand-600 text-white'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                All Fields ({analysis.allFields.length})
                              </button>
                            </div>
                          ) : null}
                        </div>

                        <div className="flex-1 overflow-y-auto doc-scroll p-3 space-y-2.5">
                          {selectedAssignment.status === 'reopened' &&
                          selectedAssignment.reopenReason ? (
                            <div className="rounded-lg border border-violet-200 bg-violet-50 p-2.5 text-xs text-violet-900 flex items-start gap-2">
                              <RotateCcw className="w-3.5 h-3.5 text-violet-700 shrink-0 mt-0.5" />
                              <div>
                                <span className="font-semibold">Reopened:</span>{' '}
                                {selectedAssignment.reopenReason}
                              </div>
                            </div>
                          ) : null}

                          {displayedFields.length === 0 && analysis.overlays.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-2">
                              <p className="text-xs text-slate-600">
                                {analysis.allFields.length > 0
                                  ? `${staff.name} has not modified any form fields yet. The PDF on the left shows their current assigned copy.`
                                  : 'No form fields or overlay annotations have been added by this staff member yet.'}
                              </p>
                              {fieldFilter === 'changed' && analysis.allFields.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setFieldFilter('all')}
                                  className="text-xs font-semibold text-brand-600 hover:underline"
                                >
                                  View all {analysis.allFields.length} PDF fields
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <>
                              {displayedFields.map((f) => (
                                <div
                                  key={f._id || f.fieldName}
                                  className={`rounded-lg border p-3 text-xs space-y-2 ${
                                    f.isChanged
                                      ? 'border-emerald-200 bg-emerald-50/30'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="font-semibold text-slate-900 break-words">
                                        {f.fieldLabel || f.fieldName}
                                      </p>
                                      {f.fieldLabel && f.fieldLabel !== f.fieldName ? (
                                        <p className="font-mono text-[11px] text-slate-500 break-all">
                                          {f.fieldName}
                                        </p>
                                      ) : null}
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {f.isRequired ? (
                                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                          Required
                                        </span>
                                      ) : null}
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium capitalize">
                                        {f.fieldType}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                        p.{f.pageNumber}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="space-y-1.5 pt-0.5">
                                    <div className="flex items-start gap-2">
                                      <span className="text-[11px] text-slate-500 w-16 shrink-0">
                                        Original:
                                      </span>
                                      <span
                                        className={`text-xs break-words ${
                                          f.isChanged
                                            ? 'line-through text-red-600 bg-red-50 px-1.5 py-0.5 rounded'
                                            : 'text-slate-600'
                                        }`}
                                      >
                                        <FieldValueDisplay
                                          value={f.defaultValue}
                                          fieldType={f.fieldType}
                                          alt="Original signature"
                                        />
                                      </span>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="text-[11px] text-slate-500 w-16 shrink-0">
                                        Staff Value:
                                      </span>
                                      <span
                                        className={`text-xs font-semibold break-words ${
                                          f.isChanged
                                            ? 'text-emerald-800 bg-emerald-100/70 px-1.5 py-0.5 rounded'
                                            : 'text-slate-700'
                                        }`}
                                      >
                                        <FieldValueDisplay
                                          value={f.effectiveValue}
                                          fieldType={f.fieldType}
                                          alt={`${staff.name} signature`}
                                        />
                                      </span>
                                    </div>
                                  </div>

                                  {f.lastChangedAt ? (
                                    <p className="text-[11px] text-slate-400">
                                      Updated {formatDateTime(f.lastChangedAt)}
                                      {f.changeCount > 1 ? ` • ${f.changeCount} edits` : ''}
                                    </p>
                                  ) : null}

                                  {f.changeHistory?.length > 1 ? (
                                    <div className="border-t border-slate-200/80 pt-1.5 space-y-1">
                                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                        Edit Trail
                                      </p>
                                      {f.changeHistory.map((entry, idx) => (
                                        <div
                                          key={`${f.fieldName}_hist_${idx}`}
                                          className="flex flex-wrap items-center gap-1 text-[11px] text-slate-600"
                                        >
                                          <span className="text-slate-400">
                                            #{idx + 1}:
                                          </span>
                                          <span className="line-through text-slate-500">
                                            {formatFieldValueForDisplay(entry.oldValue, f.fieldType)}
                                          </span>
                                          <ArrowRight className="w-3 h-3 text-slate-400" />
                                          <span className="font-medium text-slate-800">
                                            {formatFieldValueForDisplay(entry.newValue, f.fieldType)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : null}
                                </div>
                              ))}

                              {analysis.overlays.length > 0 ? (
                                <div className="space-y-2 pt-1">
                                  <p className="text-[11px] font-semibold text-violet-700 uppercase tracking-wider">
                                    Overlay Annotations Added ({analysis.overlays.length})
                                  </p>
                                  {analysis.overlays.map((el, idx) => (
                                    <div
                                      key={el.id || idx}
                                      className="rounded-lg border border-violet-200 bg-violet-50/40 p-3 text-xs space-y-1.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-semibold text-violet-950 capitalize">
                                          {el.label || `${el.type} Overlay`}
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[10px] font-medium">
                                          Page {el.pageNumber}
                                        </span>
                                      </div>
                                      <div className="text-slate-800 font-medium break-words">
                                        <FieldValueDisplay
                                          value={el.value}
                                          fieldType={el.type}
                                          alt={`${staff.name} overlay signature`}
                                        />
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* MODE 2: Side-by-Side Original vs Staff PDF */}
                {viewMode === 'compare' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2">
                      <span className="text-xs text-slate-600">
                        Comparing blank original template against{' '}
                        <strong>{staff.name}&rsquo;s</strong>{' '}
                        {activePdfVersion === 'submitted' ? 'submitted & locked' : 'working'} PDF
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-slate-500">Synced Zoom:</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCompareScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))
                          }
                          className="p-1 rounded border border-slate-200 hover:bg-slate-50"
                          title="Zoom out"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-medium w-11 text-center tabular-nums">
                          {Math.round(compareScale * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCompareScale((s) => Math.min(1.8, Number((s + 0.15).toFixed(2))))
                          }
                          className="p-1 rounded border border-slate-200 hover:bg-slate-50"
                          title="Zoom in"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      <PdfCanvasViewer
                        apiPath={`/documents/${selectedDoc._id}/pdf?version=original`}
                        title="Original Uploaded PDF"
                        externalScale={compareScale}
                        containerHeight="h-[54vh]"
                      />
                      <PdfCanvasViewer
                        apiPath={`/documents/${selectedDoc._id}/pdf?assignmentId=${selectedAssignment._id}&version=${activePdfVersion}`}
                        title={`${
                          activePdfVersion === 'submitted' ? 'Submitted' : 'Working'
                        } PDF — ${staff.name}`}
                        externalScale={compareScale}
                        containerHeight="h-[54vh]"
                      />
                    </div>
                  </div>
                ) : null}

                {/* MODE 3: Revisions & Audit Log */}
                {viewMode === 'revisions' ? (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200">
                        <h5 className="text-sm font-semibold text-slate-900">
                          Saved PDF Revisions ({selectedAssignment.revisions?.length || 0})
                        </h5>
                        <p className="text-xs text-slate-500">
                          Every draft, submission, and reopen snapshot for {staff.name}
                        </p>
                      </div>
                      <div className="divide-y divide-slate-100 max-h-[50vh] overflow-y-auto doc-scroll">
                        {!selectedAssignment.revisions?.length ? (
                          <p className="p-6 text-center text-xs text-slate-500">
                            No revisions recorded yet.
                          </p>
                        ) : (
                          selectedAssignment.revisions.map((rev) => (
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
                              <p className="text-slate-500">
                                {formatDateTime(rev.createdAt)}
                                {rev.changedFieldsCount > 0
                                  ? ` • ${rev.changedFieldsCount} field change(s)`
                                  : ''}
                              </p>
                              {rev.notes ? <p className="text-slate-600">{rev.notes}</p> : null}
                              <div className="pt-1 flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewRevision(rev);
                                    setViewMode('pdf_and_changes');
                                  }}
                                  className="text-brand-600 hover:underline font-medium"
                                >
                                  View This PDF
                                </button>
                                <span className="text-slate-300">•</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadProtectedFile(
                                      `/documents/${selectedDoc._id}/pdf?revisionId=${rev._id}&download=1`,
                                      buildDownloadFilename(
                                        selectedDoc,
                                        staff.name,
                                        `v${rev.revisionNumber}`
                                      )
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

                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                        <div>
                          <h5 className="text-sm font-semibold text-slate-900">
                            Change &amp; Activity History
                          </h5>
                          <p className="text-xs text-slate-500">
                            Field diffs and audit events
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setActivityScope('selected')}
                            className={`px-2 py-1 rounded text-[11px] font-medium ${
                              activityScope === 'selected'
                                ? 'bg-brand-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            This PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => setActivityScope('all')}
                            className={`px-2 py-1 rounded text-[11px] font-medium ${
                              activityScope === 'all'
                                ? 'bg-brand-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            All Staff
                          </button>
                        </div>
                      </div>

                      <div className="divide-y divide-slate-100 max-h-[50vh] overflow-y-auto doc-scroll">
                        {visibleLogs.length === 0 ? (
                          <p className="p-6 text-center text-xs text-slate-500">
                            No activity recorded for this selection yet.
                          </p>
                        ) : (
                          visibleLogs.map((log) => (
                            <div key={log._id} className="p-3.5 text-xs space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">
                                  {getActionLabel(log.action)}
                                </span>
                                <span className="text-slate-400">
                                  {formatDateTime(log.createdAt)}
                                </span>
                              </div>
                              <p className="text-slate-600">{log.details}</p>
                              {log.fieldChanges?.length > 0 ? (
                                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1">
                                  {log.fieldChanges.map((fc, i) => (
                                    <div
                                      key={`${log._id}_${fc.fieldName}_${i}`}
                                      className="flex flex-wrap items-center gap-1.5"
                                    >
                                      <span className="font-mono font-semibold text-slate-800">
                                        {fc.fieldName}
                                      </span>
                                      <span className="text-slate-400">(p.{fc.pageNumber}):</span>
                                      <span className="line-through text-red-600 bg-red-50 px-1 rounded">
                                        {formatFieldValueForDisplay(fc.oldValue, fc.fieldType)}
                                      </span>
                                      <ArrowRight className="w-3 h-3 text-slate-400" />
                                      <span className="text-emerald-700 bg-emerald-50 px-1 rounded font-medium">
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
                  </div>
                ) : null}
              </>
            ) : selectedAssignment && !selectedDoc ? (
              <EmptyState
                icon={FileText}
                title="Document record unavailable"
                description="The master PDF document for this assignment could not be loaded."
              />
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
