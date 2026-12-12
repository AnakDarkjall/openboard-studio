import {
  Code2,
  PenTool,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  useCustomDoodleStore,
  type CustomDoodleRecord,
} from '../../store/customDoodleStore';
import { useToastStore } from '../../store/toastStore';
import {
  customPathToSvgDataUrl,
  DOODLE_INK_PALETTE,
  isValidSvgPathData,
  sanitizeUploadedSvg,
  strokesToVectorSvg,
  type SketchStroke,
} from '../../utils/doodleCatalog';

interface CustomDoodleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreatedAndStamp: (doodle: CustomDoodleRecord) => void;
}

const PATH_STARTER_SNIPPETS = [
  {
    label: 'Crown',
    d: 'M 18 82 L 14 34 L 40 54 L 60 18 L 80 54 L 106 34 L 102 82 Z',
  },
  {
    label: 'Sparkle',
    d: 'M 60 12 Q 62 54 104 60 Q 62 66 60 108 Q 58 66 16 60 Q 58 54 60 12 Z',
  },
  {
    label: 'Curly Arrow',
    d: 'M 16 88 C 36 30, 80 30, 102 58 M 82 40 L 104 60 L 78 70',
  },
  {
    label: 'Heart',
    d: 'M 60 98 C 24 74, 14 48, 28 28 C 40 14, 56 22, 60 36 C 66 20, 84 14, 94 30 C 106 50, 92 76, 60 98 Z',
  },
] as const;

export const CustomDoodleModal: React.FC<CustomDoodleModalProps> = ({
  isOpen,
  onClose,
  onCreatedAndStamp,
}) => {
  const addCustomDoodle = useCustomDoodleStore((s) => s.addCustomDoodle);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<'draw' | 'upload' | 'code'>('draw');
  const [name, setName] = useState('My Hand Doodle');
  const [inkColor, setInkColor] = useState('#0f172a');
  const [strokeWidth, setStrokeWidth] = useState(5);

  // Tab 1: Sketch Pad state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<SketchStroke[]>([]);
  const activeStrokeRef = useRef<SketchStroke | null>(null);

  // Tab 2: Upload SVG / Raster Sketch state
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedPreview, setUploadedPreview] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Tab 3: Custom SVG Path Code state
  const [pathCode, setPathCode] = useState<string>(PATH_STARTER_SNIPPETS[0].d);
  const [pathFilled, setPathFilled] = useState(false);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Redraw Sketch Pad canvas whenever strokes change
  useEffect(() => {
    if (!isOpen || tab !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const drawStroke = (stroke: SketchStroke) => {
      const pts = stroke.points;
      if (pts.length === 0) return;
      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0]!.x, pts[0]!.y, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length - 1; i += 1) {
          const midX = (pts[i]!.x + pts[i + 1]!.x) / 2;
          const midY = (pts[i]!.y + pts[i + 1]!.y) / 2;
          ctx.quadraticCurveTo(pts[i]!.x, pts[i]!.y, midX, midY);
        }
        const last = pts[pts.length - 1]!;
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
      ctx.restore();
    };

    for (const st of strokes) {
      drawStroke(st);
    }
    if (activeStrokeRef.current) {
      drawStroke(activeStrokeRef.current);
    }
  }, [isOpen, tab, strokes]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    activeStrokeRef.current = {
      points: [pt],
      color: inkColor,
      width: strokeWidth,
    };
    setStrokes((prev) => [...prev]);
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    const pt = getCanvasPoint(e);
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.2) {
      pts.push(pt);
      // Paint incrementally directly on 2D canvas for ultra-responsive 60fps sketching
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && last) {
        ctx.save();
        ctx.strokeStyle = activeStrokeRef.current.color;
        ctx.lineWidth = activeStrokeRef.current.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  const handlePadPointerUp = () => {
    if (!activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setStrokes((prev) => [...prev, finished]);
  };

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);

    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      const raw = await file.text();
      const sanitized = sanitizeUploadedSvg(raw);
      if (!sanitized) {
        setUploadError('File SVG tidak valid atau kosong.');
        return;
      }
      setUploadedPreview({ dataUrl: sanitized, width: 160, height: 160 });
      setName(file.name.replace(/\.svg$/i, '') || 'Uploaded Vector');
      return;
    }

    if (!file.type.startsWith('image/')) {
      setUploadError('Pilih file .SVG, .PNG, .JPG, atau .WebP.');
      return;
    }

    // For raster sketch photos (PNG/JPG): auto-remove bright white paper background cleanly!
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const maxSide = 360;
        const scale = Math.min(
          1,
          maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const w = Math.max(32, Math.round((img.naturalWidth || 160) * scale));
        const h = Math.max(32, Math.round((img.naturalHeight || 160) * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) {
          setUploadedPreview({ dataUrl, width: 160, height: 160 });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const imgData = ctx.getImageData(0, 0, w, h);
          const d = imgData.data;
          // Remove near-white paper pixels so scanned ink sketches become transparent
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i]!;
            const g = d[i + 1]!;
            const b = d[i + 2]!;
            const a = d[i + 3]!;
            if (a > 0 && r > 230 && g > 230 && b > 230) {
              d[i + 3] = 0;
            }
          }
          ctx.putImageData(imgData, 0, 0);
          const outScale = Math.min(1, 200 / Math.max(w, h));
          setUploadedPreview({
            dataUrl: c.toDataURL('image/png'),
            width: Math.max(64, Math.round(w * outScale)),
            height: Math.max(64, Math.round(h * outScale)),
          });
        } catch {
          setUploadedPreview({ dataUrl, width: 160, height: 160 });
        }
        setName(file.name.replace(/\.[^.]+$/, '') || 'Uploaded Sketch');
      };
      img.onerror = () => {
        setUploadedPreview({ dataUrl, width: 160, height: 160 });
        setName(file.name.replace(/\.[^.]+$/, '') || 'Uploaded Sketch');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const codeValid = isValidSvgPathData(pathCode);
  const codeSvgPreview = useMemo(() => {
    if (!codeValid) return null;
    return customPathToSvgDataUrl({
      pathData: pathCode,
      color: inkColor,
      strokeWidth,
      filled: pathFilled,
    });
  }, [codeValid, pathCode, inkColor, strokeWidth, pathFilled]);

  const buildCurrentDoodle = (): {
    svgDataUrl: string;
    width: number;
    height: number;
  } | null => {
    if (tab === 'draw') {
      return strokesToVectorSvg(strokes);
    }
    if (tab === 'upload') {
      if (!uploadedPreview) return null;
      return {
        svgDataUrl: uploadedPreview.dataUrl,
        width: uploadedPreview.width,
        height: uploadedPreview.height,
      };
    }
    if (!codeSvgPreview) return null;
    return { svgDataUrl: codeSvgPreview, width: 140, height: 140 };
  };

  const canSave =
    tab === 'draw'
      ? strokes.length > 0
      : tab === 'upload'
        ? Boolean(uploadedPreview)
        : codeValid;

  const handleSave = (stampImmediately: boolean) => {
    const built = buildCurrentDoodle();
    if (!built) return;
    const saved = addCustomDoodle({
      name: name.trim() || 'My Doodle',
      svgDataUrl: built.svgDataUrl,
      width: built.width,
      height: built.height,
    });
    if (stampImmediately) {
      onCreatedAndStamp(saved);
      onClose();
    } else {
      pushToast({
        title: `Doodle "${saved.name}" tersimpan di My Doodles`,
        variant: 'success',
      });
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Custom Hand-Drawn Vector Studio"
      data-testid="custom-doodle-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
              <PenTool className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Custom Hand-Drawn Vector Studio
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Gambar langsung jadi SVG vektor, upload SVG/sketsa, atau tulis SVG path sendiri
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Custom Doodle Studio"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs + Name */}
        <div className="space-y-3 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                data-testid="doodle-tab-draw"
                onClick={() => setTab('draw')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  tab === 'draw'
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                Gambar Langsung
              </button>
              <button
                type="button"
                data-testid="doodle-tab-upload"
                onClick={() => setTab('upload')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  tab === 'upload'
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload SVG / Sketsa
              </button>
              <button
                type="button"
                data-testid="doodle-tab-code"
                onClick={() => setTab('code')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  tab === 'code'
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Kode SVG Path
              </button>
            </div>

            <input
              type="text"
              aria-label="Custom doodle name"
              data-testid="custom-doodle-name-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama doodle..."
              className="w-44 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {tab === 'draw' && (
            <div className="space-y-3">
              {/* Ink & Brush Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/70">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">Tinta:</span>
                  {DOODLE_INK_PALETTE.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      title={c.label}
                      onClick={() => setInkColor(c.value)}
                      className={`h-5 w-5 rounded-full border ${
                        inkColor.toLowerCase() === c.value.toLowerCase()
                          ? 'scale-110 ring-2 ring-indigo-500'
                          : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom doodle ink color"
                    value={inkColor}
                    onChange={(e) => setInkColor(e.target.value)}
                    className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span>Tebal</span>
                    <input
                      type="range"
                      min={2}
                      max={14}
                      step={1}
                      value={strokeWidth}
                      onChange={(e) => setStrokeWidth(Number(e.target.value))}
                      className="h-1.5 w-16 accent-indigo-600"
                    />
                    <span className="font-mono-num w-6 text-[10px] font-semibold">
                      {strokeWidth}px
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    title="Undo goresan terakhir"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Undo
                  </button>
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes([])}
                    title="Hapus semua"
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                </div>
              </div>

              {/* Interactive Sketch Pad */}
              <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-white [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:14px_14px] dark:border-slate-700 dark:bg-slate-950 dark:[background-image:radial-gradient(#334155_1px,transparent_1px)]">
                <canvas
                  ref={canvasRef}
                  width={560}
                  height={280}
                  data-testid="custom-doodle-sketch-pad"
                  onPointerDown={handlePadPointerDown}
                  onPointerMove={handlePadPointerMove}
                  onPointerUp={handlePadPointerUp}
                  onPointerCancel={handlePadPointerUp}
                  className="h-[260px] w-full cursor-crosshair touch-none"
                />
                {strokes.length === 0 && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-slate-400">
                    Coret bebas di sini — otomatis dikonversi jadi vektor SVG tajam &amp; transparan ✨
                  </span>
                )}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-3">
              <input
                ref={uploadInputRef}
                type="file"
                accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
                data-testid="custom-doodle-file-input"
                onChange={(e) => {
                  void handleUploadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 py-8 text-center transition-colors hover:border-indigo-500 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-500/10"
              >
                <Upload className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Upload file .SVG vektor atau foto sketsa (.PNG / .JPG)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    File SVG disanitasi aman; foto sketsa di kertas putih otomatis dibersihkan latar belakangnya!
                  </p>
                </div>
              </button>

              {uploadError && (
                <p role="alert" className="text-xs font-medium text-rose-600">
                  {uploadError}
                </p>
              )}

              {uploadedPreview && (
                <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:10px_10px] p-5 dark:border-slate-700 dark:bg-slate-950">
                  <img
                    src={uploadedPreview.dataUrl}
                    alt={name}
                    className="max-h-40 max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          )}

          {tab === 'code' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-500">
                    Contoh cepat:
                  </span>
                  {PATH_STARTER_SNIPPETS.map((sn) => (
                    <button
                      key={sn.label}
                      type="button"
                      onClick={() => {
                        setPathCode(sn.d);
                        setName(`Custom ${sn.label}`);
                      }}
                      className="rounded-md border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300"
                    >
                      {sn.label}
                    </button>
                  ))}
                </div>

                <textarea
                  data-testid="custom-doodle-code-input"
                  aria-label="Custom doodle SVG path d"
                  rows={5}
                  spellCheck={false}
                  value={pathCode}
                  onChange={(e) => setPathCode(e.target.value)}
                  placeholder="M 16 88 C 36 30, 80 30, 102 58"
                  className="font-mono-num w-full rounded-xl border border-slate-300 bg-slate-950 p-3 text-xs text-amber-300 outline-none focus:border-indigo-500 dark:border-slate-700"
                />

                {!codeValid && (
                  <p
                    role="alert"
                    data-testid="custom-doodle-code-error"
                    className="text-[11px] font-medium text-rose-600"
                  >
                    Kode path hanya boleh berisi perintah SVG valid (M, L, C, Q, A, Z dan angka).
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1">
                    {DOODLE_INK_PALETTE.slice(0, 6).map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setInkColor(c.value)}
                        className={`h-4 w-4 rounded-full border ${
                          inkColor === c.value ? 'scale-110 ring-2 ring-indigo-500' : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                    <input
                      type="color"
                      value={inkColor}
                      onChange={(e) => setInkColor(e.target.value)}
                      className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={pathFilled}
                      onChange={(e) => setPathFilled(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    Isi Warna (Fill)
                  </label>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950">
                <span className="mb-1.5 text-[10px] font-semibold text-slate-400">
                  Live Preview (120×120)
                </span>
                {codeSvgPreview ? (
                  <img
                    src={codeSvgPreview}
                    alt="Live SVG doodle preview"
                    className="h-32 w-32 object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">Path kosong</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            disabled={!canSave}
            data-testid="save-doodle-only-btn"
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan ke My Doodles
          </button>

          <button
            type="button"
            disabled={!canSave}
            data-testid="save-and-stamp-doodle-btn"
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-45"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Simpan &amp; Tempel ke Kanvas
          </button>
        </div>
      </div>
    </div>
  );
};
