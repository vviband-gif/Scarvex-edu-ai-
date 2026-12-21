import React, { useMemo, useState } from 'react';
import {
  BookCopy,
  BookOpen,
  CheckSquare,
  Compass,
  FileQuestion,
  Flame,
  GitMerge,
  Library,
  NotebookPen,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v50Post, type V50ApiMeta } from '../../lib/v50Client';
import { loadV50Store, makeV50Id, saveV50Store, type V50StoreState } from '../../lib/v50Store';

type KnowledgeTab =
  | 'maps'
  | 'library'
  | 'textbook_compare'
  | 'chapter_deps'
  | 'syllabus'
  | 'questions'
  | 'heatmap'
  | 'recommendations'
  | 'notebook'
  | 'search';

const KNOWLEDGE_TABS: Array<{ id: KnowledgeTab; label: string; badge: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'maps', label: 'Knowledge Maps', badge: '#11', icon: Compass },
  { id: 'library', label: 'Digital Library', badge: '#12', icon: Library },
  { id: 'textbook_compare', label: 'Textbook Compare', badge: '#13', icon: BookCopy },
  { id: 'chapter_deps', label: 'Chapter Dependencies', badge: '#14', icon: GitMerge },
  { id: 'syllabus', label: 'Syllabus Tracking', badge: '#15', icon: CheckSquare },
  { id: 'questions', label: 'Question Generator', badge: '#16', icon: FileQuestion },
  { id: 'heatmap', label: 'Difficulty Heatmap', badge: '#17', icon: Flame },
  { id: 'recommendations', label: 'Recommendations', badge: '#18', icon: Sparkles },
  { id: 'notebook', label: 'Research Notebook', badge: '#19', icon: NotebookPen },
  { id: 'search', label: 'Knowledge Search', badge: '#20', icon: Search },
];

export function KnowledgeV50View() {
  const { activeUid, notes, decks, pdfs, quizzes } = useStudy();
  const [tab, setTab] = useState<KnowledgeTab>('maps');
  const [store, setStore] = useState<V50StoreState>(() => loadV50Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastMeta, setLastMeta] = useState<V50ApiMeta | null>(null);

  const persistStore = (updater: (prev: V50StoreState) => V50StoreState) => {
    setStore((prev) => {
      const next = updater(prev);
      saveV50Store(activeUid, next);
      return next;
    });
  };

  // #11 Interactive Knowledge Maps
  const [mapTopic, setMapTopic] = useState('Thermodynamics & Statistical Mechanics');
  const [mapData, setMapData] = useState<{
    title: string;
    nodes: Array<{ id: string; label: string; cluster: string; detail: string }>;
    edges: Array<{ from: string; to: string; relation: string }>;
  } | null>(null);
  const [activeMapNode, setActiveMapNode] = useState('');

  // #12 Personal Digital Library filter
  const [libFilter, setLibFilter] = useState<'all' | 'pdf' | 'note' | 'deck'>('all');

  // #13 Textbook Comparison
  const [cmpTopic, setCmpTopic] = useState('Faraday Law of Electromagnetic Induction');
  const [sourceA, setSourceA] = useState(
    'Textbook A: Induced EMF equals the negative rate of change of magnetic flux linkage through a closed loop (E = -N dPhi/dt).',
  );
  const [sourceB, setSourceB] = useState(
    'Textbook B: Changing magnetic fields create a circulating non-conservative electric field whose line integral around a loop drives current opposing the flux change.',
  );
  const [cmpRes, setCmpRes] = useState<{
    verdict: string;
    comparisonTable: Array<{ dimension: string; sourceA: string; sourceB: string }>;
    sharedCore: string[];
    uniqueToA: string[];
    uniqueToB: string[];
    bestUnifiedExplanation: string;
  } | null>(null);

  // #14 Chapter Dependency Mapping
  const [depSubject, setDepSubject] = useState('Linear Algebra & Differential Equations');
  const [depRes, setDepRes] = useState<{
    subject: string;
    chapters: Array<{ id: string; title: string; prerequisites: string[]; unlocks: string[]; difficulty1to5: number; coreSkill: string }>;
  } | null>(null);

  // #15 Syllabus Tracking form
  const [newSylSubject, setNewSylSubject] = useState('');
  const [newSylUnit, setNewSylUnit] = useState('');
  const [newSylDiff, setNewSylDiff] = useState<1 | 2 | 3 | 4 | 5>(3);

  // #16 Question Generator
  const [qTopic, setQTopic] = useState('Kirchhoff Laws & RC Circuits');
  const [qDiff, setQDiff] = useState<'Foundational' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [qCount, setQCount] = useState(5);
  const [qSet, setQSet] = useState<Array<{ question: string; options: string[]; correctIndex: number; explanation: string; conceptTag: string }>>([]);
  const [qAnswers, setQAnswers] = useState<Record<number, number>>({});

  // #18 Learning Recommendations
  const [recRes, setRecRes] = useState<{
    focusHeadline: string;
    recommendations: Array<{ priority: string; topic: string; reason: string; recommendedAction: string; estMinutes: number }>;
  } | null>(null);

  // #19 Research Notebook
  const [rnTitle, setRnTitle] = useState('');
  const [rnCite, setRnCite] = useState('');
  const [rnHypo, setRnHypo] = useState('');
  const [rnFindings, setRnFindings] = useState('');

  // #20 Personal Knowledge Search
  const [pkQuery, setPkQuery] = useState('');

  const runKnowledgeMap = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ graph: NonNullable<typeof mapData>; meta: V50ApiMeta }>(
        '/api/v50/brain/knowledge-graph',
        { domain: mapTopic },
      );
      setMapData(resp.graph);
      setActiveMapNode(resp.graph.nodes[0]?.id || '');
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to build knowledge map.');
    } finally {
      setBusy(false);
    }
  };

  const runTextbookCompare = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ comparison: NonNullable<typeof cmpRes>; meta: V50ApiMeta }>(
        '/api/v50/knowledge/textbook-compare',
        { topic: cmpTopic, sourceA, sourceB },
      );
      setCmpRes(resp.comparison);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Textbook comparison failed.');
    } finally {
      setBusy(false);
    }
  };

  const runChapterDeps = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ dependencyMap: NonNullable<typeof depRes>; meta: V50ApiMeta }>(
        '/api/v50/knowledge/chapter-deps',
        { subject: depSubject },
      );
      setDepRes(resp.dependencyMap);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dependency mapping failed.');
    } finally {
      setBusy(false);
    }
  };

  const runQuestionGen = async () => {
    setBusy(true);
    setError('');
    setQAnswers({});
    try {
      const resp = await v50Post<{ set: { questions: typeof qSet }; meta: V50ApiMeta }>(
        '/api/v50/knowledge/question-gen',
        { topic: qTopic, difficulty: qDiff, count: qCount },
      );
      setQSet(resp.set.questions || []);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Question generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runRecommendations = async () => {
    setBusy(true);
    setError('');
    try {
      const snapshot = [
        `Syllabus Units:\n${store.syllabusItems.map((s) => `- ${s.subject} / ${s.unit}: difficulty ${s.difficulty}/5, mastery ${s.masteryPct}%, completed=${s.completed}`).join('\n')}`,
        `Completed Quizzes: ${quizzes.length}`,
        `Study Notes: ${notes.length}, Flashcard Decks: ${decks.length}`,
      ].join('\n\n');
      const resp = await v50Post<{ plan: NonNullable<typeof recRes>; meta: V50ApiMeta }>(
        '/api/v50/knowledge/recommendations',
        { masterySnapshot: snapshot },
      );
      setRecRes(resp.plan);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recommendation synthesis failed.');
    } finally {
      setBusy(false);
    }
  };

  const unifiedLibrary = useMemo(() => {
    const items: Array<{ id: string; kind: 'pdf' | 'note' | 'deck'; title: string; subtitle: string }> = [];
    if (libFilter === 'all' || libFilter === 'pdf') {
      pdfs.forEach((p) =>
        items.push({ id: `pdf_${p.id}`, kind: 'pdf', title: p.title, subtitle: `${p.fileName || 'PDF'} · ${p.pageCount} pages` }),
      );
    }
    if (libFilter === 'all' || libFilter === 'note') {
      notes.forEach((n) =>
        items.push({ id: `note_${n.id}`, kind: 'note', title: n.title, subtitle: `${n.subject} · ${n.folder}` }),
      );
    }
    if (libFilter === 'all' || libFilter === 'deck') {
      decks.forEach((d) =>
        items.push({ id: `deck_${d.id}`, kind: 'deck', title: d.title, subtitle: `${d.subject} · ${d.cardCount} cards` }),
      );
    }
    return items;
  }, [libFilter, pdfs, notes, decks]);

  const personalSearchResults = useMemo(() => {
    const q = pkQuery.trim().toLowerCase();
    const rows: Array<{ id: string; source: string; title: string; snippet: string }> = [];
    notes.forEach((n) => {
      if (!q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)) {
        rows.push({ id: `n_${n.id}`, source: 'Note', title: n.title, snippet: n.content.slice(0, 120) });
      }
    });
    decks.forEach((d) => {
      if (!q || d.title.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)) {
        rows.push({ id: `d_${d.id}`, source: 'Deck', title: d.title, snippet: `${d.subject} · ${d.cardCount} cards` });
      }
    });
    pdfs.forEach((p) => {
      if (!q || p.title.toLowerCase().includes(q) || (p.fileName || '').toLowerCase().includes(q)) {
        rows.push({ id: `p_${p.id}`, source: 'PDF', title: p.title, snippet: `${p.fileName || 'PDF'} · ${p.pageCount} pages` });
      }
    });
    store.researchNotebook.forEach((r) => {
      if (!q || r.title.toLowerCase().includes(q) || r.hypothesis.toLowerCase().includes(q) || r.findings.toLowerCase().includes(q)) {
        rows.push({ id: `r_${r.id}`, source: 'Research Notebook', title: r.title, snippet: r.findings.slice(0, 120) });
      }
    });
    store.syllabusItems.forEach((s) => {
      if (!q || s.unit.toLowerCase().includes(q) || s.subject.toLowerCase().includes(q)) {
        rows.push({ id: `s_${s.id}`, source: 'Syllabus', title: `${s.subject}: ${s.unit}`, snippet: `Difficulty ${s.difficulty}/5 · Mastery ${s.masteryPct}%` });
      }
    });
    return rows.slice(0, 30);
  }, [pkQuery, notes, decks, pdfs, store.researchNotebook, store.syllabusItems]);

  const exportNotebookMd = () => {
    const md = store.researchNotebook
      .map(
        (r) =>
          `# ${r.title}\n- Citation: ${r.citation}\n- Updated: ${r.updatedAt}\n\n## Hypothesis\n${r.hypothesis}\n\n## Findings\n${r.findings}\n`,
      )
      .join('\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scarvex-v5-research-notebook.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
          <BookOpen className="w-3.5 h-3.5 text-[#FFFFFF]" />
          SCARVEX EDU AI · KNOWLEDGE HUB
        </div>
        <h2 className="text-xl font-bold text-[#FFFFFF] tracking-tight mt-1">
          SCARVEX KNOWLEDGE — Curated Library, Maps &amp; Mastery Intelligence
        </h2>
        <p className="text-xs text-[#A1A1AA] mt-1">
          10 knowledge engineering tools covering interactive maps, textbook comparison, dependency DAGs, difficulty heatmaps, and unified personal search.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {KNOWLEDGE_TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
              }}
              className={`rounded-xl border px-3 py-2.5 text-left transition-colors flex items-center gap-2 ${
                active
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                  : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className={`text-[10px] font-mono ${active ? 'text-[#000000]/70' : 'text-[#A1A1AA]'}`}>{item.badge}</div>
                <div className="text-xs truncate">{item.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">{error}</div>
      )}
      {lastMeta && (
        <div className="text-[11px] font-mono text-[#A1A1AA] flex flex-wrap gap-3 px-1">
          <span>MODEL: {lastMeta.model}</span>
          <span>PROVIDER: {lastMeta.providerLabel}</span>
          <span>LATENCY: {lastMeta.latencyMs}ms</span>
        </div>
      )}

      {/* #11 INTERACTIVE KNOWLEDGE MAPS */}
      {tab === 'maps' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#11 Interactive Knowledge Maps</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={mapTopic}
              onChange={(e) => setMapTopic(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runKnowledgeMap}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {busy ? 'Building Map...' : 'Generate Knowledge Map'}
            </button>
          </div>
          {mapData && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-[#292929] pt-4">
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {mapData.nodes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setActiveMapNode(n.id)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      activeMapNode === n.id
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                        : 'border-[#292929] bg-[#181818] text-[#FFFFFF] hover:border-[#52525B]'
                    }`}
                  >
                    <div className={`text-[10px] font-mono ${activeMapNode === n.id ? 'text-[#000000]/70' : 'text-[#A1A1AA]'}`}>
                      {n.id} · {n.cluster}
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{n.label}</div>
                  </button>
                ))}
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Concept Detail</div>
                {(() => {
                  const sel = mapData.nodes.find((n) => n.id === activeMapNode) || mapData.nodes[0];
                  if (!sel) return null;
                  return (
                    <>
                      <div className="text-sm font-bold text-[#FFFFFF]">{sel.label}</div>
                      <p className="text-xs text-[#D0D0D0] leading-relaxed">{sel.detail}</p>
                      <div className="border-t border-[#292929] pt-2 space-y-1">
                        {mapData.edges
                          .filter((e) => e.from === sel.id || e.to === sel.id)
                          .map((e, i) => (
                            <div key={i} className="text-[11px] font-mono text-[#A1A1AA]">
                              {e.from} → {e.to}: {e.relation}
                            </div>
                          ))}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #12 PERSONAL DIGITAL LIBRARY */}
      {tab === 'library' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#12 Personal Digital Library ({unifiedLibrary.length} items)</h3>
            <div className="flex gap-1.5">
              {(['all', 'pdf', 'note', 'deck'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLibFilter(f)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono uppercase ${
                    libFilter === f
                      ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                      : 'border-[#292929] bg-[#181818] text-[#D0D0D0]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {unifiedLibrary.map((item) => (
              <div key={item.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{item.kind}</div>
                <div className="text-sm font-semibold text-[#FFFFFF] truncate">{item.title}</div>
                <div className="text-xs text-[#D0D0D0] truncate">{item.subtitle}</div>
              </div>
            ))}
            {unifiedLibrary.length === 0 && (
              <p className="text-xs text-[#A1A1AA]">No items match this filter yet. Create notes, PDFs, or flashcard decks to populate your library.</p>
            )}
          </div>
        </div>
      )}

      {/* #13 TEXTBOOK COMPARISON */}
      {tab === 'textbook_compare' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#13 Textbook Comparison Studio</h3>
          <input
            value={cmpTopic}
            onChange={(e) => setCmpTopic(e.target.value)}
            placeholder="Concept topic..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <textarea
              value={sourceA}
              onChange={(e) => setSourceA(e.target.value)}
              rows={4}
              placeholder="Textbook Excerpt A..."
              className="rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs text-[#FFFFFF]"
            />
            <textarea
              value={sourceB}
              onChange={(e) => setSourceB(e.target.value)}
              rows={4}
              placeholder="Textbook Excerpt B..."
              className="rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={runTextbookCompare}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Comparing Excerpts...' : 'Compare Sources'}
          </button>

          {cmpRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <p className="text-sm font-semibold text-[#FFFFFF]">{cmpRes.verdict}</p>
              <div className="overflow-x-auto rounded-xl border border-[#292929]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#181818] text-[#A1A1AA] font-mono">
                    <tr>
                      <th className="p-2.5">Dimension</th>
                      <th className="p-2.5">Source A</th>
                      <th className="p-2.5">Source B</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#292929]">
                    {cmpRes.comparisonTable.map((row, idx) => (
                      <tr key={idx} className="bg-[#111111]">
                        <td className="p-2.5 font-semibold text-[#FFFFFF]">{row.dimension}</td>
                        <td className="p-2.5 text-[#D0D0D0]">{row.sourceA}</td>
                        <td className="p-2.5 text-[#D0D0D0]">{row.sourceB}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Unified Explanation</div>
                <p className="text-xs text-[#FFFFFF] mt-1 leading-relaxed">{cmpRes.bestUnifiedExplanation}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #14 CHAPTER DEPENDENCY MAPPING */}
      {tab === 'chapter_deps' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#14 Chapter Dependency Mapping</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={depSubject}
              onChange={(e) => setDepSubject(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runChapterDeps}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {busy ? 'Mapping DAG...' : 'Map Prerequisites'}
            </button>
          </div>
          {depRes && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 border-t border-[#292929] pt-4">
              {depRes.chapters.map((ch) => (
                <div key={ch.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                    <span className="text-[#FFFFFF]">{ch.id}</span>
                    <span>DIFF {ch.difficulty1to5}/5</span>
                  </div>
                  <div className="text-sm font-semibold text-[#FFFFFF]">{ch.title}</div>
                  <p className="text-xs text-[#D0D0D0]">{ch.coreSkill}</p>
                  <div className="text-[11px] font-mono text-[#A1A1AA] pt-1 border-t border-[#292929]">
                    Requires: {ch.prerequisites.join(', ') || 'None'}
                  </div>
                  <div className="text-[11px] font-mono text-[#D0D0D0]">
                    Unlocks: {ch.unlocks.join(', ') || 'Capstone'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* #15 SYLLABUS TRACKING */}
      {tab === 'syllabus' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#15 Syllabus Mastery Tracker</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              value={newSylSubject}
              onChange={(e) => setNewSylSubject(e.target.value)}
              placeholder="Subject (e.g. Physics)"
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={newSylUnit}
              onChange={(e) => setNewSylUnit(e.target.value)}
              placeholder="Chapter / Unit title..."
              className="md:col-span-2 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={newSylDiff}
              onChange={(e) => setNewSylDiff(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value={1}>Difficulty 1/5</option>
              <option value={2}>Difficulty 2/5</option>
              <option value={3}>Difficulty 3/5</option>
              <option value={4}>Difficulty 4/5</option>
              <option value={5}>Difficulty 5/5</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!newSylSubject.trim() || !newSylUnit.trim()) return;
              persistStore((prev) => ({
                ...prev,
                syllabusItems: [
                  {
                    id: makeV50Id('sy'),
                    subject: newSylSubject.trim(),
                    unit: newSylUnit.trim(),
                    difficulty: newSylDiff,
                    masteryPct: 25,
                    completed: false,
                  },
                  ...prev.syllabusItems,
                ],
              }));
              setNewSylSubject('');
              setNewSylUnit('');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Syllabus Unit
          </button>

          <div className="space-y-2.5">
            {store.syllabusItems.map((item) => (
              <div key={item.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">{item.subject} · DIFF {item.difficulty}/5</span>
                    <div className="text-sm font-semibold text-[#FFFFFF]">{item.unit}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#FFFFFF]">{item.masteryPct}%</span>
                    <button
                      type="button"
                      onClick={() =>
                        persistStore((prev) => ({
                          ...prev,
                          syllabusItems: prev.syllabusItems.map((s) =>
                            s.id === item.id ? { ...s, completed: !s.completed, masteryPct: !s.completed ? 100 : s.masteryPct } : s,
                          ),
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono ${
                        item.completed
                          ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                          : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                      }`}
                    >
                      {item.completed ? 'COMPLETED' : 'IN PROGRESS'}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={item.masteryPct}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    persistStore((prev) => ({
                      ...prev,
                      syllabusItems: prev.syllabusItems.map((s) =>
                        s.id === item.id ? { ...s, masteryPct: val, completed: val >= 95 } : s,
                      ),
                    }));
                  }}
                  className="w-full accent-[#FFFFFF]"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #16 QUESTION GENERATOR */}
      {tab === 'questions' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#16 Adaptive Question Generator</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              value={qTopic}
              onChange={(e) => setQTopic(e.target.value)}
              className="md:col-span-2 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <select
              value={qDiff}
              onChange={(e) => setQDiff(e.target.value as typeof qDiff)}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="Foundational">Foundational</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
            <input
              type="number"
              min={2}
              max={12}
              value={qCount}
              onChange={(e) => setQCount(Number(e.target.value) || 5)}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={runQuestionGen}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Generating Questions...' : 'Generate Interactive MCQ Set'}
          </button>

          {qSet.length > 0 && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              {qSet.map((q, idx) => {
                const chosen = qAnswers[idx];
                const answered = chosen !== undefined;
                return (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#A1A1AA]">
                      <span>Q{idx + 1}</span>
                      <span>{q.conceptTag}</span>
                    </div>
                    <p className="text-sm font-medium text-[#FFFFFF]">{q.question}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const isPicked = chosen === optIdx;
                        const isRight = optIdx === q.correctIndex;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => setQAnswers((prev) => ({ ...prev, [idx]: optIdx }))}
                            className={`rounded-lg border p-2.5 text-left text-xs transition-colors ${
                              answered && isRight
                                ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                                : isPicked
                                  ? 'border-[#808080] bg-[#111111] text-[#FFFFFF]'
                                  : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B]'
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}. {opt}
                          </button>
                        );
                      })}
                    </div>
                    {answered && (
                      <p className="text-xs text-[#D0D0D0] border-t border-[#292929] pt-2">
                        {chosen === q.correctIndex ? 'Correct. ' : 'Review needed. '}
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* #17 CONCEPT DIFFICULTY HEATMAP */}
      {tab === 'heatmap' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#17 Concept Difficulty &amp; Risk Heatmap (Monochrome Intensity)</h3>
          <p className="text-xs text-[#A1A1AA]">
            Computed deterministically from your Syllabus Tracking units: Risk Index = Difficulty × (100 - Mastery%). Brighter tiles indicate highest urgent review priority.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {store.syllabusItems.map((item) => {
              const riskScore = Math.round((item.difficulty * (100 - item.masteryPct)) / 5);
              const tileClass =
                riskScore >= 45
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : riskScore >= 25
                    ? 'bg-[#D0D0D0] text-[#000000] border-[#D0D0D0]'
                    : riskScore >= 12
                      ? 'bg-[#303030] text-[#FFFFFF] border-[#808080]'
                      : 'bg-[#181818] text-[#D0D0D0] border-[#292929]';
              return (
                <div key={item.id} className={`rounded-xl border p-4 space-y-1.5 ${tileClass}`}>
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase">
                    <span>{item.subject}</span>
                    <span>RISK {riskScore}</span>
                  </div>
                  <div className="text-sm font-bold">{item.unit}</div>
                  <div className="text-xs font-mono">
                    Diff {item.difficulty}/5 · Mastery {item.masteryPct}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* #18 LEARNING RECOMMENDATIONS */}
      {tab === 'recommendations' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#18 Personalized Learning Recommendations</h3>
          <p className="text-xs text-[#A1A1AA]">
            Analyzes your live Syllabus Tracker ({store.syllabusItems.length} units), Quizzes ({quizzes.length}), and Study Notes ({notes.length}).
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={runRecommendations}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Computing Priorities...' : 'Generate Study Recommendations'}
          </button>
          {recRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <h4 className="text-base font-bold text-[#FFFFFF]">{recRes.focusHeadline}</h4>
              <div className="space-y-2.5">
                {recRes.recommendations.map((r, i) => (
                  <div key={i} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#FFFFFF]">{r.priority.toUpperCase()} PRIORITY · {r.topic}</span>
                      <span className="text-[#A1A1AA]">{r.estMinutes} min</span>
                    </div>
                    <p className="text-xs text-[#A1A1AA]">{r.reason}</p>
                    <p className="text-xs text-[#FFFFFF] pt-1">Action: {r.recommendedAction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #19 RESEARCH NOTEBOOK */}
      {tab === 'notebook' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#19 Structured Research Notebook</h3>
            <button
              type="button"
              onClick={exportNotebookMd}
              className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
            >
              Export Markdown
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              value={rnTitle}
              onChange={(e) => setRnTitle(e.target.value)}
              placeholder="Entry Title..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={rnCite}
              onChange={(e) => setRnCite(e.target.value)}
              placeholder="Source / Citation..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <textarea
              value={rnHypo}
              onChange={(e) => setRnHypo(e.target.value)}
              rows={2}
              placeholder="Hypothesis..."
              className="rounded-xl border border-[#292929] bg-[#181818] p-2.5 text-xs text-[#FFFFFF]"
            />
            <textarea
              value={rnFindings}
              onChange={(e) => setRnFindings(e.target.value)}
              rows={2}
              placeholder="Empirical observations & findings..."
              className="rounded-xl border border-[#292929] bg-[#181818] p-2.5 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!rnTitle.trim()) return;
              persistStore((prev) => ({
                ...prev,
                researchNotebook: [
                  {
                    id: makeV50Id('rn'),
                    title: rnTitle.trim(),
                    citation: rnCite.trim() || 'Independent Lab Study',
                    hypothesis: rnHypo.trim(),
                    findings: rnFindings.trim(),
                    updatedAt: new Date().toISOString().slice(0, 10),
                  },
                  ...prev.researchNotebook,
                ],
              }));
              setRnTitle('');
              setRnCite('');
              setRnHypo('');
              setRnFindings('');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
          >
            Save Notebook Entry
          </button>

          <div className="space-y-2.5">
            {store.researchNotebook.map((entry) => (
              <div key={entry.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#FFFFFF]">{entry.title}</div>
                    <div className="text-[11px] font-mono text-[#A1A1AA]">
                      {entry.citation} · {entry.updatedAt}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete research note"
                    onClick={() =>
                      persistStore((prev) => ({
                        ...prev,
                        researchNotebook: prev.researchNotebook.filter((x) => x.id !== entry.id),
                      }))
                    }
                    className="text-[#A1A1AA] hover:text-[#FFFFFF] p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-[#D0D0D0]">
                  <strong className="text-[#FFFFFF]">Hypothesis:</strong> {entry.hypothesis}
                </p>
                <p className="text-xs text-[#D0D0D0]">
                  <strong className="text-[#FFFFFF]">Findings:</strong> {entry.findings}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #20 PERSONAL KNOWLEDGE SEARCH */}
      {tab === 'search' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#20 Unified Personal Knowledge Search</h3>
          <div className="relative">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-3" />
            <input
              value={pkQuery}
              onChange={(e) => setPkQuery(e.target.value)}
              placeholder="Search across notes, flashcard decks, PDFs, research notebook, and syllabus..."
              className="w-full rounded-xl border border-[#292929] bg-[#181818] pl-9 pr-3 py-2.5 text-sm text-[#FFFFFF]"
            />
          </div>
          <div className="space-y-2">
            {personalSearchResults.map((row) => (
              <div key={row.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 flex items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{row.source}</div>
                  <div className="text-sm font-semibold text-[#FFFFFF] truncate">{row.title}</div>
                  <div className="text-xs text-[#D0D0D0] truncate">{row.snippet}</div>
                </div>
              </div>
            ))}
            {personalSearchResults.length === 0 && (
              <p className="text-xs text-[#A1A1AA]">No matching knowledge records found.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
