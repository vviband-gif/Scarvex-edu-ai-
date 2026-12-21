import React, { useMemo, useState } from 'react';
import {
  Bold,
  BookmarkPlus,
  Bot,
  Code,
  Download,
  ExternalLink,
  Film,
  Folder,
  Globe,
  Heading1,
  Heading2,
  Highlighter,
  History,
  Image as ImageIcon,
  Italic,
  List,
  Loader2,
  PenTool,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Table,
  Trash2,
  Underline,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  exportNotebookContentToDocx,
  exportNotebookContentToPdf,
  makeNotebookId,
} from '../../lib/notebookStore';
import { sanitizeExternalHttpUrl } from '../../lib/safeUrl';
import type {
  AdvancedToolOutputItem,
  NotebookNoteItem,
  NotebookSource,
  VideoLessonPayload,
  WebResearchItem,
} from '../../types/notebooks';

// ==================== WRITING & MULTILINGUAL MODES (MODULES 8 & 12) ====================
const WRITING_MODES: Array<{ id: string; label: string; group: 'Draft' | 'Edit' | 'Multilingual' }> = [
  { id: 'essay', label: 'Academic Essay', group: 'Draft' },
  { id: 'report', label: 'Structured Report', group: 'Draft' },
  { id: 'assignment_outline', label: 'Assignment Outline', group: 'Draft' },
  { id: 'research_proposal', label: 'Research Proposal', group: 'Draft' },
  { id: 'chapter_notes', label: 'Chapter Notes', group: 'Draft' },
  { id: 'structured_doc', label: 'Structured Document', group: 'Draft' },
  { id: 'table_generator', label: 'Table Generator', group: 'Draft' },
  { id: 'grammar', label: 'Grammar & Mechanics', group: 'Edit' },
  { id: 'clarity', label: 'Clarity & Flow', group: 'Edit' },
  { id: 'paraphrase', label: 'Academic Paraphrase', group: 'Edit' },
  { id: 'vocabulary', label: 'Vocabulary Upgrade', group: 'Edit' },
  { id: 'academic_tone', label: 'Academic Tone', group: 'Edit' },
  { id: 'proofread', label: 'Proofread & Audit', group: 'Edit' },
  { id: 'translate_doc', label: 'Document Translation', group: 'Multilingual' },
  { id: 'regional_summary', label: 'Regional Summary', group: 'Multilingual' },
  { id: 'bilingual_notes', label: 'Bilingual Notes', group: 'Multilingual' },
  { id: 'vocab_translation', label: 'Vocab Translation Table', group: 'Multilingual' },
];

const WRITING_LANGUAGES = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Tamil',
  'Telugu',
  'Bengali',
  'Arabic',
  'Korean',
  'Mandarin',
];

function downloadMarkdownFile(title: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase() || 'note'}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ==================== NOTEBOOK NOTES + AI WRITING STUDIO + VIDEO STORYBOARD ====================
interface NotebookNotesPanelProps {
  notebookTitle: string;
  sources: NotebookSource[];
  notes: NotebookNoteItem[];
  videoLesson: VideoLessonPayload | null;
  defaultLanguage?: string;
  defaultCitationStyle?: 'APA' | 'MLA' | 'IEEE' | 'Chicago';
  onSaveNotes: (next: NotebookNoteItem[]) => Promise<void>;
  onSaveVideoLesson: (lesson: VideoLessonPayload) => Promise<void>;
  onAwardXp: () => void;
}

export function NotebookNotesPanel({
  notebookTitle,
  sources,
  notes,
  videoLesson,
  defaultLanguage = 'English',
  defaultCitationStyle = 'APA',
  onSaveNotes,
  onSaveVideoLesson,
  onAwardXp,
}: NotebookNotesPanelProps) {
  const [subMode, setSubMode] = useState<'notes' | 'writing' | 'video'>('notes');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(notes[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [showHistory, setShowHistory] = useState(false);

  // Module 8 & 12: AI Writing & Multilingual Studio state
  const [writeMode, setWriteMode] = useState('essay');
  const [writeInput, setWriteInput] = useState('');
  const [writeLang, setWriteLang] = useState(defaultLanguage || 'English');
  const [writeCitation, setWriteCitation] = useState<'APA' | 'MLA' | 'IEEE' | 'Chicago'>(defaultCitationStyle);
  const [writingBusy, setWritingBusy] = useState(false);
  const [writingErr, setWritingErr] = useState<string | null>(null);
  const [writingResult, setWritingResult] = useState<{ title: string; markdown: string; notes?: string } | null>(null);

  // Video Learning Studio State
  const [genVideo, setGenVideo] = useState(false);
  const [videoErr, setVideoErr] = useState<string | null>(null);
  const [narratingScene, setNarratingScene] = useState<number | null>(null);

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );

  const folders = useMemo(() => {
    const s = new Set<string>(['All', 'General', 'AI Saved', 'Writing Studio', 'Citations']);
    notes.forEach((n) => {
      if (n.folder) s.add(n.folder);
    });
    return Array.from(s);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .filter((n) => folderFilter === 'All' || n.folder === folderFilter)
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q),
      )
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAtMs - a.updatedAtMs);
  }, [notes, search, folderFilter]);

  const activeNote = notes.find((n) => n.id === activeNoteId) || filteredNotes[0] || null;

  const createNote = (title = 'Untitled Study Note', content = '# Key Concepts\n\n- ', folder?: string) => {
    const fresh: NotebookNoteItem = {
      id: makeNotebookId('nt'),
      title,
      folder: folder || (folderFilter === 'All' ? 'General' : folderFilter),
      pinned: false,
      content,
      versionHistory: [],
      updatedAtMs: Date.now(),
    };
    const next = [fresh, ...notes];
    setActiveNoteId(fresh.id);
    void onSaveNotes(next);
  };

  const patchActiveNote = (patch: Partial<NotebookNoteItem>) => {
    if (!activeNote) return;
    const next = notes.map((n) =>
      n.id === activeNote.id ? { ...n, ...patch, updatedAtMs: Date.now() } : n,
    );
    void onSaveNotes(next);
  };

  const saveVersionSnapshot = () => {
    if (!activeNote) return;
    const hist = [
      { savedAtMs: Date.now(), content: activeNote.content },
      ...(activeNote.versionHistory || []),
    ].slice(0, 12);
    patchActiveNote({ versionHistory: hist });
  };

  const appendFormatting = (snippet: string) => {
    if (!activeNote) return;
    patchActiveNote({ content: `${activeNote.content}${activeNote.content.endsWith('\n') ? '' : '\n'}${snippet}` });
  };

  const handleRunWritingStudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (writingBusy) return;
    setWritingBusy(true);
    setWritingErr(null);
    try {
      const resp = await fetch('/api/notebooks/writing-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: writeMode,
          topicOrDraft: writeInput.trim(),
          targetLanguage: writeLang,
          citationStyle: writeCitation,
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.markdown) {
        throw new Error(json?.error || 'Writing studio request failed.');
      }
      setWritingResult({
        title: String(json.title || 'SCARVEX Document'),
        markdown: String(json.markdown),
        notes: typeof json.notes === 'string' ? json.notes : '',
      });
      onAwardXp();
    } catch (err) {
      setWritingErr(err instanceof Error ? err.message : 'Unable to generate document.');
    } finally {
      setWritingBusy(false);
    }
  };

  const handleGenerateVideoLesson = async () => {
    if (selectedSources.length === 0 || genVideo) return;
    setGenVideo(true);
    setVideoErr(null);
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'video_lesson',
          notebookTitle,
          language: writeLang,
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !Array.isArray(json?.data?.scenes)) {
        throw new Error(json?.error || 'Unable to generate video lesson blueprint.');
      }
      await onSaveVideoLesson(json.data as VideoLessonPayload);
      onAwardXp();
    } catch (err) {
      setVideoErr(err instanceof Error ? err.message : 'Video lesson generation failed.');
    } finally {
      setGenVideo(false);
    }
  };

  const narrateScene = async (sceneNumber: number, script: string) => {
    setNarratingScene(sceneNumber);
    try {
      const resp = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: script.slice(0, 1400), voiceName: 'Kore' }),
      });
      const json = await resp.json().catch(() => ({}));
      if (resp.ok && json?.audioBase64) {
        const mime =
          typeof json.mimeType === 'string' && /^audio\/(wav|mpeg|mp3|ogg|webm|aac|flac)$/i.test(json.mimeType)
            ? json.mimeType
            : 'audio/wav';
        const b64 = String(json.audioBase64).replace(/[^A-Za-z0-9+/=]/g, '');
        const audio = new Audio(`data:${mime};base64,${b64}`);
        audio.onended = () => setNarratingScene(null);
        audio.onerror = () => setNarratingScene(null);
        await audio.play();
        return;
      }
    } catch {
      // browser fallback
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(script);
      utt.onend = () => setNarratingScene(null);
      window.speechSynthesis.speak(utt);
    } else {
      setNarratingScene(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSubMode('notes')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap ${
              subMode === 'notes' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Notebook Notes ({notes.length})
          </button>
          <button
            type="button"
            onClick={() => setSubMode('writing')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 ${
              subMode === 'writing' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            AI Writing &amp; Multilingual Studio
          </button>
          <button
            type="button"
            onClick={() => setSubMode('video')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 ${
              subMode === 'video' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            AI Video Storyboards
          </button>
        </div>
      </div>

      {/* MODE 1: NOTEBOOK NOTES + VERSION HISTORY + DOCX/PDF/MD EXPORT */}
      {subMode === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search notes..."
                  className="w-full min-h-[34px] pl-8 pr-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <button
                type="button"
                onClick={() => createNote()}
                className="min-h-[34px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {folders.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFolderFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap border ${
                    folderFilter === f
                      ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 max-h-[440px] overflow-y-auto">
              {filteredNotes.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-6">
                  Create a note or save any AI response or cited source passage here.
                </p>
              ) : (
                filteredNotes.map((n) => (
                  <div
                    key={n.id}
                    className={`p-2.5 rounded-xl border flex items-start justify-between gap-2 transition-colors ${
                      activeNote?.id === n.id
                        ? 'bg-[#181818] border-[#808080]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNoteId(n.id);
                        setShowHistory(false);
                      }}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate flex items-center gap-1">
                        {n.pinned && <Pin className="w-3 h-3 text-[#D0D0D0] shrink-0" />}
                        {n.title}
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)] mt-0.5 font-mono">
                        {n.folder} · {new Date(n.updatedAtMs).toLocaleDateString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onSaveNotes(notes.filter((x) => x.id !== n.id))}
                      aria-label="Delete note"
                      className="p-1 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3 min-h-[500px]">
            {!activeNote ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2">
                <p className="text-sm font-medium text-[var(--text-primary)]">Select or create a notebook note</p>
                <button
                  type="button"
                  onClick={() => createNote()}
                  className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold"
                >
                  + Create First Note
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <input
                    value={activeNote.title}
                    onChange={(e) => patchActiveNote({ title: e.target.value })}
                    className="flex-1 min-w-[200px] bg-transparent font-display text-lg font-semibold text-[var(--text-primary)] focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="flex items-center gap-1 px-2 min-h-[32px] rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                      <Folder className="w-3 h-3 text-[#D0D0D0]" />
                      <input
                        value={activeNote.folder}
                        onChange={(e) => patchActiveNote({ folder: e.target.value })}
                        className="w-24 bg-transparent text-[11px] text-[var(--text-primary)] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setWriteInput(activeNote.content);
                        setWriteMode('clarity');
                        setSubMode('writing');
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] inline-flex items-center gap-1"
                    >
                      <PenTool className="w-3 h-3" />
                      Polish AI
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        saveVersionSnapshot();
                        setShowHistory((s) => !s);
                      }}
                      title="Save snapshot & view version history"
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] inline-flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5 text-[#D0D0D0]" />
                      Versions ({(activeNote.versionHistory || []).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => patchActiveNote({ pinned: !activeNote.pinned })}
                      className={`p-2 rounded-lg border ${
                        activeNote.pinned
                          ? 'bg-[#222222] border-[#808080] text-[#D0D0D0]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                      }`}
                      title="Pin note"
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void exportNotebookContentToPdf(
                          activeNote.title,
                          `SCARVEX AI NOTEBOOKS · ${notebookTitle}`,
                          activeNote.content,
                        )
                      }
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3 text-[#D0D0D0]" />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportNotebookContentToDocx(
                          activeNote.title,
                          `SCARVEX AI NOTEBOOKS · ${notebookTitle}`,
                          activeNote.content,
                        )
                      }
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3 text-[#D0D0D0]" />
                      DOCX
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadMarkdownFile(activeNote.title, activeNote.content)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                    >
                      MD
                    </button>
                  </div>
                </div>

                {showHistory && (
                  <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#FFFFFF]">
                      <span>Note Version History (Snapshot saved)</span>
                      <button type="button" onClick={() => setShowHistory(false)} className="text-[var(--text-muted)]">
                        Close
                      </button>
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {(activeNote.versionHistory || []).map((v, vi) => (
                        <div
                          key={vi}
                          className="flex items-center justify-between gap-2 text-xs p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
                        >
                          <span className="text-[var(--text-secondary)] truncate">
                            {new Date(v.savedAtMs).toLocaleString()} · {v.content.slice(0, 50)}…
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              patchActiveNote({ content: v.content });
                              setShowHistory(false);
                            }}
                            className="text-[#D0D0D0] hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1 flex-wrap p-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                  {[
                    { icon: Heading1, label: 'H1', snip: '# Heading\n' },
                    { icon: Heading2, label: 'H2', snip: '## Subheading\n' },
                    { icon: Bold, label: 'Bold', snip: '**bold text** ' },
                    { icon: Italic, label: 'Italic', snip: '*italic text* ' },
                    { icon: Underline, label: 'Underline', snip: '<u>underlined</u> ' },
                    { icon: Highlighter, label: 'Highlight', snip: '==key highlight== ' },
                    { icon: List, label: 'Bullet', snip: '- List item\n' },
                    { icon: Table, label: 'Table', snip: '\n| Concept | Definition |\n| --- | --- |\n| Term | Meaning |\n' },
                    { icon: Code, label: 'Code', snip: '\n```\n// code or formula\n```\n' },
                    { icon: ImageIcon, label: 'Image', snip: '![Diagram description](https://)\n' },
                  ].map((tool) => (
                    <button
                      key={tool.label}
                      type="button"
                      title={tool.label}
                      onClick={() => appendFormatting(tool.snip)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[#FFFFFF] transition-colors"
                    >
                      <tool.icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                  <span className="ml-auto text-[10px] font-mono text-[var(--text-muted)] pr-1">
                    Auto-saved
                  </span>
                </div>

                <textarea
                  value={activeNote.content}
                  onChange={(e) => patchActiveNote({ content: e.target.value })}
                  rows={16}
                  placeholder="Write structured study notes, tables, formulas, or save AI explanations..."
                  className="flex-1 w-full p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm font-sans text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[#FFFFFF] resize-none"
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: AI WRITING & MULTILINGUAL DOCUMENT STUDIO (MODULES 8 & 12) */}
      {subMode === 'writing' && (
        <div className="space-y-4">
          <form
            onSubmit={handleRunWritingStudio}
            className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">
                  AI Writing, Editing &amp; Multilingual Document Studio
                </p>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Draft essays, reports, proposals, polish drafts, or build bilingual study materials
                </h3>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={writeLang}
                  onChange={(e) => setWriteLang(e.target.value)}
                  className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  {WRITING_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      Language: {l}
                    </option>
                  ))}
                </select>
                <select
                  value={writeCitation}
                  onChange={(e) => setWriteCitation(e.target.value as 'APA' | 'MLA' | 'IEEE' | 'Chicago')}
                  className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  {(['APA', 'MLA', 'IEEE', 'Chicago'] as const).map((cs) => (
                    <option key={cs} value={cs}>
                      Style: {cs}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {WRITING_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setWriteMode(m.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs border transition-colors ${
                    writeMode === m.id
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-medium'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="text-[9px] font-mono uppercase opacity-70 mr-1">{m.group}</span>
                  {m.label}
                </button>
              ))}
            </div>

            <textarea
              value={writeInput}
              onChange={(e) => setWriteInput(e.target.value)}
              rows={5}
              placeholder="Enter an essay topic, assignment prompt, or paste your draft to proofread, paraphrase, or translate (automatically grounded in your active notebook sources)..."
              className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-[var(--text-muted)]">
                Grounded in {selectedSources.length} active source{selectedSources.length === 1 ? '' : 's'}
              </span>
              <button
                type="submit"
                disabled={writingBusy || (!writeInput.trim() && selectedSources.length === 0)}
                className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {writingBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PenTool className="w-3.5 h-3.5" />}
                {writingBusy ? 'Generating Document...' : 'Run Writing Studio'}
              </button>
            </div>
          </form>

          {writingErr && (
            <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
              {writingErr}
            </div>
          )}

          {writingResult && (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {writingResult.title}
                  </h4>
                  {writingResult.notes && (
                    <p className="text-[11px] text-[#FFFFFF] mt-0.5">{writingResult.notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      createNote(writingResult.title, writingResult.markdown, 'Writing Studio');
                      setSubMode('notes');
                    }}
                    className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-medium inline-flex items-center gap-1"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save as Note
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportNotebookContentToDocx(
                        writingResult.title,
                        `SCARVEX Writing Studio · ${notebookTitle}`,
                        writingResult.markdown,
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        writingResult.title,
                        `SCARVEX Writing Studio · ${notebookTitle}`,
                        writingResult.markdown,
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadMarkdownFile(writingResult.title, writingResult.markdown)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                  >
                    MD
                  </button>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {writingResult.markdown}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: AI VIDEO LEARNING STUDIO */}
      {subMode === 'video' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">
                AI Video Learning &amp; Storyboard Studio
              </p>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Scene-by-scene scripts, visual storyboards, slides, timed subtitles &amp; AI voice narration
              </h3>
            </div>
            <button
              type="button"
              disabled={genVideo || selectedSources.length === 0}
              onClick={() => void handleGenerateVideoLesson()}
              className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {genVideo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
              {videoLesson ? 'Regenerate Lesson' : 'Create Video Lesson'}
            </button>
          </div>

          {videoErr && (
            <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
              {videoErr}
            </div>
          )}

          {!videoLesson ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-14 text-center space-y-2">
              <Film className="w-8 h-8 text-[#D0D0D0] mx-auto" />
              <p className="text-sm font-medium text-[var(--text-primary)]">No video lesson storyboard yet</p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Generate chapter-based educational lesson scripts with scene storyboards, subtitle tracks, and live voice narration.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    {videoLesson.title}
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)]">{videoLesson.summary}</p>
                </div>
                <span className="text-xs font-mono text-[#D0D0D0]">
                  ~{videoLesson.estimatedDurationMin} min · {videoLesson.scenes.length} scenes
                </span>
              </div>

              {videoLesson.scenes.map((sc) => (
                <div
                  key={sc.sceneNumber}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-[#222222] text-[#FFFFFF] font-mono text-[11px]">
                        Scene {sc.sceneNumber} · {sc.timestamp}
                      </span>
                      <h5 className="text-sm font-semibold text-[var(--text-primary)]">{sc.chapter}</h5>
                    </div>
                    <button
                      type="button"
                      onClick={() => void narrateScene(sc.sceneNumber, sc.narrationScript)}
                      className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      {narratingScene === sc.sceneNumber ? 'Narrating...' : 'Play Narration'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                      <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">Visual Storyboard &amp; Slides</p>
                      <p className="text-[var(--text-secondary)]">{sc.visualStoryboard}</p>
                      <ul className="space-y-1 text-[var(--text-primary)] pt-1">
                        {(sc.slideBullets || []).map((b, i) => (
                          <li key={i}>• {b}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
                      <div>
                        <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">Voice Narration Script</p>
                        <p className="text-[var(--text-primary)] leading-relaxed mt-1">{sc.narrationScript}</p>
                      </div>
                      {sc.subtitles?.length > 0 && (
                        <div className="pt-2 border-t border-[var(--border-hairline)]">
                          <p className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Subtitles</p>
                          <p className="text-[11px] text-[var(--text-secondary)] italic mt-0.5">
                            {sc.subtitles.join(' / ')}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ==================== MODULE 2 (DEEP RESEARCH) + MODULE 15 (15 AI AGENTS) + 20 STUDY TOOLS ====================
const DEEP_RESEARCH_MODES: Array<{ id: string; label: string }> = [
  { id: 'deep_research', label: 'Deep Multi-Source Research' },
  { id: 'research_questions', label: 'Research Questions' },
  { id: 'hypothesis', label: 'Hypothesis Generator' },
  { id: 'research_gaps', label: 'Research Gaps' },
  { id: 'argument_analysis', label: 'Argument Analysis' },
  { id: 'evidence_comparison', label: 'Evidence Comparison' },
  { id: 'fact_verification', label: 'Fact Verification' },
  { id: 'conflicting_info', label: 'Conflicting Info Detector' },
  { id: 'research_timeline', label: 'Research Timeline' },
  { id: 'methodology', label: 'Methodology Explainer' },
  { id: 'academic_dictionary', label: 'Academic Dictionary' },
  { id: 'paper_summarizer', label: 'Paper Summarizer' },
  { id: 'literature_review', label: 'Literature Review' },
  { id: 'citation_formatter', label: 'Citation Formatter' },
  { id: 'bibliography', label: 'Annotated Bibliography' },
  { id: 'research_report', label: 'Research Report' },
  { id: 'refine_question', label: 'Refine Research Question' },
  { id: 'topic_relationships', label: 'Topic Relationships' },
];

const SPECIALIZED_AGENTS: Array<{ id: string; label: string; role: string }> = [
  { id: 'research_agent', label: 'Research Agent', role: 'Deep inquiry & synthesis' },
  { id: 'study_agent', label: 'Study Agent', role: 'Active recall & mastery' },
  { id: 'document_analyst', label: 'Document Analyst', role: 'Structure, data & gaps' },
  { id: 'exam_prep_agent', label: 'Exam Prep Agent', role: 'High-yield exam drills' },
  { id: 'lecture_assistant', label: 'Lecture Assistant', role: 'Cornell notes & Qs' },
  { id: 'math_explainer', label: 'Math Explainer', role: 'Proofs & step derivations' },
  { id: 'science_explainer', label: 'Science Explainer', role: 'Mechanisms & laws' },
  { id: 'coding_tutor', label: 'Coding Tutor', role: 'Algorithms & Big-O' },
  { id: 'diagram_assistant', label: 'Diagram Assistant', role: 'Visual blueprints' },
  { id: 'presentation_assistant', label: 'Presentation Agent', role: 'Slide arc & defense' },
  { id: 'knowledge_organizer', label: 'Knowledge Organizer', role: 'Taxonomy & tagging' },
  { id: 'learning_companion', label: 'Learning Companion', role: '20-min win coaching' },
  { id: 'source_comparison_engine', label: 'Source Comparison', role: 'Multi-doc matrix' },
  { id: 'research_planner', label: 'Research Planner', role: 'Milestone schedule' },
  { id: 'learning_path_generator', label: 'Learning Path Agent', role: 'Zero-to-mastery path' },
];

const ADVANCED_TOOLS: Array<{ id: string; label: string; group: string }> = [
  { id: 'eli10', label: 'Explain Like I Am 10', group: 'Explain' },
  { id: 'teacher', label: 'Teacher Explanation', group: 'Explain' },
  { id: 'professor', label: 'Professor Explanation', group: 'Explain' },
  { id: 'important_questions', label: 'Important Questions', group: 'Exam' },
  { id: 'exam_prep', label: 'Exam Prep Blueprint', group: 'Exam' },
  { id: 'formulas', label: 'Formula Extractor', group: 'Extract' },
  { id: 'definitions', label: 'Definition Finder', group: 'Extract' },
  { id: 'timeline', label: 'Timeline Generator', group: 'Structure' },
  { id: 'concept_comparison', label: 'Concept Comparison', group: 'Structure' },
  { id: 'chapter_analyzer', label: 'Chapter Analyzer', group: 'Analyze' },
  { id: 'research_paper', label: 'Research Paper Analyzer', group: 'Analyze' },
  { id: 'vocabulary', label: 'Vocabulary Builder', group: 'Language' },
  { id: 'translate', label: 'Translation Tool', group: 'Language' },
  { id: 'grammar', label: 'Grammar & Writing Helper', group: 'Language' },
  { id: 'homework_practice', label: 'Homework Practice', group: 'Exam' },
  { id: 'learning_gaps', label: 'Learning Gap Detector', group: 'Analyze' },
  { id: 'revision_planner', label: '7-Day Revision Planner', group: 'Exam' },
  { id: 'key_points', label: 'Key Points Extractor', group: 'Extract' },
  { id: 'table_generator', label: 'Table Generator', group: 'Structure' },
  { id: 'diagram_explainer', label: 'Diagram Explainer', group: 'Structure' },
];

interface NotebookResearchPanelProps {
  notebookTitle: string;
  sources: NotebookSource[];
  researchHistory: WebResearchItem[];
  toolOutputs: AdvancedToolOutputItem[];
  defaultLanguage?: string;
  defaultCitationStyle?: 'APA' | 'MLA' | 'IEEE' | 'Chicago';
  onSaveResearch: (item: WebResearchItem) => Promise<void>;
  onSaveToolOutput: (item: AdvancedToolOutputItem) => Promise<void>;
  onImportWebSource: (title: string, url: string) => Promise<void>;
  onSaveToNotes: (title: string, content: string) => Promise<void>;
  onAwardXp: () => void;
}

export function NotebookResearchPanel({
  notebookTitle,
  sources,
  researchHistory,
  toolOutputs,
  defaultLanguage = 'English',
  defaultCitationStyle = 'APA',
  onSaveResearch,
  onSaveToolOutput,
  onImportWebSource,
  onSaveToNotes,
  onAwardXp,
}: NotebookResearchPanelProps) {
  const [subTab, setSubTab] = useState<'deep_research' | 'agents' | 'tools'>('deep_research');
  const [query, setQuery] = useState('');
  const [researchMode, setResearchMode] = useState('deep_research');
  const [citationStyle, setCitationStyle] = useState<'APA' | 'MLA' | 'IEEE' | 'Chicago'>(defaultCitationStyle);
  const [useWeb, setUseWeb] = useState(true);
  const [searching, setSearching] = useState(false);
  const [importingUrl, setImportingUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 15 AI Agents state
  const [selectedAgentId, setSelectedAgentId] = useState('research_agent');
  const [agentGoal, setAgentGoal] = useState('');
  const [runningAgent, setRunningAgent] = useState(false);
  const [agentResult, setAgentResult] = useState<{
    title: string;
    summary: string;
    markdown: string;
    actionItems: string[];
  } | null>(null);

  // 20 Quick Tools state
  const [runningTool, setRunningTool] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState(defaultLanguage || 'English');

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );

  const handleDeepResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!query.trim() && selectedSources.length === 0) || searching) return;
    setSearching(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/deep-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: researchMode,
          query: query.trim(),
          citationStyle,
          language: targetLang,
          useWeb,
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error || 'Deep research failed.');
      const modeLabel = DEEP_RESEARCH_MODES.find((m) => m.id === researchMode)?.label || researchMode;
      const item: WebResearchItem = {
        id: makeNotebookId('res'),
        query: query.trim() || `${modeLabel} · ${notebookTitle}`,
        mode: modeLabel,
        synthesis: String(json.synthesis || ''),
        webSources: Array.isArray(json.webSources) ? json.webSources : [],
        createdAtMs: Date.now(),
      };
      await onSaveResearch(item);
      setQuery('');
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research request failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleRunAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (runningAgent || (selectedSources.length === 0 && !agentGoal.trim())) return;
    setRunningAgent(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/agent-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: selectedAgentId,
          goal: agentGoal.trim(),
          language: targetLang,
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.markdown) {
        throw new Error(json?.error || 'AI Agent run failed.');
      }
      const nextRes = {
        title: String(json.title || 'AI Agent Output'),
        summary: String(json.summary || ''),
        markdown: String(json.markdown || ''),
        actionItems: Array.isArray(json.actionItems) ? json.actionItems.map(String) : [],
      };
      setAgentResult(nextRes);
      await onSaveToolOutput({
        id: makeNotebookId('ag'),
        toolId: selectedAgentId,
        title: nextRes.title,
        markdown: `${nextRes.summary ? `> ${nextRes.summary}\n\n` : ''}${nextRes.markdown}`,
        createdAtMs: Date.now(),
      });
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Agent execution failed.');
    } finally {
      setRunningAgent(false);
    }
  };

  const handleRunAdvancedTool = async (toolId: string) => {
    if (selectedSources.length === 0 || runningTool) return;
    setRunningTool(toolId);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'advanced_tool',
          notebookTitle,
          language: targetLang,
          options: { toolId, targetLanguage: targetLang },
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.data?.markdown) {
        throw new Error(json?.error || 'Tool generation failed.');
      }
      const out: AdvancedToolOutputItem = {
        id: makeNotebookId('tl'),
        toolId,
        title: String(json.data.title || toolId),
        markdown: String(json.data.markdown || ''),
        createdAtMs: Date.now(),
      };
      await onSaveToolOutput(out);
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tool failed.');
    } finally {
      setRunningTool(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSubTab('deep_research')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 ${
              subTab === 'deep_research' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Deep Research (18 Modes)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('agents')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 ${
              subTab === 'agents' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            15 Specialized AI Agents
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tools')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 ${
              subTab === 'tools' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            20 Study Tools
          </button>
        </div>

        <select
          value={targetLang}
          onChange={(e) => setTargetLang(e.target.value)}
          aria-label="Output language"
          className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
        >
          {WRITING_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              Language: {l}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
          {error}
        </div>
      )}

      {/* TAB 1: ADVANCED AI RESEARCH SUITE (MODULE 2) */}
      {subTab === 'deep_research' && (
        <div className="space-y-4">
          <form
            onSubmit={handleDeepResearch}
            className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">
                  Advanced AI Research Suite · Multi-Source + Live Web Grounding
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Run literature reviews, fact verification, gap detection, argument analysis, and APA/MLA/IEEE/Chicago bibliographies.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={citationStyle}
                  onChange={(e) => setCitationStyle(e.target.value as 'APA' | 'MLA' | 'IEEE' | 'Chicago')}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  {(['APA', 'MLA', 'IEEE', 'Chicago'] as const).map((cs) => (
                    <option key={cs} value={cs}>
                      Cite: {cs}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useWeb}
                    onChange={(e) => setUseWeb(e.target.checked)}
                    className="accent-[#FFFFFF]"
                  />
                  Live Web Search
                </label>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {DEEP_RESEARCH_MODES.map((rm) => (
                <button
                  key={rm.id}
                  type="button"
                  onClick={() => setResearchMode(rm.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                    researchMode === rm.id
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-medium'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                  }`}
                >
                  {rm.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter research focus, claim to verify, or leave blank to analyze active notebook sources..."
                className="flex-1 min-w-[220px] min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
              />
              <button
                type="submit"
                disabled={searching || (!query.trim() && selectedSources.length === 0)}
                className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Run Research
              </button>
            </div>
          </form>

          {researchHistory.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#D0D0D0]">
                    {item.mode || 'Deep Research'} · Verified Separation
                  </span>
                  <h4 className="font-semibold text-sm text-[var(--text-primary)]">{item.query}</h4>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onSaveToNotes(`Research: ${item.query}`, item.synthesis)}
                    className="text-xs text-[#D0D0D0] hover:underline inline-flex items-center gap-1"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save Note
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportNotebookContentToDocx(item.query, `SCARVEX Deep Research · ${notebookTitle}`, item.synthesis)
                    }
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        item.query,
                        `SCARVEX Deep Research · ${notebookTitle}`,
                        item.synthesis,
                      )
                    }
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>
              <div className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {item.synthesis}
              </div>

              {item.webSources.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                  <p className="text-[11px] font-semibold text-[var(--text-primary)]">
                    Grounded Web Sources ({item.webSources.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {item.webSources.map((ws, i) => {
                      const safeHref = sanitizeExternalHttpUrl(ws.url);
                      return (
                        <div
                          key={i}
                          className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            {safeHref ? (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-medium text-[#D0D0D0] hover:underline truncate block"
                              >
                                {ws.title}
                              </a>
                            ) : (
                              <span className="text-xs font-medium text-[#D0D0D0] truncate block">
                                {ws.title}
                              </span>
                            )}
                            <p className="text-[10px] text-[var(--text-muted)] truncate">{safeHref || 'Unverified URL'}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {safeHref && (
                              <>
                                <button
                                  type="button"
                                  disabled={importingUrl === safeHref}
                                  onClick={async () => {
                                    setImportingUrl(safeHref);
                                    try {
                                      await onImportWebSource(ws.title, safeHref);
                                    } finally {
                                      setImportingUrl(null);
                                    }
                                  }}
                                  className="min-h-[28px] px-2 rounded-lg bg-[#222222] hover:bg-[#E4E4E7] text-[#FFFFFF] hover:text-white text-[10px] font-medium transition-colors"
                                >
                                  {importingUrl === safeHref ? 'Adding...' : '+ Add Source'}
                                </button>
                                <a
                                  href={safeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label="Open source URL"
                                  className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: 15 SPECIALIZED AI AGENTS (MODULE 15) */}
      {subTab === 'agents' && (
        <div className="space-y-4">
          <form
            onSubmit={handleRunAgent}
            className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4"
          >
            <div>
              <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">
                SCARVEX Specialized AI Agents Suite (15 Autonomous Agents)
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Choose a specialist agent to execute structured analysis, learning paths, derivations, or study plans over your {selectedSources.length} active source{selectedSources.length === 1 ? '' : 's'}.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {SPECIALIZED_AGENTS.map((ag) => (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => setSelectedAgentId(ag.id)}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    selectedAgentId === ag.id
                      ? 'bg-[#181818] border-[#808080] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{ag.label}</p>
                  <p className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">{ag.role}</p>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <input
                value={agentGoal}
                onChange={(e) => setAgentGoal(e.target.value)}
                placeholder="Optional objective (e.g. Build a 2-week exam prep plan for Chapters 1–4, derive all equations)..."
                className="flex-1 min-w-[220px] min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
              />
              <button
                type="submit"
                disabled={runningAgent || (selectedSources.length === 0 && !agentGoal.trim())}
                className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {runningAgent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
                {runningAgent ? 'Agent Working...' : 'Deploy Agent'}
              </button>
            </div>
          </form>

          {agentResult && (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[#292929] p-5 space-y-3">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {agentResult.title}
                  </h4>
                  {agentResult.summary && (
                    <p className="text-xs text-[#FFFFFF] mt-0.5">{agentResult.summary}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onSaveToNotes(agentResult.title, agentResult.markdown)}
                    className="text-xs text-[#D0D0D0] hover:underline inline-flex items-center gap-1"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save Note
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportNotebookContentToDocx(
                        agentResult.title,
                        `SCARVEX AI Agent · ${notebookTitle}`,
                        agentResult.markdown,
                      )
                    }
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        agentResult.title,
                        `SCARVEX AI Agent · ${notebookTitle}`,
                        agentResult.markdown,
                      )
                    }
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>

              {agentResult.actionItems.length > 0 && (
                <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] space-y-1">
                  <p className="text-[10px] font-mono uppercase text-[#FFFFFF]">Recommended Action Items</p>
                  <ul className="space-y-1 text-xs text-[var(--text-primary)]">
                    {agentResult.actionItems.map((act, i) => (
                      <li key={i}>• {act}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {agentResult.markdown}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: 20 QUICK STUDY TOOLS */}
      {subTab === 'tools' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Run any specialized AI study analyzer across your {selectedSources.length} active source{selectedSources.length === 1 ? '' : 's'}.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {ADVANCED_TOOLS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  disabled={selectedSources.length === 0 || runningTool !== null}
                  onClick={() => void handleRunAdvancedTool(t.id)}
                  className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-left transition-colors disabled:opacity-40 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-[#D0D0D0]">{t.group}</span>
                    {runningTool === t.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                    ) : (
                      <Sparkles className="w-3 h-3 text-[var(--text-muted)]" />
                    )}
                  </div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{t.label}</p>
                </button>
              ))}
            </div>
          </div>

          {toolOutputs.map((out) => (
            <div
              key={out.id}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="font-semibold text-sm text-[var(--text-primary)]">{out.title}</h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onSaveToNotes(out.title, out.markdown)}
                    className="text-xs text-[#D0D0D0] hover:underline inline-flex items-center gap-1"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save to Notes
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportNotebookContentToDocx(
                        out.title,
                        `SCARVEX AI NOTEBOOKS · ${notebookTitle}`,
                        out.markdown,
                      )
                    }
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        out.title,
                        `SCARVEX AI NOTEBOOKS · ${notebookTitle}`,
                        out.markdown,
                      )
                    }
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>
              <div className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {out.markdown}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
