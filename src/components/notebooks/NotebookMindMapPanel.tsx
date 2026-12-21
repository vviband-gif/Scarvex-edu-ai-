import React, { useMemo, useRef, useState } from 'react';
import {
  Clock,
  Download,
  Edit3,
  GitBranch,
  Loader2,
  Maximize2,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { exportNotebookContentToPdf } from '../../lib/notebookStore';
import type {
  KnowledgeGraphPayload,
  MindMapNodeData,
  MindMapPayload,
  NotebookSource,
} from '../../types/notebooks';

interface PositionedNode {
  id: string;
  label: string;
  detail?: string;
  depth: number;
  x: number;
  y: number;
  parentId?: string;
  hasChildren: boolean;
  collapsed: boolean;
}

function layoutMindMap(
  root: MindMapNodeData,
  overrides: Record<string, { x: number; y: number }>,
): PositionedNode[] {
  const nodes: PositionedNode[] = [];
  const centerX = 480;
  const centerY = 300;

  const rootPos = overrides[root.id] ?? { x: centerX, y: centerY };
  nodes.push({
    id: root.id,
    label: root.label,
    detail: root.detail,
    depth: 0,
    x: rootPos.x,
    y: rootPos.y,
    hasChildren: (root.children?.length ?? 0) > 0,
    collapsed: Boolean(root.collapsed),
  });

  if (root.collapsed) return nodes;

  const branches = root.children ?? [];
  branches.forEach((branch, bIdx) => {
    const angle = (bIdx / Math.max(1, branches.length)) * Math.PI * 2 - Math.PI / 2;
    const bx = overrides[branch.id]?.x ?? centerX + Math.cos(angle) * 230;
    const by = overrides[branch.id]?.y ?? centerY + Math.sin(angle) * 165;
    nodes.push({
      id: branch.id,
      label: branch.label,
      detail: branch.detail,
      depth: 1,
      x: bx,
      y: by,
      parentId: root.id,
      hasChildren: (branch.children?.length ?? 0) > 0,
      collapsed: Boolean(branch.collapsed),
    });

    if (branch.collapsed) return;
    const subs = branch.children ?? [];
    subs.forEach((sub, sIdx) => {
      const spread = 0.42;
      const subAngle = angle + (sIdx - (subs.length - 1) / 2) * spread;
      const sx = overrides[sub.id]?.x ?? bx + Math.cos(subAngle) * 165;
      const sy = overrides[sub.id]?.y ?? by + Math.sin(subAngle) * 110;
      nodes.push({
        id: sub.id,
        label: sub.label,
        detail: sub.detail,
        depth: 2,
        x: sx,
        y: sy,
        parentId: branch.id,
        hasChildren: (sub.children?.length ?? 0) > 0,
        collapsed: Boolean(sub.collapsed),
      });
    });
  });

  return nodes;
}

function updateNodeTree(
  node: MindMapNodeData,
  targetId: string,
  updater: (n: MindMapNodeData) => MindMapNodeData,
): MindMapNodeData {
  if (node.id === targetId) return updater(node);
  return {
    ...node,
    children: (node.children || []).map((c) => updateNodeTree(c, targetId, updater)),
  };
}

function mindMapToMarkdown(node: MindMapNodeData, depth = 0): string {
  const indent = '  '.repeat(depth);
  const head =
    depth === 0 ? `# ${node.label}` : `${indent}- **${node.label}**${node.detail ? `: ${node.detail}` : ''}`;
  const kids = (node.children || []).map((c) => mindMapToMarkdown(c, depth + 1)).join('\n');
  return kids ? `${head}\n${kids}` : head;
}

const RELATION_COLORS: Record<string, string> = {
  prerequisite: '#FFFFFF',
  depends_on: '#D0D0D0',
  part_of: '#808080',
  contrasts: '#D0D0D0',
  cross_subject: '#808080',
};

const TIER_FILLS: Record<string, string> = {
  foundation: '#0A0A0A',
  core: '#141414',
  advanced: '#1C1C1C',
};

interface NotebookMindMapPanelProps {
  notebookTitle: string;
  sources: NotebookSource[];
  mindMap: MindMapPayload | null;
  knowledgeGraph?: KnowledgeGraphPayload | null;
  outputLanguage?: string;
  onSaveMindMap: (next: MindMapPayload) => Promise<void>;
  onSaveKnowledgeGraph?: (next: KnowledgeGraphPayload) => Promise<void>;
  onAwardXp: () => void;
}

type VisualViewMode = 'mind_map' | 'knowledge_graph' | 'timeline' | 'flowchart' | 'matrix';

export function NotebookMindMapPanel({
  notebookTitle,
  sources,
  mindMap,
  knowledgeGraph = null,
  outputLanguage = 'English',
  onSaveMindMap,
  onSaveKnowledgeGraph,
  onAwardXp,
}: NotebookMindMapPanelProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const kgSvgRef = useRef<SVGSVGElement | null>(null);
  const [viewMode, setViewMode] = useState<VisualViewMode>('mind_map');
  const [generating, setGenerating] = useState(false);
  const [generatingKg, setGeneratingKg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [overrides, setOverrides] = useState<Record<string, { x: number; y: number }>>({});
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editDetail, setEditDetail] = useState('');

  // Knowledge Graph filter & inspector state
  const [kgSearch, setKgSearch] = useState('');
  const [kgTierFilter, setKgTierFilter] = useState<'all' | 'foundation' | 'core' | 'advanced'>('all');
  const [kgSubjectFilter, setKgSubjectFilter] = useState('All');
  const [selectedKgNodeId, setSelectedKgNodeId] = useState<string | null>(null);

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );

  const positioned = useMemo(
    () => (mindMap?.root ? layoutMindMap(mindMap.root, overrides) : []),
    [mindMap, overrides],
  );

  const nodeMap = useMemo(() => {
    const m = new Map<string, PositionedNode>();
    positioned.forEach((n) => m.set(n.id, n));
    return m;
  }, [positioned]);

  const kgSubjects = useMemo(() => {
    const s = new Set<string>(['All']);
    (knowledgeGraph?.nodes || []).forEach((n) => {
      if (n.subject) s.add(n.subject);
    });
    return Array.from(s);
  }, [knowledgeGraph]);

  const kgPositioned = useMemo(() => {
    const nodes = knowledgeGraph?.nodes || [];
    const q = kgSearch.trim().toLowerCase();
    const filtered = nodes.filter((n) => {
      if (kgTierFilter !== 'all' && n.tier !== kgTierFilter) return false;
      if (kgSubjectFilter !== 'All' && n.subject !== kgSubjectFilter) return false;
      if (q && !`${n.label} ${n.subject} ${n.summary}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const cx = 480;
    const cy = 290;
    const tiers: Record<string, number> = { foundation: 140, core: 240, advanced: 330 };
    return filtered.map((n, idx) => {
      const angle = (idx / Math.max(1, filtered.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = tiers[n.tier] || 220;
      return {
        ...n,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * Math.min(220, radius * 0.72),
      };
    });
  }, [knowledgeGraph, kgSearch, kgTierFilter, kgSubjectFilter]);

  const kgPosMap = useMemo(() => {
    const m = new Map<string, (typeof kgPositioned)[number]>();
    kgPositioned.forEach((n) => m.set(n.id, n));
    return m;
  }, [kgPositioned]);

  const selectedKgNode = useMemo(
    () => (knowledgeGraph?.nodes || []).find((n) => n.id === selectedKgNodeId) || null,
    [knowledgeGraph, selectedKgNodeId],
  );

  const handleGenerateMindMap = async () => {
    if (selectedSources.length === 0 || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'mind_map',
          notebookTitle,
          language: outputLanguage,
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.data?.root) {
        throw new Error(json?.error || 'Could not generate mind map.');
      }
      setOverrides({});
      setPan({ x: 0, y: 0 });
      setZoom(1);
      await onSaveMindMap({
        title: String(json.data.title || `${notebookTitle} Mind Map`),
        root: json.data.root as MindMapNodeData,
      });
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mind map generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateKnowledgeGraph = async () => {
    if (selectedSources.length === 0 || generatingKg) return;
    setGeneratingKg(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/knowledge-graph', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notebookTitle,
          language: outputLanguage,
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.graph) {
        throw new Error(json?.error || 'Could not build Knowledge Graph.');
      }
      const g = json.graph as KnowledgeGraphPayload;
      const normalized: KnowledgeGraphPayload = {
        title: g.title || `${notebookTitle} Knowledge Graph`,
        nodes: Array.isArray(g.nodes) ? g.nodes : [],
        edges: Array.isArray(g.edges) ? g.edges : [],
        timeline: Array.isArray(g.timeline) ? g.timeline : [],
        flowchartSteps: Array.isArray(g.flowchartSteps) ? g.flowchartSteps : [],
        comparisonMatrix: g.comparisonMatrix?.headers ? g.comparisonMatrix : { headers: [], rows: [] },
        updatedAtMs: Date.now(),
      };
      if (onSaveKnowledgeGraph) {
        await onSaveKnowledgeGraph(normalized);
      }
      if (normalized.nodes[0]) setSelectedKgNodeId(normalized.nodes[0].id);
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Knowledge graph generation failed.');
    } finally {
      setGeneratingKg(false);
    }
  };

  const handleToggleCollapse = (id: string) => {
    if (!mindMap) return;
    const nextRoot = updateNodeTree(mindMap.root, id, (n) => ({
      ...n,
      collapsed: !n.collapsed,
    }));
    void onSaveMindMap({ ...mindMap, root: nextRoot });
  };

  const handleSaveNodeEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mindMap || !selectedNodeId || !editLabel.trim()) return;
    const nextRoot = updateNodeTree(mindMap.root, selectedNodeId, (n) => ({
      ...n,
      label: editLabel.trim(),
      detail: editDetail.trim(),
    }));
    void onSaveMindMap({ ...mindMap, root: nextRoot });
  };

  const exportSvg = (targetSvg: SVGSVGElement | null, filename: string) => {
    if (!targetSvg) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(targetSvg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace(/\s+/g, '-').toLowerCase()}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const exportPng = (targetSvg: SVGSVGElement | null, filename: string) => {
    if (!targetSvg) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(targetSvg);
    const img = new Image();
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1440;
      canvas.height = 900;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${filename.replace(/\s+/g, '-').toLowerCase()}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const exportKnowledgeGraphPdf = () => {
    if (!knowledgeGraph) return;
    const md = [
      `# ${knowledgeGraph.title}`,
      '## Concepts',
      ...knowledgeGraph.nodes.map((n) => `- **${n.label}** (${n.subject} · ${n.tier}): ${n.summary}`),
      '## Relationships & Prerequisites',
      ...knowledgeGraph.edges.map((e) => `- ${e.from} --[${e.relation}]--> ${e.to}: ${e.note}`),
      knowledgeGraph.timeline.length
        ? `## Timeline\n${knowledgeGraph.timeline.map((t) => `- **${t.period}** — ${t.event}: ${t.significance}`).join('\n')}`
        : '',
      knowledgeGraph.flowchartSteps.length
        ? `## Process Flowchart\n${knowledgeGraph.flowchartSteps.map((s) => `${s.step}. **${s.label}**${s.decision ? ` (Decision: ${s.decision})` : ''}${s.nextStep ? ` -> ${s.nextStep}` : ''}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    void exportNotebookContentToPdf(knowledgeGraph.title, 'SCARVEX Knowledge Graph Pack', md);
  };

  return (
    <div className="space-y-3">
      {/* Mode Switcher + Actions */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] overflow-x-auto no-scrollbar">
          {[
            { id: 'mind_map' as const, label: 'Mind Map', icon: Network },
            { id: 'knowledge_graph' as const, label: 'Knowledge Graph', icon: Sparkles },
            { id: 'timeline' as const, label: 'Timeline', icon: Clock },
            { id: 'flowchart' as const, label: 'Flowchart', icon: GitBranch },
            { id: 'matrix' as const, label: 'Comparison Matrix', icon: Table2 },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`min-h-[32px] px-3 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                viewMode === tab.id ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <tab.icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {viewMode === 'mind_map' ? (
            <>
              <button
                type="button"
                disabled={generating || selectedSources.length === 0}
                onClick={() => void handleGenerateMindMap()}
                className="min-h-[34px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                {mindMap ? 'Regenerate Map' : 'Generate Mind Map'}
              </button>
              {mindMap && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                    aria-label="Zoom in"
                    className="p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[#FFFFFF]"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                    aria-label="Zoom out"
                    className="p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[#FFFFFF]"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    aria-label="Reset view"
                    className="p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[#FFFFFF]"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => exportPng(svgRef.current, mindMap.title)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1 hover:border-[#52525B]"
                  >
                    <Download className="w-3 h-3 text-[#D0D0D0]" />
                    PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => exportSvg(svgRef.current, mindMap.title)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1 hover:border-[#52525B]"
                  >
                    <Download className="w-3 h-3 text-[#D0D0D0]" />
                    SVG
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        mindMap.title,
                        'SCARVEX AI NOTEBOOKS · Mind Map Outline',
                        mindMapToMarkdown(mindMap.root),
                      )
                    }
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1 hover:border-[#52525B]"
                  >
                    <Download className="w-3 h-3 text-[#D0D0D0]" />
                    PDF
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={generatingKg || selectedSources.length === 0}
                onClick={() => void handleGenerateKnowledgeGraph()}
                className="min-h-[34px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {generatingKg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {knowledgeGraph ? 'Rebuild Graph Pack' : 'Build Knowledge Graph Pack'}
              </button>
              {knowledgeGraph && viewMode === 'knowledge_graph' && (
                <button
                  type="button"
                  onClick={() => exportSvg(kgSvgRef.current, knowledgeGraph.title)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1 hover:border-[#52525B]"
                >
                  <Download className="w-3 h-3 text-[#D0D0D0]" />
                  SVG
                </button>
              )}
              {knowledgeGraph && (
                <button
                  type="button"
                  onClick={exportKnowledgeGraphPdf}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1 hover:border-[#52525B]"
                >
                  <Download className="w-3 h-3 text-[#D0D0D0]" />
                  PDF
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#222222] border border-[#808080] text-xs text-[#FFFFFF]">
          {error}
        </div>
      )}

      {/* VIEW 1: INTERACTIVE MIND MAP */}
      {viewMode === 'mind_map' &&
        (!mindMap ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-16 text-center space-y-2">
            <Network className="w-8 h-8 text-[#D0D0D0] mx-auto" />
            <p className="text-sm font-medium text-[var(--text-primary)]">No Mind Map generated yet</p>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              Click Generate Mind Map to visualize concepts, definitions, and branches from your active sources. Drag nodes, collapse branches, and export to PNG, SVG, or PDF.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-9 rounded-2xl border border-[var(--border-hairline)] overflow-hidden relative h-[520px] select-none bg-[#111111]">
              <svg
                ref={svgRef}
                viewBox="0 0 960 600"
                className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
                onPointerDown={(e) => {
                  if ((e.target as Element).closest('[data-node-id]')) return;
                  setPanning(true);
                  dragStartRef.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
                }}
                onPointerMove={(e) => {
                  if (draggingNodeId && dragStartRef.current) {
                    const dx = (e.clientX - dragStartRef.current.x) / zoom;
                    const dy = (e.clientY - dragStartRef.current.y) / zoom;
                    setOverrides((prev) => ({
                      ...prev,
                      [draggingNodeId]: {
                        x: dragStartRef.current!.origX + dx,
                        y: dragStartRef.current!.origY + dy,
                      },
                    }));
                  } else if (panning && dragStartRef.current) {
                    setPan({
                      x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
                      y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y),
                    });
                  }
                }}
                onPointerUp={() => {
                  setDraggingNodeId(null);
                  setPanning(false);
                  dragStartRef.current = null;
                }}
              >
                <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                  {positioned.map((n) => {
                    if (!n.parentId) return null;
                    const parent = nodeMap.get(n.parentId);
                    if (!parent) return null;
                    const midX = (parent.x + n.x) / 2;
                    return (
                      <path
                        key={`e_${parent.id}_${n.id}`}
                        d={`M ${parent.x} ${parent.y} C ${midX} ${parent.y}, ${midX} ${n.y}, ${n.x} ${n.y}`}
                        fill="none"
                        stroke={n.depth === 1 ? '#FFFFFF' : '#808080'}
                        strokeWidth={n.depth === 1 ? 2.2 : 1.4}
                        strokeOpacity={0.75}
                      />
                    );
                  })}

                  {positioned.map((n) => {
                    const isSel = selectedNodeId === n.id;
                    const w = n.depth === 0 ? 168 : n.depth === 1 ? 148 : 136;
                    const h = n.depth === 0 ? 44 : 36;
                    const fill =
                      n.depth === 0
                        ? '#FFFFFF'
                        : n.depth === 1
                          ? '#141414'
                          : '#0A0A0A';
                    const stroke = isSel
                      ? '#FFFFFF'
                      : n.depth === 0
                        ? '#FFFFFF'
                        : '#808080';
                    const textColor =
                      n.depth === 0 ? '#000000' : '#FFFFFF';

                    return (
                      <g
                        key={n.id}
                        data-node-id={n.id}
                        transform={`translate(${n.x}, ${n.y})`}
                        className="cursor-pointer"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDraggingNodeId(n.id);
                          dragStartRef.current = { x: e.clientX, y: e.clientY, origX: n.x, origY: n.y };
                          setSelectedNodeId(n.id);
                          setEditLabel(n.label);
                          setEditDetail(n.detail || '');
                        }}
                      >
                        <rect
                          x={-w / 2}
                          y={-h / 2}
                          width={w}
                          height={h}
                          rx={12}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={isSel ? 2.4 : 1.3}
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={textColor}
                          fontSize={n.depth === 0 ? 12 : 11}
                          fontWeight={n.depth <= 1 ? 600 : 500}
                        >
                          {n.label.length > 20 ? `${n.label.slice(0, 19)}…` : n.label}
                        </text>
                        {n.hasChildren && (
                          <g
                            transform={`translate(${w / 2 - 2}, 0)`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleCollapse(n.id);
                            }}
                          >
                            <circle r={9} fill="#FFFFFF" />
                            <text
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill="#000000"
                              fontSize={11}
                              fontWeight={700}
                            >
                              {n.collapsed ? '+' : '−'}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>
              <span className="absolute bottom-2.5 left-3 text-[10px] font-mono text-[var(--text-muted)] pointer-events-none">
                Drag nodes to reposition · Drag background to pan · Click +/− to expand/collapse
              </span>
            </div>

            <div className="lg:col-span-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Edit3 className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Node Inspector
              </div>
              {selectedNodeId ? (
                <form onSubmit={handleSaveNodeEdit} className="space-y-3">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Node Label</label>
                    <input
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Definition / Detail</label>
                    <textarea
                      value={editDetail}
                      onChange={(e) => setEditDetail(e.target.value)}
                      rows={4}
                      className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[36px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold"
                  >
                    Update Node
                  </button>
                </form>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  Select any node on the mind map to read its definition or edit its label and notes.
                </p>
              )}
            </div>
          </div>
        ))}

      {/* VIEWS 2–5: KNOWLEDGE GRAPH PACK */}
      {viewMode !== 'mind_map' && !knowledgeGraph && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-16 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-[#D0D0D0] mx-auto" />
          <p className="text-sm font-medium text-[var(--text-primary)]">No Knowledge Graph Pack built yet</p>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
            Construct an automatic Knowledge Graph with prerequisite dependencies, cross-subject connections, a timeline, a process flowchart, and a comparison matrix from your active sources.
          </p>
          <button
            type="button"
            disabled={generatingKg || selectedSources.length === 0}
            onClick={() => void handleGenerateKnowledgeGraph()}
            className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            {generatingKg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Build Knowledge Graph Pack
          </button>
        </div>
      )}

      {/* VIEW 2: KNOWLEDGE GRAPH */}
      {viewMode === 'knowledge_graph' && knowledgeGraph && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={kgSearch}
                onChange={(e) => setKgSearch(e.target.value)}
                placeholder="Search concepts in graph..."
                className="w-full min-h-[34px] pl-8 pr-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <select
              value={kgTierFilter}
              onChange={(e) => setKgTierFilter(e.target.value as 'all' | 'foundation' | 'core' | 'advanced')}
              className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Difficulty Tiers</option>
              <option value="foundation">Foundation</option>
              <option value="core">Core</option>
              <option value="advanced">Advanced</option>
            </select>
            <select
              value={kgSubjectFilter}
              onChange={(e) => setKgSubjectFilter(e.target.value)}
              className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              {kgSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  Subject: {sub}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2 text-[10px] font-mono text-[var(--text-muted)]">
              {Object.entries(RELATION_COLORS).map(([rel, col]) => (
                <span key={rel} className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: col }} />
                  {rel.replace('_', ' ')}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-8 rounded-2xl border border-[var(--border-hairline)] bg-[#111111] h-[500px] overflow-hidden">
              <svg ref={kgSvgRef} viewBox="0 0 960 580" className="w-full h-full">
                {/* Edges */}
                {knowledgeGraph.edges.map((edge, idx) => {
                  const from = kgPosMap.get(edge.from);
                  const to = kgPosMap.get(edge.to);
                  if (!from || !to) return null;
                  const col = RELATION_COLORS[edge.relation] || '#D0D0D0';
                  const isHighlighted =
                    selectedKgNodeId === edge.from || selectedKgNodeId === edge.to;
                  return (
                    <g key={idx}>
                      <line
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke={col}
                        strokeWidth={isHighlighted ? 2.4 : 1.3}
                        strokeOpacity={isHighlighted ? 0.95 : 0.45}
                        strokeDasharray={edge.relation === 'contrasts' ? '5 4' : undefined}
                      />
                    </g>
                  );
                })}

                {/* Nodes */}
                {kgPositioned.map((node) => {
                  const isSel = selectedKgNodeId === node.id;
                  const w = 138;
                  const h = 42;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      className="cursor-pointer"
                      onClick={() => setSelectedKgNodeId(node.id)}
                    >
                      <rect
                        x={-w / 2}
                        y={-h / 2}
                        width={w}
                        height={h}
                        rx={10}
                        fill={TIER_FILLS[node.tier] || '#141414'}
                        stroke={isSel ? '#FFFFFF' : '#808080'}
                        strokeWidth={isSel ? 2.5 : 1.2}
                      />
                      <text
                        y={-5}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={11}
                        fontWeight={600}
                      >
                        {node.label.length > 18 ? `${node.label.slice(0, 17)}…` : node.label}
                      </text>
                      <text y={11} textAnchor="middle" fill="#808080" fontSize={9}>
                        {node.tier.toUpperCase()} · {node.subject.slice(0, 12)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="lg:col-span-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3 overflow-y-auto max-h-[500px]">
              <p className="text-xs font-semibold text-[var(--text-primary)]">Concept &amp; Dependency Inspector</p>
              {selectedKgNode ? (
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">
                      {selectedKgNode.tier} · {selectedKgNode.subject}
                    </p>
                    <h4 className="font-display text-base font-semibold text-[var(--text-primary)] mt-0.5">
                      {selectedKgNode.label}
                    </h4>
                    <p className="text-[var(--text-secondary)] mt-1 leading-relaxed">
                      {selectedKgNode.summary}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
                    <p className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                      Connected Concepts
                    </p>
                    {knowledgeGraph.edges
                      .filter((e) => e.from === selectedKgNode.id || e.to === selectedKgNode.id)
                      .map((e, i) => {
                        const otherId = e.from === selectedKgNode.id ? e.to : e.from;
                        const other = knowledgeGraph.nodes.find((n) => n.id === otherId);
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setSelectedKgNodeId(otherId)}
                            className="w-full text-left p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#FFFFFF] space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[var(--text-primary)]">
                                {other?.label || otherId}
                              </span>
                              <span
                                className="text-[10px] font-mono"
                                style={{ color: RELATION_COLORS[e.relation] || '#D0D0D0' }}
                              >
                                {e.relation.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)]">{e.note}</p>
                          </button>
                        );
                      })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  Click any concept node in the Knowledge Graph to inspect its prerequisites, dependencies, and cross-subject links.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: TIMELINE VISUALIZATION */}
      {viewMode === 'timeline' && knowledgeGraph && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-5 space-y-4">
          <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Chronological &amp; Sequence Timeline
          </h4>
          {knowledgeGraph.timeline.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No timeline milestones detected in current sources.</p>
          ) : (
            <div className="space-y-3 border-l border-[#292929] ml-2 pl-5">
              {knowledgeGraph.timeline.map((item, idx) => (
                <div
                  key={idx}
                  className="relative p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FFFFFF] absolute -left-[25px] top-4" />
                  <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">{item.period}</p>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{item.event}</p>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.significance}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: PROCESS FLOWCHART */}
      {viewMode === 'flowchart' && knowledgeGraph && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-5 space-y-4">
          <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Process Diagram &amp; Decision Flowchart
          </h4>
          {knowledgeGraph.flowchartSteps.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No sequential process steps detected.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {knowledgeGraph.flowchartSteps.map((st, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-[#D0D0D0]">
                      Step {st.step || idx + 1}
                    </span>
                    {st.nextStep && (
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        → {st.nextStep}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{st.label}</p>
                  {st.decision && (
                    <p className="text-xs text-[#D0D0D0] bg-[#222222] border border-[#292929] rounded-lg p-2">
                      Decision Check: {st.decision}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: COMPARISON MATRIX */}
      {viewMode === 'matrix' && knowledgeGraph && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-5 space-y-4">
          <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Structured Concept Comparison Matrix
          </h4>
          {knowledgeGraph.comparisonMatrix.headers.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No comparison matrix data available yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-strong)]">
                    {knowledgeGraph.comparisonMatrix.headers.map((h, i) => (
                      <th
                        key={i}
                        className="py-2.5 px-3 font-semibold text-[#FFFFFF] bg-[var(--bg-canvas)]"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {knowledgeGraph.comparisonMatrix.rows.map((row, ri) => (
                    <tr key={ri} className="border-b border-[var(--border-hairline)]">
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`py-2.5 px-3 ${
                            ci === 0
                              ? 'font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
