import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Disc,
  Edit3,
  Eye,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Type as TypeIcon,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AudioWaveformVisualizer } from '../AudioWaveformVisualizer';
import { extractTextFromOfficeZip, makeNotebookId } from '../../lib/notebookStore';
import type {
  NotebookSource,
  NotebookSourceType,
  SourceIntelligenceReport,
  SourceProcessingStatus,
} from '../../types/notebooks';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const PIPELINE_STEPS: SourceProcessingStatus[] = [
  'uploading',
  'extracting',
  'analysing',
  'indexing',
  'ready',
];

function detectSourceType(file: File): NotebookSourceType {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (name.endsWith('.docx')) return 'docx';
  if (name.endsWith('.pptx')) return 'pptx';
  if (name.endsWith('.csv')) return 'csv';
  if (name.endsWith('.md') || name.endsWith('.markdown')) return 'md';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name)) return 'image';
  if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|webm)$/i.test(name)) return 'audio';
  return 'txt';
}

function sourceIcon(type: NotebookSourceType) {
  switch (type) {
    case 'youtube':
      return Youtube;
    case 'url':
      return Globe;
    case 'audio':
      return FileAudio;
    case 'image':
      return FileImage;
    case 'csv':
      return FileSpreadsheet;
    default:
      return FileText;
  }
}

async function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const s = typeof reader.result === 'string' ? reader.result : '';
      const i = s.indexOf(',');
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(blob);
  });
}

interface NotebookSourcesPanelProps {
  notebookId: string;
  ownerId: string;
  sources: NotebookSource[];
  intelligenceReports?: SourceIntelligenceReport[];
  highlightedCitation?: { sourceId: string; page: number; excerpt: string } | null;
  onClearHighlight?: () => void;
  onUpsertSource: (src: NotebookSource, isNew: boolean) => Promise<void>;
  onDeleteSource: (sourceId: string) => Promise<void>;
  onSaveExcerptAsNote: (title: string, content: string, sourceRef: string) => Promise<void>;
  onSaveIntelligenceReport?: (report: SourceIntelligenceReport) => Promise<void>;
  onOpenInReader?: (sourceId: string) => void;
}

export function NotebookSourcesPanel({
  notebookId,
  ownerId,
  sources,
  intelligenceReports = [],
  highlightedCitation,
  onClearHighlight,
  onUpsertSource,
  onDeleteSource,
  onSaveExcerptAsNote,
  onSaveIntelligenceReport,
  onOpenInReader,
}: NotebookSourcesPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [addTab, setAddTab] = useState<'files' | 'paste' | 'url' | 'record'>('files');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [sourceSearch, setSourceSearch] = useState('');
  const [previewSourceId, setPreviewSourceId] = useState<string | null>(
    highlightedCitation?.sourceId ?? null,
  );
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Module 1: Advanced Source Intelligence
  const [intelBusy, setIntelBusy] = useState(false);
  const [intelMode, setIntelMode] = useState<'single_deep' | 'cross_compare' | 'version_diff'>('single_deep');
  const [activeReportId, setActiveReportId] = useState<string | null>(intelligenceReports[0]?.id ?? null);

  // Detect duplicate or near-duplicate sources automatically by normalized title or text fingerprint
  const duplicateSourcePairs = useMemo(() => {
    const pairs: Array<[string, string]> = [];
    const ready = sources.filter((s) => s.status === 'ready');
    for (let i = 0; i < ready.length; i++) {
      for (let j = i + 1; j < ready.length; j++) {
        const a = ready[i];
        const b = ready[j];
        const sameTitle = a.title.trim().toLowerCase() === b.title.trim().toLowerCase();
        const fpA = (a.extractedText || '').slice(0, 180).toLowerCase().replace(/\s+/g, ' ');
        const fpB = (b.extractedText || '').slice(0, 180).toLowerCase().replace(/\s+/g, ' ');
        const sameHead = fpA.length > 60 && fpA === fpB;
        if (sameTitle || sameHead) pairs.push([a.title, b.title]);
      }
    }
    return pairs;
  }, [sources]);

  const runSourceIntelligence = async (mode: 'single_deep' | 'cross_compare' | 'version_diff') => {
    const ready = sources.filter((s) => s.selected && s.status === 'ready');
    if (ready.length === 0) {
      setGlobalError('Select at least one ready source to run Source Intelligence.');
      return;
    }
    if ((mode === 'cross_compare' || mode === 'version_diff') && ready.length < 2) {
      setGlobalError('Select at least 2 sources to run Cross-Document Comparison or Version Diff.');
      return;
    }
    setGlobalError(null);
    setIntelMode(mode);
    setIntelBusy(true);
    try {
      const resp = await fetch('/api/notebooks/source-intelligence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          chunks: ready.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error || 'Source intelligence analysis failed.');
      const r = json.report || {};
      const report: SourceIntelligenceReport = {
        id: makeNotebookId('intel'),
        sourceId: ready.length === 1 ? ready[0].id : undefined,
        mode,
        documentClass: String(r.documentClass || 'Study Document'),
        detectedSubject: String(r.detectedSubject || 'General Studies'),
        chapters: Array.isArray(r.chapters) ? r.chapters : [],
        missingChapters: Array.isArray(r.missingChapters) ? r.missingChapters : [],
        structureOutline: Array.isArray(r.structureOutline) ? r.structureOutline : [],
        tables: Array.isArray(r.tables) ? r.tables : [],
        equations: Array.isArray(r.equations) ? r.equations : [],
        diagrams: Array.isArray(r.diagrams) ? r.diagrams : [],
        handwritingNotes: Array.isArray(r.handwritingNotes) ? r.handwritingNotes : [],
        footnotes: Array.isArray(r.footnotes) ? r.footnotes : [],
        bibliography: Array.isArray(r.bibliography) ? r.bibliography : [],
        references: Array.isArray(r.references) ? r.references : [],
        qualityScore: Math.max(0, Math.min(100, Number(r.qualityScore) || 78)),
        qualityNotes: Array.isArray(r.qualityNotes) ? r.qualityNotes : [],
        reliabilityLevel:
          r.reliabilityLevel === 'High' || r.reliabilityLevel === 'Moderate' || r.reliabilityLevel === 'Needs Verification'
            ? r.reliabilityLevel
            : 'Moderate',
        reliabilitySignals: Array.isArray(r.reliabilitySignals) ? r.reliabilitySignals : [],
        comparisonMarkdown: typeof r.comparisonMarkdown === 'string' ? r.comparisonMarkdown : '',
        createdAtMs: Date.now(),
      };
      await onSaveIntelligenceReport?.(report);
      setActiveReportId(report.id);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Source intelligence failed.');
    } finally {
      setIntelBusy(false);
    }
  };

  const activeReport = useMemo(
    () => intelligenceReports.find((r) => r.id === activeReportId) || intelligenceReports[0] || null,
    [intelligenceReports, activeReportId],
  );

  // Live Lecture Voice Recorder
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [recLevel, setRecLevel] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recAudioCtxRef = useRef<AudioContext | null>(null);
  const recRafRef = useRef<number | null>(null);

  // Auto-open preview when a citation is clicked from AI Chat
  React.useEffect(() => {
    if (highlightedCitation?.sourceId) {
      setPreviewSourceId(highlightedCitation.sourceId);
    }
  }, [highlightedCitation]);

  const processViaServer = async (
    draft: NotebookSource,
    payload: { rawText?: string; fileBase64?: string; mimeType?: string; url?: string },
  ) => {
    const updateStage = async (status: SourceProcessingStatus, patch?: Partial<NotebookSource>) => {
      const next: NotebookSource = { ...draft, ...patch, status, updatedAtMs: Date.now() };
      Object.assign(draft, next);
      await onUpsertSource(next, false);
    };

    try {
      await updateStage('extracting');
      const reqPromise = fetch('/api/notebooks/process-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId: draft.id,
          title: draft.title,
          sourceType: draft.sourceType,
          rawText: payload.rawText,
          fileBase64: payload.fileBase64,
          mimeType: payload.mimeType,
          url: payload.url,
        }),
      });

      await new Promise((r) => setTimeout(r, 240));
      await updateStage('analysing');

      const resp = await reqPromise;
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Failed to process source.');
      }

      await updateStage('indexing');
      await new Promise((r) => setTimeout(r, 180));

      await updateStage('ready', {
        extractedText: String(json.extractedText || payload.rawText || ''),
        wordCount: Number(json.wordCount) || 0,
        language: String(json.language || 'English'),
        summary: String(json.summary || ''),
        keyTopics: Array.isArray(json.keyTopics) ? json.keyTopics : [],
        chunks: Array.isArray(json.chunks) ? json.chunks : [],
        errorMessage: '',
      });
    } catch (err) {
      await updateStage('error', {
        errorMessage: err instanceof Error ? err.message : 'Processing failed.',
      });
    }
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    setGlobalError(null);
    const files = Array.from(fileList).slice(0, 8);
    for (const file of files) {
      if (file.size > 15 * 1024 * 1024) {
        setGlobalError(`"${file.name}" exceeds the 15 MB source limit.`);
        continue;
      }

      const sourceType = detectSourceType(file);
      const id = makeNotebookId('src');
      const now = Date.now();
      const draft: NotebookSource = {
        id,
        ownerId,
        notebookId,
        title: file.name.replace(/\.[^.]+$/, '') || file.name,
        sourceType,
        status: 'uploading',
        selected: true,
        language: 'Detecting...',
        wordCount: 0,
        summary: '',
        keyTopics: [],
        extractedText: '',
        chunks: [],
        createdAtMs: now,
        updatedAtMs: now,
      };
      await onUpsertSource(draft, true);

      try {
        let rawText = '';
        let fileBase64 = '';
        if (sourceType === 'pdf') {
          const buf = await file.arrayBuffer();
          try {
            const pdf = await pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
            const pages: string[] = [];
            const maxP = Math.min(pdf.numPages, 40);
            for (let p = 1; p <= maxP; p++) {
              const page = await pdf.getPage(p);
              const content = await page.getTextContent();
              const text = content.items
                .map((it) => ('str' in it ? it.str : ''))
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
              if (text) pages.push(`--- Page ${p} ---\n${text}`);
            }
            rawText = pages.join('\n\n');
          } catch {
            // Fall through to Gemini OCR
          }
          if (rawText.trim().length < 120) {
            // Scanned PDF -> send base64 to Gemini Multimodal OCR
            fileBase64 = await fileToBase64(file);
          }
        } else if (sourceType === 'docx' || sourceType === 'pptx') {
          const buf = await file.arrayBuffer();
          rawText = await extractTextFromOfficeZip(buf, sourceType);
        } else if (sourceType === 'txt' || sourceType === 'md' || sourceType === 'csv') {
          rawText = await file.text();
        } else if (sourceType === 'image' || sourceType === 'audio') {
          fileBase64 = await fileToBase64(file);
        }

        await processViaServer(draft, {
          rawText,
          fileBase64,
          mimeType: file.type || (sourceType === 'pdf' ? 'application/pdf' : undefined),
        });
      } catch (err) {
        await onUpsertSource(
          {
            ...draft,
            status: 'error',
            errorMessage: err instanceof Error ? err.message : 'Unable to read file.',
            updatedAtMs: Date.now(),
          },
          false,
        );
      }
    }
  };

  const handleAddPastedText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setGlobalError(null);
    const id = makeNotebookId('src');
    const now = Date.now();
    const draft: NotebookSource = {
      id,
      ownerId,
      notebookId,
      title: pasteTitle.trim() || `Pasted Notes ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      sourceType: 'text',
      status: 'uploading',
      selected: true,
      language: 'Detecting...',
      wordCount: 0,
      summary: '',
      keyTopics: [],
      extractedText: '',
      chunks: [],
      createdAtMs: now,
      updatedAtMs: now,
    };
    const captured = pasteText.trim();
    setPasteTitle('');
    setPasteText('');
    await onUpsertSource(draft, true);
    await processViaServer(draft, { rawText: captured });
  };

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = urlInput.trim();
    if (!rawUrl) return;
    setGlobalError(null);
    const isYt = /youtube\.com|youtu\.be/i.test(rawUrl);
    const id = makeNotebookId('src');
    const now = Date.now();
    const draft: NotebookSource = {
      id,
      ownerId,
      notebookId,
      title: urlTitle.trim() || (isYt ? 'YouTube Video Lecture' : rawUrl.replace(/^https?:\/\//, '').slice(0, 60)),
      sourceType: isYt ? 'youtube' : 'url',
      status: 'uploading',
      selected: true,
      language: 'Detecting...',
      wordCount: 0,
      url: rawUrl,
      summary: '',
      keyTopics: [],
      extractedText: '',
      chunks: [],
      createdAtMs: now,
      updatedAtMs: now,
    };
    setUrlInput('');
    setUrlTitle('');
    await onUpsertSource(draft, true);
    await processViaServer(draft, { url: rawUrl });
  };

  const handleToggleLectureRecording = async () => {
    if (recording) {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (recRafRef.current) cancelAnimationFrame(recRafRef.current);
      if (recAudioCtxRef.current) {
        recAudioCtxRef.current.close().catch(() => {});
        recAudioCtxRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setRecording(false);
      setRecLevel(0);
      return;
    }

    setGlobalError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setGlobalError('Microphone lecture recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      recChunksRef.current = [];
      const startedAt = Date.now();
      setRecSec(0);

      // Live audio level meter
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        recAudioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / (data.length * 255);
          setRecLevel(Math.min(1, avg * 2.2));
          recRafRef.current = requestAnimationFrame(tick);
        };
        recRafRef.current = requestAnimationFrame(tick);
      } catch {
        // optional
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: mimeType });
        recChunksRef.current = [];
        if (blob.size < 300) return;

        const id = makeNotebookId('src');
        const now = Date.now();
        const draft: NotebookSource = {
          id,
          ownerId,
          notebookId,
          title: `Recorded Lecture (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
          sourceType: 'audio',
          status: 'uploading',
          selected: true,
          language: 'Detecting...',
          wordCount: 0,
          summary: '',
          keyTopics: [],
          extractedText: '',
          chunks: [],
          createdAtMs: now,
          updatedAtMs: now,
        };
        await onUpsertSource(draft, true);
        const b64 = await fileToBase64(blob);
        await processViaServer(draft, { fileBase64: b64, mimeType: mimeType.split(';')[0] });
      };

      recorderRef.current = recorder;
      recorder.start(300);
      setRecording(true);
      recTimerRef.current = window.setInterval(() => {
        setRecSec(Math.round((Date.now() - startedAt) / 1000));
      }, 500);
    } catch {
      setGlobalError('Microphone access denied. Allow mic permission to record lectures.');
    }
  };

  const filteredSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.extractedText.toLowerCase().includes(q) ||
        s.keyTopics.some((t) => t.toLowerCase().includes(q)),
    );
  }, [sources, sourceSearch]);

  const previewSource = sources.find((s) => s.id === previewSourceId) || null;
  const selectedCount = sources.filter((s) => s.selected && s.status === 'ready').length;

  return (
    <div className="space-y-4">
      {/* Add Sources Hub */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Add Learning Sources
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              PDF, DOCX, PPTX, TXT, MD, CSV, Scanned Images (OCR), Audio, Websites &amp; YouTube
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
            {[
              { id: 'files' as const, label: 'Upload', icon: Upload },
              { id: 'url' as const, label: 'Web / YT', icon: Link2 },
              { id: 'paste' as const, label: 'Paste Text', icon: TypeIcon },
              { id: 'record' as const, label: 'Lecture Mic', icon: Disc },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAddTab(t.id)}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  addTab === t.id
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {globalError && (
          <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0] flex items-center justify-between gap-2">
            <span>{globalError}</span>
            <button type="button" onClick={() => setGlobalError(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {addTab === 'files' && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
              dragActive
                ? 'border-[#808080] bg-[#181818]'
                : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]/60 hover:border-[#52525B]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.pptx,.txt,.md,.csv,image/*,audio/*"
              onChange={(e) => {
                if (e.target.files?.length) void handleFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <Upload className="w-7 h-7 text-[#D0D0D0] mx-auto mb-2" />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Drop files here or click to browse multiple sources
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Automatic text extraction, scanned OCR, language detection, summary &amp; chunk indexing (up to 15 MB per file)
            </p>
          </div>
        )}

        {addTab === 'url' && (
          <form onSubmit={handleAddUrl} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              required
              type="url"
              placeholder="https://... (Website article or YouTube lecture URL)"
              className="sm:col-span-7 min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <input
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              placeholder="Custom title (optional)"
              className="sm:col-span-3 min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold"
            >
              Import URL
            </button>
          </form>
        )}

        {addTab === 'paste' && (
          <form onSubmit={handleAddPastedText} className="space-y-2">
            <input
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="Source title (e.g. Chapter 4 Textbook Excerpt)"
              className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              required
              rows={4}
              placeholder="Paste textbook chapters, lecture transcripts, or notes..."
              className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold"
              >
                Add &amp; Index Text
              </button>
            </div>
          </form>
        )}

        {addTab === 'record' && (
          <div className="space-y-3">
            <AudioWaveformVisualizer
              mode="live"
              audioLevel={recLevel}
              isActive={recording}
              activeRole={recording ? 'listening' : 'idle'}
              compact
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">
                {recording
                  ? `Recording live lecture (${recSec}s)... tap Stop to transcribe and index automatically.`
                  : 'Record classroom lectures or voice memos directly into your notebook sources.'}
              </p>
              <button
                type="button"
                onClick={() => void handleToggleLectureRecording()}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 shrink-0 ${
                  recording
                    ? 'bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000]'
                    : 'bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000]'
                }`}
              >
                <Disc className={`w-4 h-4 ${recording ? 'animate-pulse' : ''}`} />
                {recording ? `Stop & Index (${recSec}s)` : 'Start Recording'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sources Library + Search + Selection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`${previewSource ? 'lg:col-span-6' : 'lg:col-span-12'} rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Notebook Sources ({sources.length})
              </h3>
              <span className="text-[11px] font-mono text-[#D0D0D0]">
                {selectedCount} active for AI
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={sourceSearch}
                  onChange={(e) => setSourceSearch(e.target.value)}
                  placeholder="Search inside sources..."
                  className="min-h-[34px] pl-8 pr-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>
              {sources.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const allSelected = sources.every((s) => s.selected);
                    sources.forEach((s) => void onUpsertSource({ ...s, selected: !allSelected }, false));
                  }}
                  className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {sources.every((s) => s.selected) ? 'Deselect All' : 'Select All'}
                </button>
              )}
            </div>
          </div>

          {filteredSources.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              {sources.length === 0
                ? 'No sources yet. Upload a PDF, slide deck, image, web URL, or paste notes above.'
                : 'No sources match your search query.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
              {filteredSources.map((src) => {
                const Icon = sourceIcon(src.sourceType);
                const stageIdx = PIPELINE_STEPS.indexOf(src.status);
                const isProcessing = src.status !== 'ready' && src.status !== 'error';

                return (
                  <div
                    key={src.id}
                    className={`rounded-xl border p-3 space-y-2 transition-colors ${
                      previewSourceId === src.id
                        ? 'bg-[#181818] border-[#808080]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => void onUpsertSource({ ...src, selected: !src.selected }, false)}
                          aria-label={src.selected ? 'Deselect source' : 'Select source'}
                          className="mt-0.5 text-[#D0D0D0] shrink-0"
                        >
                          {src.selected ? (
                            <CheckSquare className="w-4 h-4" />
                          ) : (
                            <Square className="w-4 h-4 text-[var(--text-muted)]" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          {renamingId === src.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (renameVal.trim()) {
                                  void onUpsertSource({ ...src, title: renameVal.trim() }, false);
                                }
                                setRenamingId(null);
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                value={renameVal}
                                onChange={(e) => setRenameVal(e.target.value)}
                                autoFocus
                                className="flex-1 min-h-[28px] px-2 rounded-lg bg-[var(--bg-canvas)] border border-[#808080] text-xs text-[var(--text-primary)]"
                              />
                              <button
                                type="submit"
                                className="px-2 min-h-[28px] rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px]"
                              >
                                Save
                              </button>
                            </form>
                          ) : (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Icon className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
                              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                {src.title}
                              </p>
                            </div>
                          )}
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono tabular-nums">
                            {src.sourceType.toUpperCase()} · {src.language} · {src.wordCount.toLocaleString()} words ·{' '}
                            {src.chunks.length} chunks
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewSourceId(previewSourceId === src.id ? null : src.id)}
                          title="Preview extracted text"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[#FFFFFF]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(src.id);
                            setRenameVal(src.title);
                          }}
                          title="Rename source"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteSource(src.id)}
                          title="Remove source"
                          className="p-1.5 rounded-lg hover:bg-[#222222] text-[var(--text-secondary)] hover:text-[#FFFFFF]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Processing Pipeline Indicator: Uploading -> Extracting -> Analysing -> Indexing -> Ready */}
                    {isProcessing && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#D0D0D0]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span className="capitalize">{src.status}...</span>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {PIPELINE_STEPS.map((st, idx) => (
                            <div
                              key={st}
                              className={`h-1 rounded-full ${
                                idx <= stageIdx ? 'bg-[#FFFFFF]' : 'bg-[var(--bg-canvas)]'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {src.status === 'error' && (
                      <div className="p-2 rounded-lg bg-[#181818] border border-[#292929] flex items-center justify-between gap-2 text-[11px] text-[#D0D0D0]">
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {src.errorMessage || 'Processing failed'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void processViaServer(src, { rawText: src.extractedText, url: src.url })
                          }
                          className="px-2 py-1 rounded bg-[#222222] text-[#FFFFFF] inline-flex items-center gap-1 shrink-0"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Retry
                        </button>
                      </div>
                    )}

                    {src.status === 'ready' && src.summary && (
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                        {src.summary}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Source Reader & Citation Highlighter Pane */}
        {previewSource && (
          <div className="lg:col-span-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex flex-col max-h-[600px]">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">Source Preview</p>
                <h4 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {previewSource.title}
                </h4>
                {previewSource.keyTopics.length > 0 && (
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                    Topics: {previewSource.keyTopics.join(' · ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewSourceId(null);
                  onClearHighlight?.();
                }}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {highlightedCitation && highlightedCitation.sourceId === previewSource.id && (
              <div className="my-2.5 p-3 rounded-xl bg-[#181818] border border-[#292929] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-semibold text-[#FFFFFF]">
                    Cited Passage · Page {highlightedCitation.page}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveExcerptAsNote(
                        `Excerpt from ${previewSource.title}`,
                        `> ${highlightedCitation.excerpt}\n\n— *${previewSource.title} (Page ${highlightedCitation.page})*`,
                        previewSource.title,
                      )
                    }
                    className="text-[11px] text-[#FFFFFF] hover:text-white inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    Save as Note
                  </button>
                </div>
                <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                  “{highlightedCitation.excerpt}”
                </p>
              </div>
            )}

            <div className="flex-1 overflow-y-auto pt-3 space-y-3 text-xs text-[var(--text-secondary)] leading-relaxed">
              {previewSource.summary && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                  <p className="text-[11px] font-semibold text-[var(--text-primary)] mb-1">AI Source Summary</p>
                  <p>{previewSource.summary}</p>
                </div>
              )}

              {previewSource.chunks.length > 0 ? (
                previewSource.chunks.map((ch) => {
                  const isMatch =
                    highlightedCitation &&
                    highlightedCitation.sourceId === previewSource.id &&
                    (ch.page === highlightedCitation.page ||
                      ch.text.toLowerCase().includes(highlightedCitation.excerpt.slice(0, 36).toLowerCase()));
                  return (
                    <div
                      key={ch.id}
                      className={`p-3 rounded-xl border space-y-1.5 ${
                        isMatch
                          ? 'bg-[#181818] border-[#808080] text-[var(--text-primary)]'
                          : 'bg-[var(--bg-canvas)]/60 border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono text-[var(--text-muted)]">
                          Page {ch.page}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void onSaveExcerptAsNote(
                              `${previewSource.title} — Page ${ch.page}`,
                              ch.text,
                              previewSource.title,
                            )
                          }
                          className="text-[10px] text-[#D0D0D0] hover:underline"
                        >
                          + Note from passage
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap">{ch.text}</p>
                    </div>
                  );
                })
              ) : (
                <p className="whitespace-pre-wrap">{previewSource.extractedText}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Module 1: Advanced Source Intelligence Suite */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Advanced Source Intelligence &amp; Document Diagnostics
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Extract chapters, structure, tables, equations, diagrams, handwriting/formulas, footnotes, bibliography, quality &amp; reliability, or compare versions across documents.
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={intelBusy}
              onClick={() => void runSourceIntelligence('single_deep')}
              className="min-h-[34px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {intelBusy && intelMode === 'single_deep' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Deep Analyze
            </button>
            <button
              type="button"
              disabled={intelBusy}
              onClick={() => void runSourceIntelligence('cross_compare')}
              className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {intelBusy && intelMode === 'cross_compare' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Cross-Compare
            </button>
            <button
              type="button"
              disabled={intelBusy}
              onClick={() => void runSourceIntelligence('version_diff')}
              className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {intelBusy && intelMode === 'version_diff' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Version Diff
            </button>
            {onOpenInReader && sources.some((s) => s.status === 'ready') && (
              <button
                type="button"
                onClick={() => onOpenInReader(previewSource?.id || sources.find((s) => s.status === 'ready')!.id)}
                className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] text-xs text-[#FFFFFF] hover:text-white inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                Open Split Reader
              </button>
            )}
          </div>
        </div>

        {duplicateSourcePairs.length > 0 && (
          <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#D0D0D0] shrink-0" />
            <span>
              Possible duplicate sources detected:{' '}
              {duplicateSourcePairs.map(([a, b]) => `“${a}” ↔ “${b}”`).join(', ')}
            </span>
          </div>
        )}

        {activeReport && (
          <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="flex items-center gap-2 flex-wrap text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">{activeReport.documentClass}</span>
                <span aria-hidden="true">·</span>
                <span>Subject: {activeReport.detectedSubject}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Quality: {activeReport.qualityScore}/100</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    activeReport.reliabilityLevel === 'High'
                      ? 'text-[#D0D0D0] font-medium'
                      : activeReport.reliabilityLevel === 'Moderate'
                        ? 'text-[#D0D0D0] font-medium'
                        : 'text-[#D0D0D0] font-medium'
                  }
                >
                  Reliability: {activeReport.reliabilityLevel}
                </span>
              </div>
              {intelligenceReports.length > 1 && (
                <select
                  value={activeReport.id}
                  onChange={(e) => setActiveReportId(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
                >
                  {intelligenceReports.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.mode.replace('_', ' ')} · {r.detectedSubject}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeReport.comparisonMarkdown && (
              <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {activeReport.comparisonMarkdown}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {activeReport.chapters.length > 0 && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">Detected Chapters ({activeReport.chapters.length})</p>
                  {activeReport.chapters.slice(0, 6).map((ch, idx) => (
                    <div key={idx} className="text-[11px] text-[var(--text-secondary)]">
                      <span className="font-semibold text-[#FFFFFF]">{ch.number}. {ch.title}</span> — {ch.summary}
                    </div>
                  ))}
                  {activeReport.missingChapters.length > 0 && (
                    <p className="text-[11px] text-[#D0D0D0] pt-1">
                      Missing/Gaps: {activeReport.missingChapters.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {activeReport.equations.length > 0 && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">Equations &amp; Formulas ({activeReport.equations.length})</p>
                  {activeReport.equations.slice(0, 6).map((eq, idx) => (
                    <div key={idx} className="text-[11px] space-y-0.5">
                      <p className="font-mono text-[#FFFFFF]">{eq.expression}</p>
                      <p className="text-[var(--text-muted)]">{eq.label}: {eq.meaning}</p>
                    </div>
                  ))}
                </div>
              )}

              {activeReport.tables.length > 0 && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">Extracted Tables ({activeReport.tables.length})</p>
                  {activeReport.tables.slice(0, 3).map((tb, idx) => (
                    <div key={idx} className="space-y-1">
                      <p className="text-[11px] font-medium text-[#FFFFFF]">{tb.title}</p>
                      <pre className="text-[10px] font-mono text-[var(--text-secondary)] overflow-x-auto whitespace-pre-wrap">
                        {tb.markdown}
                      </pre>
                    </div>
                  ))}
                </div>
              )}

              {(activeReport.diagrams.length > 0 || activeReport.handwritingNotes.length > 0) && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">Diagrams &amp; Handwriting OCR</p>
                  {activeReport.diagrams.map((d, idx) => (
                    <p key={idx} className="text-[11px] text-[var(--text-secondary)]">
                      <strong className="text-[#FFFFFF]">{d.title}:</strong> {d.description}
                    </p>
                  ))}
                  {activeReport.handwritingNotes.map((h, idx) => (
                    <p key={`h_${idx}`} className="text-[11px] text-[#FFFFFF]">• {h}</p>
                  ))}
                </div>
              )}

              {(activeReport.footnotes.length > 0 || activeReport.bibliography.length > 0 || activeReport.references.length > 0) && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">Footnotes, Citations &amp; Bibliography</p>
                  {activeReport.bibliography.slice(0, 5).map((b, i) => (
                    <p key={`b_${i}`} className="text-[11px] text-[var(--text-secondary)]">• {b}</p>
                  ))}
                  {activeReport.footnotes.slice(0, 4).map((f, i) => (
                    <p key={`f_${i}`} className="text-[11px] text-[var(--text-muted)]">Note: {f}</p>
                  ))}
                  {activeReport.references.slice(0, 4).map((r, i) => (
                    <p key={`r_${i}`} className="text-[11px] text-[#FFFFFF]">Ref: {r}</p>
                  ))}
                </div>
              )}

              {(activeReport.qualityNotes.length > 0 || activeReport.reliabilitySignals.length > 0) && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">Quality &amp; Reliability Signals</p>
                  {activeReport.qualityNotes.map((q, i) => (
                    <p key={`q_${i}`} className="text-[11px] text-[var(--text-secondary)]">• {q}</p>
                  ))}
                  {activeReport.reliabilitySignals.map((s, i) => (
                    <p key={`s_${i}`} className="text-[11px] text-[#FFFFFF]">✓ {s}</p>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
