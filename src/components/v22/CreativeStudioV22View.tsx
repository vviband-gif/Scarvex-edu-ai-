import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  BookOpen,
  Box,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  Film,
  GitFork,
  Headphones,
  LayoutGrid,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Presentation,
  Sparkles,
  Square,
  Waypoints,
} from 'lucide-react';
import { v22Post, type V22ApiMeta } from '../../lib/v22Client';
import {
  attachWebGLContextListeners,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import type { NavSection } from '../../types/study';

type CreativeTab =
  | 'video'
  | 'podcast'
  | 'model3d'
  | 'slides'
  | 'story'
  | 'animation'
  | 'song'
  | 'flowchart'
  | 'timeline'
  | 'infographic';

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function CreativeStudioV22View({
  onNavigate,
}: {
  onNavigate: (sec: NavSection) => void;
}) {
  const [tab, setTab] = useState<CreativeTab>('video');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // ── 15. AI Video Studio ──
  const [vidTopic, setVidTopic] = useState('How Photosynthesis Converts Light into Chemical Energy');
  const [vidDuration, setVidDuration] = useState(45);
  const [vidOut, setVidOut] = useState<{
    storyboard: {
      title: string;
      hook: string;
      scenes: Array<{
        sceneNumber: number;
        title: string;
        durationSec: number;
        narration: string;
        onScreenCaption: string;
        visualCue: string;
        keyStat: string;
      }>;
    };
    paidVideoNotice: string;
    meta: V22ApiMeta;
  } | null>(null);
  const [vidSceneIdx, setVidSceneIdx] = useState(0);
  const [vidPlaying, setVidPlaying] = useState(false);
  const vidCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!vidOut || !vidPlaying) return;
    const scenes = vidOut.storyboard.scenes;
    if (!scenes.length) return;
    const current = scenes[vidSceneIdx % scenes.length];
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(current.narration);
      u.rate = 1.02;
      window.speechSynthesis.speak(u);
    }
    const timer = window.setTimeout(() => {
      if (vidSceneIdx + 1 < scenes.length) {
        setVidSceneIdx((i) => i + 1);
      } else {
        setVidPlaying(false);
      }
    }, Math.max(3500, Math.min(12000, (current.durationSec || 6) * 1000)));
    return () => {
      window.clearTimeout(timer);
    };
  }, [vidOut, vidPlaying, vidSceneIdx]);

  useEffect(() => {
    const canvas = vidCanvasRef.current;
    if (!canvas || !vidOut?.storyboard.scenes.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scene = vidOut.storyboard.scenes[vidSceneIdx % vidOut.storyboard.scenes.length];
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#303030';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = '#808080';
    ctx.font = '12px monospace';
    ctx.fillText(
      `SCENE ${scene.sceneNumber} / ${vidOut.storyboard.scenes.length} · ${scene.visualCue.toUpperCase()} · ${scene.durationSec}s`,
      36,
      48,
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(scene.title.slice(0, 56), 36, 108);

    if (scene.keyStat) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeRect(36, 134, Math.min(w - 72, 340), 42);
      ctx.font = 'bold 14px monospace';
      ctx.fillText(scene.keyStat.slice(0, 40), 50, 160);
    }

    ctx.fillStyle = '#D0D0D0';
    ctx.font = '15px sans-serif';
    const words = scene.onScreenCaption.split(' ');
    let line = '';
    let y = 216;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > w - 80) {
        ctx.fillText(line, 36, y);
        line = word;
        y += 22;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, 36, y);
  }, [vidOut, vidSceneIdx]);

  // ── 16. AI Podcast Studio ──
  const [podTopic, setPodTopic] = useState('Quantum Entanglement & Why It Does Not Break Relativity');
  const [podNotes, setPodNotes] = useState('');
  const [podOut, setPodOut] = useState<{
    podcast: {
      episodeTitle: string;
      summary: string;
      estimatedMinutes: number;
      chapters: string[];
      dialogue: Array<{ speaker: string; line: string }>;
      takeaways: string[];
    };
    meta: V22ApiMeta;
  } | null>(null);
  const [podSpeakingIdx, setPodSpeakingIdx] = useState<number | null>(null);

  const playPodcast = () => {
    if (!podOut?.podcast.dialogue.length || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const lines = podOut.podcast.dialogue;
    const speakNext = (idx: number) => {
      if (idx >= lines.length) {
        setPodSpeakingIdx(null);
        return;
      }
      setPodSpeakingIdx(idx);
      const u = new SpeechSynthesisUtterance(lines[idx].line);
      u.pitch = lines[idx].speaker.includes('A') ? 0.92 : 1.12;
      u.rate = 1.02;
      u.onend = () => speakNext(idx + 1);
      window.speechSynthesis.speak(u);
    };
    speakNext(0);
  };

  // ── 17. 3D Model Creator (Three.js monochrome) ──
  const [modelPrompt, setModelPrompt] = useState('Water Molecule H2O with Oxygen nucleus and two Hydrogen atoms');
  const [wireframeAll, setWireframeAll] = useState(false);
  const [modelSpec, setModelSpec] = useState<{
    modelName: string;
    subject: string;
    explanation: string;
    parts: Array<{
      name: string;
      shape: string;
      position: [number, number, number];
      scale: [number, number, number];
      rotation: [number, number, number];
      shade: string;
      wireframe: boolean;
      annotation: string;
    }>;
  }>({
    modelName: 'Monochrome Bohr Atom Model',
    subject: 'Atomic Physics',
    explanation: 'Central nucleus surrounded by two concentric electron orbital rings and valence spheres.',
    parts: [
      { name: 'Nucleus', shape: 'sphere', position: [0, 0, 0], scale: [0.9, 0.9, 0.9], rotation: [0, 0, 0], shade: '#FFFFFF', wireframe: false, annotation: 'Protons & Neutrons' },
      { name: 'Inner Orbital', shape: 'torus', position: [0, 0, 0], scale: [1.8, 1.8, 1.8], rotation: [1.1, 0.3, 0], shade: '#808080', wireframe: true, annotation: 'n = 1 Shell' },
      { name: 'Outer Orbital', shape: 'torus', position: [0, 0, 0], scale: [2.7, 2.7, 2.7], rotation: [-0.8, 0.7, 0], shade: '#D0D0D0', wireframe: true, annotation: 'n = 2 Shell' },
      { name: 'Electron A', shape: 'sphere', position: [1.8, 0.5, 0], scale: [0.28, 0.28, 0.28], rotation: [0, 0, 0], shade: '#FFFFFF', wireframe: false, annotation: 'Valence e⁻' },
      { name: 'Electron B', shape: 'sphere', position: [-2.4, -0.8, 0.6], scale: [0.28, 0.28, 0.28], rotation: [0, 0, 0], shade: '#D0D0D0', wireframe: false, annotation: 'Valence e⁻' },
    ],
  });
  const threeMountRef = useRef<HTMLDivElement | null>(null);
  const [threeWebglError, setThreeWebglError] = useState<string | null>(null);
  const [threeRetryNonce, setThreeRetryNonce] = useState(0);

  useEffect(() => {
    if (tab !== 'model3d') return;
    const el = threeMountRef.current;
    if (!el) return;

    const safe = createSafeWebGLRenderer({ antialias: true });
    if (!safe.renderer) {
      setThreeWebglError(safe.reason);
      return;
    }
    setThreeWebglError(null);

    const width = el.clientWidth || 640;
    const height = 340;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#000000');

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 1.6, 7.2);

    const renderer = safe.renderer;
    renderer.setSize(width, height);
    el.replaceChildren(renderer.domElement);

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setThreeWebglError('WebGL context lost in browser GPU process.'),
      () => setThreeWebglError(null),
    );

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.2);
    keyLight.position.set(5, 6, 7);
    scene.add(keyLight);
    scene.add(new THREE.AmbientLight('#808080', 1.1));

    const grid = new THREE.GridHelper(12, 12, '#303030', '#1C1C1C');
    grid.position.y = -2.4;
    scene.add(grid);

    const group = new THREE.Group();
    const validShade = (s: string) =>
      ['#FFFFFF', '#D0D0D0', '#808080', '#303030'].includes((s || '').toUpperCase()) ? s : '#D0D0D0';

    (modelSpec.parts || []).slice(0, 14).forEach((p) => {
      let geom: THREE.BufferGeometry;
      switch (p.shape) {
        case 'box':
          geom = new THREE.BoxGeometry(1, 1, 1);
          break;
        case 'cylinder':
          geom = new THREE.CylinderGeometry(0.5, 0.5, 1.4, 24);
          break;
        case 'cone':
          geom = new THREE.ConeGeometry(0.6, 1.4, 24);
          break;
        case 'torus':
          geom = new THREE.TorusGeometry(1, 0.05, 12, 48);
          break;
        case 'octahedron':
          geom = new THREE.OctahedronGeometry(0.8);
          break;
        default:
          geom = new THREE.SphereGeometry(0.75, 24, 24);
      }
      const mat = new THREE.MeshStandardMaterial({
        color: validShade(p.shade),
        roughness: 0.35,
        metalness: 0.25,
        wireframe: wireframeAll || Boolean(p.wireframe),
      });
      const mesh = new THREE.Mesh(geom, mat);
      const pos = Array.isArray(p.position) ? p.position : [0, 0, 0];
      const scl = Array.isArray(p.scale) ? p.scale : [1, 1, 1];
      const rot = Array.isArray(p.rotation) ? p.rotation : [0, 0, 0];
      mesh.position.set(Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0);
      mesh.scale.set(
        Math.max(0.15, Math.min(4, Number(scl[0]) || 1)),
        Math.max(0.15, Math.min(4, Number(scl[1]) || 1)),
        Math.max(0.15, Math.min(4, Number(scl[2]) || 1)),
      );
      mesh.rotation.set(Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0);
      group.add(mesh);
    });
    scene.add(group);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      group.rotation.y += 0.008;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      detachCtxListeners();
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
      grid.geometry.dispose();
      (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((mt) => mt.dispose());
      disposeSafeWebGLRenderer(renderer, el);
    };
  }, [tab, modelSpec, wireframeAll, threeRetryNonce]);

  // ── 18. Presentation Studio ──
  const [slideTopic, setSlideTopic] = useState('Neural Networks & Backpropagation Explained');
  const [slideCount, setSlideCount] = useState(6);
  const [slideIdx, setSlideIdx] = useState(0);
  const [slideOut, setSlideOut] = useState<{
    deck: {
      deckTitle: string;
      subtitle: string;
      slides: Array<{
        slideNumber: number;
        title: string;
        keyStat: string;
        bullets: string[];
        speakerNotes: string;
      }>;
    };
  } | null>(null);

  // ── 19. AI Story Generator ──
  const [storyConcept, setStoryConcept] = useState('Osmosis and Semipermeable Membranes');
  const [storyGenre, setStoryGenre] = useState('Scientific Mystery');
  const [storyOut, setStoryOut] = useState<{
    story: {
      title: string;
      setting: string;
      chapters: Array<{ number: number; heading: string; body: string; conceptLink: string }>;
      reflectionQuestions: string[];
    };
  } | null>(null);

  // ── 20. Educational Animation Creator ──
  const [animTopic, setAnimTopic] = useState('Binary Search Halving an Array');
  const [animOut, setAnimOut] = useState<{
    animation: {
      title: string;
      fps: number;
      frames: Array<{
        frameNumber: number;
        caption: string;
        elements: Array<{ type: string; x: number; y: number; x2?: number; y2?: number; size?: number; label?: string }>;
      }>;
    };
  } | null>(null);
  const [animFrameIdx, setAnimFrameIdx] = useState(0);
  const [animPlaying, setAnimPlaying] = useState(false);
  const animCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!animPlaying || !animOut?.animation.frames.length) return;
    const timer = window.setInterval(() => {
      setAnimFrameIdx((i) => (i + 1) % animOut.animation.frames.length);
    }, 1600);
    return () => window.clearInterval(timer);
  }, [animPlaying, animOut]);

  useEffect(() => {
    const canvas = animCanvasRef.current;
    if (!canvas || !animOut?.animation.frames.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const frame = animOut.animation.frames[animFrameIdx % animOut.animation.frames.length];
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#303030';
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

    (frame.elements || []).forEach((el) => {
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#141414';
      ctx.lineWidth = 2;
      const size = el.size || 24;
      if (el.type === 'circle') {
        ctx.beginPath();
        ctx.arc(el.x, el.y, size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (el.type === 'rect') {
        ctx.fillRect(el.x - size, el.y - size * 0.6, size * 2, size * 1.2);
        ctx.strokeRect(el.x - size, el.y - size * 0.6, size * 2, size * 1.2);
      } else if (el.type === 'arrow') {
        const x2 = el.x2 ?? el.x + 60;
        const y2 = el.y2 ?? el.y;
        ctx.beginPath();
        ctx.moveTo(el.x, el.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      if (el.label) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '12px monospace';
        ctx.fillText(el.label, el.x - size * 0.6, el.y + 4);
      }
    });

    ctx.fillStyle = '#D0D0D0';
    ctx.font = '13px sans-serif';
    ctx.fillText(`Frame ${frame.frameNumber}: ${frame.caption}`, 20, canvas.height - 20);
  }, [animOut, animFrameIdx]);

  // ── 22. Flowchart Maker ──
  const [flowTopic, setFlowTopic] = useState('HTTP Request Lifecycle from Browser to Server Response');
  const [flowOut, setFlowOut] = useState<{
    diagram: {
      title: string;
      summary: string;
      nodes: Array<{ id: string; label: string; sublabel: string; kind: string; tier: number; col: number }>;
      edges: Array<{ from: string; to: string; label: string }>;
    };
  } | null>(null);
  const svgFlowRef = useRef<SVGSVGElement | null>(null);

  // ── 23. Timeline Creator ──
  const [tlTopic, setTlTopic] = useState('History of Modern Computing (1936–2025)');
  const [tlOut, setTlOut] = useState<{
    timeline: {
      title: string;
      span: string;
      events: Array<{ id: string; date: string; title: string; category: string; summary: string; impact: string }>;
    };
  } | null>(null);

  // ── 24. Infographic Studio ──
  const [infoTopic, setInfoTopic] = useState('Renewable Energy Grid Storage Technologies');
  const [infoOut, setInfoOut] = useState<{
    infographic: {
      headline: string;
      subtitle: string;
      stats: Array<{ value: string; label: string; context: string }>;
      blocks: Array<{ heading: string; detail: string; tag: string }>;
      comparison: Array<{ aspect: string; optionA: string; optionB: string }>;
      takeawayFooter: string;
    };
  } | null>(null);

  // Generic runner helper
  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Generation failed');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: CreativeTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'video', label: 'AI Video Studio', icon: Clapperboard },
    { id: 'podcast', label: 'AI Podcast', icon: Headphones },
    { id: 'model3d', label: '3D Model Creator', icon: Box },
    { id: 'slides', label: 'Presentation Studio', icon: Presentation },
    { id: 'story', label: 'AI Story', icon: BookOpen },
    { id: 'animation', label: 'Animation Creator', icon: Film },
    { id: 'song', label: 'Topic-to-Song', icon: Music },
    { id: 'flowchart', label: 'Diagrams & Flows', icon: GitFork },
    { id: 'timeline', label: 'Timeline Creator', icon: Waypoints },
    { id: 'infographic', label: 'Infographic Studio', icon: LayoutGrid },
  ];

  return (
    <div className="space-y-6 pb-12 text-[#FFFFFF]">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
        <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
          <Sparkles className="w-3.5 h-3.5 text-[#FFFFFF]" />
          SCARVEX EDU AI · VERSION 2.2 · CREATIVE STUDIO (10 MODULES)
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-1">
          Monochrome Creative Learning Studio
        </h1>
        <p className="text-xs text-[#D0D0D0] mt-1">
          Turn any academic concept into storyboards, podcasts, interactive 3D models, slides, animations, flowcharts, timelines, songs, and editorial infographics.
        </p>
      </div>

      <div role="tablist" aria-label="Creative Studio modules" className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#292929]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-t-xl text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#FFFFFF] bg-[#181818] text-[#FFFFFF]'
                  : 'border-transparent text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#111111]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs">
          <strong>Notice:</strong> {errorMsg}
        </div>
      )}

      {/* 15. AI VIDEO STUDIO */}
      {tab === 'video' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Video Storyboard Studio</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={vidTopic}
              onChange={(e) => setVidTopic(e.target.value)}
              placeholder="Video lesson topic"
              className="sm:col-span-3 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="number"
              min={15}
              max={180}
              value={vidDuration}
              onChange={(e) => setVidDuration(Number(e.target.value) || 45)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              aria-label="Duration seconds"
            />
          </div>
          <button
            type="button"
            disabled={busy || !vidTopic.trim()}
            onClick={() =>
              runAction(async () => {
                const data = await v22Post<NonNullable<typeof vidOut>>('/api/v22/creative/video-storyboard', {
                  topic: vidTopic,
                  durationSec: vidDuration,
                });
                setVidOut(data);
                setVidSceneIdx(0);
                setVidPlaying(false);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clapperboard className="w-4 h-4" />}
            Generate Monochrome Video Storyboard
          </button>

          {vidOut && (
            <div className="space-y-4">
              <p className="text-[11px] text-[#A1A1AA] border border-[#292929] bg-[#111111] rounded-lg px-3 py-2">
                {vidOut.paidVideoNotice}
              </p>
              <canvas
                ref={vidCanvasRef}
                width={760}
                height={320}
                className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (vidPlaying && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                    setVidPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
                >
                  {vidPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {vidPlaying ? 'Pause Player' : 'Play with Narration'}
                </button>
                <button
                  type="button"
                  onClick={() => setVidSceneIdx((i) => Math.max(0, i - 1))}
                  className="px-3 py-2 rounded-xl border border-[#292929] text-xs cursor-pointer"
                >
                  Prev Scene
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setVidSceneIdx((i) => Math.min((vidOut.storyboard.scenes.length || 1) - 1, i + 1))
                  }
                  className="px-3 py-2 rounded-xl border border-[#292929] text-xs cursor-pointer"
                >
                  Next Scene
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {vidOut.storyboard.scenes.map((s, idx) => (
                  <button
                    key={s.sceneNumber}
                    type="button"
                    onClick={() => setVidSceneIdx(idx)}
                    className={`text-left rounded-xl border p-3 cursor-pointer ${
                      idx === vidSceneIdx ? 'border-[#FFFFFF] bg-[#222222]' : 'border-[#292929] bg-[#111111]'
                    }`}
                  >
                    <p className="text-xs font-semibold">
                      #{s.sceneNumber} {s.title} ({s.durationSec}s)
                    </p>
                    <p className="text-[11px] text-[#D0D0D0] mt-1">{s.narration}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 16. AI PODCAST STUDIO */}
      {tab === 'podcast' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Podcast Studio (Dual-Host Dialogue)</h2>
          <input
            value={podTopic}
            onChange={(e) => setPodTopic(e.target.value)}
            placeholder="Podcast episode topic"
            className="w-full rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
          />
          <textarea
            value={podNotes}
            onChange={(e) => setPodNotes(e.target.value)}
            rows={2}
            placeholder="Optional notes or lecture excerpts to ground the episode..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !podTopic.trim()}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<NonNullable<typeof podOut>>('/api/v22/creative/podcast', {
                    topic: podTopic,
                    sourceNotes: podNotes,
                  });
                  setPodOut(data);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
              Generate Dual-Host Episode
            </button>
            {podOut && (
              <>
                <button
                  type="button"
                  onClick={playPodcast}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#FFFFFF] bg-[#111111] text-xs font-medium cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Listen (Dual-Voice TTS)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
                    setPodSpeakingIdx(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#292929] text-xs cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      'scarvex-podcast-script.txt',
                      `${podOut.podcast.episodeTitle}\n\n${podOut.podcast.dialogue.map((d) => `${d.speaker}: ${d.line}`).join('\n\n')}`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#292929] text-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Script
                </button>
              </>
            )}
          </div>

          {podOut && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#292929] bg-[#111111] p-4">
                <h3 className="text-base font-bold">{podOut.podcast.episodeTitle}</h3>
                <p className="text-xs text-[#D0D0D0] mt-1">{podOut.podcast.summary}</p>
              </div>
              <div className="space-y-2">
                {podOut.podcast.dialogue.map((turn, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3 ${
                      podSpeakingIdx === idx ? 'border-[#FFFFFF] bg-[#222222]' : 'border-[#292929] bg-[#111111]'
                    }`}
                  >
                    <span className="text-[11px] font-mono uppercase text-[#A1A1AA]">{turn.speaker}</span>
                    <p className="text-xs text-[#FFFFFF] mt-1 leading-relaxed">{turn.line}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 17. 3D MODEL CREATOR */}
      {tab === 'model3d' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Interactive 3D Educational Model Creator</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWireframeAll((w) => !w)}
                className="px-3 py-1.5 rounded-lg border border-[#292929] text-xs hover:border-[#FFFFFF] cursor-pointer"
              >
                Wireframe: {wireframeAll ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('scarvex-3d-model.json', JSON.stringify(modelSpec, null, 2), 'application/json')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#292929] text-xs hover:border-[#FFFFFF] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export 3D Spec
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={modelPrompt}
              onChange={(e) => setModelPrompt(e.target.value)}
              placeholder="Describe any 3D structure (DNA double helix, planetary orbit, crystal lattice, bridge truss)..."
              className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy || !modelPrompt.trim()}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<{ modelSpec: typeof modelSpec }>('/api/v22/creative/3d-spec', {
                    prompt: modelPrompt,
                  });
                  if (data.modelSpec?.parts?.length) {
                    setModelSpec(data.modelSpec);
                  }
                })
              }
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Box className="w-4 h-4" />}
              Build 3D Model
            </button>
          </div>

          <div className="relative w-full h-[340px] rounded-xl border border-[#292929] bg-[#000000] overflow-hidden">
            <div ref={threeMountRef} className="w-full h-full" />
            {threeWebglError && (
              <div className="absolute inset-0 z-10">
                <WebGLFallbackView
                  title={modelSpec.modelName}
                  reason={threeWebglError}
                  schematic="mesh"
                  metrics={[
                    { label: 'Subject', value: modelSpec.subject },
                    { label: 'Parts', value: String(modelSpec.parts.length) },
                  ]}
                  onRetry={() => setThreeRetryNonce((n) => n + 1)}
                  className="rounded-xl border-0"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {modelSpec.parts.map((p, idx) => (
              <div key={idx} className="rounded-xl border border-[#292929] bg-[#111111] p-3">
                <p className="text-xs font-semibold text-[#FFFFFF]">
                  {p.name} <span className="font-mono text-[10px] text-[#A1A1AA]">({p.shape})</span>
                </p>
                <p className="text-[11px] text-[#D0D0D0] mt-0.5">{p.annotation}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 18. PRESENTATION STUDIO */}
      {tab === 'slides' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Presentation Studio</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={slideTopic}
              onChange={(e) => setSlideTopic(e.target.value)}
              placeholder="Presentation topic"
              className="sm:col-span-3 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="number"
              min={3}
              max={12}
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value) || 6)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !slideTopic.trim()}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<NonNullable<typeof slideOut>>('/api/v22/creative/presentation', {
                    topic: slideTopic,
                    slideCount,
                  });
                  setSlideOut(data);
                  setSlideIdx(0);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Presentation className="w-4 h-4" />}
              Generate Slide Deck
            </button>
            {slideOut && (
              <button
                type="button"
                onClick={() => {
                  const md = [
                    `# ${slideOut.deck.deckTitle}`,
                    slideOut.deck.subtitle,
                    '',
                    ...slideOut.deck.slides.flatMap((s) => [
                      `---`,
                      `## Slide ${s.slideNumber}: ${s.title}`,
                      s.keyStat ? `> ${s.keyStat}` : '',
                      ...s.bullets.map((b) => `- ${b}`),
                      `Speaker Notes: ${s.speakerNotes}`,
                      '',
                    ]),
                  ].join('\n');
                  downloadTextFile('scarvex-presentation.md', md, 'text/markdown;charset=utf-8');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#292929] text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Markdown Deck
              </button>
            )}
          </div>

          {slideOut && slideOut.deck.slides.length > 0 && (() => {
            const slide = slideOut.deck.slides[slideIdx % slideOut.deck.slides.length];
            return (
              <div className="space-y-3">
                <div className="rounded-2xl border border-[#FFFFFF] bg-[#000000] p-8 min-h-[280px] flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                    <span>{slideOut.deck.deckTitle}</span>
                    <span>
                      SLIDE {slide.slideNumber} / {slideOut.deck.slides.length}
                    </span>
                  </div>
                  <div className="my-6 space-y-4">
                    <h3 className="text-2xl font-bold tracking-tight">{slide.title}</h3>
                    {slide.keyStat && (
                      <div className="inline-block px-3 py-1 rounded border border-[#292929] bg-[#181818] text-xs font-mono text-[#FFFFFF]">
                        {slide.keyStat}
                      </div>
                    )}
                    <ul className="space-y-2 text-sm text-[#D0D0D0] list-disc list-inside">
                      {slide.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="text-xs text-[#A1A1AA] border-t border-[#292929] pt-3">
                    <strong>Speaker Notes:</strong> {slide.speakerNotes}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#292929] text-xs cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" /> Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => Math.min(slideOut.deck.slides.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#292929] text-xs cursor-pointer"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* 19. AI STORY GENERATOR */}
      {tab === 'story' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Educational Story Generator</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={storyConcept}
              onChange={(e) => setStoryConcept(e.target.value)}
              placeholder="Academic concept to weave into a story"
              className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={storyGenre}
              onChange={(e) => setStoryGenre(e.target.value)}
              placeholder="Genre"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy || !storyConcept.trim()}
            onClick={() =>
              runAction(async () => {
                const data = await v22Post<NonNullable<typeof storyOut>>('/api/v22/creative/story', {
                  concept: storyConcept,
                  genre: storyGenre,
                });
                setStoryOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpen className="w-4 h-4" />}
            Write Concept Story
          </button>

          {storyOut && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#292929] bg-[#111111] p-4">
                <h3 className="text-lg font-bold">{storyOut.story.title}</h3>
                <p className="text-xs text-[#A1A1AA] mt-1">{storyOut.story.setting}</p>
              </div>
              {storyOut.story.chapters.map((ch) => (
                <div key={ch.number} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
                  <h4 className="text-sm font-semibold">
                    Chapter {ch.number}: {ch.heading}
                  </h4>
                  <p className="text-xs text-[#D0D0D0] leading-relaxed whitespace-pre-wrap">{ch.body}</p>
                  <p className="text-[11px] font-mono text-[#A1A1AA] border-t border-[#292929] pt-2">
                    Concept Tie-In: {ch.conceptLink}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 20. EDUCATIONAL ANIMATION CREATOR */}
      {tab === 'animation' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Educational Animation Creator (Keyframe Canvas)</h2>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={animTopic}
              onChange={(e) => setAnimTopic(e.target.value)}
              placeholder="Process to animate (e.g., Mitosis stages, QuickSort partition, Carbon Cycle)"
              className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy || !animTopic.trim()}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<NonNullable<typeof animOut>>('/api/v22/creative/animation', {
                    topic: animTopic,
                  });
                  setAnimOut(data);
                  setAnimFrameIdx(0);
                  setAnimPlaying(true);
                })
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
              Generate Animation
            </button>
          </div>

          {animOut && (
            <div className="space-y-3">
              <canvas
                ref={animCanvasRef}
                width={640}
                height={320}
                className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAnimPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
                >
                  {animPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {animPlaying ? 'Pause' : 'Play'}
                </button>
                <span className="text-xs font-mono text-[#A1A1AA]">
                  Frame {(animFrameIdx % Math.max(1, animOut.animation.frames.length)) + 1} /{' '}
                  {animOut.animation.frames.length}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 21. ADVANCED TOPIC-TO-SONG GENERATOR */}
      {tab === 'song' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Music className="w-6 h-6 text-[#FFFFFF] shrink-0" />
            <div>
              <h2 className="text-base font-semibold">Advanced Topic-to-Song Generator</h2>
              <p className="text-xs text-[#D0D0D0] mt-1">
                SCARVEX AI Music Studio transforms syllabus chapters into structured rhythm lyrics, chorus hooks, and live Web Audio playback — fully integrated in monochrome.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('music_studio')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
          >
            <Music className="w-4 h-4" />
            Launch Full AI Music Studio
          </button>
        </div>
      )}

      {/* 22. AI DIAGRAM & FLOWCHART MAKER */}
      {tab === 'flowchart' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Diagram & Flowchart Maker (SVG Export)</h2>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={flowTopic}
              onChange={(e) => setFlowTopic(e.target.value)}
              placeholder="System, algorithm, or biological pathway to diagram"
              className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy || !flowTopic.trim()}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<NonNullable<typeof flowOut>>('/api/v22/creative/flowchart', {
                    topic: flowTopic,
                  });
                  setFlowOut(data);
                })
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitFork className="w-4 h-4" />}
              Generate Flowchart
            </button>
          </div>

          {flowOut && (() => {
            const nodes = flowOut.diagram.nodes || [];
            const coords = new Map<string, { x: number; y: number }>();
            nodes.forEach((n, idx) => {
              const tier = Number.isFinite(n.tier) ? n.tier : Math.floor(idx / 2);
              const col = Number.isFinite(n.col) ? n.col : idx % 2;
              coords.set(n.id, { x: 110 + col * 240, y: 65 + tier * 95 });
            });
            const maxY = Math.max(280, ...Array.from(coords.values()).map((c) => c.y + 70));
            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-[#D0D0D0]">{flowOut.diagram.summary}</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (!svgFlowRef.current) return;
                      downloadTextFile(
                        'scarvex-flowchart.svg',
                        new XMLSerializer().serializeToString(svgFlowRef.current),
                        'image/svg+xml;charset=utf-8',
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#292929] text-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download SVG
                  </button>
                </div>
                <div className="overflow-x-auto rounded-xl border border-[#292929] bg-[#000000] p-3">
                  <svg ref={svgFlowRef} viewBox={`0 0 740 ${maxY}`} className="w-full min-w-[540px] h-auto">
                    <rect width="740" height={maxY} fill="#000000" />
                    {(flowOut.diagram.edges || []).map((e, idx) => {
                      const a = coords.get(e.from);
                      const b = coords.get(e.to);
                      if (!a || !b) return null;
                      return (
                        <g key={idx}>
                          <line x1={a.x} y1={a.y + 24} x2={b.x} y2={b.y - 24} stroke="#808080" strokeWidth={1.8} />
                          {e.label && (
                            <text
                              x={(a.x + b.x) / 2}
                              y={(a.y + b.y) / 2}
                              fill="#D0D0D0"
                              fontSize={10}
                              textAnchor="middle"
                            >
                              {e.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {nodes.map((n) => {
                      const c = coords.get(n.id)!;
                      return (
                        <g key={n.id}>
                          <rect
                            x={c.x - 90}
                            y={c.y - 24}
                            width={180}
                            height={48}
                            rx={n.kind === 'start' || n.kind === 'end' ? 22 : 8}
                            fill="#141414"
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />
                          <text x={c.x} y={c.y - 2} fill="#FFFFFF" fontSize={11} fontWeight="bold" textAnchor="middle">
                            {n.label.slice(0, 24)}
                          </text>
                          <text x={c.x} y={c.y + 13} fill="#808080" fontSize={9.5} textAnchor="middle">
                            {(n.sublabel || '').slice(0, 28)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* 23. INTERACTIVE TIMELINE CREATOR */}
      {tab === 'timeline' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Interactive Timeline Creator</h2>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={tlTopic}
              onChange={(e) => setTlTopic(e.target.value)}
              placeholder="Historical era, scientific evolution, or project milestones"
              className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy || !tlTopic.trim()}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<NonNullable<typeof tlOut>>('/api/v22/creative/timeline', {
                    topic: tlTopic,
                  });
                  setTlOut(data);
                })
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Waypoints className="w-4 h-4" />}
              Build Timeline
            </button>
          </div>

          {tlOut && (
            <div className="border-l-2 border-[#FFFFFF] pl-5 space-y-4 ml-2">
              {tlOut.timeline.events.map((ev) => (
                <div key={ev.id} className="relative rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-1">
                  <span className="absolute -left-[27px] top-5 w-3 h-3 rounded-full bg-[#FFFFFF] border-2 border-[#000000]" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-[#FFFFFF]">{ev.date}</span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-[#292929] text-[#D0D0D0]">
                      {ev.category}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#FFFFFF]">{ev.title}</h3>
                  <p className="text-xs text-[#D0D0D0]">{ev.summary}</p>
                  <p className="text-[11px] text-[#A1A1AA]">Impact: {ev.impact}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 24. AI INFOGRAPHIC STUDIO */}
      {tab === 'infographic' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Monochrome Infographic Studio</h2>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={infoTopic}
              onChange={(e) => setInfoTopic(e.target.value)}
              placeholder="Infographic subject"
              className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy || !infoTopic.trim()}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<NonNullable<typeof infoOut>>('/api/v22/creative/infographic', {
                    topic: infoTopic,
                  });
                  setInfoOut(data);
                })
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LayoutGrid className="w-4 h-4" />}
              Generate Editorial Infographic
            </button>
          </div>

          {infoOut && (
            <div className="rounded-2xl border-2 border-[#FFFFFF] bg-[#000000] p-6 space-y-6">
              <div className="border-b border-[#292929] pb-4">
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
                  SCARVEX EDITORIAL INFOGRAPHIC
                </p>
                <h3 className="text-2xl font-bold mt-1">{infoOut.infographic.headline}</h3>
                <p className="text-xs text-[#D0D0D0] mt-1">{infoOut.infographic.subtitle}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {infoOut.infographic.stats.map((st, idx) => (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#111111] p-4">
                    <p className="text-2xl font-mono font-bold text-[#FFFFFF]">{st.value}</p>
                    <p className="text-xs font-semibold text-[#D0D0D0] mt-1">{st.label}</p>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">{st.context}</p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {infoOut.infographic.blocks.map((bl, idx) => (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
                    <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">{bl.tag}</span>
                    <h4 className="text-sm font-bold">{bl.heading}</h4>
                    <p className="text-xs text-[#D0D0D0]">{bl.detail}</p>
                  </div>
                ))}
              </div>
              {infoOut.infographic.comparison.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#292929] text-left text-[#A1A1AA]">
                        <th className="py-2 pr-3">Aspect</th>
                        <th className="py-2 pr-3">Approach A</th>
                        <th className="py-2">Approach B</th>
                      </tr>
                    </thead>
                    <tbody>
                      {infoOut.infographic.comparison.map((row, idx) => (
                        <tr key={idx} className="border-b border-[#1C1C1C]">
                          <td className="py-2 pr-3 font-semibold text-[#FFFFFF]">{row.aspect}</td>
                          <td className="py-2 pr-3 text-[#D0D0D0]">{row.optionA}</td>
                          <td className="py-2 text-[#D0D0D0]">{row.optionB}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="border-t border-[#292929] pt-3 text-xs font-medium text-[#FFFFFF]">
                Key Takeaway: {infoOut.infographic.takeawayFooter}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
