import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileUp,
  Loader2,
  RefreshCw,
  Users,
} from 'lucide-react';
import Modal from '../../components/Modal';
import RequiredFieldsPicker from '../../components/RequiredFieldsPicker';
import { useToast } from '../../context/ToastContext';
import { adminDocumentsApi, adminStaffApi, getErrorMessage } from '../../services/api';
import { formatFileSize } from '../../utils/formatters';

export default function UploadPdfModal({ isOpen, onClose, onUploaded }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [selectedPdfBuffer, setSelectedPdfBuffer] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState(null);
  const [inspectError, setInspectError] = useState('');
  const [allowOverlayMode, setAllowOverlayMode] = useState(false);
  const [autoAssign, setAutoAssign] = useState(true);
  const [requiredFieldNames, setRequiredFieldNames] = useState(() => new Set());
  const [showExtraOptions, setShowExtraOptions] = useState(false);
  const [activeStaffCount, setActiveStaffCount] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFile(null);
    setSelectedPdfBuffer(null);
    setTitle('');
    setDescription('');
    setInstructions('');
    setDueDate('');
    setInspection(null);
    setInspectError('');
    setAllowOverlayMode(false);
    setAutoAssign(true);
    setRequiredFieldNames(new Set());
    setShowExtraOptions(false);
    setInspecting(false);
    setUploading(false);

    let active = true;
    adminStaffApi
      .list({ status: 'active', limit: 1 })
      .then((res) => {
        if (active) setActiveStaffCount(res.pagination?.total ?? 0);
      })
      .catch(() => {
        if (active) setActiveStaffCount(null);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  const handleSelectFile = async (selectedFile) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    setSelectedPdfBuffer(null);
    setInspection(null);
    setInspectError('');
    setAllowOverlayMode(false);
    setRequiredFieldNames(new Set());
    setTitle(selectedFile.name.replace(/\.pdf$/i, ''));

    setInspecting(true);
    try {
      const [res, localBuffer] = await Promise.all([
        adminDocumentsApi.inspect(selectedFile),
        selectedFile.arrayBuffer(),
      ]);
      setSelectedPdfBuffer(localBuffer);
      setInspection(res.inspection);
      setRequiredFieldNames(
        new Set(
          (res.inspection.fields || [])
            .filter((f) => f.isRequired && !f.isReadOnly)
            .map((f) => f.fieldName)
        )
      );
      // Enable overlay mode automatically for flat/non-AcroForm PDFs so any PDF can be filled
      if (!res.inspection.isEditableAcroForm) {
        setAllowOverlayMode(true);
      }
    } catch (err) {
      setInspectError(getErrorMessage(err, 'Unable to inspect selected PDF file.'));
    } finally {
      setInspecting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file || inspectError) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title.trim() || file.name.replace(/\.pdf$/i, ''));
      formData.append('description', description.trim());
      formData.append('instructions', instructions.trim());
      formData.append('allowOverlayMode', String(allowOverlayMode));
      formData.append('autoAssign', String(autoAssign));
      if (inspection?.isEditableAcroForm) {
        formData.append('requiredFieldNames', JSON.stringify(Array.from(requiredFieldNames)));
      }
      if (dueDate) {
        formData.append('dueDate', dueDate);
      }

      const res = await adminDocumentsApi.upload(formData);
      const assignedMsg =
        res.autoAssignedCount > 0
          ? ` and assigned to ${res.autoAssignedCount} active staff member${
              res.autoAssignedCount === 1 ? '' : 's'
            }`
          : '';

      if (res.warnings?.length) {
        toast.warning(`Uploaded "${res.document.title}"${assignedMsg}. Note: ${res.warnings[0]}`);
      } else {
        toast.success(
          `Uploaded "${res.document.title}" (${res.fieldsCount} fields)${assignedMsg}.`
        );
      }
      onUploaded?.(res.document);
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to upload PDF document.'));
    } finally {
      setUploading(false);
    }
  };

  const isAcroFullScreen = Boolean(inspection?.isEditableAcroForm);

  return (
    <Modal
      isOpen={isOpen}
      onClose={uploading ? undefined : onClose}
      title="Upload PDF Document"
      subtitle={
        isAcroFullScreen
          ? 'Click boxes directly on the PDF or use the field list on the left to choose which fields are required for all assigned staff.'
          : 'Upload any PDF (native AcroForm or flat/scanned). By default, uploaded PDFs are assigned to every active staff member.'
      }
      fullScreen={isAcroFullScreen}
      maxWidth="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-3">
          <div className="text-xs text-slate-600">
            {isAcroFullScreen ? (
              <span>
                <span className="font-semibold text-emerald-700">
                  {inspection.detectedFieldCount} fields detected
                </span>{' '}
                across {inspection.pageCount} page{inspection.pageCount === 1 ? '' : 's'} •{' '}
                <span className="font-semibold text-rose-700">
                  {requiredFieldNames.size} marked required for all assigned staff
                </span>
              </span>
            ) : (
              <span>AcroForm editable PDFs &amp; scanned/flat PDFs supported up to 20 MB</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="upload-pdf-form"
              disabled={!file || inspecting || Boolean(inspectError) || uploading}
              className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload PDF'}
            </button>
          </div>
        </div>
      }
    >
      <form
        id="upload-pdf-form"
        onSubmit={handleSubmit}
        className={isAcroFullScreen ? 'flex flex-col flex-1 min-h-0 gap-3' : 'space-y-4'}
      >
        {isAcroFullScreen ? (
          <>
            {/* Compact Top Bar so the Visual Picker & PDF get Full-Screen Height */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 shrink-0 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs shrink-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-semibold text-slate-800 max-w-[180px] truncate">
                    {file?.name}
                  </span>
                  <span className="text-slate-400">({formatFileSize(file?.size)})</span>
                  <label className="ml-1 inline-flex items-center gap-1 text-brand-600 font-semibold hover:underline cursor-pointer">
                    <RefreshCw className="w-3 h-3" />
                    Replace
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => handleSelectFile(e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="flex-1 min-w-[200px] flex items-center gap-2">
                  <label
                    htmlFor="upload-doc-title"
                    className="text-xs font-semibold text-slate-700 shrink-0"
                  >
                    Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="upload-doc-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Document title..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>

                <label className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 cursor-pointer text-xs text-slate-800 shrink-0">
                  <input
                    type="checkbox"
                    checked={autoAssign}
                    onChange={(e) => setAutoAssign(e.target.checked)}
                    className="rounded border-blue-400 text-brand-600 focus:ring-brand-500"
                  />
                  <Users className="w-3.5 h-3.5 text-brand-600" />
                  <span className="font-medium">
                    Auto-assign all active staff
                    {activeStaffCount !== null ? ` (${activeStaffCount})` : ''}
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowExtraOptions((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100 shrink-0"
                >
                  Due Date &amp; Instructions
                  {showExtraOptions ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {showExtraOptions ? (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Due Date
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      disabled={!autoAssign}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Description
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Brief summary..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Default Staff Instructions
                    </label>
                    <input
                      type="text"
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Instructions shown to staff inside the PDF editor..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            {/* Full-Height Field Picker & Live PDF Canvas */}
            <div className="flex-1 min-h-0 flex flex-col">
              <RequiredFieldsPicker
                masterFields={inspection.fields || []}
                requiredSet={requiredFieldNames}
                onToggleField={(fieldName) => {
                  const meta = (inspection.fields || []).find((f) => f.fieldName === fieldName);
                  if (!meta || meta.isReadOnly) return;
                  setRequiredFieldNames((prev) => {
                    const next = new Set(prev);
                    if (next.has(fieldName)) next.delete(fieldName);
                    else next.add(fieldName);
                    return next;
                  });
                }}
                onSetManyRequired={(names, makeRequired) =>
                  setRequiredFieldNames((prev) => {
                    const next = new Set(prev);
                    for (const n of names) {
                      if (makeRequired) next.add(n);
                      else next.delete(n);
                    }
                    return next;
                  })
                }
                pdfArrayBuffer={selectedPdfBuffer}
                containerHeight="flex-1 min-h-0"
                initialScale={0.95}
              />
            </div>
          </>
        ) : (
          <>
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-xl p-6 cursor-pointer bg-slate-50 transition-colors">
              <FileUp className="w-8 h-8 text-brand-600 mb-2" />
              {file ? (
                <div className="text-center">
                  <p className="text-sm font-semibold text-slate-900">{file.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatFileSize(file.size)} • Click to replace
                  </p>
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-sm font-medium text-slate-700">Click to select any PDF file</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    AcroForm editable PDFs or standard/scanned PDFs up to 20 MB
                  </p>
                </div>
              )}
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />
            </label>

            {inspecting ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                Inspecting PDF structure and detecting existing AcroForm fields...
              </div>
            ) : null}

            {inspectError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {inspectError}
              </div>
            ) : null}

            {inspection && !inspection.isEditableAcroForm ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-sm text-amber-900">
                    <p className="font-semibold">Warning: Non-Editable / Flat PDF Detected</p>
                    <p className="mt-1 text-xs leading-relaxed text-amber-800">
                      {inspection.editabilityWarnings?.[0] ||
                        'This PDF does not contain native editable AcroForm fields.'}
                    </p>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 pt-2 border-t border-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowOverlayMode}
                    onChange={(e) => setAllowOverlayMode(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400 text-brand-600 focus:ring-brand-500"
                  />
                  <span className="text-xs font-medium text-amber-950">
                    Enable Overlay Annotation Mode (enabled by default for flat/scanned PDFs so
                    staff can place text, date, checkbox, and signature overlays).
                  </span>
                </label>
              </div>
            ) : null}

            {/* Default auto-assign option */}
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAssign}
                  onChange={(e) => setAutoAssign(e.target.checked)}
                  className="mt-0.5 rounded border-blue-400 text-brand-600 focus:ring-brand-500"
                />
                <div className="text-xs text-slate-800">
                  <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-brand-600" />
                    Automatically assign to every active staff member
                    {activeStaffCount !== null ? ` (${activeStaffCount} active)` : ''}
                  </span>
                  <p className="text-slate-600 mt-0.5">
                    Each active staff member automatically receives an independent working copy upon
                    upload.
                  </p>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Document Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Employee Compliance Agreement 2026"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  disabled={!autoAssign}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of this document"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Default Staff Instructions
              </label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Instructions displayed to staff inside the PDF editor..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
