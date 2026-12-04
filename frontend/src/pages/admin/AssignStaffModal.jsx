import { useEffect, useState } from 'react';
import { Check, Search, Users } from 'lucide-react';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { adminDocumentsApi, adminStaffApi, getErrorMessage } from '../../services/api';

export default function AssignStaffModal({ isOpen, onClose, documentItem, onAssigned }) {
  const toast = useToast();
  const [staffList, setStaffList] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [dueDate, setDueDate] = useState('');
  const [instructions, setInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const alreadyAssignedIds = new Set(
    (documentItem?.assignments || []).map((a) => a.staff?._id || a.staffId?._id || a.staffId)
  );

  useEffect(() => {
    if (!isOpen || !documentItem) return;
    setSelectedIds([]);
    setDueDate('');
    setInstructions(documentItem.instructions || '');
    setSearch('');

    let active = true;
    setLoadingStaff(true);
    adminStaffApi
      .list({ status: 'active', limit: 100 })
      .then((res) => {
        if (active) setStaffList(res.items || []);
      })
      .catch((err) => toast.error(getErrorMessage(err, 'Failed to load staff list.')))
      .finally(() => {
        if (active) setLoadingStaff(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, documentItem, toast]);

  const toggleStaff = (id) => {
    if (alreadyAssignedIds.has(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredStaff = staffList.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.department || '').toLowerCase().includes(q)
    );
  });

  const handleAssign = async (e) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      toast.warning('Select at least one active staff member.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await adminDocumentsApi.assign(documentItem._id, {
        staffIds: selectedIds,
        dueDate: dueDate || null,
        instructions,
      });
      toast.success(
        `Assigned PDF to ${res.newlyAssignedCount} staff member${
          res.newlyAssignedCount === 1 ? '' : 's'
        } (independent working copies created).`
      );
      onAssigned?.();
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to assign document.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={submitting ? undefined : onClose}
      title="Assign PDF to Staff"
      subtitle={
        documentItem
          ? `Each selected staff member receives an independent copy of "${documentItem.title}".`
          : ''
      }
      maxWidth="max-w-xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="assign-staff-form"
            disabled={submitting || selectedIds.length === 0}
            className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
          >
            {submitting
              ? 'Assigning...'
              : `Assign (${selectedIds.length} selected)`}
          </button>
        </>
      }
    >
      <form id="assign-staff-form" onSubmit={handleAssign} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Select Active Staff Members
          </label>
          <div className="relative mb-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff by name, email, or department..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 doc-scroll">
            {loadingStaff ? (
              <p className="p-4 text-sm text-slate-500 text-center">Loading active staff...</p>
            ) : filteredStaff.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                <Users className="w-6 h-6 text-slate-300 mx-auto mb-1" />
                No active staff found.
              </div>
            ) : (
              filteredStaff.map((staff) => {
                const isAlready = alreadyAssignedIds.has(staff._id);
                const isChecked = isAlready || selectedIds.includes(staff._id);
                return (
                  <label
                    key={staff._id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${
                      isAlready
                        ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                        : 'hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        disabled={isAlready}
                        checked={isChecked}
                        onChange={() => toggleStaff(staff._id)}
                        className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{staff.name}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {staff.email}
                          {staff.department ? ` • ${staff.department}` : ''}
                        </p>
                      </div>
                    </div>
                    {isAlready ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        <Check className="w-3 h-3" /> Assigned
                      </span>
                    ) : null}
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Due Date (optional)
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Assignment Instructions
          </label>
          <textarea
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Specific notes or completion instructions for assigned staff..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
      </form>
    </Modal>
  );
}
