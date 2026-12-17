import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  Download,
  Eye,
  FileCheck2,
  GitCompare,
  History,
  ListChecks,
  MoreHorizontal,
  RotateCcw,
  Trash2,
  UserPlus,
} from 'lucide-react';

export default function DocumentActionMenu({
  doc,
  onInspect,
  onPreviewOriginal,
  onPreviewCompleted,
  onDownloadOriginal,
  onDownloadCompleted,
  onAssign,
  onRequiredFields,
  onCompare,
  onActivity,
  onReopen,
  onDelete,
}) {
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, ready: false });

  const completedAssignment =
    doc.assignments?.find((a) => ['submitted', 'locked'].includes(a.status)) || null;
  const lockedAssignments = (doc.assignments || []).filter(
    (a) => a.isLocked || ['submitted', 'locked'].includes(a.status)
  );

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const menuWidth = 236;
      const estimatedHeight = menuRef.current?.offsetHeight || 310;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < estimatedHeight + 12 && rect.top > estimatedHeight + 12;

      const left = Math.max(
        8,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)
      );
      const top = openUpward
        ? Math.max(8, rect.top - estimatedHeight - 6)
        : Math.min(window.innerHeight - estimatedHeight - 8, rect.bottom + 6);

      setCoords({ top, left, ready: true });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (e) => {
      if (
        menuRef.current?.contains(e.target) ||
        triggerRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScroll = (e) => {
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  const runAction = (fn) => {
    setOpen(false);
    fn?.();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${doc.title}`}
        title="More actions"
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
          open
            ? 'border-brand-300 bg-brand-50 text-brand-700'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={`Actions for ${doc.title}`}
              style={{
                position: 'fixed',
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: '236px',
                opacity: coords.ready ? 1 : 0,
              }}
              className="z-[70] bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 text-xs text-slate-700"
            >
              <div className="px-3 py-1.5 border-b border-slate-100">
                <p className="font-semibold text-slate-900 truncate">{doc.title}</p>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(() => onInspect(doc))}
                  className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-slate-50 text-slate-800 font-medium"
                >
                  <span className="inline-flex items-center gap-2">
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
                    Inspect &amp; Submissions
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(() => onCompare(doc))}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
                >
                  <GitCompare className="w-3.5 h-3.5 text-slate-500" />
                  Compare Original vs Completed
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(() => onActivity(doc))}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
                >
                  <History className="w-3.5 h-3.5 text-slate-500" />
                  Activity &amp; Field History
                </button>
              </div>

              <div className="border-t border-slate-100 py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(() => onPreviewOriginal(doc))}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
                >
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                  Preview Original PDF
                </button>

                {completedAssignment ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(() => onPreviewCompleted(doc, completedAssignment))}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-emerald-50 text-emerald-700 font-medium"
                  >
                    <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                    Preview Completed PDF
                  </button>
                ) : null}

                {completedAssignment ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(() => onDownloadCompleted(doc, completedAssignment))}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    Download Completed PDF
                  </button>
                ) : null}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(() => onDownloadOriginal(doc))}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  Download Original PDF
                </button>
              </div>

              <div className="border-t border-slate-100 py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(() => onAssign(doc))}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-brand-50 text-brand-700 font-medium"
                >
                  <UserPlus className="w-3.5 h-3.5 text-brand-600" />
                  Assign to Staff
                </button>

                {doc.detectedFieldCount > 0 ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(() => onRequiredFields(doc))}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-amber-50 text-amber-800 font-medium"
                  >
                    <span className="inline-flex items-center gap-2">
                      <ListChecks className="w-3.5 h-3.5 text-amber-600" />
                      Required Fields
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-[10px] font-semibold tabular-nums">
                      {doc.requiredFieldsCount || 0}
                    </span>
                  </button>
                ) : null}

                {lockedAssignments.length > 0 ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(() => onReopen(doc, lockedAssignments))}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-violet-50 text-violet-700 font-medium"
                  >
                    <span className="inline-flex items-center gap-2">
                      <RotateCcw className="w-3.5 h-3.5 text-violet-600" />
                      {lockedAssignments.length === 1
                        ? 'Reopen Submission'
                        : 'Reopen Submissions'}
                    </span>
                    {lockedAssignments.length > 1 ? (
                      <span className="px-1.5 py-0.5 rounded bg-violet-100 text-[10px] font-semibold tabular-nums">
                        {lockedAssignments.length}
                      </span>
                    ) : null}
                  </button>
                ) : null}
              </div>

              {onDelete ? (
                <div className="border-t border-slate-100 py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(() => onDelete(doc))}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-red-50 text-red-700 font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    Delete PDF
                  </button>
                </div>
              ) : null}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
