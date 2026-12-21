import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Copy,
  Download,
  Eraser,
  FolderOpen,
  Highlighter,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  PenTool,
  Plus,
  Printer,
  Redo2,
  Save,
  Sparkles,
  Square,
  Trash2,
  Type as TypeIcon,
  Undo2,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { sendAssistantChat } from '../lib/aiClient';

type DrawTool = 'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'circle' | 'arrow' | 'text';
type BoardBg = 'dark' | 'dots' | 'grid' | 'light';

interface Point {
  x: number;
  y: number;
}

interface BoardStroke {
  id: string;
  tool: DrawTool;
  color: string;
  size: number;
  points: Point[];
  text?: string;
}

interface BoardPage {
  id: string;
  name: string;
  strokes: BoardStroke[];
}

interface SavedWhiteboard {
  id: string;
  title: string;
  bg: BoardBg;
  pages: BoardPage[];
  updatedAtMs: number;
}

const COLORS = [
  { id: 'white', hex: '#FFFFFF', label: 'Pure White' },
  { id: 'light', hex: '#D0D0D0', label: 'Light Grey' },
  { id: 'grey', hex: '#808080', label: 'Neutral Grey' },
  { id: 'border', hex: '#303030', label: 'Border Grey' },
  { id: 'black', hex: '#000000', label: 'Pure Black' },
];

const CANVAS_W = 1280;
const CANVAS_H = 720;

function makePage(index: number): BoardPage {
  return {
    id: `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: `Page ${index}`,
    strokes: [],
  };
}

function drawBackground(ctx: CanvasRenderingContext2D, bg: BoardBg) {
  ctx.save();
  ctx.fillStyle = bg === 'light' ? '#FFFFFF' : '#0A0A0A';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  if (bg === 'dots') {
    ctx.fillStyle = 'rgba(208, 208, 208, 0.24)';
    for (let x = 28; x < CANVAS_W; x += 32) {
      for (let y = 28; y < CANVAS_H; y += 32) {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (bg === 'grid') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= CANVAS_W; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
      ctx.stroke();
    }
    for (let y = 0; y <= CANVAS_H; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderStroke(ctx: CanvasRenderingContext2D, stroke: BoardStroke, bg: BoardBg) {
  if (stroke.points.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.tool === 'text' && stroke.text) {
    const p = stroke.points[0];
    ctx.font = `600 ${Math.max(16, stroke.size * 4)}px "DM Sans", system-ui, sans-serif`;
    ctx.fillStyle = stroke.color;
    ctx.fillText(stroke.text, p.x, p.y);
    ctx.restore();
    return;
  }

  if (stroke.tool === 'eraser') {
    ctx.strokeStyle = bg === 'light' ? '#FFFFFF' : '#0A0A0A';
    ctx.lineWidth = Math.max(14, stroke.size * 3.5);
  } else if (stroke.tool === 'highlighter') {
    ctx.strokeStyle = stroke.color;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = Math.max(16, stroke.size * 3.8);
  } else {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
  }

  const start = stroke.points[0];
  const end = stroke.points[stroke.points.length - 1];

  if (stroke.tool === 'pen' || stroke.tool === 'highlighter' || stroke.tool === 'eraser') {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    if (stroke.points.length === 1) {
      ctx.lineTo(start.x + 0.1, start.y + 0.1);
    }
    ctx.stroke();
  } else if (stroke.tool === 'line') {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  } else if (stroke.tool === 'rect') {
    ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
  } else if (stroke.tool === 'circle') {
    const rx = Math.abs(end.x - start.x) / 2;
    const ry = Math.abs(end.y - start.y) / 2;
    const cx = (start.x + end.x) / 2;
    const cy = (start.y + end.y) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (stroke.tool === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const headLen = Math.max(12, stroke.size * 3.4);
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - headLen * Math.cos(angle - Math.PI / 6), end.y - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - headLen * Math.cos(angle + Math.PI / 6), end.y - headLen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  }

  ctx.restore();
}

export function WhiteboardStudioView() {
  const { activeUid, studentClass, profile, offlineMode, awardXp } = useStudy();
  const storageKey = `scarvex_whiteboards_v1_${activeUid || 'guest'}`;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [boardId, setBoardId] = useState<string>(() => `wb_${Date.now().toString(36)}`);
  const [boardTitle, setBoardTitle] = useState('Physics & Math Study Board');
  const [bg, setBg] = useState<BoardBg>('dots');
  const [pages, setPages] = useState<BoardPage[]>(() => [makePage(1)]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [redoStack, setRedoStack] = useState<Record<string, BoardStroke[]>>({});

  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState('#FFFFFF');
  const [size, setSize] = useState(4);
  const [isDrawing, setIsDrawing] = useState(false);
  const [draftStroke, setDraftStroke] = useState<BoardStroke | null>(null);
  const [textModal, setTextModal] = useState<{ x: number; y: number; value: string } | null>(null);

  const [presentationMode, setPresentationMode] = useState(false);
  const [savedBoards, setSavedBoards] = useState<SavedWhiteboard[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // AI Explain Board state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const currentPage = pages[activePageIdx] ?? pages[0];

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedWhiteboard[];
        if (Array.isArray(parsed)) setSavedBoards(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey]);

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentPage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawBackground(ctx, bg);
    for (const s of currentPage.strokes) {
      renderStroke(ctx, s, bg);
    }
    if (draftStroke) {
      renderStroke(ctx, draftStroke, bg);
    }
  }, [bg, currentPage, draftStroke]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / Math.max(1, rect.width);
    const scaleY = CANVAS_H / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (tool === 'text') {
      setTextModal({ x: pt.x, y: pt.y, value: '' });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDrawing(true);
    setDraftStroke({
      id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color,
      size,
      points: [pt],
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !draftStroke) return;
    const pt = getCanvasPoint(e);
    setDraftStroke((prev) => {
      if (!prev) return null;
      if (prev.tool === 'pen' || prev.tool === 'highlighter' || prev.tool === 'eraser') {
        return { ...prev, points: [...prev.points, pt] };
      }
      return { ...prev, points: [prev.points[0], pt] };
    });
  };

  const commitStroke = (stroke: BoardStroke) => {
    setPages((prev) =>
      prev.map((pg, idx) => (idx === activePageIdx ? { ...pg, strokes: [...pg.strokes, stroke] } : pg)),
    );
    setRedoStack((prev) => ({ ...prev, [currentPage.id]: [] }));
  };

  const handlePointerUp = () => {
    if (!isDrawing || !draftStroke) return;
    setIsDrawing(false);
    commitStroke(draftStroke);
    setDraftStroke(null);
  };

  const handlePlaceText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textModal || !textModal.value.trim()) {
      setTextModal(null);
      return;
    }
    commitStroke({
      id: `txt_${Date.now().toString(36)}`,
      tool: 'text',
      color,
      size,
      points: [{ x: textModal.x, y: textModal.y }],
      text: textModal.value.trim().slice(0, 160),
    });
    setTextModal(null);
  };

  const handleUndo = () => {
    if (!currentPage || currentPage.strokes.length === 0) return;
    const removed = currentPage.strokes[currentPage.strokes.length - 1];
    setPages((prev) =>
      prev.map((pg, idx) =>
        idx === activePageIdx ? { ...pg, strokes: pg.strokes.slice(0, -1) } : pg,
      ),
    );
    setRedoStack((prev) => ({
      ...prev,
      [currentPage.id]: [...(prev[currentPage.id] ?? []), removed],
    }));
  };

  const handleRedo = () => {
    if (!currentPage) return;
    const stack = redoStack[currentPage.id] ?? [];
    if (stack.length === 0) return;
    const restored = stack[stack.length - 1];
    setRedoStack((prev) => ({
      ...prev,
      [currentPage.id]: stack.slice(0, -1),
    }));
    setPages((prev) =>
      prev.map((pg, idx) =>
        idx === activePageIdx ? { ...pg, strokes: [...pg.strokes, restored] } : pg,
      ),
    );
  };

  const handleClearPage = () => {
    setPages((prev) =>
      prev.map((pg, idx) => (idx === activePageIdx ? { ...pg, strokes: [] } : pg)),
    );
    setRedoStack((prev) => ({ ...prev, [currentPage.id]: [] }));
  };

  const handleAddPage = () => {
    const nextPage = makePage(pages.length + 1);
    setPages((prev) => [...prev, nextPage]);
    setActivePageIdx(pages.length);
  };

  const handleDuplicatePage = () => {
    if (!currentPage) return;
    const copy: BoardPage = {
      id: `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${currentPage.name} (Copy)`,
      strokes: currentPage.strokes.map((s) => ({ ...s, points: [...s.points] })),
    };
    setPages((prev) => [...prev, copy]);
    setActivePageIdx(pages.length);
  };

  const handleDeletePage = () => {
    if (pages.length <= 1) {
      handleClearPage();
      return;
    }
    setPages((prev) => prev.filter((_, idx) => idx !== activePageIdx));
    setActivePageIdx((idx) => Math.max(0, idx - 1));
  };

  const handleSaveBoard = () => {
    const entry: SavedWhiteboard = {
      id: boardId,
      title: boardTitle.trim() || 'Untitled Study Board',
      bg,
      pages,
      updatedAtMs: Date.now(),
    };
    const next = [entry, ...savedBoards.filter((b) => b.id !== boardId)].slice(0, 20);
    setSavedBoards(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${boardTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'scarvex-whiteboard'}-p${activePageIdx + 1}.png`;
    a.click();
  };

  const handlePrintPdf = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const printFrame = document.createElement('iframe');
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    document.body.appendChild(printFrame);
    const doc = printFrame.contentDocument;
    if (!doc) {
      document.body.removeChild(printFrame);
      return;
    }
    doc.title = boardTitle;
    const styleEl = doc.createElement('style');
    styleEl.textContent =
      'body{margin:0;padding:24px;font-family:system-ui,sans-serif;background:#FFFFFF;color:#141414}img{width:100%;border-radius:10px;border:1px solid #D0D0D0}h2{margin:0 0 12px;font-size:18px}';
    doc.head.appendChild(styleEl);
    const heading = doc.createElement('h2');
    heading.textContent = `${boardTitle} — ${currentPage.name}`;
    const img = doc.createElement('img');
    img.src = dataUrl;
    img.alt = boardTitle;
    doc.body.replaceChildren(heading, img);
    printFrame.contentWindow?.focus();
    printFrame.contentWindow?.print();
    window.setTimeout(() => {
      if (printFrame.parentNode) document.body.removeChild(printFrame);
    }, 1500);
  };

  const handleExplainBoardWithAi = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
      const res = await sendAssistantChat({
        message:
          aiPrompt.trim() ||
          'Examine this student whiteboard diagram, equations, or handwritten notes. Explain the concept step by step, solve any equations shown, and highlight key takeaways.',
        mode: 'explainer',
        language: profile?.preferredLanguage || 'English',
        studentClass,
        history: [],
        image: {
          name: `${boardTitle}-page-${activePageIdx + 1}.png`,
          mimeType: 'image/png',
          data: base64,
          previewUrl: dataUrl,
        },
        offlineMode,
      });
      setAiOutput(res.reply);
      await awardXp(20);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to analyze whiteboard with AI.');
    } finally {
      setAiBusy(false);
    }
  };

  const TOOLS: { id: DrawTool; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'pen', label: 'Pen', icon: PenTool },
    { id: 'highlighter', label: 'Highlight', icon: Highlighter },
    { id: 'eraser', label: 'Eraser', icon: Eraser },
    { id: 'line', label: 'Line', icon: Minus },
    { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
    { id: 'rect', label: 'Box', icon: Square },
    { id: 'circle', label: 'Circle', icon: Circle },
    { id: 'text', label: 'Text', icon: TypeIcon },
  ];

  return (
    <div
      className={
        presentationMode
          ? 'fixed inset-0 z-50 bg-[#111111] p-3 sm:p-5 flex flex-col gap-3 overflow-y-auto'
          : 'space-y-4'
      }
    >
      {/* Top Toolbar */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              value={boardTitle}
              onChange={(e) => setBoardTitle(e.target.value)}
              maxLength={80}
              aria-label="Whiteboard title"
              className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] font-display text-sm font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF] w-60"
            />
            <button
              type="button"
              onClick={handleSaveBoard}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5 text-[#D0D0D0]" />
              {savedNotice ? 'Saved!' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setShowSavedDrawer((v) => !v)}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#D0D0D0]" />
              Boards ({savedBoards.length})
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!currentPage || currentPage.strokes.length === 0}
              title="Undo"
              className="min-h-[36px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={(redoStack[currentPage?.id ?? ''] ?? []).length === 0}
              title="Redo"
              className="min-h-[36px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Redo2 className="w-3.5 h-3.5" />
              Redo
            </button>
            <button
              type="button"
              onClick={handleClearPage}
              className="min-h-[36px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[#D0D0D0] hover:border-[#52525B] inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              className="min-h-[36px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#52525B] inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
              PNG
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="min-h-[36px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#52525B] inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5 text-[#D0D0D0]" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => setPresentationMode((v) => !v)}
              className="min-h-[36px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {presentationMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {presentationMode ? 'Exit Present' : 'Present'}
            </button>
          </div>
        </div>

        {/* Drawing Tools, Colors, Size & Background Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[var(--border-hairline)]">
          <div className="flex items-center gap-1 flex-wrap">
            {TOOLS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                    tool === t.id
                      ? 'bg-[#FFFFFF] text-[#000000]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={c.label}
                  onClick={() => setColor(c.hex)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    color === c.hex ? 'border-[#FFFFFF] scale-110' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="font-mono">{size}px</span>
              <input
                type="range"
                min={2}
                max={18}
                value={size}
                aria-label="Brush thickness"
                onChange={(e) => setSize(Number(e.target.value))}
                className="w-20 accent-[#FFFFFF]"
              />
            </div>

            <select
              value={bg}
              onChange={(e) => {
                const nextBg = e.target.value as BoardBg;
                setBg(nextBg);
                if (nextBg === 'light' && color === '#FFFFFF') setColor('#141414');
                if (nextBg !== 'light' && color === '#141414') setColor('#FFFFFF');
              }}
              aria-label="Board background style"
              className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              <option value="dots">Obsidian Dots</option>
              <option value="grid">Graph Grid</option>
              <option value="dark">Pure Dark</option>
              <option value="light">Whiteboard Light</option>
            </select>
          </div>
        </div>

        {/* Saved Boards Picker */}
        {showSavedDrawer && (
          <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Saved Whiteboards</span>
              <button
                type="button"
                onClick={() => {
                  setBoardId(`wb_${Date.now().toString(36)}`);
                  setBoardTitle('New Study Board');
                  setPages([makePage(1)]);
                  setActivePageIdx(0);
                  setShowSavedDrawer(false);
                }}
                className="text-xs text-[#D0D0D0] hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                New Blank Board
              </button>
            </div>
            {savedBoards.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No saved boards yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {savedBoards.map((b) => (
                  <div
                    key={b.id}
                    className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setBoardId(b.id);
                        setBoardTitle(b.title);
                        setBg(b.bg);
                        setPages(b.pages.length > 0 ? b.pages : [makePage(1)]);
                        setActivePageIdx(0);
                        setShowSavedDrawer(false);
                      }}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{b.title}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {b.pages.length} page{b.pages.length === 1 ? '' : 's'} ·{' '}
                        {new Date(b.updatedAtMs).toLocaleDateString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete board"
                      onClick={() => {
                        const next = savedBoards.filter((x) => x.id !== b.id);
                        setSavedBoards(next);
                        try {
                          localStorage.setItem(storageKey, JSON.stringify(next));
                        } catch {
                          // ignore
                        }
                      }}
                      className="p-1.5 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Interactive Canvas Stage */}
      <div className="relative rounded-2xl border border-[var(--border-hairline)] bg-[#111111] overflow-hidden">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full aspect-[16/9] max-h-[68vh] block touch-none cursor-crosshair"
        />

        {textModal && (
          <form
            onSubmit={handlePlaceText}
            className="absolute inset-x-4 bottom-4 sm:left-1/2 sm:-translate-x-1/2 sm:w-96 p-3 rounded-xl bg-[var(--bg-surface)] border border-[#808080] shadow-2xl flex items-center gap-2"
          >
            <input
              autoFocus
              value={textModal.value}
              onChange={(e) => setTextModal({ ...textModal, value: e.target.value })}
              placeholder="Type board label or equation..."
              className="flex-1 min-h-[36px] px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              className="min-h-[36px] px-3 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold"
            >
              Place
            </button>
            <button
              type="button"
              onClick={() => setTextModal(null)}
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>

      {/* Multi-Page Bar & AI Explain Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Multi-page Controls */}
        <div className="lg:col-span-5 p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Board Pages ({pages.length})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleAddPage}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Page
              </button>
              <button
                type="button"
                onClick={handleDuplicatePage}
                title="Duplicate current page"
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={handleDeletePage}
                title="Delete current page"
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[#D0D0D0] inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {pages.map((pg, idx) => (
              <button
                key={pg.id}
                type="button"
                onClick={() => setActivePageIdx(idx)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors ${
                  idx === activePageIdx
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pg.name} ({pg.strokes.length})
              </button>
            ))}
          </div>
        </div>

        {/* AI Explain Board Assistant */}
        <div className="lg:col-span-7 p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Ask AI to solve or explain what is drawn on this board..."
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => void handleExplainBoardWithAi()}
              className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {aiBusy ? 'Analyzing Board...' : 'AI Explain Board'}
            </button>
          </div>
          {aiError && <p className="text-xs text-[#D0D0D0]">{aiError}</p>}
          {aiOutput && (
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto">
              {aiOutput}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
