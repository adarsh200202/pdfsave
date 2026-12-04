import { useCallback, useEffect, useState } from 'react';
import { Edit2, Eye, Plus, Power, Search, Trash2, UserCheck, Users } from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { adminStaffApi, getErrorMessage } from '../../services/api';
import { formatDateTime } from '../../utils/formatters';
import StaffPdfViewModal from './StaffPdfViewModal';

export default function AdminStaffPage() {
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebounce(search, 300);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [formState, setFormState] = useState({
    name: '',
    email: '',
    password: '',
    department: '',
    jobTitle: '',
    status: 'active',
  });
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [staffDetail, setStaffDetail] = useState(null);

  const openStaffDetail = async (staff) => {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setStaffDetail(null);
    try {
      const res = await adminStaffApi.getById(staff._id);
      setStaffDetail(res);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load staff profile.'));
      setDetailModalOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminStaffApi.list({
        q: debouncedSearch,
        status: statusFilter,
        page,
        limit: 10,
      });
      setItems(res.items || []);
      setPagination(res.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load staff list.'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page, toast]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter]);

  const openCreateModal = () => {
    setEditingStaff(null);
    setFormState({
      name: '',
      email: '',
      password: '',
      department: '',
      jobTitle: '',
      status: 'active',
    });
    setFormModalOpen(true);
  };

  const openEditModal = (staff) => {
    setEditingStaff(staff);
    setFormState({
      name: staff.name || '',
      email: staff.email || '',
      password: '',
      department: staff.department || '',
      jobTitle: staff.jobTitle || '',
      status: staff.status || 'active',
    });
    setFormModalOpen(true);
  };

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingStaff) {
        const payload = {
          name: formState.name,
          email: formState.email,
          department: formState.department,
          jobTitle: formState.jobTitle,
          status: formState.status,
        };
        if (formState.password.trim()) {
          payload.password = formState.password;
        }
        await adminStaffApi.update(editingStaff._id, payload);
        toast.success(`Updated staff account for ${formState.name}.`);
      } else {
        await adminStaffApi.create(formState);
        toast.success(`Created staff account for ${formState.name}.`);
      }
      setFormModalOpen(false);
      loadStaff();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to save staff account.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (staff) => {
    const nextStatus = staff.status === 'active' ? 'inactive' : 'active';
    try {
      await adminStaffApi.update(staff._id, { status: nextStatus });
      toast.success(
        `${staff.name}'s account is now ${nextStatus === 'active' ? 'Active' : 'Inactive'}.`
      );
      loadStaff();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update staff status.'));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await adminStaffApi.remove(deleteTarget._id);
      toast.success(`Deleted staff account ${deleteTarget.name}.`);
      setDeleteTarget(null);
      loadStaff();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete staff account.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Create, edit, activate, deactivate, or delete staff member credentials and track their
            assigned workload.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Staff Member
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
            placeholder="Search by staff name, email, or department..."
            className="w-full rounded-lg border border-slate-300 pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
          aria-label="Filter staff by account status"
        >
          <option value="all">All Accounts</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <LoadingSpinner label="Loading staff directory..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No staff members found"
          description={
            search || statusFilter !== 'all'
              ? 'Try clearing your search or status filter.'
              : 'Create your first staff account so they can receive and complete assigned PDFs.'
          }
          action={
            !search && statusFilter === 'all' ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
              >
                <Plus className="w-4 h-4" />
                Add Staff Member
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
                  <th className="py-3 px-3">Staff Name</th>
                  <th className="py-3 px-3">Email</th>
                  <th className="py-3 px-2.5 text-center">Assigned</th>
                  <th className="py-3 px-2.5 text-center">Completed</th>
                  <th className="py-3 px-2.5 text-center">Pending</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((staff) => (
                  <tr key={staff._id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => openStaffDetail(staff)}
                        className="font-semibold text-slate-900 hover:text-brand-600 text-left"
                        title="View staff PDFs and changes"
                      >
                        {staff.name}
                      </button>
                      {staff.department || staff.jobTitle ? (
                        <p className="text-xs text-slate-500">
                          {[staff.jobTitle, staff.department].filter(Boolean).join(' • ')}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-700">
                      <div>{staff.email}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Last login: {formatDateTime(staff.lastLoginAt, 'Never')}
                      </div>
                    </td>
                    <td className="py-3.5 px-2.5 text-center font-medium text-slate-800 tabular-nums">
                      {staff.assignedCount}
                    </td>
                    <td className="py-3.5 px-2.5 text-center font-medium text-emerald-700 tabular-nums">
                      {staff.completedCount}
                    </td>
                    <td className="py-3.5 px-2.5 text-center font-medium text-amber-700 tabular-nums">
                      {staff.pendingCount}
                    </td>
                    <td className="py-3.5 px-3">
                      <StatusBadge status={staff.status} />
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openStaffDetail(staff)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-xs font-medium text-brand-700 hover:bg-brand-100"
                          title="View actual PDFs and changes for this staff member"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(staff)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(staff)}
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-medium ${
                            staff.status === 'active'
                              ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          {staff.status === 'active' ? (
                            <>
                              <Power className="w-3.5 h-3.5" />
                              Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              Activate
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(staff)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700 hover:bg-red-100"
                          title="Delete staff account"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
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

      {/* Create / Edit Staff Modal */}
      <Modal
        isOpen={formModalOpen}
        onClose={saving ? undefined : () => setFormModalOpen(false)}
        title={editingStaff ? `Edit Staff: ${editingStaff.name}` : 'Create Staff Account'}
        subtitle={
          editingStaff
            ? 'Update staff details or leave password blank to keep existing password.'
            : 'Provide credentials for the staff member to access their assigned PDFs.'
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="staff-form"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingStaff ? 'Save Changes' : 'Create Staff'}
            </button>
          </>
        }
      >
        <form id="staff-form" onSubmit={handleSaveStaff} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formState.name}
              onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
              placeholder="e.g., Priya Sharma"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email Address <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              required
              value={formState.email}
              onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
              placeholder="staff@company.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {editingStaff ? 'Reset Password (optional)' : 'Initial Password'}{' '}
              {!editingStaff ? <span className="text-red-500">*</span> : null}
            </label>
            <input
              type="password"
              required={!editingStaff}
              minLength={6}
              value={formState.password}
              onChange={(e) => setFormState((s) => ({ ...s, password: e.target.value }))}
              placeholder={editingStaff ? 'Leave blank to keep current' : 'Minimum 6 characters'}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <input
                type="text"
                value={formState.department}
                onChange={(e) => setFormState((s) => ({ ...s, department: e.target.value }))}
                placeholder="e.g., Operations"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
              <input
                type="text"
                value={formState.jobTitle}
                onChange={(e) => setFormState((s) => ({ ...s, jobTitle: e.target.value }))}
                placeholder="e.g., Compliance Officer"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Status</label>
            <select
              value={formState.status}
              onChange={(e) => setFormState((s) => ({ ...s, status: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="active">Active (can log in and submit PDFs)</option>
              <option value="inactive">Inactive (login disabled)</option>
            </select>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Staff Account"
        variant="danger"
        confirmLabel="Delete Account"
        loading={deleting}
        message={
          deleteTarget
            ? `Permanently delete ${deleteTarget.name} (${deleteTarget.email}) and their ${deleteTarget.assignedCount} assigned PDF copies? Historical audit logs will remain preserved.`
            : ''
        }
      />

      <StaffPdfViewModal
        isOpen={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        loading={detailLoading}
        staffDetail={staffDetail}
      />
    </div>
  );
}
