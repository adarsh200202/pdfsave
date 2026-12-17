import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Asterisk,
  Check,
  CheckSquare,
  Crosshair,
  Lock,
  Maximize2,
  Minimize2,
  Scan,
  Search,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import LoadingSpinner from './LoadingSpinner';
import { fetchPdfArrayBuffer, getErrorMessage } from '../services/api';
import { pdfjsLib } from '../utils/pdfWorker';

const FIELD_TYPE_BADGE = {
  text: 'bg-slate-100 text-slate-700 border-slate-200/80',
  date: 'bg-sky-50 text-sky-700 border-sky-200/80',
  checkbox: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
  radio: 'bg-violet-50 text-violet-700 border-violet-200/80',
  dropdown: 'bg-cyan-50 text-cyan-800 border-cyan-200/80',
  signature: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
};

const FIELD_TYPE_LABELS = {
  text: 'Text',
  date: 'Date',
  checkbox: 'Checkbox',
  radio: 'Radio',
  dropdown: 'Dropdown',
  signature: 'Signature',
};

function InteractivePickerPage({
  pdfDoc,
  pageNumber,
  scale,
  pageFields,
  requiredSet,
  filledFieldNames,
  focusedField,
  hoveredField,
  readOnly,
  onSelectWidget,
  onHoverWidget,
  widgetRefCallback,
  pageRefCallback,
}) {
  const canvasRef = useRef(null);
  const [viewport, setViewport] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function drawPage() {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const vp = page.getViewport({ scale });
      setViewport(vp);

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = `${vp.width}px`;
      canvas.style.height = `${vp.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      renderTask = page.render({ canvasContext: ctx, viewport: vp });
      try {
        await renderTask.promise;
      } catch (err) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error('Required picker PDF render error:', err);
        }
      }
    }

    drawPage();
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, pageNumber, scale]);

  const widgetsToRender = useMemo(() => {
    if (!viewport) return [];
    const items = [];
    for (const field of pageFields) {
      const matchingWidgets = (field.widgets || []).filter(
        (w) => Number(w.pageNumber || field.pageNumber) === pageNumber && w.rect
      );
      matchingWidgets.forEach((widget, widgetIdx) => {
        const { x = 0, y = 0, width = 20, height = 16 } = widget.rect;
        const [vx1, vy1, vx2, vy2] = viewport.convertToViewportRectangle([
          x,
          y,
          x + width,
          y + height,
        ]);
        const left = Math.min(vx1, vx2);
        const top = Math.min(vy1, vy2);
        const boxWidth = Math.max(14, Math.abs(vx2 - vx1));
        const boxHeight = Math.max(14, Math.abs(vy2 - vy1));

        items.push({
          key: `${field.fieldName}_${pageNumber}_${widgetIdx}`,
          field,
          left,
          top,
          width: boxWidth,
          height: boxHeight,
          isFirstWidget: widgetIdx === 0,
        });
      });
    }
    return items;
  }, [viewport, pageFields, pageNumber]);

  return (
    <div
      ref={(node) => pageRefCallback?.(pageNumber, node)}
      className="flex flex-col items-center gap-1.5"
    >
      <div
        style={viewport ? { width: viewport.width, height: viewport.height } : undefined}
        className="relative bg-white shadow-md border border-slate-300/90 rounded-sm overflow-visible"
      >
        <canvas ref={canvasRef} className="block" />

        {widgetsToRender.map(({ key, field, left, top, width, height, isFirstWidget }) => {
          const isReq = requiredSet.has(field.fieldName);
          const isFilled = filledFieldNames ? filledFieldNames.has(field.fieldName) : false;
          const isFocused = focusedField === field.fieldName;
          const isHovered = hoveredField === field.fieldName;

          let styleClasses = '';
          let statusLabel = '';
          if (field.isReadOnly) {
            styleClasses = 'border border-slate-300 bg-slate-200/30 cursor-not-allowed';
            statusLabel = 'Read-only field';
          } else if (readOnly && filledFieldNames) {
            if (isReq && isFilled) {
              styleClasses = 'border-2 border-emerald-600 bg-emerald-500/15 hover:bg-emerald-500/25';
              statusLabel = 'Required (Filled)';
            } else if (isReq) {
              styleClasses = 'border-2 border-rose-600 bg-rose-500/15 hover:bg-rose-500/25';
              statusLabel = 'Required (Needs completion)';
            } else {
              styleClasses = 'border border-dashed border-slate-400/70 bg-slate-200/10 hover:bg-slate-200/25';
              statusLabel = 'Optional';
            }
          } else if (isReq) {
            styleClasses = 'border-2 border-rose-600 bg-rose-500/15 hover:bg-rose-500/25';
            statusLabel = readOnly ? 'Required field' : 'Required (click to make optional)';
          } else {
            styleClasses = 'border border-dashed border-brand-500/80 bg-brand-500/5 hover:bg-brand-500/20';
            statusLabel = readOnly ? 'Optional field' : 'Optional (click to mark required)';
          }

          const showTooltip = isHovered && isFirstWidget;
          const placeTooltipBelow = top < 28;

          return (
            <button
              key={key}
              type="button"
              ref={(node) => {
                if (isFirstWidget) {
                  widgetRefCallback(field.fieldName, node);
                }
              }}
              disabled={!readOnly && field.isReadOnly}
              onClick={() => onSelectWidget(field.fieldName)}
              onMouseEnter={() => onHoverWidget?.(field.fieldName)}
              onMouseLeave={() => onHoverWidget?.('')}
              title={`${field.fieldLabel || field.fieldName} (${field.fieldType}) — ${statusLabel}`}
              style={{ left, top, width, height }}
              className={`absolute transition-all rounded-[2px] ${styleClasses} ${
                isFocused
                  ? 'ring-2 ring-amber-400 ring-offset-1 z-20'
                  : isHovered
                  ? 'ring-2 ring-brand-500/70 ring-offset-1 z-20'
                  : 'z-10'
              }`}
            >
              {isReq ? (
                readOnly && filledFieldNames && isFilled ? (
                  <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow pointer-events-none">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                ) : (
                  <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center shadow pointer-events-none">
                    *
                  </span>
                )
              ) : null}

              {showTooltip ? (
                <span
                  className={`absolute left-0 max-w-[220px] truncate px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-medium shadow-md pointer-events-none whitespace-nowrap z-30 ${
                    placeTooltipBelow ? 'top-full mt-1' : '-top-6'
                  }`}
                >
                  {isReq ? '* Required: ' : 'Optional: '}
                  {field.fieldLabel || field.fieldName}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <span className="text-[11px] font-medium text-slate-500">Page {pageNumber}</span>
    </div>
  );
}

/**
 * Side-by-side PDF field requirement picker & visual PDF overlay viewer.
 * Supports full-height modal sizing, optional Full Screen expand mode, and auto-fit PDF zoom.
 */
export default function RequiredFieldsPicker({
  masterFields = [],
  requiredSet = new Set(),
  onToggleField,
  onSetManyRequired,
  readOnly = false,
  filledFieldNames = null,
  fieldValuesMap = null,
  pdfApiPath = '',
  pdfArrayBuffer = null,
  containerHeight = 'flex-1 min-h-0',
  initialScale = 0.9,
  defaultStatusFilter = 'all',
  allowExpandFullscreen = false,
  fullscreenHeader = null,
}) {
  const [search, setSearch] = useState('');
  const [pageFilter, setPageFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState(defaultStatusFilter);
  const [focusedField, setFocusedField] = useState('');
  const [hoveredField, setHoveredField] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);

  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [activePageJump, setActivePageJump] = useState(1);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [scale, setScale] = useState(initialScale);

  const widgetRefs = useRef({});
  const fieldRowRefs = useRef({});
  const pageRefs = useRef({});
  const pdfDocRef = useRef(null);
  const pdfScrollContainerRef = useRef(null);

  const fitPdfToContainer = useCallback(async (docInstance = pdfDocRef.current) => {
    if (!docInstance || !pdfScrollContainerRef.current) return;
    try {
      const page1 = await docInstance.getPage(1);
      const vp = page1.getViewport({ scale: 1 });
      const availableWidth = pdfScrollContainerRef.current.clientWidth - 44;
      if (availableWidth > 180 && vp.width > 0) {
        const fitted = Math.max(0.7, Math.min(1.45, Number((availableWidth / vp.width).toFixed(2))));
        setScale(fitted);
      }
    } catch {
      // Keep current scale if measurement fails
    }
  }, []);

  useEffect(() => {
    setStatusFilter(defaultStatusFilter);
    setPageFilter('all');
    setTypeFilter('all');
    setSearch('');
    setFocusedField('');
    setHoveredField('');
    setActivePageJump(1);
    widgetRefs.current = {};
    fieldRowRefs.current = {};
    pageRefs.current = {};
  }, [pdfApiPath, pdfArrayBuffer, defaultStatusFilter]);

  useEffect(() => {
    if (!isExpanded) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded]);

  useEffect(() => {
    if (!pdfDoc) return undefined;
    const id = setTimeout(() => fitPdfToContainer(), 80);
    return () => clearTimeout(id);
  }, [isExpanded, pdfDoc, fitPdfToContainer]);

  useEffect(() => {
    if (!pdfApiPath && !pdfArrayBuffer) {
      pdfDocRef.current?.destroy?.();
      pdfDocRef.current = null;
      setPdfDoc(null);
      setNumPages(0);
      return undefined;
    }

    let active = true;
    setPdfLoading(true);
    setPdfError('');

    const bufferPromise = pdfArrayBuffer
      ? Promise.resolve(pdfArrayBuffer.slice(0))
      : fetchPdfArrayBuffer(pdfApiPath);

    bufferPromise
      .then((buffer) => pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise)
      .then((loaded) => {
        if (!active) {
          loaded.destroy();
          return;
        }
        pdfDocRef.current?.destroy?.();
        pdfDocRef.current = loaded;
        setPdfDoc(loaded);
        setNumPages(loaded.numPages);
        setTimeout(() => fitPdfToContainer(loaded), 50);
      })
      .catch((err) => {
        if (active) {
          setPdfError(getErrorMessage(err, 'Unable to load PDF preview.'));
        }
      })
      .finally(() => {
        if (active) setPdfLoading(false);
      });

    return () => {
      active = false;
      pdfDocRef.current?.destroy?.();
      pdfDocRef.current = null;
      setPdfDoc(null);
      setNumPages(0);
    };
  }, [pdfApiPath, pdfArrayBuffer, fitPdfToContainer]);

  const registerWidgetRef = (fieldName, node) => {
    if (node) widgetRefs.current[fieldName] = node;
    else delete widgetRefs.current[fieldName];
  };

  const registerFieldRowRef = (fieldName, node) => {
    if (node) fieldRowRefs.current[fieldName] = node;
    else delete fieldRowRefs.current[fieldName];
  };

  const registerPageRef = (pageNumber, node) => {
    if (node) pageRefs.current[pageNumber] = node;
    else delete pageRefs.current[pageNumber];
  };

  const focusFieldOnPdf = (fieldName) => {
    setFocusedField(fieldName);
    const node = widgetRefs.current[fieldName];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }
  };

  const handleWidgetSelect = (fieldName) => {
    setFocusedField(fieldName);
    const rowNode = fieldRowRefs.current[fieldName];
    if (rowNode) {
      rowNode.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (!readOnly) {
      onToggleField?.(fieldName);
    }
  };

  const handleJumpToPage = (pageNum) => {
    const parsed = Number(pageNum);
    setActivePageJump(parsed);
    const pageNode = pageRefs.current[parsed];
    if (pageNode) {
      pageNode.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const pageNumbers = useMemo(
    () => [...new Set(masterFields.map((f) => Number(f.pageNumber || 1)))].sort((a, b) => a - b),
    [masterFields]
  );

  const typeCounts = useMemo(() => {
    const counts = {};
    for (const f of masterFields) {
      const t = f.fieldType || 'text';
      counts[t] = (counts[t] || 0) + 1;
    }
    return counts;
  }, [masterFields]);

  const pendingRequiredCount = useMemo(
    () =>
      filledFieldNames
        ? [...requiredSet].filter((fn) => !filledFieldNames.has(fn)).length
        : 0,
    [requiredSet, filledFieldNames]
  );

  const focusedFieldMeta = useMemo(
    () => masterFields.find((f) => f.fieldName === focusedField) || null,
    [masterFields, focusedField]
  );

  const filteredFields = useMemo(() => {
    const q = search.trim().toLowerCase();
    return masterFields.filter((f) => {
      if (pageFilter !== 'all' && Number(f.pageNumber || 1) !== Number(pageFilter)) return false;
      if (typeFilter !== 'all' && f.fieldType !== typeFilter) return false;
      const isReq = requiredSet.has(f.fieldName);
      if (statusFilter === 'required' && !isReq) return false;
      if (statusFilter === 'optional' && isReq) return false;
      if (statusFilter === 'missing' && (!isReq || filledFieldNames?.has(f.fieldName))) {
        return false;
      }
      if (q) {
        const hay = `${f.fieldName} ${f.fieldLabel || ''} ${f.fieldType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [masterFields, pageFilter, typeFilter, statusFilter, search, requiredSet, filledFieldNames]);

  const hasFilters =
    Boolean(search.trim()) ||
    pageFilter !== 'all' ||
    typeFilter !== 'all' ||
    statusFilter !== 'all';

  if (masterFields.length === 0) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center space-y-2">
        <AlertCircle className="w-7 h-7 text-amber-600 mx-auto" />
        <p className="text-sm font-semibold text-amber-950">No Native AcroForm Fields Detected</p>
        <p className="text-xs text-amber-800 max-w-lg mx-auto">
          This PDF does not contain native AcroForm form fields, so individual field requirements do
          not apply.
        </p>
      </div>
    );
  }

  const statusTabs = [
    { value: 'all', label: 'All', count: masterFields.length },
    { value: 'required', label: 'Required', count: requiredSet.size },
    ...(filledFieldNames
      ? [{ value: 'missing', label: 'Pending', count: pendingRequiredCount }]
      : []),
    {
      value: 'optional',
      label: 'Optional',
      count: Math.max(0, masterFields.length - requiredSet.size),
    },
  ];

  const editableVisibleNames = filteredFields
    .filter((f) => !f.isReadOnly)
    .map((f) => f.fieldName);

  const effectiveHeightClass = isExpanded ? 'flex-1 min-h-0' : containerHeight;

  const content = (
    <div className={`grid grid-cols-1 lg:grid-cols-12 gap-3.5 ${effectiveHeightClass}`}>
      {/* Left Panel (4 cols): Compact Readable Field Checklist */}
      <div className="lg:col-span-4 flex flex-col border border-slate-200 rounded-xl bg-white shadow-sm overflow-hidden h-full min-h-0">
        <div className="p-2.5 border-b border-slate-200 bg-slate-50/90 space-y-2 shrink-0">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search field name, label, or type..."
              aria-label="Search PDF fields"
              className="w-full h-8 rounded-lg border border-slate-300 bg-white pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear field search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          {/* Segmented Requirement Status Tabs */}
          <div
            role="tablist"
            aria-label="Filter fields by requirement status"
            className="flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-0.5"
          >
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.value)}
                  title={`${tab.label} (${tab.count})`}
                  className={`flex-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label} <span className="tabular-nums opacity-75">({tab.count})</span>
                </button>
              );
            })}
          </div>

          {/* Page & Type Filters */}
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={pageFilter}
              onChange={(e) => setPageFilter(e.target.value)}
              aria-label="Filter fields by page"
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="all">All Pages ({pageNumbers.length})</option>
              {pageNumbers.map((p) => (
                <option key={p} value={p}>
                  Page {p}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter fields by type"
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="all">All Types</option>
              {Object.keys(FIELD_TYPE_LABELS).map((typeKey) =>
                typeCounts[typeKey] ? (
                  <option key={typeKey} value={typeKey}>
                    {FIELD_TYPE_LABELS[typeKey]} ({typeCounts[typeKey]})
                  </option>
                ) : null
              )}
            </select>
          </div>

          {/* Count & Bulk Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 tabular-nums">
              <strong className="text-slate-700">{filteredFields.length}</strong> of{' '}
              {masterFields.length} fields
            </span>
            {!readOnly ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetManyRequired?.(editableVisibleNames, true)}
                  disabled={editableVisibleNames.length === 0}
                  title="Mark all currently visible editable fields as required"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-200 bg-rose-50 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-40 transition-colors"
                >
                  <CheckSquare className="w-3 h-3" />
                  Require Visible
                </button>
                <button
                  type="button"
                  onClick={() => onSetManyRequired?.(editableVisibleNames, false)}
                  disabled={editableVisibleNames.length === 0}
                  title="Make all currently visible editable fields optional"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition-colors"
                >
                  <Square className="w-3 h-3" />
                  Clear Visible
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {/* Field Checklist Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 doc-scroll">
          {filteredFields.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs font-medium text-slate-600">
                No fields match the current filters.
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPageFilter('all');
                    setTypeFilter('all');
                    setStatusFilter('all');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
                >
                  Reset field filters
                </button>
              ) : null}
            </div>
          ) : (
            filteredFields.map((field) => {
              const isReq = requiredSet.has(field.fieldName);
              const isFilled = filledFieldNames ? filledFieldNames.has(field.fieldName) : false;
              const isFocused = focusedField === field.fieldName;
              const typeClass =
                FIELD_TYPE_BADGE[field.fieldType] ||
                'bg-slate-100 text-slate-700 border-slate-200/80';
              const val = fieldValuesMap?.[field.fieldName];

              return (
                <div
                  key={field.fieldName}
                  ref={(node) => registerFieldRowRef(field.fieldName, node)}
                  onMouseEnter={() => setHoveredField(field.fieldName)}
                  onMouseLeave={() => setHoveredField('')}
                  className={`px-3 py-2 flex items-center gap-2.5 transition-colors border-l-2 ${
                    isFocused
                      ? 'bg-amber-50/90 border-l-amber-400'
                      : isReq
                      ? readOnly && filledFieldNames && isFilled
                        ? 'bg-emerald-50/40 hover:bg-emerald-50/70 border-l-emerald-500'
                        : 'bg-rose-50/35 hover:bg-rose-50/65 border-l-rose-500'
                      : 'hover:bg-slate-50 border-l-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => focusFieldOnPdf(field.fieldName)}
                    className="flex-1 min-w-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-slate-900 truncate max-w-full">
                        {field.fieldLabel || field.fieldName}
                      </span>
                      {readOnly && isReq ? (
                        filledFieldNames && isFilled ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            <Check className="w-2.5 h-2.5" />
                            Filled
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-semibold">
                            <Asterisk className="w-2.5 h-2.5" />
                            Required
                          </span>
                        )
                      ) : null}
                      {field.isReadOnly ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-medium">
                          <Lock className="w-2.5 h-2.5" />
                          Read-only
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 mt-1">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-medium capitalize ${typeClass}`}
                      >
                        {field.fieldType}
                      </span>
                      <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                        P.{field.pageNumber}
                      </span>
                      {field.fieldLabel && field.fieldLabel !== field.fieldName ? (
                        <span className="text-[10px] font-mono text-slate-400 truncate">
                          {field.fieldName}
                        </span>
                      ) : null}
                    </div>

                    {readOnly &&
                    isReq &&
                    val !== undefined &&
                    val !== null &&
                    val !== false &&
                    String(val).trim() !== '' ? (
                      <p className="text-[11px] text-slate-700 mt-0.5 truncate">
                        Value:{' '}
                        <span className="font-medium">
                          {typeof val === 'string' && val.startsWith('data:image/')
                            ? '[Signature Added]'
                            : val === true
                            ? 'Checked'
                            : String(val)}
                        </span>
                      </p>
                    ) : null}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => focusFieldOnPdf(field.fieldName)}
                      title="Locate field on PDF preview"
                      aria-label={`Locate ${field.fieldLabel || field.fieldName} on PDF`}
                      className={`p-1 rounded-md transition-colors ${
                        isFocused
                          ? 'text-amber-700 bg-amber-100'
                          : 'text-slate-400 hover:text-brand-600 hover:bg-brand-50'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>

                    {!readOnly ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isReq}
                        disabled={field.isReadOnly}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFocusedField(field.fieldName);
                          onToggleField?.(field.fieldName);
                        }}
                        aria-label={`Mark ${field.fieldLabel || field.fieldName} as required`}
                        title={
                          field.isReadOnly
                            ? 'Read-only PDF field cannot be required'
                            : isReq
                            ? 'Required — click to make optional'
                            : 'Optional — click to mark required'
                        }
                        className={`inline-flex items-center gap-1 px-2 h-6 rounded-full border text-[11px] font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                          isReq
                            ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-700 shadow-sm'
                            : 'bg-white border-slate-300 text-slate-600 hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50/50'
                        }`}
                      >
                        {isReq ? (
                          <>
                            <Asterisk className="w-2.5 h-2.5" />
                            Required
                          </>
                        ) : (
                          'Optional'
                        )}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Panel (8 cols): Large Auto-Fit Interactive PDF Viewer */}
      <div className="lg:col-span-8 flex flex-col border border-slate-200 rounded-xl bg-slate-100 shadow-sm overflow-hidden h-full min-h-0">
        <div className="px-3.5 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            {focusedFieldMeta ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  <span
                    className={
                      requiredSet.has(focusedFieldMeta.fieldName)
                        ? 'text-rose-700 mr-1'
                        : 'text-brand-700 mr-1'
                    }
                  >
                    {requiredSet.has(focusedFieldMeta.fieldName) ? '* Required:' : 'Optional:'}
                  </span>
                  {focusedFieldMeta.fieldLabel || focusedFieldMeta.fieldName}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({focusedFieldMeta.fieldType}, Page {focusedFieldMeta.pageNumber})
                  </span>
                </p>
                {!readOnly && !focusedFieldMeta.isReadOnly ? (
                  <button
                    type="button"
                    onClick={() => onToggleField?.(focusedFieldMeta.fieldName)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                      requiredSet.has(focusedFieldMeta.fieldName)
                        ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                        : 'bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100'
                    }`}
                  >
                    {requiredSet.has(focusedFieldMeta.fieldName)
                      ? 'Make Optional'
                      : 'Mark Required'}
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="text-xs font-semibold text-slate-800 truncate">
                {readOnly
                  ? 'PDF Preview — Click a field to highlight'
                  : 'Visual Field Picker — Click a box to toggle Required'}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 mt-0.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm border-2 border-rose-600 bg-rose-500/20 inline-block" />
                {readOnly && filledFieldNames ? 'Required (Pending)' : 'Required'}
              </span>
              {readOnly && filledFieldNames ? (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm border-2 border-emerald-600 bg-emerald-500/20 inline-block" />
                  Required (Filled)
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-brand-500 bg-brand-500/10 inline-block" />
                Optional
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {numPages > 1 ? (
              <select
                value={activePageJump}
                onChange={(e) => handleJumpToPage(e.target.value)}
                aria-label="Jump to PDF page"
                className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {Array.from({ length: numPages }, (_, idx) => idx + 1).map((p) => (
                  <option key={p} value={p}>
                    Page {p} / {numPages}
                  </option>
                ))}
              </select>
            ) : null}

            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.12).toFixed(2))))}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-medium text-slate-700 w-11 text-center tabular-nums">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(1.8, Number((s + 0.12).toFixed(2))))}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => fitPdfToContainer()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              title="Fit PDF width to pane"
            >
              <Scan className="w-3.5 h-3.5" />
              Fit
            </button>
            {allowExpandFullscreen ? (
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-brand-200 bg-brand-50 text-[11px] font-semibold text-brand-700 hover:bg-brand-100"
                title={isExpanded ? 'Exit Full Screen (Esc)' : 'Expand to Full Screen'}
              >
                {isExpanded ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    Exit Full Screen
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    Full Screen
                  </>
                )}
              </button>
            ) : null}
          </div>
        </div>

        <div
          ref={pdfScrollContainerRef}
          className="flex-1 overflow-auto p-3 sm:p-4 doc-scroll"
        >
          {pdfLoading ? (
            <LoadingSpinner label="Rendering PDF fields..." />
          ) : pdfError ? (
            <div className="mx-auto bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-4 py-3 max-w-md text-center">
              {pdfError}
            </div>
          ) : pdfDoc ? (
            <div className="min-w-full w-max flex flex-col items-center gap-4">
              {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNumber) => (
                <InteractivePickerPage
                  key={pageNumber}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNumber}
                  scale={scale}
                  pageFields={masterFields.filter((f) =>
                    (f.widgets || []).some(
                      (w) => Number(w.pageNumber || f.pageNumber) === pageNumber
                    )
                  )}
                  requiredSet={requiredSet}
                  filledFieldNames={filledFieldNames}
                  focusedField={focusedField}
                  hoveredField={hoveredField}
                  readOnly={readOnly}
                  onSelectWidget={handleWidgetSelect}
                  onHoverWidget={setHoveredField}
                  widgetRefCallback={registerWidgetRef}
                  pageRefCallback={registerPageRef}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (isExpanded) {
    return (
      <div className="fixed inset-1.5 sm:inset-2.5 z-[70] bg-white rounded-xl border border-slate-300 shadow-2xl p-3 sm:p-4 flex flex-col gap-3">
        {fullscreenHeader ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 shrink-0">
            {fullscreenHeader}
          </div>
        ) : null}
        {content}
      </div>
    );
  }

  return content;
}
