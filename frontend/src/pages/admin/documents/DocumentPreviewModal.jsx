import { useEffect, useMemo, useState } from 'react';
import { Download, FileCheck2, FileText } from 'lucide-react';
import Modal from '../../../components/Modal';
import PdfCanvasViewer from '../../../components/PdfCanvasViewer';
import { downloadProtectedFile, getErrorMessage } from '../../../services/api';
import { useToast } from '../../../context/ToastContext';

export default function DocumentPreviewModal({ previewState, onClose }) {
  const toast = useToast();
  const doc = previewState?.doc || null;
  const [selectedAssignmentId, setSelectedAssignmentId] = useState(null);

  const submittedAssignments = useMemo(
    () => (doc?.assignments || []).filter((a) => ['submitted', 'locked'].includes(a.status)),
    [doc]
  );

  useEffect(() => {
    if (!previewState) {
      setSelectedAssignmentId(null);
      return;
    }
    if (previewState.mode === 'submitted') {
      const targetId = previewState.assignmentId || submittedAssignments[0]?._id || null;
      setSelectedAssignmentId(targetId);
    } else {
      setSelectedAssignmentId(null);
    }
  }, [previewState, submittedAssignments]);

  const activeAssignment = useMemo(
    () => submittedAssignments.find((a) => a._id === selectedAssignmentId) || null,
    [submittedAssignments, selectedAssignmentId]
  );

  if (!doc) return null;

  const isCompletedView = Boolean(activeAssignment);
  const title = isCompletedView
    ? `Completed PDF: ${doc.title}`
    : `Original PDF: ${doc.title}`;
  const subtitle = isCompletedView
    ? `Submitted by ${activeAssignment.staff?.name || 'Staff'}`
    : doc.originalFileName;
  const apiPath = isCompletedView
    ? `/documents/${doc._id}/pdf?assignmentId=${activeAssignment._id}&version=submitted&track=1`
    : `/documents/${doc._id}/pdf?version=original&track=1`;
  const downloadPath = isCompletedView
    ? `/documents/${doc._id}/pdf?assignmentId=${activeAssignment._id}&version=submitted&download=1`
    : `/documents/${doc._id}/pdf?version=original&download=1`;
  const downloadName = isCompletedView
    ? `${doc.originalFileName.replace(/\.pdf$/i, '')}_${
        activeAssignment.staff?.name || 'staff'
      }_submitted.pdf`
    : doc.originalFileName;

  const handleDownload = async () => {
    try {
      await downloadProtectedFile(downloadPath, downloadName);
      toast.success('PDF downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Download failed.'));
    }
  };

  return (
    <Modal
      isOpen={Boolean(previewState)}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidth="max-w-5xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700"
          >
            <Download className="w-4 h-4" />
            Download {isCompletedView ? 'Completed' : 'Original'} PDF
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {submittedAssignments.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg bg-slate-100 border border-slate-200/80">
            <button
              type="button"
              onClick={() => setSelectedAssignmentId(null)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                !isCompletedView
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-brand-600" />
              Original Master
            </button>

            {submittedAssignments.map((a) => {
              const active = a._id === selectedAssignmentId;
              return (
                <button
                  key={a._id}
                  type="button"
                  onClick={() => setSelectedAssignmentId(a._id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-emerald-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                  {a.staff?.name || 'Staff'}
                </button>
              );
            })}
          </div>
        ) : null}

        <PdfCanvasViewer
          apiPath={apiPath}
          title={title}
          containerHeight="h-[64vh]"
        />
      </div>
    </Modal>
  );
}
