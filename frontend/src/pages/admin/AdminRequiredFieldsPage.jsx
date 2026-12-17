import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  ListChecks,
  RotateCcw,
  Upload,
  Users,
} from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import RequiredFieldsPicker from '../../components/RequiredFieldsPicker';
import { useToast } from '../../context/ToastContext';
import { adminDocumentsApi, getErrorMessage } from '../../services/api';
import DocumentSwitcher from './documents/DocumentSwitcher';

export default function AdminRequiredFieldsPage() {
  const { id: routeDocId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [docsLoading, setDocsLoading] = useState(true);
  const [documents, setDocuments] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(routeDocId || '');

  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [masterFields, setMasterFields] = useState([]);
  const [requiredSet, setRequiredSet] = useState(() => new Set());
  const [initialRequiredSet, setInitialRequiredSet] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const [pendingSwitchDoc, setPendingSwitchDoc] = useState(null);

  const loadDocumentsList = useCallback(async () => {
    setDocsLoading(true);
    try {
      const res = await adminDocumentsApi.list({ limit: 100 });
      const list = res.items || [];
      setDocuments(list);
      setSelectedDocId((prev) => {
        if (routeDocId && list.some((d) => d._id === routeDocId)) return routeDocId;
        if (prev && list.some((d) => d._id === prev)) return prev;
        const firstEditable = list.find((d) => d.detectedFieldCount > 0);
        return (firstEditable || list[0])?._id || '';
      });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load uploaded PDF documents.'));
    } finally {
      setDocsLoading(false);
    }
  }, [routeDocId, toast]);

  useEffect(() => {
    loadDocumentsList();
  }, [loadDocumentsList]);

  useEffect(() => {
    if (routeDocId) {
      setSelectedDocId(routeDocId);
    }
  }, [routeDocId]);

  useEffect(() => {
    if (!selectedDocId) {
      setSelectedDoc(null);
      setMasterFields([]);
      setRequiredSet(new Set());
      setInitialRequiredSet(new Set());
      return undefined;
    }

    let active = true;
    setDetailLoading(true);
    adminDocumentsApi
      .getById(selectedDocId)
      .then((res) => {
        if (!active) return;
        const fields = res.masterFields || [];
        setSelectedDoc(res.document || null);
        setMasterFields(fields);
        const initReq = new Set(
          fields.filter((f) => f.isRequired && !f.isReadOnly).map((f) => f.fieldName)
        );
        setRequiredSet(new Set(initReq));
        setInitialRequiredSet(new Set(initReq));
      })
      .catch((err) => {
        if (active) {
          toast.error(getErrorMessage(err, 'Failed to load PDF form fields.'));
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDocId, toast]);

  const activeListSummary = useMemo(
    () => documents.find((d) => d._id === selectedDocId) || null,
    [documents, selectedDocId]
  );

  const firstEditableAlternative = useMemo(
    () => documents.find((d) => d._id !== selectedDocId && d.detectedFieldCount > 0) || null,
    [documents, selectedDocId]
  );

  const toggleField = (fieldName) => {
    const meta = masterFields.find((f) => f.fieldName === fieldName);
    if (!meta || meta.isReadOnly) return;
    setRequiredSet((prev) => {
      const next = new Set(prev);
      if (next.has(fieldName)) next.delete(fieldName);
      else next.add(fieldName);
      return next;
    });
  };

  const setManyRequired = (fieldNames, makeRequired) => {
    setRequiredSet((prev) => {
      const next = new Set(prev);
      for (const name of fieldNames) {
        if (makeRequired) next.add(name);
        else next.delete(name);
      }
      return next;
    });
  };

  const hasUnsavedChanges = useMemo(() => {
    if (requiredSet.size !== initialRequiredSet.size) return true;
    for (const k of requiredSet) {
      if (!initialRequiredSet.has(k)) return true;
    }
    return false;
  }, [requiredSet, initialRequiredSet]);

  const applyDocumentSwitch = useCallback(
    (doc) => {
      if (!doc || doc._id === selectedDocId) return;
      setSelectedDocId(doc._id);
      navigate(`/admin/required-fields/${doc._id}`, { replace: true });
    },
    [navigate, selectedDocId]
  );

  const requestDocumentSwitch = (doc) => {
    if (!doc || doc._id === selectedDocId) return;
    if (hasUnsavedChanges) {
      setPendingSwitchDoc(doc);
      return;
    }
    applyDocumentSwitch(doc);
  };

  const handleDiscardEdits = () => {
    setRequiredSet(new Set(initialRequiredSet));
  };

  const handleSave = useCallback(async () => {
    if (!selectedDocId || detailLoading || saving || masterFields.length === 0) return;
    setSaving(true);
    try {
      const res = await adminDocumentsApi.updateRequiredFields(
        selectedDocId,
        Array.from(requiredSet)
      );
      const updatedReq = new Set(
        (res.masterFields || [])
          .filter((f) => f.isRequired && !f.isReadOnly)
          .map((f) => f.fieldName)
      );
      setMasterFields(res.masterFields || []);
      setRequiredSet(new Set(updatedReq));
      setInitialRequiredSet(new Set(updatedReq));
      setDocuments((prev) =>
        prev.map((d) =>
          d._id === selectedDocId ? { ...d, requiredFieldsCount: res.requiredCount } : d
        )
      );
      toast.success(
        `Saved ${res.requiredCount} required field${res.requiredCount === 1 ? '' : 's'} for "${
          selectedDoc?.title || 'PDF'
        }" across all assigned staff.`
      );
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to save required fields.'));
    } finally {
      setSaving(false);
    }
  }, [selectedDocId, detailLoading, saving, masterFields.length, requiredSet, selectedDoc?.title, toast]);

  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (!hasUnsavedChanges || masterFields.length === 0 || saving || detailLoading) return;
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasUnsavedChanges, masterFields.length, saving, detailLoading, handleSave]);

  if (docsLoading) {
    return <LoadingSpinner label="Loading PDF documents & required fields..." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Required PDF Fields</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Select a PDF below, click any box directly on the PDF or toggle fields in the checklist,
            and save mandatory fields for all assigned staff.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selectedDoc ? (
            <Link
              to={`/admin/documents/${selectedDoc._id}?tab=fields`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 shadow-sm transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              Document Details
            </Link>
          ) : null}
          <Link
            to="/admin/documents"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-sm transition-colors"
          >
            <FileText className="w-4 h-4 text-slate-500" />
            Back to PDF Documents
          </Link>
        </div>
      </div>

      {documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No uploaded PDF documents yet"
          description="Upload an editable AcroForm PDF from PDF Documents to configure required fields."
          action={
            <Link
              to="/admin/documents"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
            >
              <Upload className="w-4 h-4" />
              Go to PDF Documents
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Full-Width Searchable Document Switcher & Save Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <DocumentSwitcher
              documents={documents}
              selectedDocId={selectedDocId}
              selectedDoc={selectedDoc}
              requiredCount={selectedDoc ? requiredSet.size : undefined}
              totalFieldsCount={selectedDoc ? masterFields.length : undefined}
              onSelectDocument={requestDocumentSwitch}
            />

            {selectedDoc ? (
              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-semibold tabular-nums ${
                      requiredSet.size > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    {requiredSet.size} / {masterFields.length} Required
                  </span>

                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium tabular-nums">
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    {activeListSummary?.totalAssigned ?? 0} assigned staff
                  </span>

                  {hasUnsavedChanges ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                      Unsaved changes
                    </span>
                  ) : masterFields.length > 0 && !detailLoading ? (
                    <span className="hidden xl:inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Synced
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  {hasUnsavedChanges ? (
                    <button
                      type="button"
                      onClick={handleDiscardEdits}
                      disabled={saving}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Discard
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={detailLoading || saving || masterFields.length === 0}
                    title={hasUnsavedChanges ? 'Save changes (Ctrl+S)' : 'Save required fields'}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white shadow-sm disabled:opacity-50 transition-colors ${
                      hasUnsavedChanges
                        ? 'bg-brand-600 hover:bg-brand-700 ring-2 ring-brand-500/25'
                        : 'bg-brand-600 hover:bg-brand-700'
                    }`}
                  >
                    <ListChecks className="w-4 h-4" />
                    {saving ? 'Saving...' : 'Save Required Fields'}
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {detailLoading ? (
            <LoadingSpinner label="Loading PDF fields and preview..." />
          ) : selectedDoc && !selectedDoc.isEditableAcroForm && masterFields.length === 0 ? (
            <div className="bg-white rounded-xl border border-amber-200 p-8 text-center shadow-sm space-y-3">
              <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h2 className="text-base font-semibold text-slate-900">
                  No Native AcroForm Fields in &ldquo;{selectedDoc.title}&rdquo;
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  This document uses{' '}
                  <span className="font-medium text-slate-800">
                    {selectedDoc.allowOverlayMode ? 'Overlay Annotation Mode' : 'Flat PDF Mode'}
                  </span>{' '}
                  and does not contain native AcroForm fields, so individual field-level
                  requirements do not apply.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <Link
                  to={`/admin/documents/${selectedDoc._id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Document Details
                </Link>
                {firstEditableAlternative ? (
                  <button
                    type="button"
                    onClick={() => requestDocumentSwitch(firstEditableAlternative)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 text-xs font-semibold text-white hover:bg-brand-700 shadow-sm"
                  >
                    Switch to &ldquo;{firstEditableAlternative.title}&rdquo;
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <RequiredFieldsPicker
              masterFields={masterFields}
              requiredSet={requiredSet}
              onToggleField={toggleField}
              onSetManyRequired={setManyRequired}
              pdfApiPath={selectedDoc?._id ? `/documents/${selectedDoc._id}/pdf?version=original` : ''}
              containerHeight="h-[calc(100vh-14.5rem)] min-h-[520px]"
              initialScale={0.95}
              allowExpandFullscreen
              fullscreenHeader={
                <>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h2 className="text-sm font-bold text-slate-900 truncate">
                      {selectedDoc?.title}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold tabular-nums">
                      {requiredSet.size} / {masterFields.length} Required
                    </span>
                    {hasUnsavedChanges ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                        Unsaved changes
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {hasUnsavedChanges ? (
                      <button
                        type="button"
                        onClick={handleDiscardEdits}
                        disabled={saving}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Discard
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={detailLoading || saving || masterFields.length === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-brand-600 text-xs font-semibold text-white hover:bg-brand-700 shadow-sm disabled:opacity-50"
                    >
                      <ListChecks className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Required Fields'}
                    </button>
                  </div>
                </>
              }
            />
          )}
        </div>
      )}

      {/* Unsaved Changes Confirmation when Switching Documents */}
      <ConfirmDialog
        isOpen={Boolean(pendingSwitchDoc)}
        onClose={() => setPendingSwitchDoc(null)}
        onConfirm={() => {
          const target = pendingSwitchDoc;
          setPendingSwitchDoc(null);
          applyDocumentSwitch(target);
        }}
        title="Unsaved Required Field Changes"
        variant="danger"
        confirmLabel="Discard & Switch PDF"
        cancelLabel="Stay Here"
        message={
          pendingSwitchDoc
            ? `You have unsaved required field changes on "${
                selectedDoc?.title || 'this PDF'
              }". Switch to "${pendingSwitchDoc.title}" and discard your edits?`
            : ''
        }
      />
    </div>
  );
}
