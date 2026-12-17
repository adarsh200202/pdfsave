import { useEffect, useRef, useState } from 'react';
import { Check, PenTool, Trash2 } from 'lucide-react';
import 'pdfjs-dist/web/pdf_viewer.css';
import { pdfjsLib } from '../utils/pdfWorker';

const MINIMAL_LINK_SERVICE = {
  externalLinkEnabled: true,
  getDestinationHash: () => '#',
  getAnchorUrl: (hash) => hash || '#',
  addLinkAttributes: (link, url, newWindow) => {
    if (url) {
      link.href = url;
      link.rel = 'noopener noreferrer';
      if (newWindow) link.target = '_blank';
    }
  },
  goToDestination: () => {},
  goToPage: () => {},
  executeNamedAction: () => {},
  executeSetOCGState: () => {},
  eventBus: null,
};

function EditorPageThumbnail({ pdfDoc, pageNumber, isActive, onSelect }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function renderThumb() {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const baseVp = page.getViewport({ scale: 1 });
      const thumbScale = 128 / baseVp.width;
      const viewport = page.getViewport({ scale: thumbScale });
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      renderTask = page.render({ canvasContext: ctx, viewport });
      try {
        await renderTask.promise;
      } catch (err) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error('Thumbnail render error:', err);
        }
      }
    }

    renderThumb();
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, pageNumber]);

  return (
    <button
      type="button"
      onClick={() => onSelect(pageNumber)}
      className={`w-full flex flex-col items-center p-2 rounded-xl border transition-all ${
        isActive
          ? 'bg-brand-50/80 border-brand-500 ring-2 ring-brand-500/20'
          : 'bg-white border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className="bg-white shadow-sm border border-slate-200 overflow-hidden rounded-sm">
        <canvas ref={canvasRef} className="block" />
      </div>
      <div className="mt-1.5 flex items-center justify-center w-full px-1 text-[11px]">
        <span className={`font-semibold ${isActive ? 'text-brand-700' : 'text-slate-600'}`}>
          Page {pageNumber}
        </span>
      </div>
    </button>
  );
}

function NativeEditablePdfPage({
  pdfDoc,
  pageNumber,
  scale,
  isLocked,
  isEditableAcroForm,
  allowOverlayMode,
  pageAnnotations,
  fieldObjects,
  fieldValues,
  requiredFieldNames,
  missingRequiredFieldNames,
  focusedFieldName,
  onNativeFormChange,
  onOpenSignature,
  overlayElements,
  activeOverlayTool,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  pageRefCallback,
}) {
  const canvasRef = useRef(null);
  const annotationLayerRef = useRef(null);
  const [viewport, setViewport] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function renderPageAndNativeForm() {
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

      // Use ENABLE_FORMS when rendering native editable AcroForm PDFs so PDF.js renders
      // the PDF's own interactive form widgets directly via AnnotationLayer with zero duplicate overlays.
      const annotationMode = isLocked
        ? pdfjsLib.AnnotationMode.ENABLE
        : isEditableAcroForm
        ? pdfjsLib.AnnotationMode.ENABLE_FORMS
        : pdfjsLib.AnnotationMode.ENABLE;

      renderTask = page.render({ canvasContext: ctx, viewport: vp, annotationMode });
      try {
        await renderTask.promise;
      } catch (err) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error('Page render error:', err);
          return;
        }
        return;
      }

      if (cancelled) return;

      const layerDiv = annotationLayerRef.current;
      if (layerDiv) {
        layerDiv.innerHTML = '';
        if (!isLocked && isEditableAcroForm) {
          const annotations =
            pageAnnotations && pageAnnotations.length > 0
              ? pageAnnotations
              : await page.getAnnotations({ intent: 'display' });
          if (cancelled) return;

          const layer = new pdfjsLib.AnnotationLayer({
            div: layerDiv,
            page,
            viewport: vp.clone({ dontFlip: true }),
          });
          await layer.render({
            viewport: vp.clone({ dontFlip: true }),
            div: layerDiv,
            annotations,
            page,
            linkService: MINIMAL_LINK_SERVICE,
            annotationStorage: pdfDoc.annotationStorage,
            renderForms: true,
            fieldObjects: fieldObjects || undefined,
          });
        }
      }
    }

    renderPageAndNativeForm();
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, pageNumber, scale, isLocked, isEditableAcroForm, pageAnnotations, fieldObjects]);

  useEffect(() => {
    const layerDiv = annotationLayerRef.current;
    if (!layerDiv || isLocked || !isEditableAcroForm) return undefined;

    const handleNativeInput = () => {
      onNativeFormChange?.();
    };
    layerDiv.addEventListener('input', handleNativeInput);
    layerDiv.addEventListener('change', handleNativeInput);
    return () => {
      layerDiv.removeEventListener('input', handleNativeInput);
      layerDiv.removeEventListener('change', handleNativeInput);
    };
  }, [isLocked, isEditableAcroForm, onNativeFormChange]);

  const handleOverlayCanvasClick = (e) => {
    if (isLocked || isEditableAcroForm || !allowOverlayMode || !activeOverlayTool || !viewport) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;

    const defaultW =
      activeOverlayTool === 'checkbox' ? 18 : activeOverlayTool === 'signature' ? 160 : 170;
    const defaultH =
      activeOverlayTool === 'checkbox' ? 18 : activeOverlayTool === 'signature' ? 54 : 24;

    const [pdfX1, pdfY1] = viewport.convertToPdfPoint(vx, vy + defaultH * scale);
    onAddOverlay({
      pageNumber,
      type: activeOverlayTool,
      x: Number(pdfX1.toFixed(2)),
      y: Number(pdfY1.toFixed(2)),
      width: defaultW,
      height: defaultH,
    });
  };

  // Only native /FT /Sig signature widgets need a click-to-sign modal trigger,
  // because PDF.js AnnotationLayer does not include a drawing pad for Signature widgets.
  const signatureWidgets =
    !isLocked && isEditableAcroForm && viewport
      ? (pageAnnotations || []).filter((ann) => ann.subtype === 'Widget' && ann.fieldType === 'Sig')
      : [];

  // Visual non-blocking * indicators for AcroForm fields marked Required by Super Admin
  const requiredHighlightWidgets =
    !isLocked && isEditableAcroForm && viewport && requiredFieldNames?.size
      ? (pageAnnotations || []).filter(
          (ann) =>
            ann.subtype === 'Widget' &&
            ann.fieldType !== 'Sig' &&
            ann.fieldName &&
            requiredFieldNames.has(ann.fieldName) &&
            Array.isArray(ann.rect) &&
            ann.rect.length >= 4
        )
      : [];

  const pageOverlays =
    !isLocked && !isEditableAcroForm && allowOverlayMode
      ? (overlayElements || []).filter((el) => el.pageNumber === pageNumber)
      : [];

  return (
    <div
      ref={(node) => pageRefCallback(pageNumber, node)}
      data-page-number={pageNumber}
      className="flex flex-col items-center gap-2"
    >
      <div
        onClick={handleOverlayCanvasClick}
        style={
          viewport
            ? {
                width: viewport.width,
                height: viewport.height,
                '--scale-factor': scale,
              }
            : undefined
        }
        className={`relative bg-white shadow-lg border border-slate-300 ${
          !isLocked && !isEditableAcroForm && allowOverlayMode && activeOverlayTool
            ? 'cursor-crosshair'
            : ''
        }`}
      >
        <canvas ref={canvasRef} className="block" />

        {/* Native PDF.js AcroForm AnnotationLayer (exact PDF positions, zero custom boxes) */}
        <div ref={annotationLayerRef} className="annotationLayer" />

        {/* Non-blocking Required indicator overlays for Super Admin required fields */}
        {requiredHighlightWidgets.map((ann) => {
          const [vx1, vy1, vx2, vy2] = viewport.convertToViewportRectangle(ann.rect);
          const left = Math.min(vx1, vx2);
          const top = Math.min(vy1, vy2);
          const width = Math.max(14, Math.abs(vx2 - vx1));
          const height = Math.max(14, Math.abs(vy2 - vy1));
          const isMissing = missingRequiredFieldNames?.has(ann.fieldName);
          const isFocused = focusedFieldName === ann.fieldName;

          return (
            <div
              key={`req_${ann.id}`}
              style={{ left, top, width, height }}
              className={`absolute z-[15] pointer-events-none rounded-[2px] ${
                isFocused
                  ? 'ring-2 ring-amber-400 ring-offset-1 border-2 border-rose-600'
                  : isMissing
                  ? 'border border-rose-500/80 ring-1 ring-rose-400/40'
                  : 'border border-emerald-500/45'
              }`}
            >
              {isMissing ? (
                <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center shadow-sm">
                  *
                </span>
              ) : null}
            </div>
          );
        })}

        {/* Signature Pad triggers ONLY for native /FT /Sig widgets */}
        {signatureWidgets.map((sigAnn) => {
          const [vx1, vy1, vx2, vy2] = viewport.convertToViewportRectangle(sigAnn.rect);
          const left = Math.min(vx1, vx2);
          const top = Math.min(vy1, vy2);
          const width = Math.max(24, Math.abs(vx2 - vx1));
          const height = Math.max(20, Math.abs(vy2 - vy1));
          const sigVal = fieldValues[sigAnn.fieldName];
          const isSigRequired = requiredFieldNames?.has(sigAnn.fieldName);
          const isSigMissing = isSigRequired && !(typeof sigVal === 'string' && sigVal.startsWith('data:image/'));

          return (
            <button
              key={sigAnn.id}
              type="button"
              onClick={() =>
                onOpenSignature({
                  fieldName: sigAnn.fieldName,
                  fieldLabel: sigAnn.alternativeText || sigAnn.fieldName || 'Signature',
                })
              }
              style={{ left, top, width, height }}
              className={`absolute z-20 flex items-center justify-center gap-1 border border-dashed rounded-sm overflow-visible text-xs font-medium ${
                isSigMissing
                  ? 'border-rose-500 bg-rose-50/35 hover:bg-rose-50/60 text-rose-700'
                  : 'border-brand-500/80 bg-blue-50/20 hover:bg-blue-50/50 text-brand-700'
              }`}
            >
              {isSigMissing ? (
                <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center shadow-sm pointer-events-none">
                  *
                </span>
              ) : null}
              {typeof sigVal === 'string' && sigVal.startsWith('data:image/') ? (
                <img
                  src={sigVal}
                  alt="Applied signature"
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <>
                  <PenTool className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Click to Sign</span>
                </>
              )}
            </button>
          );
        })}

        {/* Optional Overlay Layer ONLY for flat/non-AcroForm PDFs */}
        {viewport
          ? pageOverlays.map((el) => {
              const [vx1, vy1, vx2, vy2] = viewport.convertToViewportRectangle([
                el.x,
                el.y,
                el.x + el.width,
                el.y + el.height,
              ]);
              const left = Math.min(vx1, vx2);
              const top = Math.min(vy1, vy2);
              const width = Math.max(18, Math.abs(vx2 - vx1));
              const height = Math.max(18, Math.abs(vy2 - vy1));

              return (
                <div
                  key={el.id}
                  onClick={(e) => e.stopPropagation()}
                  style={{ left, top, width, height }}
                  className="absolute z-20 group border border-violet-500 bg-violet-50/40 rounded-[2px]"
                >
                  <button
                    type="button"
                    onClick={() => onDeleteOverlay(el.id)}
                    className="hidden group-hover:flex absolute -top-3 -right-3 w-5 h-5 rounded-full bg-red-600 text-white items-center justify-center shadow"
                    title="Remove overlay"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>

                  {el.type === 'text' ? (
                    <input
                      type="text"
                      value={el.value || ''}
                      onChange={(e) => onUpdateOverlay(el.id, e.target.value)}
                      placeholder="Enter text..."
                      className="w-full h-full bg-transparent px-1 text-xs text-slate-900 focus:outline-none"
                    />
                  ) : el.type === 'date' ? (
                    <input
                      type="date"
                      value={el.value || ''}
                      onChange={(e) => onUpdateOverlay(el.id, e.target.value)}
                      className="w-full h-full bg-transparent px-1 text-xs text-slate-900 focus:outline-none"
                    />
                  ) : el.type === 'checkbox' ? (
                    <button
                      type="button"
                      onClick={() => onUpdateOverlay(el.id, !Boolean(el.value))}
                      className="w-full h-full flex items-center justify-center bg-white/80"
                    >
                      {el.value ? <Check className="w-4 h-4 text-brand-700 stroke-[3]" /> : null}
                    </button>
                  ) : el.type === 'signature' ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSignature({
                          fieldName: `__overlay__:${el.id}`,
                          fieldLabel: 'Overlay Signature',
                          overlayId: el.id,
                        })
                      }
                      className="w-full h-full flex items-center justify-center text-xs text-violet-700 font-medium"
                    >
                      {typeof el.value === 'string' && el.value.startsWith('data:image/') ? (
                        <img
                          src={el.value}
                          alt="Overlay signature"
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        'Click to Sign'
                      )}
                    </button>
                  ) : null}
                </div>
              );
            })
          : null}
      </div>
      <span className="text-xs font-medium text-slate-500">Page {pageNumber}</span>
    </div>
  );
}

export default function PdfInteractiveEditor({
  pdfDoc,
  numPages,
  scale,
  activePage,
  onActivePageChange,
  isLocked,
  isEditableAcroForm,
  allowOverlayMode,
  annotationsByPage,
  fieldObjects,
  fieldValues,
  requiredFieldNames,
  missingRequiredFieldNames,
  focusedFieldName,
  onNativeFormChange,
  onOpenSignature,
  overlayElements,
  activeOverlayTool,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  scrollContainerRef,
  scrollToPageRequest,
}) {
  const pageNodesRef = useRef({});

  const registerPageNode = (pageNum, node) => {
    if (node) pageNodesRef.current[pageNum] = node;
    else delete pageNodesRef.current[pageNum];
  };

  useEffect(() => {
    if (!scrollToPageRequest?.page) return;
    const node = pageNodesRef.current[scrollToPageRequest.page];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [scrollToPageRequest]);

  useEffect(() => {
    const root = scrollContainerRef?.current;
    if (!root || !numPages) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        let best = null;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            if (!best || entry.intersectionRatio > best.intersectionRatio) {
              best = entry;
            }
          }
        }
        if (best) {
          const p = Number(best.target.getAttribute('data-page-number'));
          if (p) onActivePageChange(p);
        }
      },
      { root, threshold: [0.25, 0.5, 0.75] }
    );

    Object.values(pageNodesRef.current).forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [numPages, scrollContainerRef, onActivePageChange]);

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* Left Sidebar: Page Thumbnails */}
      <aside className="hidden md:flex w-44 shrink-0 border-r border-slate-200 bg-slate-100/80 flex-col">
        <div className="px-3 py-2.5 border-b border-slate-200 bg-white text-xs font-semibold text-slate-600 uppercase tracking-wider">
          Pages ({numPages})
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 doc-scroll">
          {pdfDoc
            ? Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                <EditorPageThumbnail
                  key={pageNum}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  isActive={activePage === pageNum}
                  onSelect={(p) => {
                    onActivePageChange(p);
                    pageNodesRef.current[p]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              ))
            : null}
        </div>
      </aside>

      {/* Center: Native PDF.js Document & Form Viewport */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto bg-slate-200/80 p-4 sm:p-6 doc-scroll flex flex-col items-center gap-6"
      >
        {pdfDoc
          ? Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <NativeEditablePdfPage
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                scale={scale}
                isLocked={isLocked}
                isEditableAcroForm={isEditableAcroForm}
                allowOverlayMode={allowOverlayMode}
                pageAnnotations={annotationsByPage[pageNum] || []}
                fieldObjects={fieldObjects}
                fieldValues={fieldValues}
                requiredFieldNames={requiredFieldNames}
                missingRequiredFieldNames={missingRequiredFieldNames}
                focusedFieldName={focusedFieldName}
                onNativeFormChange={onNativeFormChange}
                onOpenSignature={onOpenSignature}
                overlayElements={overlayElements}
                activeOverlayTool={activeOverlayTool}
                onAddOverlay={onAddOverlay}
                onUpdateOverlay={onUpdateOverlay}
                onDeleteOverlay={onDeleteOverlay}
                pageRefCallback={registerPageNode}
              />
            ))
          : null}
      </div>
    </div>
  );
}
