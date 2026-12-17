import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Search,
  Users,
  X,
} from 'lucide-react';

export default function DocumentSwitcher({
  documents = [],
  selectedDocId = '',
  selectedDoc = null,
  requiredCount,
  totalFieldsCount,
  onSelectDocument,
}) {
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState('all');

  useEffect(() => {
    if (!open) return undefined;
    searchInputRef.current?.focus();

    const handlePointerDown = (e) => {
      if (!containerRef.current?.contains(e.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const currentIndex = useMemo(
    () => documents.findIndex((d) => d._id === selectedDocId),
    [documents, selectedDocId]
  );

  const activeSummary = useMemo(
    () => documents.find((d) => d._id === selectedDocId) || selectedDoc || null,
    [documents, selectedDocId, selectedDoc]
  );

  const acroCount = useMemo(
    () => documents.filter((d) => d.isEditableAcroForm).length,
    [documents]
  );

  const needsSetupCount = useMemo(
    () =>
      documents.filter((d) => d.isEditableAcroForm && (d.requiredFieldsCount || 0) === 0).length,
    [documents]
  );

  const filteredDocuments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (filterTab === 'acroform' && !doc.isEditableAcroForm) return false;
      if (
        filterTab === 'needs_setup' &&
        (!doc.isEditableAcroForm || (doc.requiredFieldsCount || 0) > 0)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        doc.title?.toLowerCase().includes(q) ||
        doc.originalFileName?.toLowerCase().includes(q)
      );
    });
  }, [documents, query, filterTab]);

  const handleStep = (delta) => {
    if (documents.length <= 1 || currentIndex < 0) return;
    const nextIdx = (currentIndex + delta + documents.length) % documents.length;
    onSelectDocument(documents[nextIdx]);
  };

  const displayReqCount =
    requiredCount !== undefined ? requiredCount : activeSummary?.requiredFieldsCount || 0;
  const displayTotalCount =
    totalFieldsCount !== undefined ? totalFieldsCount : activeSummary?.detectedFieldCount || 0;

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-2 min-w-0 flex-1">
      {/* Main Switcher Trigger */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`group flex items-center justify-between gap-3 min-w-0 w-full sm:w-auto sm:min-w-[300px] sm:max-w-[440px] px-3 py-2 rounded-xl border text-left transition-all ${
          open
            ? 'border-brand-500 ring-2 ring-brand-500/20 bg-white'
            : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/50'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
              activeSummary?.isEditableAcroForm
                ? 'bg-brand-50 border-brand-200 text-brand-600'
                : 'bg-amber-50 border-amber-200 text-amber-600'
            }`}
          >
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {activeSummary?.title || 'Select a PDF document'}
            </p>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="font-mono truncate max-w-[160px]">
                {activeSummary?.originalFileName}
              </span>
              {activeSummary?.isEditableAcroForm ? (
                <span
                  className={`font-semibold tabular-nums shrink-0 ${
                    displayReqCount > 0 ? 'text-rose-700' : 'text-slate-600'
                  }`}
                >
                  • {displayReqCount}/{displayTotalCount} req
                </span>
              ) : activeSummary ? (
                <span className="text-amber-700 font-medium shrink-0">• Overlay PDF</span>
              ) : null}
            </div>
          </div>
        </div>

        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180 text-brand-600' : ''
          }`}
        />
      </button>

      {/* Prev / Next Stepper */}
      {documents.length > 1 ? (
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 h-9 shrink-0">
          <button
            type="button"
            onClick={() => handleStep(-1)}
            title="Previous PDF"
            aria-label="Previous PDF"
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-sm transition-all"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 text-xs font-medium text-slate-600 tabular-nums select-none">
            {currentIndex >= 0 ? `${currentIndex + 1} / ${documents.length}` : documents.length}
          </span>
          <button
            type="button"
            onClick={() => handleStep(1)}
            title="Next PDF"
            aria-label="Next PDF"
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-sm transition-all"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* Rich Searchable Switcher Popover */}
      {open ? (
        <div
          role="listbox"
          aria-label="Select uploaded PDF document"
          className="absolute left-0 top-full mt-2 z-40 w-full sm:w-[440px] bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
        >
          <div className="p-3 border-b border-slate-200 bg-slate-50 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search uploaded PDFs by title or filename..."
                className="w-full h-8 rounded-lg border border-slate-300 bg-white pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear PDF filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-0.5">
              {[
                { id: 'all', label: `All (${documents.length})` },
                { id: 'acroform', label: `AcroForm (${acroCount})` },
                { id: 'needs_setup', label: `0 Req (${needsSetupCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-all ${
                    filterTab === tab.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 doc-scroll">
            {filteredDocuments.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No PDFs match your filter.
              </div>
            ) : (
              filteredDocuments.map((doc) => {
                const isSelected = doc._id === selectedDocId;
                const reqCnt = doc.requiredFieldsCount || 0;
                return (
                  <button
                    key={doc._id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setOpen(false);
                      onSelectDocument(doc);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-brand-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p
                          className={`text-xs font-semibold truncate ${
                            isSelected ? 'text-brand-800' : 'text-slate-900'
                          }`}
                        >
                          {doc.title}
                        </p>
                      </div>
                      <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                        {doc.originalFileName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px]">
                        {doc.isEditableAcroForm ? (
                          <span
                            className={`px-1.5 py-0.5 rounded font-semibold tabular-nums ${
                              reqCnt > 0
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {reqCnt} / {doc.detectedFieldCount} required
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-medium">
                            Overlay PDF
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5 text-slate-500">
                          <Users className="w-3 h-3" />
                          {doc.totalAssigned || 0} staff
                        </span>
                      </div>
                    </div>

                    {isSelected ? (
                      <span className="w-6 h-6 rounded-full bg-brand-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
