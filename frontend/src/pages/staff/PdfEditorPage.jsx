import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  Lock,
  Maximize2,
  PenTool,
  RotateCcw,
  Save,
  Send,
  Type,
  X,
  ZoomIn,
  ZoomOut,
  Asterisk,
  CheckCircle2,
  ListChecks,
} from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import LoadingSpinner from '../../components/LoadingSpinner';
import PdfInteractiveEditor from '../../components/PdfInteractiveEditor';
import SignatureModal from '../../components/SignatureModal';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import {
  downloadProtectedFile,
  fetchPdfArrayBuffer,
  getErrorMessage,
  staffApi,
} from '../../services/api';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { pdfjsLib } from '../../utils/pdfWorker';

const ZOOM_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function isFieldValueFilled(val, fieldType) {
  if (val === undefined || val === null) return false;
  if (fieldType === 'checkbox') {
    return val === true || val === 'true' || val === 'Yes' || val === 'On' || val === '1';
  }
  if (Array.isArray(val)) return val.length > 0;
  return String(val).trim().length > 0;
}

function resolveRadioOptionLabel(ann, pageNumber, masterField) {
  const rawBtnVal = ann.buttonValue ?? '';
  if (!masterField) return rawBtnVal;
  if (Array.isArray(masterField.options) && masterField.options.includes(rawBtnVal)) {
    return rawBtnVal;
  }

  const widgetsOnPage = (masterField.widgets || []).filter(
    (w) => w.pageNumber === Number(pageNumber)
  );
  const candidates = widgetsOnPage.length ? widgetsOnPage : masterField.widgets || [];

  if (candidates.length > 0 && Array.isArray(ann.rect) && ann.rect.length >= 2) {
    let best = candidates[0];
    let bestDist = Infinity;
    for (const w of candidates) {
      const dist =
        Math.abs((w.rect?.x ?? 0) - ann.rect[0]) + Math.abs((w.rect?.y ?? 0) - ann.rect[1]);
      if (dist < bestDist) {
        bestDist = dist;
        best = w;
      }
    }
    if (best?.exportValue) return best.exportValue;
  }

  const idx = Number.parseInt(rawBtnVal, 10);
  if (Number.isFinite(idx) && masterField.options?.[idx]) {
    return masterField.options[idx];
  }
  return rawBtnVal;
}

function seedAnnotationStorageFromDraft(
  pdfDoc,
  annotationsByPage,
  draftValues,
  hasSavedDraft,
  masterFieldsMap = {}
) {
  if (!hasSavedDraft || !draftValues) return;
  const storage = pdfDoc.annotationStorage;

  for (const [pageKey, annotations] of Object.entries(annotationsByPage)) {
    for (const ann of annotations) {
      if (ann.subtype !== 'Widget' || !ann.fieldName) continue;
      if (!Object.prototype.hasOwnProperty.call(draftValues, ann.fieldName)) continue;
      const val = draftValues[ann.fieldName];
      if (val === undefined) continue;

      if (ann.fieldType === 'Tx') {
        storage.setValue(ann.id, { value: val == null ? '' : String(val) });
      } else if (ann.fieldType === 'Btn' && ann.checkBox) {
        storage.setValue(ann.id, {
          value: val === true || val === 'true' || val === 'Yes' || val === 'On' || val === '1',
        });
      } else if (ann.fieldType === 'Btn' && ann.radioButton) {
        const optionLabel = resolveRadioOptionLabel(
          ann,
          pageKey,
          masterFieldsMap[ann.fieldName]
        );
        const valStr = val == null ? '' : String(val);
        storage.setValue(ann.id, {
          value:
            valStr !== '' &&
            (valStr === optionLabel || valStr === String(ann.buttonValue ?? '')),
        });
      } else if (ann.fieldType === 'Ch') {
        const arr = Array.isArray(val) ? val : val ? [String(val)] : [];
        storage.setValue(ann.id, { value: arr });
      }
    }
  }
}

function extractFieldValuesFromAnnotationStorage(
  pdfDoc,
  annotationsByPage,
  currentValues = {},
  masterFieldsMap = {}
) {
  const result = { ...currentValues };
  if (!pdfDoc?.annotationStorage) return result;
  const stored = pdfDoc.annotationStorage.getAll() || {};
  const radioSeen = new Set();

  for (const [pageKey, annotations] of Object.entries(annotationsByPage)) {
    for (const ann of annotations) {
      if (ann.subtype !== 'Widget' || !ann.fieldName) continue;
      if (ann.fieldType === 'Sig') continue;

      const hasStored = Object.prototype.hasOwnProperty.call(stored, ann.id);
      if (!hasStored) continue;

      const entry = stored[ann.id];
      if (ann.fieldType === 'Tx') {
        result[ann.fieldName] = entry?.value ?? '';
      } else if (ann.fieldType === 'Btn' && ann.checkBox) {
        result[ann.fieldName] = Boolean(entry?.value);
      } else if (ann.fieldType === 'Btn' && ann.radioButton) {
        if (!radioSeen.has(ann.fieldName)) {
          radioSeen.add(ann.fieldName);
          result[ann.fieldName] = '';
        }
        if (entry?.value === true) {
          result[ann.fieldName] = resolveRadioOptionLabel(
            ann,
            pageKey,
            masterFieldsMap[ann.fieldName]
          );
        }
      } else if (ann.fieldType === 'Ch') {
        const raw = entry?.value;
        if (Array.isArray(raw)) {
          result[ann.fieldName] = ann.multiSelect ? raw : raw[0] ?? '';
        } else {
          result[ann.fieldName] = raw ?? '';
        }
      }
    }
  }

  return result;
}

export default function PdfEditorPage() {
  const { id } = useParams();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assignment, setAssignment] = useState(null);
  const [masterFields, setMasterFields] = useState([]);

  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [annotationsByPage, setAnnotationsByPage] = useState({});
  const [fieldObjects, setFieldObjects] = useState(null);
  const [activePage, setActivePage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scrollToPageRequest, setScrollToPageRequest] = useState(null);
  const [scale, setScale] = useState(1.1);

  const [fieldValues, setFieldValues] = useState({});
  const [overlayElements, setOverlayElements] = useState([]);
  const [activeOverlayTool, setActiveOverlayTool] = useState(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [requiredPanelOpen, setRequiredPanelOpen] = useState(false);
  const [focusedRequiredField, setFocusedRequiredField] = useState('');
  const [signatureTarget, setSignatureTarget] = useState(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submittingFinal, setSubmittingFinal] = useState(false);

  const scrollContainerRef = useRef(null);
  const pdfDocRef = useRef(null);
  const annotationsRef = useRef({});
  const fieldValuesRef = useRef({});
  const masterFieldsMapRef = useRef({});

  useEffect(() => {
    fieldValuesRef.current = fieldValues;
  }, [fieldValues]);

  const loadEditorData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.getEditor(id);
      const assign = res.assignment;
      const fields = res.masterFields || [];
      const mfMap = Object.fromEntries(fields.map((f) => [f.fieldName, f]));
      masterFieldsMapRef.current = mfMap;
      setMasterFields(fields);
      setAssignment(assign);
      setRequiredPanelOpen(fields.some((f) => f.isRequired) && !assign.isLocked && !['submitted', 'locked'].includes(assign.status));
      setFocusedRequiredField('');
      setOverlayElements(assign.overlayElements || []);

      const initialVals = {};
      for (const f of fields) {
        const draftVal = assign.draftValues?.[f.fieldName];
        initialVals[f.fieldName] =
          draftVal !== undefined ? draftVal : f.defaultValue ?? (f.fieldType === 'checkbox' ? false : '');
      }
      setFieldValues(initialVals);
      fieldValuesRef.current = initialVals;
      setHasUnsavedChanges(false);

      const locked = assign.isLocked || ['submitted', 'locked'].includes(assign.status);
      const pdfVersion = locked && assign.hasSubmittedFile ? 'submitted' : 'working';
      const pdfBuffer = await fetchPdfArrayBuffer(`/documents/${assign._id}/pdf?version=${pdfVersion}`);

      if (pdfDocRef.current) {
        pdfDocRef.current.destroy();
      }
      const loaded = await pdfjsLib.getDocument({ data: new Uint8Array(pdfBuffer) }).promise;
      pdfDocRef.current = loaded;

      const fObjs = await loaded.getFieldObjects().catch(() => null);
      const byPage = {};
      for (let p = 1; p <= loaded.numPages; p += 1) {
        const page = await loaded.getPage(p);
        byPage[p] = await page.getAnnotations({ intent: 'display' });
      }

      if (!locked && assign.document?.isEditableAcroForm) {
        seedAnnotationStorageFromDraft(
          loaded,
          byPage,
          assign.draftValues,
          Boolean(assign.currentRevision > 0 || assign.lastSavedAt),
          mfMap
        );
      }

      annotationsRef.current = byPage;
      setAnnotationsByPage(byPage);
      setFieldObjects(fObjs);
      setPdfDoc(loaded);
      setNumPages(loaded.numPages);
      setActivePage(1);
      setPageInput('1');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load PDF editor.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadEditorData();
    return () => {
      pdfDocRef.current?.destroy?.();
    };
  }, [loadEditorData]);

  useEffect(() => {
    setPageInput(String(activePage));
  }, [activePage]);

  const isLocked = Boolean(
    assignment?.isLocked || ['submitted', 'locked'].includes(assignment?.status)
  );
  const doc = assignment?.document;

  const collectLatestFieldValues = useCallback(() => {
    if (!doc?.isEditableAcroForm || !pdfDocRef.current) {
      return fieldValuesRef.current;
    }
    const merged = extractFieldValuesFromAnnotationStorage(
      pdfDocRef.current,
      annotationsRef.current,
      fieldValuesRef.current,
      masterFieldsMapRef.current
    );
    fieldValuesRef.current = merged;
    setFieldValues(merged);
    return merged;
  }, [doc?.isEditableAcroForm]);

  const handleNativeFormChange = useCallback(() => {
    collectLatestFieldValues();
    setHasUnsavedChanges(true);
  }, [collectLatestFieldValues]);

  const handleAddOverlay = ({ pageNumber, type, x, y, width, height }) => {
    const newId = `ov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newEl = {
      id: newId,
      type,
      pageNumber,
      x,
      y,
      width,
      height,
      value: type === 'checkbox' ? false : '',
      fontSize: 11,
      color: '#0f172a',
    };
    setOverlayElements((prev) => [...prev, newEl]);
    setActiveOverlayTool(null);
    setHasUnsavedChanges(true);

    if (type === 'signature') {
      setSignatureTarget({
        fieldName: `__overlay__:${newId}`,
        fieldLabel: 'Overlay Signature',
        overlayId: newId,
      });
    }
  };

  const handleUpdateOverlay = (overlayId, value) => {
    setOverlayElements((prev) =>
      prev.map((el) => (el.id === overlayId ? { ...el, value } : el))
    );
    setHasUnsavedChanges(true);
  };

  const handleDeleteOverlay = (overlayId) => {
    setOverlayElements((prev) => prev.filter((el) => el.id !== overlayId));
    setHasUnsavedChanges(true);
  };

  const handleSaveSignature = (dataUrl) => {
    if (!signatureTarget) return;
    if (signatureTarget.overlayId) {
      handleUpdateOverlay(signatureTarget.overlayId, dataUrl);
    } else {
      const next = { ...fieldValuesRef.current, [signatureTarget.fieldName]: dataUrl };
      fieldValuesRef.current = next;
      setFieldValues(next);
      setHasUnsavedChanges(true);
    }
  };

  const handleSaveDraft = async () => {
    if (isLocked || !assignment) return;
    setSavingDraft(true);
    try {
      const latestValues = collectLatestFieldValues();
      const res = await staffApi.saveDraft(assignment._id, {
        fieldValues: latestValues,
        overlayElements,
      });
      setAssignment((prev) => ({ ...prev, ...res.assignment }));
      setHasUnsavedChanges(false);
      toast.success('Draft saved successfully.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to save draft.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const handleConfirmSubmit = async () => {
    if (isLocked || !assignment) return;
    setSubmittingFinal(true);
    try {
      const latestValues = collectLatestFieldValues();
      await staffApi.submit(assignment._id, {
        fieldValues: latestValues,
        overlayElements,
      });
      toast.success('Document submitted and locked successfully!');
      setSubmitModalOpen(false);
      await loadEditorData();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Submission failed.'));
    } finally {
      setSubmittingFinal(false);
    }
  };

  const requiredFields = masterFields.filter((f) => f.isRequired);
  const missingRequiredFields = requiredFields.filter(
    (f) => !isFieldValueFilled(fieldValues[f.fieldName], f.fieldType)
  );
  const requiredFieldNamesSet = new Set(requiredFields.map((f) => f.fieldName));
  const missingRequiredFieldNamesSet = new Set(
    missingRequiredFields.map((f) => f.fieldName)
  );

  const handleRequestSubmit = () => {
    if (isLocked || !assignment) return;
    const latestValues = collectLatestFieldValues();
    const missing = requiredFields.filter(
      (f) => !isFieldValueFilled(latestValues[f.fieldName], f.fieldType)
    );
    if (missing.length > 0) {
      setRequiredPanelOpen(true);
      setFocusedRequiredField(missing[0].fieldName);
      goToPage(missing[0].pageNumber || 1);
      const previewNames = missing
        .slice(0, 3)
        .map((f) => f.fieldLabel || f.fieldName)
        .join(', ');
      const extraCount = missing.length > 3 ? ` (+${missing.length - 3} more)` : '';
      toast.error(
        `Please fill ${missing.length} required field${missing.length === 1 ? '' : 's'} first: ${previewNames}${extraCount}`
      );
      return;
    }
    setSubmitModalOpen(true);
  };

  const handleFitWidth = async () => {
    if (!pdfDoc || !scrollContainerRef.current) return;
    const page = await pdfDoc.getPage(activePage);
    const vp = page.getViewport({ scale: 1 });
    const containerWidth = scrollContainerRef.current.clientWidth - 64;
    if (containerWidth > 120) {
      const next = Math.max(0.5, Math.min(2.2, Number((containerWidth / vp.width).toFixed(2))));
      setScale(next);
    }
  };

  const goToPage = (targetPage) => {
    const clamped = Math.max(1, Math.min(numPages || 1, targetPage));
    setActivePage(clamped);
    setScrollToPageRequest({ page: clamped, ts: Date.now() });
  };

  const handleDownloadPdf = async () => {
    if (!assignment || !doc) return;
    const version = isLocked && assignment.hasSubmittedFile ? 'submitted' : 'working';
    try {
      await downloadProtectedFile(
        `/documents/${assignment._id}/pdf?version=${version}&download=1`,
        `${doc.originalFileName.replace(/\.pdf$/i, '')}_${version}.pdf`
      );
      toast.success('PDF downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Download failed.'));
    }
  };

  if (loading) {
    return <LoadingSpinner fullScreen label="Opening PDF workspace..." />;
  }

  if (error || !assignment) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md text-center space-y-4">
          <p className="text-red-600 font-medium">{error || 'Document not found.'}</p>
          <Link
            to="/staff/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-100 overflow-hidden">
      {/* Top Toolbar */}
      <header className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/staff/dashboard"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate max-w-[200px] sm:max-w-xs">
                {doc?.title}
              </h1>
              <StatusBadge status={assignment.status} showLockIcon={isLocked} />
            </div>
            <p className="text-[11px] text-slate-500 hidden sm:block">
              {doc?.isEditableAcroForm
                ? 'Editable PDF — click any field on the document to fill directly'
                : 'Overlay annotation document'}
              {hasUnsavedChanges && !isLocked ? (
                <span className="ml-2 text-amber-600 font-medium">• Unsaved changes</span>
              ) : null}
            </p>
          </div>
        </div>

        {/* Page Navigation & Zoom Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 px-1 py-0.5">
            <button
              type="button"
              onClick={() => goToPage(activePage - 1)}
              disabled={activePage <= 1}
              className="p-1 rounded text-slate-600 hover:bg-white disabled:opacity-40"
              title="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseInt(pageInput, 10);
                if (!Number.isNaN(parsed)) goToPage(parsed);
              }}
              className="flex items-center gap-1 px-1.5 text-xs text-slate-700"
            >
              <input
                type="text"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                aria-label="Current page number"
                className="w-8 text-center rounded border border-slate-200 bg-white py-0.5 text-xs font-medium"
              />
              <span className="text-slate-500">/ {numPages}</span>
            </form>
            <button
              type="button"
              onClick={() => goToPage(activePage + 1)}
              disabled={activePage >= numPages}
              className="p-1 rounded text-slate-600 hover:bg-white disabled:opacity-40"
              title="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 px-1 py-0.5">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
              className="p-1 rounded text-slate-600 hover:bg-white"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <select
              value={ZOOM_PRESETS.includes(scale) ? scale : 'custom'}
              onChange={(e) => {
                if (e.target.value !== 'custom') setScale(Number(e.target.value));
              }}
              aria-label="Zoom level"
              className="bg-transparent text-xs font-medium text-slate-700 px-1 py-0.5 focus:outline-none"
            >
              {ZOOM_PRESETS.map((z) => (
                <option key={z} value={z}>
                  {Math.round(z * 100)}%
                </option>
              ))}
              {!ZOOM_PRESETS.includes(scale) ? (
                <option value="custom">{Math.round(scale * 100)}%</option>
              ) : null}
            </select>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
              className="p-1 rounded text-slate-600 hover:bg-white"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFitWidth}
              className="p-1 rounded text-slate-600 hover:bg-white border-l border-slate-200 ml-0.5 pl-1.5"
              title="Fit width"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Save / Submit / Download / Optional Details */}
        <div className="flex items-center gap-2">
          {requiredFields.length > 0 ? (
            <button
              type="button"
              onClick={() => setRequiredPanelOpen((v) => !v)}
              title="Toggle required fields checklist & highlight on PDF"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                missingRequiredFields.length > 0 && !isLocked
                  ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              Required: {requiredFields.length - missingRequiredFields.length}/{requiredFields.length}
            </button>
          ) : null}

          {!isLocked ? (
            <>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={savingDraft || submittingFinal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingDraft ? 'Saving...' : 'Save Draft'}
              </button>
              <button
                type="button"
                onClick={handleRequestSubmit}
                disabled={savingDraft || submittingFinal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand-600 text-xs font-semibold text-white hover:bg-brand-700 shadow-sm disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Submit &amp; Lock
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>

          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
              detailsOpen
                ? 'bg-brand-50 border-brand-200 text-brand-700'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            title="View document instructions and details"
          >
            <Info className="w-3.5 h-3.5" />
            Details
          </button>
        </div>
      </header>

      {/* Status Notice Banners (only when Locked or Reopened) */}
      {isLocked ? (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 flex items-center justify-center gap-2 text-xs text-emerald-900 shrink-0">
          <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>
            <strong>Submitted &amp; Locked</strong> on {formatDateTime(assignment.submittedAt)}. Form
            fields are flattened and read-only. Only Super Admin can reopen this document.
          </span>
        </div>
      ) : assignment.status === 'reopened' ? (
        <div className="bg-violet-50 border-b border-violet-200 px-4 py-2 flex items-center justify-center gap-2 text-xs text-violet-950 shrink-0">
          <RotateCcw className="w-3.5 h-3.5 text-violet-700 shrink-0" />
          <span>
            <strong>Reopened for Correction:</strong>{' '}
            {assignment.reopenReason || 'Super Admin unlocked this PDF for updates.'}
          </span>
        </div>
      ) : null}

      {/* Overlay Mode Sub-toolbar ONLY for flat/scanned PDFs without native AcroForm fields */}
      {!doc?.isEditableAcroForm && doc?.allowOverlayMode && !isLocked ? (
        <div className="bg-violet-50 border-b border-violet-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-violet-900">
            <span className="font-semibold">Overlay Annotation Mode:</span>
            <span>
              {activeOverlayTool
                ? `Click anywhere on the PDF page to place a ${activeOverlayTool} field`
                : 'Select a tool to place an overlay entry onto this flat PDF.'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {[
              { id: 'text', label: 'Add Text', icon: Type },
              { id: 'date', label: 'Add Date', icon: Calendar },
              { id: 'checkbox', label: 'Add Checkbox', icon: CheckSquare },
              { id: 'signature', label: 'Add Signature', icon: PenTool },
            ].map((tool) => {
              const Icon = tool.icon;
              const active = activeOverlayTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setActiveOverlayTool(active ? null : tool.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-medium transition-colors ${
                    active
                      ? 'bg-violet-700 text-white border-violet-700'
                      : 'bg-white text-violet-800 border-violet-300 hover:bg-violet-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tool.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Main Workspace: Left Thumbnails + Center Native PDF.js Editor + Optional Details Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <PdfInteractiveEditor
          pdfDoc={pdfDoc}
          numPages={numPages}
          scale={scale}
          activePage={activePage}
          onActivePageChange={setActivePage}
          isLocked={isLocked}
          isEditableAcroForm={Boolean(doc?.isEditableAcroForm)}
          allowOverlayMode={Boolean(doc?.allowOverlayMode)}
          annotationsByPage={annotationsByPage}
          fieldObjects={fieldObjects}
          fieldValues={fieldValues}
          requiredFieldNames={requiredFieldNamesSet}
          missingRequiredFieldNames={missingRequiredFieldNamesSet}
          focusedFieldName={focusedRequiredField}
          onNativeFormChange={handleNativeFormChange}
          onOpenSignature={(field) => setSignatureTarget(field)}
          overlayElements={overlayElements}
          activeOverlayTool={activeOverlayTool}
          onAddOverlay={handleAddOverlay}
          onUpdateOverlay={handleUpdateOverlay}
          onDeleteOverlay={handleDeleteOverlay}
          scrollContainerRef={scrollContainerRef}
          scrollToPageRequest={scrollToPageRequest}
        />

        {/* Clean Required Fields Guide Drawer */}
        {requiredPanelOpen && requiredFields.length > 0 ? (
          <aside className="w-72 shrink-0 border-l border-slate-200 bg-white flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Required Fields ({requiredFields.length - missingRequiredFields.length}/
                  {requiredFields.length})
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Click any item to locate it on the PDF
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRequiredPanelOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700"
                aria-label="Close required fields panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 doc-scroll">
              {requiredFields.map((rf) => {
                const isFilled = isFieldValueFilled(fieldValues[rf.fieldName], rf.fieldType);
                const isFocused = focusedRequiredField === rf.fieldName;

                return (
                  <button
                    key={rf.fieldName}
                    type="button"
                    onClick={() => {
                      setFocusedRequiredField(rf.fieldName);
                      goToPage(rf.pageNumber || 1);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-start gap-2.5 ${
                      isFocused
                        ? 'bg-amber-50'
                        : isFilled
                        ? 'bg-emerald-50/35 hover:bg-emerald-50/60'
                        : 'bg-rose-50/35 hover:bg-rose-50/60'
                    }`}
                  >
                    {isFilled ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <Asterisk className="w-2.5 h-2.5" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 break-words">
                        {rf.fieldLabel || rf.fieldName}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px]">
                        <span
                          className={`font-medium ${
                            isFilled ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isFilled ? 'Completed' : 'Required'}
                        </span>
                        <span className="text-slate-400">•</span>
                        <span className="text-slate-500 capitalize">{rf.fieldType}</span>
                        <span className="text-slate-400">•</span>
                        <span className="text-slate-500">Page {rf.pageNumber}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        ) : null}

        {/* Clean Instructions & Schedule Drawer (only opened if user clicks Details) */}
        {detailsOpen ? (
          <aside className="w-72 shrink-0 border-l border-slate-200 bg-white flex flex-col overflow-y-auto p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h2 className="text-sm font-semibold text-slate-900">Document Details</h2>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Instructions
              </p>
              <p className="mt-1 text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                {assignment.instructions ||
                  doc?.instructions ||
                  'Fill out the editable fields directly on the PDF and click Submit & Lock when finished.'}
              </p>
            </div>

            <div className="space-y-2 text-xs border-t border-slate-100 pt-3">
              <div className="flex justify-between">
                <span className="text-slate-500">Assigned</span>
                <span className="font-medium text-slate-800">{formatDate(assignment.assignedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Due Date</span>
                <span className="font-medium text-slate-800">
                  {formatDate(assignment.dueDate, 'None')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Last Saved</span>
                <span className="font-medium text-slate-800">
                  {formatDateTime(assignment.lastSavedAt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Revision</span>
                <span className="font-medium text-slate-800">v{assignment.currentRevision ?? 0}</span>
              </div>
            </div>
          </aside>
        ) : null}
      </div>

      <SignatureModal
        isOpen={Boolean(signatureTarget)}
        onClose={() => setSignatureTarget(null)}
        onSave={handleSaveSignature}
        fieldLabel={signatureTarget?.fieldLabel || signatureTarget?.fieldName || 'Signature'}
        initialValue={
          signatureTarget?.overlayId
            ? overlayElements.find((el) => el.id === signatureTarget.overlayId)?.value || ''
            : fieldValues[signatureTarget?.fieldName] || ''
        }
      />

      <ConfirmDialog
        isOpen={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        onConfirm={handleConfirmSubmit}
        title="Submit & Lock Completed PDF"
        variant="primary"
        confirmLabel="Submit Final PDF"
        loading={submittingFinal}
        message="Once submitted, your completed PDF will be flattened, saved on the server, and permanently locked. Only Super Admin can reopen it for edits."
      />
    </div>
  );
}
