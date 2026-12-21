import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookMarked,
  Clock,
  Copy,
  Edit3,
  FileText,
  Flame,
  FolderOpen,
  Grid,
  History,
  Link2,
  List,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AiNotebook, NotebookSubView } from '../../types/notebooks';

export const COVER_THEMES: Array<{ id: string; label: string; bg: string; accent: string }> = [
  { id: 'obsidian_violet', label: 'Pure Black', bg: 'bg-[#181818]', accent: '#FFFFFF' },
  { id: 'midnight_slate', label: 'Deep Surface', bg: 'bg-[#111111]', accent: '#D0D0D0' },
  { id: 'deep_indigo', label: 'Charcoal', bg: 'bg-[#222222]', accent: '#FFFFFF' },
  { id: 'emerald_carbon', label: 'Monochrome', bg: 'bg-[#181818]', accent: '#D0D0D0' },
  { id: 'amber_obsidian', label: 'Carbon', bg: 'bg-[#111111]', accent: '#808080' },
];

export const NOTEBOOK_ICONS = ['book', 'brain', 'flask', 'code', 'globe', 'graduation', 'sparkles', 'layers'];

const NOTEBOOK_TEMPLATES: Array<{
  id: string;
  label: string;
  title: string;
  description: string;
  category: string;
  tags: string[];
  icon: string;
  theme: string;
}> = [
  {
    id: 'exam_prep',
    label: 'Exam Prep Pack',
    title: 'Exam Prep — Final Revision',
    description: 'High-yield syllabus chapters, mock tests, spaced-repetition flashcards, and weak-topic tracker.',
    category: 'Exam Prep',
    tags: ['exam', 'revision', 'high-yield'],
    icon: 'graduation',
    theme: 'obsidian_violet',
  },
  {
    id: 'research_paper',
    label: 'Research Paper',
    title: 'Literature & Paper Synthesis',
    description: 'Academic papers, citations, methodology comparisons, research gaps, and APA bibliography.',
    category: 'Research',
    tags: ['research', 'literature', 'citations'],
    icon: 'globe',
    theme: 'deep_indigo',
  },
  {
    id: 'lecture_course',
    label: 'Lecture Course',
    title: 'Course Lectures & Lab Notes',
    description: 'Weekly slides, audio lectures, chapter study guides, and interactive diagrams.',
    category: 'Coursework',
    tags: ['lectures', 'notes', 'semester'],
    icon: 'book',
    theme: 'midnight_slate',
  },
  {
    id: 'stem_lab',
    label: 'STEM & Formulas',
    title: 'Math & Science Problem Lab',
    description: 'Formulas, proofs, worked derivations, diagrams, and lab reports.',
    category: 'STEM',
    tags: ['formulas', 'science', 'proofs'],
    icon: 'flask',
    theme: 'emerald_carbon',
  },
  {
    id: 'coding_study',
    label: 'Coding & CS',
    title: 'Algorithms & Systems Notebook',
    description: 'Data structures, system architecture docs, Big-O complexity, and interview prep.',
    category: 'Computer Science',
    tags: ['coding', 'algorithms', 'cs'],
    icon: 'code',
    theme: 'amber_obsidian',
  },
];

function renderIconSymbol(icon: string): string {
  const map: Record<string, string> = {
    book: 'NB',
    brain: 'AI',
    flask: 'SC',
    code: 'CS',
    globe: 'RS',
    graduation: 'EX',
    sparkles: 'ST',
    layers: 'DK',
  };
  return map[icon] || 'NB';
}

interface NotebookDashboardPanelProps {
  mode: 'overview' | 'notebooks';
  notebooks: AiNotebook[];
  activeNotebookId: string | null;
  streakDays: number;
  xp: number;
  totalSources: number;
  totalArtifacts: number;
  onOpenNotebook: (id: string, targetView?: NotebookSubView) => void;
  onCreateNotebook: (
    title: string,
    description: string,
    icon: string,
    coverTheme: string,
    extra?: { category?: string; tags?: string[] },
  ) => Promise<void>;
  onUpdateNotebook: (id: string, patch: Partial<AiNotebook>, activity?: string) => Promise<void>;
  onDuplicateNotebook: (id: string) => Promise<void>;
  onSoftDeleteNotebook: (id: string) => Promise<void>;
  onRestoreNotebook: (id: string) => Promise<void>;
  onPermanentDeleteNotebook: (id: string) => Promise<void>;
  onRestoreBackup?: (jsonText: string) => Promise<void>;
  onOpenSearch: () => void;
}

export function NotebookDashboardPanel({
  mode,
  notebooks,
  activeNotebookId,
  streakDays,
  xp,
  totalSources,
  totalArtifacts,
  onOpenNotebook,
  onCreateNotebook,
  onUpdateNotebook,
  onDuplicateNotebook,
  onSoftDeleteNotebook,
  onRestoreNotebook,
  onPermanentDeleteNotebook,
  onRestoreBackup,
  onOpenSearch,
}: NotebookDashboardPanelProps) {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'name'>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterTab, setFilterTab] = useState<'all' | 'favorites' | 'archived' | 'trash'>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState('General');
  const [newTagsText, setNewTagsText] = useState('');
  const [newIcon, setNewIcon] = useState('book');
  const [newTheme, setNewTheme] = useState('obsidian_violet');
  const [creating, setCreating] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [activityNotebookId, setActivityNotebookId] = useState<string | null>(null);
  const [linkingNotebookId, setLinkingNotebookId] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['All', 'General']);
    notebooks.forEach((n) => {
      if (n.category) set.add(n.category);
    });
    return Array.from(set);
  }, [notebooks]);

  const activeList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notebooks
      .filter((nb) => {
        if (filterTab === 'trash') return nb.deletedAtMs > 0;
        if (nb.deletedAtMs > 0) return false;
        if (filterTab === 'archived') return nb.archived;
        if (nb.archived) return false;
        if (filterTab === 'favorites') return nb.favorite;
        return true;
      })
      .filter((nb) => categoryFilter === 'All' || (nb.category || 'General') === categoryFilter)
      .filter((nb) => {
        if (!q) return true;
        return (
          nb.title.toLowerCase().includes(q) ||
          (nb.description || '').toLowerCase().includes(q) ||
          (nb.category || '').toLowerCase().includes(q) ||
          (nb.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.title.localeCompare(b.title);
        if (sortBy === 'created') return b.createdAtMs - a.createdAtMs;
        return b.updatedAtMs - a.updatedAtMs;
      });
  }, [notebooks, search, sortBy, filterTab, categoryFilter]);

  const recentNotebooks = useMemo(
    () =>
      notebooks
        .filter((n) => !n.deletedAtMs && !n.archived)
        .sort((a, b) => b.lastOpenedAtMs - a.lastOpenedAtMs)
        .slice(0, 4),
    [notebooks],
  );

  const liveCount = useMemo(() => notebooks.filter((n) => !n.deletedAtMs && !n.archived).length, [notebooks]);
  const trashCount = useMemo(() => notebooks.filter((n) => n.deletedAtMs > 0).length, [notebooks]);

  const applyTemplate = (tpl: (typeof NOTEBOOK_TEMPLATES)[number]) => {
    setNewTitle(tpl.title);
    setNewDesc(tpl.description);
    setNewCategory(tpl.category);
    setNewTagsText(tpl.tags.join(', '));
    setNewIcon(tpl.icon);
    setNewTheme(tpl.theme);
    setShowCreateModal(true);
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean || creating) return;
    setCreating(true);
    try {
      const parsedTags = newTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 10);
      await onCreateNotebook(clean, newDesc.trim(), newIcon, newTheme, {
        category: newCategory.trim() || 'General',
        tags: parsedTags,
      });
      setNewTitle('');
      setNewDesc('');
      setNewCategory('General');
      setNewTagsText('');
      setShowCreateModal(false);
    } finally {
      setCreating(false);
    }
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file || !onRestoreBackup) return;
    try {
      const text = await file.text();
      await onRestoreBackup(text);
      setBackupNotice('Notebook backup restored successfully.');
      setTimeout(() => setBackupNotice(null), 3000);
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Invalid backup JSON file.');
    }
  };

  const activityNb = notebooks.find((n) => n.id === activityNotebookId) || null;
  const confirmNb = notebooks.find((n) => n.id === confirmDeleteId) || null;
  const linkingNb = notebooks.find((n) => n.id === linkingNotebookId) || null;

  return (
    <div className="space-y-5">
      <input
        ref={backupInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          void handleImportBackup(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {backupNotice && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF]">
          {backupNotice}
        </div>
      )}

      {/* Overview Analytics Strip */}
      {mode === 'overview' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#D0D0D0]">
                SCARVEX AI NOTEBOOKS
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
                Turn your sources into knowledge.
              </h2>
              <p className="text-sm text-[var(--text-secondary)] max-w-2xl">
                Upload PDFs, slides, lectures, web articles, or YouTube videos. Analyze documents deeply, chat with 10 AI personas, deploy 15 specialist agents, build knowledge graphs, studio podcasts, and mock exams.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={onOpenSearch}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
              >
                <Search className="w-4 h-4 text-[#D0D0D0]" />
                Command &amp; Search (Ctrl+K)
              </button>
              {onRestoreBackup && (
                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
                >
                  <Upload className="w-4 h-4 text-[#D0D0D0]" />
                  Restore JSON
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-semibold text-[#000000] inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" />
                New Notebook
              </button>
            </div>
          </div>

          {/* Learning Analytics Connected to SCARVEX EDU AI */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Active Notebooks', value: String(liveCount), sub: 'Independent workspaces', icon: BookMarked },
              { label: 'Indexed Sources', value: String(totalSources), sub: 'Docs, URLs & audio', icon: FileText },
              { label: 'Study Artifacts', value: String(totalArtifacts), sub: 'Guides, graphs & audio', icon: Sparkles },
              { label: 'SCARVEX Streak & XP', value: `${streakDays}d · ${xp} XP`, sub: 'Synced with dashboard', icon: Flame },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-start justify-between gap-2"
              >
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">{stat.label}</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-[var(--text-primary)] mt-1">
                    {stat.value}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{stat.sub}</p>
                </div>
                <stat.icon className="w-4 h-4 text-[#D0D0D0] shrink-0 mt-0.5" />
              </div>
            ))}
          </div>

          {/* Quick-Start Notebook Templates (Module 9 PKM) */}
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Quick-Start Notebook Templates
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">Pre-configured category, tags &amp; theme</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {NOTEBOOK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-left transition-colors space-y-1"
                >
                  <span className="text-[10px] font-mono uppercase text-[#D0D0D0]">{tpl.category}</span>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">{tpl.label}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Recently Opened Notebooks */}
          {recentNotebooks.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Continue Studying
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {recentNotebooks.map((nb) => {
                  const themeObj = COVER_THEMES.find((t) => t.id === nb.coverTheme) || COVER_THEMES[0];
                  return (
                    <button
                      key={nb.id}
                      type="button"
                      onClick={() => onOpenNotebook(nb.id, 'chat')}
                      className={`text-left rounded-2xl p-4 border transition-all ${themeObj.bg} ${
                        activeNotebookId === nb.id
                          ? 'border-[#808080]'
                          : 'border-[var(--border-hairline)] hover:border-[#52525B]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="w-8 h-8 rounded-lg bg-white/10 text-white font-mono text-xs font-semibold flex items-center justify-center">
                          {renderIconSymbol(nb.icon)}
                        </span>
                        {nb.favorite && <Star className="w-3.5 h-3.5 text-[#D0D0D0] fill-[#FFFFFF]" />}
                      </div>
                      <p className="font-semibold text-sm text-white truncate">{nb.title}</p>
                      <p className="text-[11px] text-[#A1A1AA] mt-1 font-mono tabular-nums">
                        {nb.sourceCount} sources · {nb.noteCount} notes
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Notebook Management Toolbar */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'all' as const, label: `All (${liveCount})` },
              { id: 'favorites' as const, label: 'Favorites' },
              { id: 'archived' as const, label: 'Archived' },
              { id: 'trash' as const, label: `Trash (${trashCount})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-medium whitespace-nowrap transition-colors border ${
                  filterTab === t.id
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, tag, category..."
                className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  Category: {cat}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated' | 'created' | 'name')}
              aria-label="Sort notebooks"
              className="min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none"
            >
              <option value="updated">Recently Updated</option>
              <option value="created">Date Created</option>
              <option value="name">Name (A–Z)</option>
            </select>

            <div className="flex items-center rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`p-1.5 rounded-lg ${viewMode === 'grid' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-muted)]'}`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`p-1.5 rounded-lg ${viewMode === 'list' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-muted)]'}`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>
        </div>

        {/* Notebook Cards / List */}
        {activeList.length === 0 ? (
          <div className="py-12 text-center space-y-3 border border-dashed border-[var(--border-hairline)] rounded-2xl bg-[var(--bg-canvas)]/50">
            <BookMarked className="w-8 h-8 text-[#D0D0D0] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {filterTab === 'trash'
                  ? 'Trash is empty'
                  : filterTab === 'archived'
                    ? 'No archived notebooks'
                    : 'Create your first SCARVEX AI Notebook'}
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                Each notebook holds its own isolated sources, grounded AI research chats, flashcards, quizzes, knowledge graphs, podcasts, and presentations.
              </p>
            </div>
            {filterTab === 'all' && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Create Notebook
              </button>
            )}
          </div>
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5'
                : 'space-y-2'
            }
          >
            {activeList.map((nb) => {
              const themeObj = COVER_THEMES.find((t) => t.id === nb.coverTheme) || COVER_THEMES[0];
              const isRenaming = renamingId === nb.id;
              const linkedList = (nb.linkedNotebookIds || [])
                .map((lid) => notebooks.find((x) => x.id === lid && !x.deletedAtMs))
                .filter((x): x is AiNotebook => Boolean(x));

              return (
                <div
                  key={nb.id}
                  className={`rounded-2xl border bg-[var(--bg-elevated)] transition-colors overflow-hidden ${
                    activeNotebookId === nb.id
                      ? 'border-[#808080]'
                      : 'border-[var(--border-hairline)] hover:border-[#52525B]'
                  } ${viewMode === 'list' ? 'p-3 flex items-center justify-between gap-3 flex-wrap' : 'flex flex-col'}`}
                >
                  {viewMode === 'grid' && (
                    <div className={`h-16 px-4 ${themeObj.bg} flex items-center justify-between border-b border-[var(--border-hairline)]`}>
                      <div className="flex items-center gap-2">
                        <span className="w-9 h-9 rounded-xl bg-white/10 text-white font-mono text-xs font-bold flex items-center justify-center">
                          {renderIconSymbol(nb.icon)}
                        </span>
                        {nb.category && (
                          <span className="text-[10px] font-mono uppercase text-[#D0D0D0]">
                            {nb.category}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {!nb.deletedAtMs && (
                          <>
                            <button
                              type="button"
                              onClick={() => setLinkingNotebookId(nb.id)}
                              aria-label="Link related notebooks"
                              title="Link related notebooks"
                              className="p-1.5 rounded-lg hover:bg-white/10 text-[#D0D0D0]"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onUpdateNotebook(nb.id, { favorite: !nb.favorite })}
                              aria-label="Toggle favorite"
                              className="p-1.5 rounded-lg hover:bg-white/10 text-[#D0D0D0]"
                            >
                              <Star
                                className={`w-4 h-4 ${nb.favorite ? 'text-[#D0D0D0] fill-[#FFFFFF]' : ''}`}
                              />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setActivityNotebookId(nb.id)}
                          aria-label="Activity history"
                          title="Activity history"
                          className="p-1.5 rounded-lg hover:bg-white/10 text-[#D0D0D0]"
                        >
                          <History className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className={viewMode === 'grid' ? 'p-4 flex-1 flex flex-col justify-between gap-3' : 'flex-1 min-w-0'}>
                    <div className="space-y-1.5">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameText.trim()) {
                              void onUpdateNotebook(nb.id, { title: renameText.trim() }, 'Renamed notebook');
                            }
                            setRenamingId(null);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            autoFocus
                            className="flex-1 min-h-[32px] px-2 rounded-lg bg-[var(--bg-canvas)] border border-[#808080] text-xs text-[var(--text-primary)]"
                          />
                          <button
                            type="submit"
                            className="px-2.5 min-h-[32px] rounded-lg bg-[#FFFFFF] text-[#000000] text-xs"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => !nb.deletedAtMs && onOpenNotebook(nb.id, 'sources')}
                          className="text-left block w-full"
                        >
                          <h4 className="font-semibold text-sm text-[var(--text-primary)] truncate hover:text-[#FFFFFF] transition-colors">
                            {nb.title}
                          </h4>
                        </button>
                      )}
                      {nb.description && (
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                          {nb.description}
                        </p>
                      )}
                      {nb.tags && nb.tags.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-[#FFFFFF]">
                          <Tag className="w-3 h-3 text-[#D0D0D0]" />
                          {nb.tags.slice(0, 4).join(' · ')}
                        </div>
                      )}
                      {linkedList.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {linkedList.slice(0, 2).map((ln) => (
                            <button
                              key={ln.id}
                              type="button"
                              onClick={() => onOpenNotebook(ln.id, 'sources')}
                              className="text-[10px] text-[#FFFFFF] hover:underline inline-flex items-center gap-1"
                            >
                              <Link2 className="w-2.5 h-2.5" />
                              {ln.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] pt-1">
                      <span className="font-mono tabular-nums">
                        {nb.sourceCount} sources · {nb.noteCount} notes
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(nb.lastOpenedAtMs || nb.updatedAtMs).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--border-hairline)] flex-wrap">
                      {nb.deletedAtMs > 0 ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void onRestoreNotebook(nb.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-medium inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Recover
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(nb.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#181818] text-[#D0D0D0] text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete Forever
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenNotebook(nb.id, 'sources')}
                            className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Open
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(nb.id);
                                setRenameText(nb.title);
                              }}
                              title="Rename"
                              aria-label="Rename notebook"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDuplicateNotebook(nb.id)}
                              title="Duplicate"
                              aria-label="Duplicate notebook"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateNotebook(
                                  nb.id,
                                  { archived: !nb.archived },
                                  nb.archived ? 'Unarchived notebook' : 'Archived notebook',
                                )
                              }
                              title={nb.archived ? 'Unarchive' : 'Archive'}
                              aria-label="Archive notebook"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(nb.id)}
                              title="Move to trash"
                              aria-label="Delete notebook"
                              className="p-1.5 rounded-lg hover:bg-[#222222] text-[var(--text-secondary)] hover:text-[#FFFFFF]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Notebook Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCreate}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Create AI Notebook
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Isolated sources, grounded chat, podcasts &amp; study tools.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Notebook Title
                </label>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  required
                  placeholder="e.g. Organic Chemistry — Semester 2"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Category
                  </label>
                  <input
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="e.g. STEM, Exam Prep"
                    className="w-full min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    value={newTagsText}
                    onChange={(e) => setNewTagsText(e.target.value)}
                    placeholder="physics, midterm"
                    className="w-full min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Description (Optional)
                </label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  rows={2}
                  placeholder="Chapters, exam goals, or research focus..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Badge Icon
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {NOTEBOOK_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setNewIcon(ic)}
                      className={`w-9 h-9 rounded-xl font-mono text-xs font-bold border transition-colors ${
                        newIcon === ic
                          ? 'bg-[#FFFFFF] border-[#FFFFFF] text-[#000000]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {renderIconSymbol(ic)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-elevated)] text-xs text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !newTitle.trim()}
                className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create Notebook'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Link Related Notebooks Modal (Module 9 PKM) */}
      {linkingNb && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Link Related Notebooks — {linkingNb.title}
              </h3>
              <button
                type="button"
                onClick={() => setLinkingNotebookId(null)}
                className="p-1 text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {notebooks
                .filter((n) => n.id !== linkingNb.id && !n.deletedAtMs)
                .map((other) => {
                  const linked = (linkingNb.linkedNotebookIds || []).includes(other.id);
                  return (
                    <label
                      key={other.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs cursor-pointer"
                    >
                      <span className="text-[var(--text-primary)] truncate">{other.title}</span>
                      <input
                        type="checkbox"
                        checked={linked}
                        onChange={() => {
                          const cur = linkingNb.linkedNotebookIds || [];
                          const next = linked ? cur.filter((id) => id !== other.id) : [...cur, other.id];
                          void onUpdateNotebook(linkingNb.id, { linkedNotebookIds: next }, 'Updated linked notebooks');
                        }}
                        className="accent-[#FFFFFF]"
                      />
                    </label>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmNb && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              {confirmNb.deletedAtMs > 0 ? 'Delete Notebook Permanently?' : 'Move Notebook to Trash?'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {confirmNb.deletedAtMs > 0
                ? `"${confirmNb.title}" and all its sources and study materials will be permanently erased.`
                : `"${confirmNb.title}" will be moved to Trash where you can recover it anytime.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] text-xs text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmNb.id;
                  const perm = confirmNb.deletedAtMs > 0;
                  setConfirmDeleteId(null);
                  if (perm) await onPermanentDeleteNotebook(id);
                  else await onSoftDeleteNotebook(id);
                }}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold"
              >
                {confirmNb.deletedAtMs > 0 ? 'Delete Forever' : 'Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Activity History Modal */}
      {activityNb && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Activity History — {activityNb.title}
              </h3>
              <button
                type="button"
                onClick={() => setActivityNotebookId(null)}
                className="p-1 text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {(activityNb.activityLog || []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No activity recorded yet.</p>
              ) : (
                activityNb.activityLog.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 text-xs p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
                  >
                    <span className="text-[var(--text-primary)]">{a.action}</span>
                    <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                      {new Date(a.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
