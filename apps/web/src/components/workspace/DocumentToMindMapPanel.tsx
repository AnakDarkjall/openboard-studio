import {
  getObjectsBounds,
  screenToWorld,
  type BoardObject,
  type DocObject,
  type DocumentOutlineBlueprint,
  type DocumentSummaryDepth,
  type DocumentVisualizeResponse,
  type DocumentVisualStyle,
  type ParsedDocumentPreview,
} from '@openboard/shared';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ClipboardCopy,
  FileSpreadsheet,
  FileText,
  FileUp,
  GitFork,
  Layers,
  Loader2,
  Network,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { apiClient, ApiClientError } from '../../api/client';
import { useAiSettingsStore } from '../../store/aiSettingsStore';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import { useDashboardStore } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';
import {
  buildClientLocalOutline,
  buildClientOfflineDocumentVisualization,
  buildFreeWebAiPrompt,
  parseFreeWebAiReply,
} from '../../utils/documentClientFallback';

const VISUAL_STYLES: Array<{
  id: DocumentVisualStyle;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'radial-mindmap',
    label: 'Radial Mind Map',
    desc: 'Root di tengah + cabang kiri & kanan',
    icon: Network,
  },
  {
    id: 'tree-mindmap',
    label: 'Horizontal Tree',
    desc: 'Hierarki kiri → kanan (cocok untuk PDF)',
    icon: GitFork,
  },
  {
    id: 'visual-summary',
    label: 'Visual Summary',
    desc: 'Frame ringkasan + Takeaways + Checklist Doc',
    icon: BookOpen,
  },
  {
    id: 'study-cards',
    label: 'Study Cards',
    desc: 'Frame per bab berisi Sticky Notes belajar',
    icon: Layers,
  },
];

const SAMPLE_DOC_TEXT = `# Strategi Produk Q4 — OpenBoard Studio

## 1. Riset Pengguna & Masalah Utama
- Tim remote kesulitan meringkas dokumen PDF panjang menjadi peta konsep bersama
- Diskusi workshop sering tersebar antara dokumen teks, papan tugas, dan slide
- Kolaborator butuh alat gratis yang cepat tanpa vendor lock-in

## 2. Solusi & Fitur Utama
- Document-to-Mind Map otomatis untuk PDF, DOCX, Markdown, dan teks panjang
- Sinkronisasi live Table, Kanban, dan Timeline dari satu dataset bersama
- Visual AI Flows berantai langsung di infinite canvas

## 3. Target & Metrik Peluncuran
- Waktu proses dokumen di bawah 2 detik untuk PDF teks standar
- Zero console errors dan 60fps smooth zoom di papan besar
- Adopsi aktif untuk tim produk, edukasi, dan riset`;

export const DocumentToMindMapPanel: React.FC = () => {
  const boardId = useBoardDocumentStore((s) => s.boardId);
  const objects = useBoardDocumentStore((s) => s.objects);
  const applyAtomicBatch = useBoardDocumentStore((s) => s.applyAtomicBatch);
  const undo = useBoardDocumentStore((s) => s.undo);

  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const fitToContent = useCanvasStore((s) => s.fitToContent);

  const backendStatus = useDashboardStore((s) => s.backendStatus);
  const shareToken = useCollaborationStore((s) => s.shareToken);
  const pushToast = useToastStore((s) => s.pushToast);

  const pendingDocDraft = useAiSettingsStore((s) => s.pendingDocDraft);
  const clearPendingDocDraft = useAiSettingsStore((s) => s.clearPendingDocDraft);
  const getProviderOverride = useAiSettingsStore((s) => s.getProviderOverride);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [docTitle, setDocTitle] = useState('');
  const [docText, setDocText] = useState('');
  const [preview, setPreview] = useState<ParsedDocumentPreview | null>(null);
  const [style, setStyle] = useState<DocumentVisualStyle>('radial-mindmap');
  const [depth, setDepth] = useState<DocumentSummaryDepth>('standard');
  const [isParsing, setIsParsing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [lastResult, setLastResult] =
    useState<DocumentVisualizeResponse | null>(null);

  // Free Web AI Bridge (Copy Prompt -> Paste ChatGPT / Claude / Gemini / DeepSeek Web reply)
  const [webBridgeOpen, setWebBridgeOpen] = useState(false);
  const [webAiReply, setWebAiReply] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const canvasDocs = Object.values(objects).filter(
    (o): o is DocObject => o.type === 'doc'
  );

  // Hydrate if user clicked "→ Mind Map" from a Canvas Doc widget
  useEffect(() => {
    if (!pendingDocDraft) return;
    setDocTitle(pendingDocDraft.title);
    setDocText(pendingDocDraft.text);
    const outline = buildClientLocalOutline(
      pendingDocDraft.text,
      depth,
      pendingDocDraft.title
    );
    setPreview({
      fileName: pendingDocDraft.title,
      fileKind: pendingDocDraft.sourceKind,
      wordCount: pendingDocDraft.text.trim().split(/\s+/).filter(Boolean).length,
      charCount: pendingDocDraft.text.length,
      truncated: false,
      extractedText: pendingDocDraft.text,
      detectedOutline: outline,
    });
    clearPendingDocDraft();
  }, [pendingDocDraft, clearPendingDocDraft, depth]);

  const handleFileUpload = async (file: File) => {
    if (!boardId) return;
    setIsParsing(true);
    try {
      if (backendStatus === 'connected') {
        const res = await apiClient.parseDocumentFile(boardId, file, shareToken);
        setPreview(res);
        setDocTitle(res.detectedOutline.title);
        setDocText(res.extractedText);
        pushToast({
          title: `Berhasil membaca "${res.fileName}"`,
          description: `${res.pageCount ? `${res.pageCount} hal · ` : ''}${res.wordCount} kata · ${res.detectedOutline.branches.length} cabang terdeteksi`,
          variant: res.warning ? 'info' : 'success',
        });
      } else {
        // Offline client read for .md / .txt
        if (/\.(md|markdown|txt)$/i.test(file.name)) {
          const text = await file.text();
          const title = file.name.replace(/\.(md|markdown|txt)$/i, '');
          const outline = buildClientLocalOutline(text, depth, title);
          setPreview({
            fileName: file.name,
            fileKind: file.name.endsWith('.md') ? 'md' : 'txt',
            wordCount: text.trim().split(/\s+/).filter(Boolean).length,
            charCount: text.length,
            truncated: false,
            extractedText: text,
            detectedOutline: outline,
          });
          setDocTitle(outline.title);
          setDocText(text);
        } else {
          pushToast({
            title: 'Server backend diperlukan untuk parsing PDF/DOCX',
            variant: 'error',
          });
        }
      }
    } catch (err) {
      pushToast({
        title:
          err instanceof ApiClientError
            ? err.message
            : 'Gagal memproses file dokumen',
        variant: 'error',
      });
    } finally {
      setIsParsing(false);
    }
  };

  const handleLoadCanvasDoc = (docId: string) => {
    const found = canvasDocs.find((d) => d.id === docId);
    if (!found) return;
    setDocTitle(found.title);
    setDocText(found.content);
    const outline = buildClientLocalOutline(found.content, depth, found.title);
    setPreview({
      fileName: found.title,
      fileKind: 'canvas-doc',
      wordCount: found.content.trim().split(/\s+/).filter(Boolean).length,
      charCount: found.content.length,
      truncated: false,
      extractedText: found.content,
      detectedOutline: outline,
    });
  };

  const handleCopyWebPrompt = async () => {
    const text = docText.trim();
    if (!text) return;
    const promptStr = buildFreeWebAiPrompt(
      docTitle.trim() || 'Document',
      text,
      depth
    );
    try {
      await navigator.clipboard.writeText(promptStr);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
      pushToast({
        title: 'Prompt disalin!',
        description:
          'Tempel di ChatGPT / Claude / Gemini / DeepSeek gratis, lalu paste jawabannya ke kotak di bawah.',
        variant: 'success',
      });
    } catch {
      pushToast({ title: 'Gagal menyalin ke clipboard', variant: 'error' });
    }
  };

  const runVisualize = async (prebuiltOutline?: DocumentOutlineBlueprint) => {
    const cleanText = docText.trim();
    if (!boardId || (!cleanText && !prebuiltOutline) || isGenerating) return;

    setIsGenerating(true);
    const center = screenToWorld(
      { x: stageSize.width / 2, y: stageSize.height / 2 },
      viewport
    );

    try {
      let result: DocumentVisualizeResponse;
      if (backendStatus === 'connected') {
        result = await apiClient.visualizeDocument(
          boardId,
          {
            title: docTitle.trim() || prebuiltOutline?.title || undefined,
            text: cleanText || prebuiltOutline?.overview || 'Document',
            style,
            depth,
            centerX: Math.round(center.x),
            centerY: Math.round(center.y),
            providerOverride: prebuiltOutline
              ? undefined
              : getProviderOverride(),
            prebuiltOutline,
          },
          shareToken
        );
      } else {
        result = buildClientOfflineDocumentVisualization({
          title: docTitle.trim() || prebuiltOutline?.title || 'Document Mind Map',
          text: cleanText,
          style,
          depth,
          centerX: Math.round(center.x),
          centerY: Math.round(center.y),
          prebuiltOutline,
        });
      }

      if (result.objects.length > 0) {
        applyAtomicBatch(result.objects);
        const nextMap = useBoardDocumentStore.getState().objects;
        const addedObjs = result.objects
          .map((o) => nextMap[o.id])
          .filter((o): o is BoardObject => Boolean(o));
        const bounds = getObjectsBounds(addedObjs, nextMap);
        if (bounds) {
          fitToContent({
            minX: bounds.minX - 40,
            minY: bounds.minY - 40,
            maxX: bounds.maxX + 40,
            maxY: bounds.maxY + 40,
          });
        }
      }

      setLastResult(result);
      pushToast({
        title: result.summaryText,
        description: result.fallbackNotice,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title:
          err instanceof ApiClientError
            ? err.message
            : 'Gagal membuat visualisasi dokumen',
        variant: 'error',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplyWebAiReply = () => {
    const parsed = parseFreeWebAiReply(
      webAiReply,
      docTitle.trim() || 'Web AI Mind Map'
    );
    if (!parsed) {
      pushToast({
        title: 'Paste jawaban JSON atau Markdown dari ChatGPT/Claude/Gemini/DeepSeek dulu',
        variant: 'info',
      });
      return;
    }
    void runVisualize(parsed);
  };

  const liveWordCount = docText.trim()
    ? docText.trim().split(/\s+/).length
    : 0;

  return (
    <div data-testid="doc-to-mindmap-panel" className="space-y-3">
      {/* 1. Drag & Drop File Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const file = e.dataTransfer.files[0];
          if (file) void handleFileUpload(file);
        }}
        className={`rounded-xl border-2 border-dashed p-3 text-center transition-colors ${
          isDragOver
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/15'
            : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800/50'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          data-testid="doc-file-input"
          aria-label="Upload PDF, DOCX, Markdown, or TXT document"
          accept=".pdf,.docx,.md,.markdown,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleFileUpload(f);
          }}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-1">
          {isParsing ? (
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          ) : (
            <FileUp className="h-5 w-5 text-indigo-500" />
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {isParsing
              ? 'Mengekstrak teks dokumen...'
              : 'Upload PDF, DOCX, MD, atau TXT'}
          </button>
          <p className="text-[10px] text-slate-400">
            Drag &amp; drop file (maks. 15 MB) atau tempel teks di bawah
          </p>
        </div>
      </div>

      {/* Optional Quick Picker from Canvas Docs */}
      {canvasDocs.length > 0 && (
        <label className="block">
          <span className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-slate-500">
            <FileSpreadsheet className="h-3 w-3" /> Atau ambil dari Doc di kanvas
          </span>
          <select
            aria-label="Pick canvas doc source"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) handleLoadCanvasDoc(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">Pilih Canvas Doc...</option>
            {canvasDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Parsed Document Preview Banner */}
      {preview && (
        <div
          data-testid="doc-parsed-preview"
          className="space-y-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-2.5 text-[11px] dark:border-emerald-500/30 dark:bg-emerald-500/10"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{preview.fileName}</span>
            </span>
            <span className="font-mono-num shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-slate-900 dark:text-emerald-300">
              {preview.pageCount ? `${preview.pageCount}p · ` : ''}
              {preview.wordCount} words
            </span>
          </div>
          {preview.warning && (
            <div className="flex items-start gap-1.5 rounded-lg bg-amber-100/80 px-2 py-1 text-[10px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{preview.warning}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {preview.detectedOutline.branches.slice(0, 5).map((b) => (
              <span
                key={b.label}
                className="rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {b.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 2. Editable Title & Document Text Input */}
      <div className="space-y-1.5">
        <input
          type="text"
          aria-label="Document visual title"
          value={docTitle}
          onChange={(e) => setDocTitle(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Judul Mind Map / Ringkasan (opsional)"
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        <textarea
          rows={4}
          aria-label="Document source text"
          value={docText}
          onChange={(e) => setDocText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Tempel teks artikel, catatan kuliah, laporan, atau upload PDF/DOCX di atas..."
          className="w-full resize-none rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        <div className="flex items-center justify-between text-[10px]">
          <button
            type="button"
            onClick={() => {
              setDocTitle('Strategi Produk Q4 — OpenBoard Studio');
              setDocText(SAMPLE_DOC_TEXT);
            }}
            className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Pakai contoh dokumen
          </button>
          <span className="font-mono-num text-slate-400">
            {liveWordCount} kata
          </span>
        </div>
      </div>

      {/* 3. Visual Output Style Picker (All 4 Modes!) */}
      <div className="space-y-1">
        <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          Gaya Visual Output
        </span>
        <div
          className="grid grid-cols-2 gap-1.5"
          role="radiogroup"
          aria-label="Document visual output style"
        >
          {VISUAL_STYLES.map(({ id, label, desc, icon: Icon }) => {
            const active = style === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`doc-style-${id}`}
                onClick={() => setStyle(id)}
                title={desc}
                className={`flex items-center gap-1.5 rounded-xl border px-2 py-2 text-left text-[11px] font-semibold transition-all ${
                  active
                    ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Detail Depth Selector */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          Kedalaman
        </span>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          {(
            [
              { id: 'brief', label: 'Ringkas' },
              { id: 'standard', label: 'Standar' },
              { id: 'detailed', label: 'Detail' },
            ] as const
          ).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDepth(d.id)}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                depth === d.id
                  ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-slate-500'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Generate CTA */}
      <button
        type="button"
        data-testid="doc-visualize-btn"
        disabled={isGenerating || !docText.trim()}
        onClick={() => void runVisualize()}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-45"
      >
        {isGenerating ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Membangun visual di kanvas...</span>
          </>
        ) : (
          <>
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              Generate{' '}
              {VISUAL_STYLES.find((s) => s.id === style)?.label ?? 'Mind Map'}
            </span>
          </>
        )}
      </button>

      {/* 5. Free Web AI Chat Bridge (Zero API Key — ChatGPT / Claude / Gemini / DeepSeek Web!) */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/50">
        <button
          type="button"
          onClick={() => setWebBridgeOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left text-[11px] font-bold text-slate-700 dark:text-slate-200"
        >
          <span>Pakai ChatGPT / Claude / Gemini / DeepSeek Web Gratis</span>
          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            0 API Key
          </span>
        </button>

        {webBridgeOpen && (
          <div className="mt-2 space-y-2 border-t border-slate-200/70 pt-2 dark:border-slate-700">
            <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
              1) Salin prompt dokumen → 2) Tempel ke web chat gratis (Gemini, DeepSeek, ChatGPT, Claude) → 3) Paste balasannya di bawah untuk langsung jadi Mind Map!
            </p>
            <button
              type="button"
              data-testid="copy-web-ai-prompt-btn"
              disabled={!docText.trim()}
              onClick={() => void handleCopyWebPrompt()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 dark:border-indigo-500/30 dark:bg-slate-900 dark:text-indigo-300"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Prompt Disalin!
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-3.5 w-3.5" /> Copy Smart Prompt
                </>
              )}
            </button>

            <textarea
              rows={3}
              aria-label="Paste Web AI JSON or Markdown reply"
              value={webAiReply}
              onChange={(e) => setWebAiReply(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Paste balasan JSON / Markdown dari ChatGPT, Claude, Gemini, atau DeepSeek di sini..."
              className="w-full resize-none rounded-lg border border-slate-200 bg-white p-2 text-[11px] outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="button"
              data-testid="apply-web-ai-reply-btn"
              disabled={!webAiReply.trim() || isGenerating}
              onClick={handleApplyWebAiReply}
              className="w-full rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              Bangun Visual dari Jawaban Web AI
            </button>
          </div>
        )}
      </div>

      {/* Result Banner + 1-Click Atomic Undo */}
      {lastResult && (
        <div
          data-testid="doc-visual-result-card"
          className="space-y-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[9px] font-bold text-white uppercase">
              {lastResult.engineUsed}
            </span>
            <button
              type="button"
              onClick={undo}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" /> Undo
            </button>
          </div>
          <p className="text-[11px] leading-snug text-slate-700 dark:text-slate-200">
            {lastResult.summaryText}
          </p>
          {lastResult.fallbackNotice && (
            <p className="text-[10px] text-amber-700 dark:text-amber-300">
              {lastResult.fallbackNotice}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
