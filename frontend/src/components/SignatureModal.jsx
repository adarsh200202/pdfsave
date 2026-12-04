import { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Type, Upload } from 'lucide-react';
import Modal from './Modal';

export default function SignatureModal({ isOpen, onClose, onSave, initialValue = '', fieldLabel = 'Signature' }) {
  const [mode, setMode] = useState('draw'); // 'draw' | 'type' | 'upload'
  const [typedName, setTypedName] = useState('');
  const [hasStroke, setHasStroke] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState('');
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode('draw');
    setTypedName('');
    setHasStroke(false);
    setUploadedPreview(initialValue?.startsWith('data:image/') ? initialValue : '');
  }, [isOpen, initialValue]);

  useEffect(() => {
    if (!isOpen || mode !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
  }, [isOpen, mode]);

  const getPointerPos = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleStart = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pos = getPointerPos(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    setHasStroke(true);
  };

  const handleMove = (e) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pos = getPointerPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handleEnd = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const offscreen = document.createElement('canvas');
        offscreen.width = 480;
        offscreen.height = 160;
        const ctx = offscreen.getContext('2d');
        const scale = Math.min(offscreen.width / img.width, offscreen.height / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (offscreen.width - w) / 2, (offscreen.height - h) / 2, w, h);
        setUploadedPreview(offscreen.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleApply = () => {
    if (mode === 'draw') {
      if (!hasStroke) return;
      const dataUrl = canvasRef.current.toDataURL('image/png');
      onSave(dataUrl);
      onClose();
      return;
    }

    if (mode === 'type') {
      if (!typedName.trim()) return;
      const offscreen = document.createElement('canvas');
      offscreen.width = 480;
      offscreen.height = 160;
      const ctx = offscreen.getContext('2d');
      ctx.fillStyle = '#0f172a';
      ctx.font = 'italic 46px Georgia, "Times New Roman", serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(typedName.trim(), offscreen.width / 2, offscreen.height / 2);
      onSave(offscreen.toDataURL('image/png'));
      onClose();
      return;
    }

    if (mode === 'upload' && uploadedPreview) {
      onSave(uploadedPreview);
      onClose();
    }
  };

  const canSave =
    (mode === 'draw' && hasStroke) ||
    (mode === 'type' && typedName.trim().length > 0) ||
    (mode === 'upload' && Boolean(uploadedPreview));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Apply ${fieldLabel}`}
      subtitle="Draw, type, or upload a signature to embed into this PDF field."
      maxWidth="max-w-lg"
      footer={
        <>
          {initialValue ? (
            <button
              type="button"
              onClick={() => {
                onSave('');
                onClose();
              }}
              className="mr-auto px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg"
            >
              Remove Signature
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!canSave}
            className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
          >
            Apply Signature
          </button>
        </>
      }
    >
      <div className="flex gap-2 border-b border-slate-200 pb-3 mb-4">
        {[
          { id: 'draw', label: 'Draw', icon: PenTool },
          { id: 'type', label: 'Type', icon: Type },
          { id: 'upload', label: 'Upload Image', icon: Upload },
        ].map((tab) => {
          const TabIcon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-brand-50 text-brand-700 border border-brand-200'
                  : 'text-slate-600 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <TabIcon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {mode === 'draw' ? (
        <div>
          <div className="relative rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 overflow-hidden">
            <canvas
              ref={canvasRef}
              width={480}
              height={160}
              onMouseDown={handleStart}
              onMouseMove={handleMove}
              onMouseUp={handleEnd}
              onMouseLeave={handleEnd}
              onTouchStart={handleStart}
              onTouchMove={handleMove}
              onTouchEnd={handleEnd}
              className="w-full h-40 cursor-crosshair touch-none bg-white"
            />
            {!hasStroke ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                Sign smoothly inside this box
              </div>
            ) : null}
          </div>
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={clearCanvas}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <Eraser className="w-3.5 h-3.5" />
              Clear pad
            </button>
          </div>
        </div>
      ) : null}

      {mode === 'type' ? (
        <div className="space-y-3">
          <input
            type="text"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder="Type your full name..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <div className="h-32 rounded-lg border border-slate-200 bg-white flex items-center justify-center px-4">
            {typedName.trim() ? (
              <span className="text-3xl italic font-serif text-slate-900">{typedName}</span>
            ) : (
              <span className="text-xs text-slate-400">Signature preview appears here</span>
            )}
          </div>
        </div>
      ) : null}

      {mode === 'upload' ? (
        <div className="space-y-3">
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-lg p-6 cursor-pointer hover:border-brand-400 bg-slate-50">
            <Upload className="w-6 h-6 text-slate-400 mb-2" />
            <span className="text-sm font-medium text-slate-700">Select PNG or JPG signature image</span>
            <input type="file" accept="image/png,image/jpeg" onChange={handleFileChange} className="hidden" />
          </label>
          {uploadedPreview ? (
            <div className="border border-slate-200 rounded-lg p-3 bg-white flex items-center justify-center">
              <img src={uploadedPreview} alt="Uploaded signature" className="max-h-24 object-contain" />
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
