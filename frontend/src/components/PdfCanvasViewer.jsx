import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { fetchPdfArrayBuffer, getErrorMessage } from '../services/api';
import { pdfjsLib } from '../utils/pdfWorker';
import LoadingSpinner from './LoadingSpinner';

function PdfSinglePage({ pdfDoc, pageNumber, scale }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function drawPage() {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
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
          console.error('PDF page render error:', err);
        }
      }
    }

    drawPage();
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div className="bg-white shadow-md border border-slate-300/80 rounded-sm overflow-hidden">
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}

export default function PdfCanvasViewer({
  apiPath,
  title = '',
  initialScale = 1.05,
  showToolbar = true,
  externalScale,
  containerHeight = 'h-[70vh]',
}) {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(initialScale);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const effectiveScale = externalScale ?? scale;

  useEffect(() => {
    let active = true;
    let loadedDoc = null;

    async function load() {
      if (!apiPath) return;
      setLoading(true);
      setError('');
      setPdfDoc(null);
      setNumPages(0);
      try {
        const buffer = await fetchPdfArrayBuffer(apiPath);
        if (!active) return;
        const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        loadedDoc = await task.promise;
        if (!active) {
          loadedDoc.destroy();
          return;
        }
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Failed to load PDF preview.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
      loadedDoc?.destroy?.();
    };
  }, [apiPath]);

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-100 overflow-hidden">
      {showToolbar ? (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-white border-b border-slate-200">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800 truncate">{title || 'PDF Preview'}</p>
            {numPages > 0 ? (
              <p className="text-xs text-slate-500">
                {numPages} page{numPages === 1 ? '' : 's'}
              </p>
            ) : null}
          </div>
          {externalScale === undefined ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                title="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-medium text-slate-700 w-12 text-center tabular-nums">
                {Math.round(effectiveScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                title="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={`${containerHeight} overflow-auto p-4 doc-scroll flex flex-col items-center gap-4`}>
        {loading ? (
          <LoadingSpinner label="Rendering PDF..." />
        ) : error ? (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3 max-w-md text-center">
            {error}
          </div>
        ) : pdfDoc ? (
          Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
            <div key={pageNum} className="flex flex-col items-center gap-1">
              <PdfSinglePage pdfDoc={pdfDoc} pageNumber={pageNum} scale={effectiveScale} />
              <span className="text-[11px] font-medium text-slate-500">Page {pageNum}</span>
            </div>
          ))
        ) : null}
      </div>
    </div>
  );
}
