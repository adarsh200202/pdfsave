import { useEffect, useMemo, useState } from 'react';
import { ListChecks } from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import RequiredFieldsPicker from '../../components/RequiredFieldsPicker';
import { useToast } from '../../context/ToastContext';
import { adminDocumentsApi, getErrorMessage } from '../../services/api';

export default function RequiredFieldsModal({ isOpen, onClose, documentItem, onSaved }) {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [masterFields, setMasterFields] = useState([]);
  const [requiredSet, setRequiredSet] = useState(() => new Set());
  const [initialRequiredSet, setInitialRequiredSet] = useState(() => new Set());

  useEffect(() => {
    if (!isOpen || !documentItem?._id) return undefined;

    let active = true;
    setLoading(true);
    setMasterFields([]);
    setRequiredSet(new Set());
    setInitialRequiredSet(new Set());

    adminDocumentsApi
      .getById(documentItem._id)
      .then((res) => {
        if (!active) return;
        const fields = res.masterFields || [];
        setMasterFields(fields);
        const initialReq = new Set(
          fields.filter((f) => f.isRequired && !f.isReadOnly).map((f) => f.fieldName)
        );
        setRequiredSet(new Set(initialReq));
        setInitialRequiredSet(new Set(initialReq));
      })
      .catch((err) => {
        if (active) {
          toast.error(getErrorMessage(err, 'Failed to load PDF form fields.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, documentItem?._id, toast]);

  const toggleField = (fieldName) => {
    const fieldMeta = masterFields.find((f) => f.fieldName === fieldName);
    if (!fieldMeta || fieldMeta.isReadOnly) return;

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
    for (const key of requiredSet) {
      if (!initialRequiredSet.has(key)) return true;
    }
    return false;
  }, [requiredSet, initialRequiredSet]);

  const handleSave = async () => {
    if (!documentItem?._id) return;
    setSaving(true);
    try {
      const res = await adminDocumentsApi.updateRequiredFields(
        documentItem._id,
        Array.from(requiredSet)
      );
      toast.success(
        `Updated "${documentItem.title}": ${res.requiredCount} required field${
          res.requiredCount === 1 ? '' : 's'
        } saved for all assigned staff.`
      );
      onSaved?.(res);
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to save required fields.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : onClose}
      title={`Required Fields: ${documentItem?.title || ''}`}
      subtitle="Click boxes directly on the PDF or use the field checklist on the left to choose which fields all assigned staff members must complete."
      fullScreen
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-3">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{requiredSet.size}</span> of{' '}
            <span className="font-semibold text-slate-900">{masterFields.length}</span> fields
            marked required
            {hasUnsavedChanges ? (
              <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                Unsaved changes
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading || saving || masterFields.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
            >
              <ListChecks className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Required Fields'}
            </button>
          </div>
        </div>
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading PDF form fields..." />
      ) : (
        <RequiredFieldsPicker
          masterFields={masterFields}
          requiredSet={requiredSet}
          onToggleField={toggleField}
          onSetManyRequired={setManyRequired}
          pdfApiPath={documentItem?._id ? `/documents/${documentItem._id}/pdf?version=original` : ''}
          containerHeight="flex-1 min-h-0"
          initialScale={0.95}
        />
      )}
    </Modal>
  );
}
