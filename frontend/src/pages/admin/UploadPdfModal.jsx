import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, FileUp, Loader2, Users } from 'lucide-react';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { adminDocumentsApi, adminStaffApi, getErrorMessage } from '../../services/api';
import { formatFileSize } from '../../utils/formatters';

export default function UploadPdfModal({ isOpen, onClose, onUploaded }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState(null);
  const [inspectError, setInspectError] = useState('');
  const [allowOverlayMode, setAllowOverlayMode] = useState(false);
  const [autoAssign, setAutoAssign] = useState(true);
  const [activeStaffCount, setActiveStaffCount] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFile(null);
    setTitle('');
    setDescription('');
    setInstructions('');
    setDueDate('');
    setInspection(null);
    setInspectError('');
    setAllowOverlayMode(false);
    setAutoAssign(true);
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
    setInspection(null);
    setInspectError('');
    setAllowOverlayMode(false);

    if (!title.trim()) {
      setTitle(selectedFile.name.replace(/\.pdf$/i, ''));
    }

    setInspecting(true);
    try {
      const res = await adminDocumentsApi.inspect(selectedFile);
      setInspection(res.inspection);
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={uploading ? undefined : onClose}
      title="Upload PDF Document"
      subtitle="Upload any PDF (native AcroForm or flat/scanned). By default, uploaded PDFs are assigned to every active staff member."
      maxWidth="max-w-2xl"
      footer={
        <>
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
            className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Upload PDF'}
          </button>
        </>
      }
    >
      <form id="upload-pdf-form" onSubmit={handleSubmit} className="space-y-4">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-xl p-6 cursor-pointer bg-slate-50 transition-colors">
          <FileUp className="w-8 h-8 text-brand-600 mb-2" />
          {file ? (
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-900">{file.name}</p>
              <p className="text-xs text-slate-500 mt-0.5">{formatFileSize(file.size)} • Click to replace</p>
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

        {inspection ? (
          inspection.isEditableAcroForm ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-emerald-900">
                    Valid Editable AcroForm PDF Detected ({inspection.detectedFieldCount} fields across{' '}
                    {inspection.pageCount} page{inspection.pageCount === 1 ? '' : 's'})
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Text: {inspection.fieldTypeCounts.text} • Date: {inspection.fieldTypeCounts.date} •
                    Checkbox: {inspection.fieldTypeCounts.checkbox} • Radio:{' '}
                    {inspection.fieldTypeCounts.radio} • Dropdown: {inspection.fieldTypeCounts.dropdown} •
                    Signature: {inspection.fieldTypeCounts.signature}
                  </p>
                </div>
              </div>

              <div className="max-h-36 overflow-y-auto bg-white rounded-lg border border-emerald-200/80 p-2.5 doc-scroll">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                  Detected PDF Field Names
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {inspection.fields.map((f) => (
                    <span
                      key={f.fieldName}
                      className="inline-flex items-center gap-1 rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-mono text-slate-700"
                    >
                      <FileText className="w-3 h-3 text-slate-400" />
                      {f.fieldName}
                      <span className="text-[10px] text-slate-500 font-sans">({f.fieldType})</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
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
                  Enable Overlay Annotation Mode (enabled by default for flat/scanned PDFs so staff
                  can place text, date, checkbox, and signature overlays).
                </span>
              </label>
            </div>
          )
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
      </form>
    </Modal>
  );
}
