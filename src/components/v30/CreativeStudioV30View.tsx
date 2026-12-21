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
  LayoutTemplate,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Sparkles,
  Square,
  Volume2,
  Workflow,
} from 'lucide-react';
import { v22Post } from '../../lib/v22Client';
import { v30Post } from '../../lib/v30Client';
import {
  attachWebGLContextListeners,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';

type Creative30Tab =
  | 'music'
  | 'animation'
  | 'object3d'
  | 'diagram_anim'
  | 'comic'
  | 'storyboard'
  | 'voice'
  | 'poster'
  | 'book';

function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function CreativeStudioV30View() {
  const [tab, setTab] = useState<Creative30Tab>('music');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Creative request failed');
    } finally {
      setBusy(false);
    }
  };

  // ── 31. AI Music Composer & 32. Educational Song Karaoke ──
  const [musicTopic, setMusicTopic] = useState('Newton Three Laws of Motion');
  const [musicMood, setMusicMood] = useState('Crisp Study Pulse');
  const [musicBpm, setMusicBpm] = useState(112);
  const [musicData, setMusicData] = useState<{
    composition: {
      songTitle: string;
      tempoBpm: number;
      scale: string;
      melodyMidi: number[];
      karaokeLines: Array<{ timeSec: number; lyric: string; chord: string }>;
    };
    synthNotice: string;
  } | null>(null);
  const [karaokePlaying, setKaraokePlaying] = useState(false);
  const [karaokeLineIdx, setKaraokeLineIdx] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const synthTimerRef = useRef<number | null>(null);

  const stopKaraoke = () => {
    if (synthTimerRef.current !== null) {
      window.clearInterval(synthTimerRef.current);
      synthTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setKaraokePlaying(false);
  };

  const playKaraokeSynth = () => {
    if (!musicData?.composition) return;
    stopKaraoke();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      setErrorMsg('Web Audio API is unavailable in this browser.');
      return;
    }
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    const notes = musicData.composition.melodyMidi.length ? musicData.composition.melodyMidi : [60, 64, 67, 72];
    const lines = musicData.composition.karaokeLines;
    const beatMs = Math.max(280, Math.round((60 / Math.max(60, musicData.composition.tempoBpm || 110)) * 1000));
    let step = 0;
    setKaraokePlaying(true);
    setKaraokeLineIdx(0);

    const triggerNote = (idx: number) => {
      const midi = notes[idx % notes.length];
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const pad = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), now);
      pad.type = 'sine';
      pad.frequency.setValueAtTime(midiToFreq(midi - 12), now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + beatMs / 1000);
      osc.connect(gain);
      pad.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      pad.start(now);
      osc.stop(now + beatMs / 1000 + 0.02);
      pad.stop(now + beatMs / 1000 + 0.02);
      if (lines.length) {
        setKaraokeLineIdx(Math.floor(idx / 2) % lines.length);
      }
    };

    triggerNote(0);
    synthTimerRef.current = window.setInterval(() => {
      step += 1;
      if (step >= Math.max(notes.length * 2, lines.length * 2, 16)) {
        stopKaraoke();
        return;
      }
      triggerNote(step);
    }, beatMs);
  };

  useEffect(() => {
    return () => {
      stopKaraoke();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // ── 33. Animation Studio ──
  const [animTopic, setAnimTopic] = useState('Electron Transport Chain in Mitochondria');
  const [animData, setAnimData] = useState<{
    title: string;
    fps: number;
    frames: Array<{
      frameNumber: number;
      caption: string;
      elements: Array<{ type: string; x: number; y: number; x2?: number; y2?: number; size?: number; label?: string }>;
    }>;
  } | null>(null);
  const [animFrameIdx, setAnimFrameIdx] = useState(0);
  const [animPlaying, setAnimPlaying] = useState(false);
  const animCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!animPlaying || !animData?.frames.length) return;
    const t = window.setInterval(() => {
      setAnimFrameIdx((i) => (i + 1) % animData.frames.length);
    }, 1400);
    return () => window.clearInterval(t);
  }, [animPlaying, animData]);

  useEffect(() => {
    const canvas = animCanvasRef.current;
    if (!canvas || !animData?.frames.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const frame = animData.frames[animFrameIdx % animData.frames.length];
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#303030';
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    for (const el of frame.elements || []) {
      const x = Math.max(24, Math.min(610, Number(el.x) || 120));
      const y = Math.max(24, Math.min(270, Number(el.y) || 150));
      const sz = Math.max(12, Math.min(60, Number(el.size) || 24));
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      if (el.type === 'circle') {
        ctx.beginPath();
        ctx.arc(x, y, sz, 0, Math.PI * 2);
        ctx.stroke();
      } else if (el.type === 'rect') {
        ctx.strokeRect(x - sz, y - sz * 0.6, sz * 2, sz * 1.2);
      } else if (el.type === 'arrow') {
        const x2 = Math.max(24, Math.min(610, Number(el.x2) || x + 80));
        const y2 = Math.max(24, Math.min(270, Number(el.y2) || y));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x2, y2, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (el.label) {
        ctx.fillStyle = '#D0D0D0';
        ctx.font = '12px monospace';
        ctx.fillText(el.label.slice(0, 26), x - 20, y + sz + 14);
      }
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '13px sans-serif';
    ctx.fillText(`Frame ${frame.frameNumber}: ${frame.caption.slice(0, 74)}`, 22, 304);
  }, [animData, animFrameIdx]);

  // ── 34. 3D Object Generator (Monochrome Three.js WebGL) ──
  const [objPrompt, setObjPrompt] = useState('Planetary Gearbox Assembly');
  const [objSpec, setObjSpec] = useState<{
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
  } | null>(null);
  const objMountRef = useRef<HTMLDivElement | null>(null);
  const [objWebglError, setObjWebglError] = useState<string | null>(null);
  const [objRetryNonce, setObjRetryNonce] = useState(0);

  useEffect(() => {
    const el = objMountRef.current;
    if (!el || tab !== 'object3d') return;

    const safe = createSafeWebGLRenderer({ antialias: true });
    if (!safe.renderer) {
      setObjWebglError(safe.reason);
      return;
    }
    setObjWebglError(null);

    const width = el.clientWidth || 560;
    const height = 300;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#000000');
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 2.5, 7.5);
    camera.lookAt(0, 0, 0);

    const renderer = safe.renderer;
    renderer.setSize(width, height);
    el.replaceChildren(renderer.domElement);

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setObjWebglError('WebGL context lost in browser GPU process.'),
      () => setObjWebglError(null),
    );

    const amb = new THREE.AmbientLight(0xffffff, 0.5);
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(5, 8, 6);
    scene.add(amb, key);

    const grid = new THREE.GridHelper(10, 14, 0x303030, 0x1c1c1c);
    grid.position.y = -2.2;
    scene.add(grid);

    const group = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const parts = objSpec?.parts?.length
      ? objSpec.parts
      : [
          {
            name: 'Core Rotor',
            shape: 'torus',
            position: [0, 0, 0] as [number, number, number],
            scale: [1.2, 1.2, 1.2] as [number, number, number],
            rotation: [0.4, 0.2, 0] as [number, number, number],
            shade: '#FFFFFF',
            wireframe: true,
            annotation: 'Sample procedural monochrome mesh',
          },
          {
            name: 'Central Shaft',
            shape: 'cylinder',
            position: [0, 0, 0] as [number, number, number],
            scale: [0.5, 2.2, 0.5] as [number, number, number],
            rotation: [0, 0, 0] as [number, number, number],
            shade: '#D0D0D0',
            wireframe: false,
            annotation: 'Axis of rotation',
          },
        ];

    const allowedShades = new Set(['#FFFFFF', '#D0D0D0', '#808080', '#303030']);
    for (const p of parts.slice(0, 14)) {
      let geo: THREE.BufferGeometry;
      if (p.shape === 'sphere') geo = new THREE.SphereGeometry(0.7, 24, 24);
      else if (p.shape === 'cylinder') geo = new THREE.CylinderGeometry(0.5, 0.5, 1.2, 20);
      else if (p.shape === 'cone') geo = new THREE.ConeGeometry(0.65, 1.2, 20);
      else if (p.shape === 'torus') geo = new THREE.TorusGeometry(0.8, 0.24, 16, 36);
      else if (p.shape === 'octahedron') geo = new THREE.OctahedronGeometry(0.8);
      else geo = new THREE.BoxGeometry(1, 1, 1);

      const safeShade = allowedShades.has((p.shade || '').toUpperCase()) ? p.shade : '#D0D0D0';
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(safeShade),
        wireframe: Boolean(p.wireframe),
        roughness: 0.45,
        metalness: 0.2,
      });
      geometries.push(geo);
      materials.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      const pos = Array.isArray(p.position) ? p.position : [0, 0, 0];
      const scl = Array.isArray(p.scale) ? p.scale : [1, 1, 1];
      const rot = Array.isArray(p.rotation) ? p.rotation : [0, 0, 0];
      mesh.position.set(Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0);
      mesh.scale.set(
        Math.max(0.15, Math.min(3, Number(scl[0]) || 1)),
        Math.max(0.15, Math.min(3, Number(scl[1]) || 1)),
        Math.max(0.15, Math.min(3, Number(scl[2]) || 1)),
      );
      mesh.rotation.set(Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0);
      group.add(mesh);
    }
    scene.add(group);

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      group.rotation.y += 0.008;
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      detachCtxListeners();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose());
      else grid.material.dispose();
      disposeSafeWebGLRenderer(renderer, el);
    };
  }, [tab, objSpec, objRetryNonce]);

  // ── 35. Diagram-to-Animation ──
  const [diagDesc, setDiagDesc] = useState('HTTP Request -> Reverse Proxy -> Auth Middleware -> App Server -> Firestore DB');
  const [diagAnim, setDiagAnim] = useState<{
    title: string;
    stages: Array<{
      step: number;
      caption: string;
      nodes: Array<{ label: string; x: number; y: number; active: boolean }>;
      flowArrow?: { fromX: number; fromY: number; toX: number; toY: number };
    }>;
  } | null>(null);
  const [diagIdx, setDiagIdx] = useState(0);
  const [diagPlay, setDiagPlay] = useState(false);
  const diagCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!diagPlay || !diagAnim?.stages.length) return;
    const t = window.setInterval(() => {
      setDiagIdx((i) => (i + 1) % diagAnim.stages.length);
    }, 1500);
    return () => window.clearInterval(t);
  }, [diagPlay, diagAnim]);

  useEffect(() => {
    const canvas = diagCanvasRef.current;
    if (!canvas || !diagAnim?.stages.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const st = diagAnim.stages[diagIdx % diagAnim.stages.length];
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#303030';
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

    if (st.flowArrow) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(st.flowArrow.fromX, st.flowArrow.fromY);
      ctx.lineTo(st.flowArrow.toX, st.flowArrow.toY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const n of st.nodes || []) {
      const nx = Math.max(60, Math.min(580, Number(n.x) || 120));
      const ny = Math.max(45, Math.min(240, Number(n.y) || 140));
      ctx.fillStyle = n.active ? '#FFFFFF' : '#141414';
      ctx.strokeStyle = n.active ? '#FFFFFF' : '#808080';
      ctx.lineWidth = n.active ? 2 : 1;
      ctx.fillRect(nx - 52, ny - 22, 104, 44);
      ctx.strokeRect(nx - 52, ny - 22, 104, 44);
      ctx.fillStyle = n.active ? '#000000' : '#D0D0D0';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(n.label.slice(0, 14), nx, ny + 4);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '12px sans-serif';
    ctx.fillText(`Stage ${st.step}: ${st.caption.slice(0, 76)}`, 20, 282);
  }, [diagAnim, diagIdx]);

  // ── 36. Educational Comic Creator ──
  const [comicConcept, setComicConcept] = useState('How Enzymes Lower Activation Energy');
  const [comicData, setComicData] = useState<{
    comicTitle: string;
    characters: string[];
    panels: Array<{
      panelNumber: number;
      setting: string;
      visualSketchCue: string;
      speaker: string;
      speechBubble: string;
      narrationCaption: string;
    }>;
  } | null>(null);

  // ── 37. Storyboard Generator ──
  const [sbTopic, setSbTopic] = useState('How GPS Satellites Use Einstein Relativity');
  const [sbData, setSbData] = useState<{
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
  } | null>(null);

  // ── 38. Voice Narration ──
  const [voiceScript, setVoiceScript] = useState(
    'Welcome to SCARVEX Voice Narration Studio. Today we examine Faraday Law of Electromagnetic Induction: a changing magnetic flux through a closed circuit induces an electromotive force.',
  );
  const [voiceRate, setVoiceRate] = useState(1.0);
  const [voicePitch, setVoicePitch] = useState(1.0);
  const [speakingNow, setSpeakingNow] = useState(false);

  // ── 39. Poster Creator ──
  const [posterTopic, setPosterTopic] = useState('CRISPR-Cas9 Gene Editing Principles');
  const [posterAudience, setPosterAudience] = useState('High School STEM Exhibition');
  const [posterData, setPosterData] = useState<{
    kicker: string;
    headline: string;
    subheadline: string;
    heroStat: string;
    heroStatLabel: string;
    sections: Array<{ title: string; body: string }>;
    footerCallout: string;
  } | null>(null);

  // ── 40. Interactive Book Creator ──
  const [bookTopic, setBookTopic] = useState('Foundations of Quantum Computing for Students');
  const [bookData, setBookData] = useState<{
    bookTitle: string;
    authorCredit: string;
    pages: Array<{
      pageNumber: number;
      chapterTitle: string;
      body: string;
      keyTerm: string;
      checkQuestion: string;
      checkAnswer: string;
    }>;
  } | null>(null);
  const [bookPageIdx, setBookPageIdx] = useState(0);
  const [showBookAnswer, setShowBookAnswer] = useState(false);

  const TABS: Array<{ id: Creative30Tab; label: string; badge: string; icon: React.ReactNode }> = [
    { id: 'music', label: 'Music & Karaoke', badge: '31-32', icon: <Music className="w-3.5 h-3.5" /> },
    { id: 'animation', label: 'Animation Studio', badge: '33', icon: <Film className="w-3.5 h-3.5" /> },
    { id: 'object3d', label: '3D Object Gen', badge: '34', icon: <Box className="w-3.5 h-3.5" /> },
    { id: 'diagram_anim', label: 'Diagram-to-Anim', badge: '35', icon: <Workflow className="w-3.5 h-3.5" /> },
    { id: 'comic', label: 'Comic Creator', badge: '36', icon: <LayoutTemplate className="w-3.5 h-3.5" /> },
    { id: 'storyboard', label: 'Storyboard Gen', badge: '37', icon: <Clapperboard className="w-3.5 h-3.5" /> },
    { id: 'voice', label: 'Voice Narration', badge: '38', icon: <Mic className="w-3.5 h-3.5" /> },
    { id: 'poster', label: 'Poster Creator', badge: '39', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'book', label: 'Interactive Book', badge: '40', icon: <BookOpen className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-[#111111] border border-[#292929] p-6">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
          SCARVEX EDU AI · PRODUCTION STUDIO
        </p>
        <h1 className="text-2xl font-bold text-[#FFFFFF] mt-1 tracking-tight">
          Creative Production Studio
        </h1>
        <p className="text-sm text-[#D0D0D0] mt-1 max-w-3xl">
          Monochrome educational creation engine with Web Audio music & karaoke synthesis, vector & diagram animation players, procedural Three.js 3D modeling, comics, storyboards, narration, Swiss posters, and interactive flip-books.
        </p>

        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-[#292929]">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setErrorMsg('');
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#181818] text-[#D0D0D0] border-[#292929] hover:border-[#FFFFFF] hover:text-[#FFFFFF]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                <span
                  className={`text-[10px] font-mono px-1 ${
                    active ? 'bg-[#000000] text-[#FFFFFF]' : 'bg-[#222222] text-[#A1A1AA]'
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-[#181818] border border-[#FFFFFF] px-4 py-3 text-xs text-[#FFFFFF]">{errorMsg}</div>
      )}

      {/* ══ MODULES 31 & 32: AI MUSIC COMPOSER + EDUCATIONAL SONG KARAOKE ══ */}
      {tab === 'music' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#31 AI Music Composer & #32 Educational Song Karaoke</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={musicTopic}
              onChange={(e) => setMusicTopic(e.target.value)}
              placeholder="Educational song topic..."
              className="md:col-span-2 bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="text"
              value={musicMood}
              onChange={(e) => setMusicMood(e.target.value)}
              placeholder="Mood / Tempo Feel"
              className="bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="number"
              min={60}
              max={160}
              value={musicBpm}
              onChange={(e) => setMusicBpm(Number(e.target.value) || 110)}
              className="bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm font-mono text-[#FFFFFF]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  stopKaraoke();
                  const res = await v30Post<NonNullable<typeof musicData>>('/api/v30/creative/music-compose', {
                    topic: musicTopic,
                    mood: musicMood,
                    tempoBpm: musicBpm,
                  });
                  setMusicData(res);
                  setKaraokeLineIdx(0);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Music className="w-3.5 h-3.5" />}
              Compose Melody & Karaoke
            </button>
            {musicData && (
              <button
                type="button"
                onClick={karaokePlaying ? stopKaraoke : playKaraokeSynth}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF] hover:bg-[#222222]"
              >
                {karaokePlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {karaokePlaying ? 'Stop Synth & Karaoke' : 'Play Web Audio Karaoke'}
              </button>
            )}
          </div>

          {musicData && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#FFFFFF]">{musicData.composition.songTitle}</h3>
                <span className="text-xs font-mono text-[#A1A1AA]">
                  {musicData.composition.scale} · {musicData.composition.tempoBpm} BPM · {musicData.composition.melodyMidi.length} MIDI Notes
                </span>
              </div>
              <p className="text-[11px] text-[#A1A1AA]">{musicData.synthNotice}</p>
              <div className="space-y-2">
                {musicData.composition.karaokeLines.map((line, idx) => {
                  const isActive = karaokePlaying && karaokeLineIdx === idx;
                  return (
                    <div
                      key={idx}
                      className={`flex items-center justify-between gap-4 px-4 py-3 border transition-colors ${
                        isActive
                          ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-bold'
                          : 'bg-[#181818] text-[#D0D0D0] border-[#292929]'
                      }`}
                    >
                      <span className="text-sm">{line.lyric}</span>
                      <span className="text-xs font-mono shrink-0">[{line.chord}]</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 33: ANIMATION STUDIO ══ */}
      {tab === 'animation' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#33 Monochrome Vector Animation Studio</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={animTopic}
              onChange={(e) => setAnimTopic(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v22Post<{ animation: NonNullable<typeof animData> }>('/api/v22/creative/animation', {
                    topic: animTopic,
                  });
                  setAnimData(res.animation);
                  setAnimFrameIdx(0);
                  setAnimPlaying(true);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
              Generate Keyframes
            </button>
            {animData && (
              <button
                type="button"
                onClick={() => setAnimPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                {animPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {animPlaying ? 'Pause' : 'Play'}
              </button>
            )}
          </div>
          <canvas
            ref={animCanvasRef}
            width={640}
            height={320}
            className="w-full max-w-3xl bg-[#000000] border border-[#292929]"
          />
        </div>
      )}

      {/* ══ MODULE 34: 3D OBJECT GENERATOR ══ */}
      {tab === 'object3d' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#FFFFFF]">#34 3D Object Generator (Monochrome WebGL)</h2>
            {objSpec && (
              <button
                type="button"
                onClick={() => downloadText('scarvex-3d-object.json', JSON.stringify(objSpec, null, 2), 'application/json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                <Download className="w-3.5 h-3.5" /> Export 3D JSON
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={objPrompt}
              onChange={(e) => setObjPrompt(e.target.value)}
              placeholder="Describe any scientific, architectural, or robotics 3D object..."
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v22Post<{ modelSpec: NonNullable<typeof objSpec> }>('/api/v22/creative/3d-spec', {
                    prompt: objPrompt,
                  });
                  setObjSpec(res.modelSpec);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Box className="w-3.5 h-3.5" />}
              Build 3D Mesh
            </button>
          </div>
          <div className="relative w-full h-[300px] bg-[#000000] border border-[#292929] overflow-hidden">
            <div ref={objMountRef} className="w-full h-full" />
            {objWebglError && (
              <div className="absolute inset-0 z-10">
                <WebGLFallbackView
                  title={objSpec?.modelName || 'Procedural 3D Mesh'}
                  reason={objWebglError}
                  schematic="mesh"
                  metrics={objSpec ? [{ label: 'Parts', value: String(objSpec.parts.length) }] : undefined}
                  onRetry={() => setObjRetryNonce((n) => n + 1)}
                  className="rounded-none border-0"
                />
              </div>
            )}
          </div>
          {objSpec && (
            <div className="bg-[#181818] border border-[#292929] p-4 space-y-2">
              <div className="text-sm font-bold text-[#FFFFFF]">{objSpec.modelName}</div>
              <p className="text-xs text-[#D0D0D0]">{objSpec.explanation}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {objSpec.parts.map((p, i) => (
                  <span key={i} className="text-[11px] font-mono px-2 py-1 bg-[#111111] border border-[#292929] text-[#D0D0D0]">
                    {p.name} ({p.shape})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 35: DIAGRAM-TO-ANIMATION ══ */}
      {tab === 'diagram_anim' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#35 Diagram-to-Animation Engine</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={diagDesc}
              onChange={(e) => setDiagDesc(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Post<{ animation: NonNullable<typeof diagAnim> }>('/api/v30/creative/diagram-animate', {
                    diagramDesc: diagDesc,
                  });
                  setDiagAnim(res.animation);
                  setDiagIdx(0);
                  setDiagPlay(true);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Workflow className="w-3.5 h-3.5" />}
              Animate Diagram
            </button>
            {diagAnim && (
              <button
                type="button"
                onClick={() => setDiagPlay((p) => !p)}
                className="px-3 py-2 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                {diagPlay ? 'Pause' : 'Play'}
              </button>
            )}
          </div>
          <canvas
            ref={diagCanvasRef}
            width={640}
            height={300}
            className="w-full max-w-3xl bg-[#000000] border border-[#292929]"
          />
        </div>
      )}

      {/* ══ MODULE 36: EDUCATIONAL COMIC CREATOR ══ */}
      {tab === 'comic' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#36 Educational Ink-Style Comic Creator</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={comicConcept}
              onChange={(e) => setComicConcept(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Post<{ comic: NonNullable<typeof comicData> }>('/api/v30/creative/comic', {
                    concept: comicConcept,
                  });
                  setComicData(res.comic);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LayoutTemplate className="w-3.5 h-3.5" />}
              Create 6-Panel Comic
            </button>
          </div>
          {comicData && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#FFFFFF]">{comicData.comicTitle}</h3>
                <span className="text-xs text-[#A1A1AA]">Cast: {comicData.characters.join(', ')}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {comicData.panels.map((p) => (
                  <div key={p.panelNumber} className="bg-[#181818] border-2 border-[#FFFFFF] p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#A1A1AA]">
                      <span>PANEL {p.panelNumber}</span>
                      <span className="truncate max-w-[140px]">{p.setting}</span>
                    </div>
                    <div className="bg-[#111111] border border-dashed border-[#808080] p-3 text-xs italic text-[#D0D0D0]">
                      [Sketch: {p.visualSketchCue}]
                    </div>
                    <div className="bg-[#FFFFFF] text-[#000000] p-3 text-xs font-medium">
                      <span className="font-bold uppercase text-[10px] block mb-0.5">{p.speaker}:</span>
                      &ldquo;{p.speechBubble}&rdquo;
                    </div>
                    <div className="text-[11px] font-mono text-[#D0D0D0] border-t border-[#292929] pt-2">
                      {p.narrationCaption}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 37: STORYBOARD GENERATOR ══ */}
      {tab === 'storyboard' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#FFFFFF]">#37 Storyboard Generator</h2>
            {sbData && (
              <button
                type="button"
                onClick={() =>
                  downloadText(
                    'scarvex-storyboard.txt',
                    `${sbData.storyboard.title}\n\n${sbData.storyboard.scenes
                      .map((s) => `Scene ${s.sceneNumber}: ${s.title} (${s.durationSec}s)\nNarration: ${s.narration}\nCaption: ${s.onScreenCaption}`)
                      .join('\n\n')}`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                <Download className="w-3.5 h-3.5" /> Export Script
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={sbTopic}
              onChange={(e) => setSbTopic(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v22Post<NonNullable<typeof sbData>>('/api/v22/creative/video-storyboard', {
                    topic: sbTopic,
                    durationSec: 60,
                  });
                  setSbData(res);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clapperboard className="w-3.5 h-3.5" />}
              Generate Storyboard
            </button>
          </div>
          {sbData && (
            <div className="space-y-3 pt-4 border-t border-[#292929]">
              <div className="text-sm font-bold text-[#FFFFFF]">{sbData.storyboard.title}</div>
              <p className="text-[11px] text-[#A1A1AA]">{sbData.paidVideoNotice}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {sbData.storyboard.scenes.map((s) => (
                  <div key={s.sceneNumber} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                      <span>SCENE {s.sceneNumber} · {s.visualCue.toUpperCase()}</span>
                      <span>{s.durationSec}s</span>
                    </div>
                    <div className="text-sm font-semibold text-[#FFFFFF]">{s.title}</div>
                    <p className="text-xs text-[#D0D0D0]">{s.narration}</p>
                    <div className="text-[11px] font-mono text-[#A1A1AA] border-t border-[#292929] pt-2">
                      Caption: {s.onScreenCaption}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 38: VOICE NARRATION ══ */}
      {tab === 'voice' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#38 Voice Narration Studio</h2>
          <p className="text-xs text-[#A1A1AA]">
            Real-time browser Web Speech narrator for audiobooks, accessibility narration, and presentation rehearsals.
          </p>
          <textarea
            value={voiceScript}
            onChange={(e) => setVoiceScript(e.target.value)}
            rows={5}
            className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none p-3 text-sm text-[#FFFFFF]"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-xs text-[#D0D0D0] space-y-1">
              <span className="font-mono">Speed: {voiceRate.toFixed(2)}x</span>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={voiceRate}
                onChange={(e) => setVoiceRate(Number(e.target.value))}
                className="w-full accent-white"
              />
            </label>
            <label className="text-xs text-[#D0D0D0] space-y-1">
              <span className="font-mono">Pitch: {voicePitch.toFixed(2)}</span>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={voicePitch}
                onChange={(e) => setVoicePitch(Number(e.target.value))}
                className="w-full accent-white"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (!('speechSynthesis' in window)) {
                  setErrorMsg('Speech Synthesis is unsupported in this browser.');
                  return;
                }
                window.speechSynthesis.cancel();
                const u = new SpeechSynthesisUtterance(voiceScript);
                u.rate = voiceRate;
                u.pitch = voicePitch;
                u.onend = () => setSpeakingNow(false);
                u.onerror = () => setSpeakingNow(false);
                setSpeakingNow(true);
                window.speechSynthesis.speak(u);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              <Volume2 className="w-3.5 h-3.5" /> {speakingNow ? 'Restart Narration' : 'Narrate Script'}
            </button>
            <button
              type="button"
              onClick={() => {
                if ('speechSynthesis' in window) window.speechSynthesis.cancel();
                setSpeakingNow(false);
              }}
              className="px-4 py-2 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
            >
              Stop
            </button>
          </div>
        </div>
      )}

      {/* ══ MODULE 39: POSTER CREATOR ══ */}
      {tab === 'poster' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#FFFFFF]">#39 Swiss Monochrome Poster Creator</h2>
            {posterData && (
              <button
                type="button"
                onClick={() =>
                  downloadText(
                    'scarvex-poster.txt',
                    `${posterData.kicker}\n${posterData.headline}\n${posterData.subheadline}\n\n${posterData.heroStat} — ${posterData.heroStatLabel}\n\n${posterData.sections
                      .map((s) => `${s.title}\n${s.body}`)
                      .join('\n\n')}\n\n${posterData.footerCallout}`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                <Download className="w-3.5 h-3.5" /> Export Poster Copy
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <input
              type="text"
              value={posterTopic}
              onChange={(e) => setPosterTopic(e.target.value)}
              className="md:col-span-2 bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="text"
              value={posterAudience}
              onChange={(e) => setPosterAudience(e.target.value)}
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v30Post<{ poster: NonNullable<typeof posterData> }>('/api/v30/creative/poster', {
                  topic: posterTopic,
                  audience: posterAudience,
                });
                setPosterData(res.poster);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Design Poster
          </button>

          {posterData && (
            <div className="bg-[#FFFFFF] text-[#000000] p-8 border-4 border-[#292929] max-w-2xl space-y-6">
              <div className="text-[11px] font-mono uppercase tracking-[0.25em] border-b-2 border-[#000000] pb-2">
                {posterData.kicker}
              </div>
              <div>
                <h3 className="text-3xl font-black tracking-tight leading-none uppercase">{posterData.headline}</h3>
                <p className="text-sm mt-2 text-[#303030]">{posterData.subheadline}</p>
              </div>
              {posterData.heroStat && (
                <div className="bg-[#000000] text-[#FFFFFF] p-4 flex items-baseline justify-between gap-4">
                  <span className="text-3xl font-black font-mono">{posterData.heroStat}</span>
                  <span className="text-xs uppercase tracking-wider text-[#D0D0D0]">{posterData.heroStatLabel}</span>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {posterData.sections.map((s, i) => (
                  <div key={i} className="border-t-2 border-[#000000] pt-2">
                    <div className="text-xs font-bold uppercase">{s.title}</div>
                    <p className="text-xs mt-1 leading-relaxed text-[#1C1C1C]">{s.body}</p>
                  </div>
                ))}
              </div>
              <div className="border-t-2 border-[#000000] pt-3 text-[11px] font-mono uppercase">
                {posterData.footerCallout}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 40: INTERACTIVE BOOK CREATOR ══ */}
      {tab === 'book' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#40 Interactive Book Creator</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={bookTopic}
              onChange={(e) => setBookTopic(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Post<{ book: NonNullable<typeof bookData> }>('/api/v30/creative/book', {
                    topic: bookTopic,
                  });
                  setBookData(res.book);
                  setBookPageIdx(0);
                  setShowBookAnswer(false);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
              Author Interactive Book
            </button>
          </div>

          {bookData && bookData.pages.length > 0 && (
            <div className="bg-[#181818] border border-[#FFFFFF] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#292929] pb-3">
                <div>
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{bookData.authorCredit}</div>
                  <h3 className="text-lg font-bold text-[#FFFFFF]">{bookData.bookTitle}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={bookPageIdx === 0}
                    onClick={() => {
                      setBookPageIdx((i) => Math.max(0, i - 1));
                      setShowBookAnswer(false);
                    }}
                    className="p-1.5 border border-[#292929] text-[#FFFFFF] disabled:opacity-30"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-mono text-[#D0D0D0]">
                    Page {bookPageIdx + 1} / {bookData.pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={bookPageIdx >= bookData.pages.length - 1}
                    onClick={() => {
                      setBookPageIdx((i) => Math.min(bookData.pages.length - 1, i + 1));
                      setShowBookAnswer(false);
                    }}
                    className="p-1.5 border border-[#292929] text-[#FFFFFF] disabled:opacity-30"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {(() => {
                const pg = bookData.pages[bookPageIdx];
                return (
                  <div className="space-y-4">
                    <h4 className="text-base font-bold text-[#FFFFFF]">
                      Chapter {pg.pageNumber}: {pg.chapterTitle}
                    </h4>
                    <p className="text-sm text-[#D0D0D0] leading-relaxed whitespace-pre-wrap">{pg.body}</p>
                    <div className="bg-[#111111] border-l-2 border-[#FFFFFF] p-3 text-xs text-[#FFFFFF]">
                      <span className="font-mono uppercase text-[10px] text-[#A1A1AA] block">Key Term</span>
                      {pg.keyTerm}
                    </div>
                    <div className="bg-[#111111] border border-[#292929] p-4 space-y-2">
                      <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Interactive Self-Check</div>
                      <p className="text-xs font-semibold text-[#FFFFFF]">{pg.checkQuestion}</p>
                      {showBookAnswer ? (
                        <p className="text-xs text-[#D0D0D0] pt-1 border-t border-[#292929]">{pg.checkAnswer}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowBookAnswer(true)}
                          className="text-xs underline text-[#FFFFFF]"
                        >
                          Reveal Answer
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
