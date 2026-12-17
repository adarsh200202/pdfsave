import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  ListChecks,
  Lock,
} from 'lucide-react';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import RequiredFieldsPicker from '../../components/RequiredFieldsPicker';
import StatusBadge from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage, staffApi } from '../../services/api';

function isValueFilledClient(val, fieldType) {
  if (val === undefined || val === null) return false;
  if (fieldType === 'checkbox') {
    return val === true || val === 'true' || val === 'Yes' || val === 'On' || val === '1';
  }
  if (Array.isArray(val)) return val.length > 0;
  return String(val).trim().length > 0;
}

export default function StaffRequiredFieldsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const queryAssignId = searchParams.get('assignmentId') || '';

  const [listLoading, setListLoading] = useState(true);
  const [assignments, setAssignments] = useState([]);
  const [selectedId, setSelectedId] = useState(queryAssignId);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailAssignment, setDetailAssignment] = useState(null);
  const [masterFields, setMasterFields] = useState([]);

  const loadAssignments = useCallback(async () => {
    setListLoading(true);
    try {
      const res = await staffApi.listDocuments({ limit: 50 });
      const items = res.items || [];
      setAssignments(items);
      setSelectedId((prev) => {
        if (queryAssignId && items.some((a) => a._id === queryAssignId)) return queryAssignId;
        if (prev && items.some((a) => a._id === prev)) return prev;
        const firstWithReq = items.find((a) => a.requiredFieldsCount > 0);
        return (firstWithReq || items[0])?._id || '';
      });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load assigned PDFs.'));
    } finally {
      setListLoading(false);
    }
  }, [queryAssignId, toast]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  useEffect(() => {
    if (!selectedId) {
      setDetailAssignment(null);
      setMasterFields([]);
      return undefined;
    }

    let active = true;
    setDetailLoading(true);
    staffApi
      .getFields(selectedId)
      .then((res) => {
        if (!active) return;
        setDetailAssignment(res.assignment || null);
        setMasterFields(res.masterFields || []);
      })
      .catch((err) => {
        if (active) {
          toast.error(getErrorMessage(err, 'Failed to load PDF required fields.'));
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedId, toast]);

  const requiredSet = useMemo(
    () => new Set(masterFields.filter((f) => f.isRequired).map((f) => f.fieldName)),
    [masterFields]
  );

  const filledFieldNames = useMemo(() => {
    const values = detailAssignment?.draftValues || {};
    const set = new Set();
    for (const f of masterFields) {
      if (isValueFilledClient(values[f.fieldName], f.fieldType)) {
        set.add(f.fieldName);
      }
    }
    return set;
  }, [masterFields, detailAssignment]);

  const requiredCount = requiredSet.size;
  const requiredFilledCount = useMemo(
    () => [...requiredSet].filter((name) => filledFieldNames.has(name)).length,
    [requiredSet, filledFieldNames]
  );

  const isLocked = Boolean(
    detailAssignment?.isLocked || ['submitted', 'locked'].includes(detailAssignment?.status)
  );
  const pdfVer = isLocked && detailAssignment?.hasSubmittedFile ? 'submitted' : 'working';

  if (listLoading) {
    return <LoadingSpinner label="Loading your required PDF fields..." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Required Fields</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            See every mandatory field highlighted directly on your assigned PDFs before opening the
            editor to fill or update them.
          </p>
        </div>
        <Link
          to="/staff/dashboard"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
        >
          <FileText className="w-4 h-4" />
          Back to Assigned PDFs
        </Link>
      </div>

      {assignments.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No assigned PDFs yet"
          description="You do not have any PDF documents assigned by Super Admin yet."
        />
      ) : (
        <div className="space-y-4">
          {/* Full-Width Compact Assigned Document Switcher Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              <div className="min-w-[240px] flex-1 max-w-md">
                <label
                  htmlFor="staff-req-doc-select"
                  className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1"
                >
                  Select Assigned PDF ({assignments.length})
                </label>
                <select
                  id="staff-req-doc-select"
                  value={selectedId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedId(nextId);
                    setSearchParams({ assignmentId: nextId }, { replace: true });
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {assignments.map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.document?.title} ({item.requiredFilledCount || 0}/
                      {item.requiredFieldsCount || 0} req • {item.status})
                    </option>
                  ))}
                </select>
              </div>

              {detailAssignment ? (
                <div className="flex flex-wrap items-center gap-2 pt-4 sm:pt-3">
                  <StatusBadge status={detailAssignment.status} showLockIcon={isLocked} />
                  {requiredCount > 0 ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                        requiredFilledCount >= requiredCount
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {requiredFilledCount >= requiredCount ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : null}
                      {requiredFilledCount} / {requiredCount} Required Filled
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                      No fields marked required
                    </span>
                  )}
                  {isLocked ? (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Lock className="w-3.5 h-3.5" />
                      Submitted &amp; locked
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            {detailAssignment ? (
              <button
                type="button"
                onClick={() => navigate(`/staff/editor/${detailAssignment._id}`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-xs font-semibold text-white hover:bg-brand-700 shadow-sm shrink-0"
              >
                {isLocked ? (
                  <>
                    <Eye className="w-4 h-4" />
                    View Submitted PDF
                  </>
                ) : (
                  <>
                    <Edit3 className="w-4 h-4" />
                    Edit Fields in PDF Editor
                  </>
                )}
              </button>
            ) : null}
          </div>

          {detailLoading ? (
            <LoadingSpinner label="Loading PDF required fields..." />
          ) : (
            <RequiredFieldsPicker
              masterFields={masterFields}
              requiredSet={requiredSet}
              readOnly
              filledFieldNames={filledFieldNames}
              fieldValuesMap={detailAssignment?.draftValues || {}}
              pdfApiPath={
                detailAssignment?._id
                  ? `/documents/${detailAssignment._id}/pdf?version=${pdfVer}`
                  : ''
              }
              containerHeight="h-[calc(100vh-14.5rem)] min-h-[520px]"
              initialScale={0.95}
              defaultStatusFilter={requiredCount > 0 ? 'required' : 'all'}
              allowExpandFullscreen
              fullscreenHeader={
                <>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h2 className="text-sm font-bold text-slate-900 truncate">
                      {detailAssignment?.document?.title}
                    </h2>
                    <StatusBadge status={detailAssignment?.status} showLockIcon={isLocked} />
                    {requiredCount > 0 ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${
                          requiredFilledCount >= requiredCount
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                      >
                        {requiredFilledCount} / {requiredCount} Required Filled
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/staff/editor/${detailAssignment?._id}`)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-brand-600 text-xs font-semibold text-white hover:bg-brand-700 shadow-sm shrink-0"
                  >
                    {isLocked ? (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        View Submitted PDF
                      </>
                    ) : (
                      <>
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Fields in PDF Editor
                      </>
                    )}
                  </button>
                </>
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
