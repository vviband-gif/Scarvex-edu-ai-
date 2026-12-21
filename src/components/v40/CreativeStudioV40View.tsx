import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BookOpen,
  Box,
  Clapperboard,
  Download,
  Film,
  Globe,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Save,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v40Post, type V40ApiMeta } from '../../lib/v40Client';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';

type CreativeTab =
  | 'lecture_video'
  | 'text_anim'
  | 'documentary'
  | 'story'
  | 'audio_summary'
  | 'multilingual'
  | 'music_quiz'
  | 'presentation_video'
  | 'diagram_3d'
  | 'comic';

const TABS: Array<{ id: CreativeTab; num: number; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'lecture_video', num: 31, label: 'Lecture-to-Video', icon: Film },
  { id: 'text_anim', num: 32, label: 'Text-to-Animation', icon: Sparkles },
  { id: 'documentary', num: 33, label: 'Documentary Builder', icon: Clapperboard },
  { id: 'story', num: 34, label: 'Interactive Story', icon: BookOpen },
  { id: 'audio_summary', num: 35, label: 'Audio Summarizer', icon: Headphones },
  { id: 'multilingual', num: 36, label: 'Multilingual Narrator', icon: Globe },
  { id: 'music_quiz', num: 37, label: 'Music-to-Quiz', icon: Music },
  { id: 'presentation_video', num: 38, label: 'Presentation-to-Video', icon: Presentation },
  { id: 'diagram_3d', num: 39, label: 'Diagram-to-3D', icon: Box },
  { id: 'comic', num: 40, label: 'Educational Comic', icon: Clapperboard },
];

interface VideoScene {
  sceneNumber: number;
  heading: string;
  durationSec: number;
  onScreenPoints: string[];
  voiceoverScript: string;
  visualBadge: string;
}

interface AnimationFrame {
  frameNumber: number;
  caption: string;
  elements: Array<{
    type: string;
    x: number;
    y: number;
    x2?: number;
    y2?: number;
    size?: number;
    label?: string;
  }>;
}

interface Model3DPart {
  name: string;
  shape: string;
  position: [number, number, number];
  scale: [number, number, number];
  rotation: [number, number, number];
  shade: string;
  wireframe: boolean;
  annotation: string;
}

function speakText(text: string, lang = 'en-US'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.98;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore speech synthesis errors
  }
}

function stopSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function downloadTextFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function parseMonochromeHex(shade: string): number {
  const clean = (shade || '').trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    return (lum << 16) | (lum << 8) | lum;
  }
  return 0xd0d0d0;
}

export function CreativeStudioV40View() {
  const { saveNote } = useStudy();
  const [activeTab, setActiveTab] = useState<CreativeTab>('lecture_video');

  useEffect(() => {
    return () => stopSpeech();
  }, []);

  // ── #31 Lecture-to-Video & #38 Presentation-to-Video ──
  const [videoInput, setVideoInput] = useState(
    'Slide 1: Laws of Thermodynamics — Energy conservation (dU = dQ - dW).\nSlide 2: Entropy & Second Law — Isolated systems evolve toward higher disorder.\nSlide 3: Carnot Efficiency — η = 1 - Tc/Th bounds all real heat engines.',
  );
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [videoData, setVideoData] = useState<{
    video: { videoTitle: string; totalDurationSec: number; scenes: VideoScene[] };
    renderNotice: string;
    meta: V40ApiMeta;
  } | null>(null);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const generateVideo = async (mode: 'lecture' | 'presentation') => {
    setVideoLoading(true);
    setVideoError('');
    setVideoPlaying(false);
    stopSpeech();
    try {
      const res = await v40Post<NonNullable<typeof videoData>>('/api/v40/creative/lecture-video', {
        sourceContent: videoInput,
        mode,
      });
      setVideoData(res);
      setSceneIdx(0);
    } catch (e) {
      setVideoError(e instanceof Error ? e.message : 'Video sequence generation failed.');
    } finally {
      setVideoLoading(false);
    }
  };

  useEffect(() => {
    if ((activeTab !== 'lecture_video' && activeTab !== 'presentation_video') || !videoData) return;
    const canvas = videoCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scenes = videoData.video.scenes;
    const sc = scenes[sceneIdx];
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // Subtle monochrome frame
    ctx.strokeStyle = '#303030';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    if (!sc) return;

    // Header bar
    ctx.fillStyle = '#141414';
    ctx.fillRect(19, 19, w - 38, 48);
    ctx.fillStyle = '#808080';
    ctx.font = '12px monospace';
    ctx.fillText(
      `SCENE ${sc.sceneNumber}/${scenes.length} · ${(sc.visualBadge || 'LECTURE').toUpperCase()} · ${sc.durationSec}s`,
      36,
      48,
    );

    // Main title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(sc.heading.slice(0, 48), 36, 108);

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(36, 124);
    ctx.lineTo(180, 124);
    ctx.stroke();

    // On-screen points
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#D0D0D0';
    (sc.onScreenPoints || []).slice(0, 4).forEach((pt, idx) => {
      ctx.fillText(`▪  ${pt.slice(0, 68)}`, 42, 166 + idx * 34);
    });

    // Caption bar
    ctx.fillStyle = '#141414';
    ctx.fillRect(19, h - 78, w - 38, 59);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '13px monospace';
    const caption = (sc.voiceoverScript || '').slice(0, 92);
    ctx.fillText(caption, 34, h - 44);

    // Progress line
    const pct = scenes.length > 0 ? (sceneIdx + 1) / scenes.length : 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(18, h - 22, (w - 36) * pct, 4);
  }, [activeTab, videoData, sceneIdx]);

  useEffect(() => {
    if (!videoPlaying || !videoData || videoData.video.scenes.length === 0) return;
    const sc = videoData.video.scenes[sceneIdx];
    if (!sc) return;
    speakText(sc.voiceoverScript);
    const ms = Math.max(3500, Math.min(12000, (sc.durationSec || 6) * 1000));
    const timer = window.setTimeout(() => {
      if (sceneIdx + 1 < videoData.video.scenes.length) {
        setSceneIdx((i) => i + 1);
      } else {
        setVideoPlaying(false);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [videoPlaying, videoData, sceneIdx]);

  // ── #32 Text-to-Animation ──
  const [animTopic, setAnimTopic] = useState('How electromagnetic induction generates current in a moving copper coil');
  const [animLoading, setAnimLoading] = useState(false);
  const [animError, setAnimError] = useState('');
  const [animData, setAnimData] = useState<{
    animation: { title: string; fps: number; frames: AnimationFrame[] };
    meta: V40ApiMeta;
  } | null>(null);
  const [animFrameIdx, setAnimFrameIdx] = useState(0);
  const [animPlaying, setAnimPlaying] = useState(true);
  const animCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const generateAnimation = async () => {
    setAnimLoading(true);
    setAnimError('');
    try {
      const res = await v40Post<NonNullable<typeof animData>>('/api/v22/creative/animation', { topic: animTopic });
      setAnimData(res);
      setAnimFrameIdx(0);
      setAnimPlaying(true);
    } catch (e) {
      setAnimError(e instanceof Error ? e.message : 'Animation generation failed.');
    } finally {
      setAnimLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'text_anim' || !animData || !animPlaying || animData.animation.frames.length <= 1) return;
    const id = window.setInterval(() => {
      setAnimFrameIdx((i) => (i + 1) % animData.animation.frames.length);
    }, Math.max(900, Math.round(1400 / Math.max(1, animData.animation.fps || 1))));
    return () => window.clearInterval(id);
  }, [activeTab, animData, animPlaying]);

  useEffect(() => {
    if (activeTab !== 'text_anim' || !animData) return;
    const canvas = animCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frame = animData.animation.frames[animFrameIdx];
    ctx.fillStyle = '#0A0A0A';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#1C1C1C';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 640; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 320);
      ctx.stroke();
    }
    for (let y = 0; y <= 320; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(640, y);
      ctx.stroke();
    }

    if (!frame) return;

    for (const el of frame.elements || []) {
      const x = Number(el.x) || 120;
      const y = Number(el.y) || 160;
      const sz = Number(el.size) || 26;
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#1C1C1C';
      ctx.lineWidth = 2;

      if (el.type === 'circle') {
        ctx.beginPath();
        ctx.arc(x, y, sz, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (el.type === 'rect') {
        ctx.fillRect(x - sz, y - sz * 0.65, sz * 2, sz * 1.3);
        ctx.strokeRect(x - sz, y - sz * 0.65, sz * 2, sz * 1.3);
      } else if (el.type === 'arrow') {
        const x2 = Number(el.x2) || x + 90;
        const y2 = Number(el.y2) || y;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const ang = Math.atan2(y2 - y, x2 - x);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - 10 * Math.cos(ang - 0.4), y2 - 10 * Math.sin(ang - 0.4));
        ctx.lineTo(x2 - 10 * Math.cos(ang + 0.4), y2 - 10 * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }

      if (el.label) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '12px monospace';
        ctx.fillText(el.label.slice(0, 28), x - 24, y + sz + 14);
      }
    }

    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 286, 640, 34);
    ctx.fillStyle = '#D0D0D0';
    ctx.font = '12px monospace';
    ctx.fillText(`Frame ${frame.frameNumber}: ${(frame.caption || '').slice(0, 76)}`, 14, 307);
  }, [activeTab, animData, animFrameIdx]);

  // ── #33 Documentary Builder ──
  const [docTopic, setDocTopic] = useState('The Discovery of Penicillin and Modern Antibiotics');
  const [docAngle, setDocAngle] = useState('Scientific Discovery & Human Impact');
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState('');
  const [docData, setDocData] = useState<{
    documentary: {
      title: string;
      logline: string;
      acts: Array<{ actNumber: number; title: string; visualDirection: string; narration: string; keyFactOverlay: string }>;
      closingReflection: string;
    };
    meta: V40ApiMeta;
  } | null>(null);

  const generateDoc = async () => {
    setDocLoading(true);
    setDocError('');
    try {
      const res = await v40Post<NonNullable<typeof docData>>('/api/v40/creative/documentary', {
        topic: docTopic,
        angle: docAngle,
      });
      setDocData(res);
    } catch (e) {
      setDocError(e instanceof Error ? e.message : 'Documentary builder failed.');
    } finally {
      setDocLoading(false);
    }
  };

  // ── #34 Interactive Story Creator ──
  const [storyConcept, setStoryConcept] = useState('Orbital Mechanics & Gravity Assist Slingshot');
  const [storyLoading, setStoryLoading] = useState(false);
  const [storyError, setStoryError] = useState('');
  const [storyData, setStoryData] = useState<{
    story: {
      storyTitle: string;
      startNodeId: string;
      nodes: Array<{
        id: string;
        heading: string;
        narrative: string;
        conceptInsight: string;
        choices: Array<{ label: string; nextNodeId: string }>;
      }>;
    };
    meta: V40ApiMeta;
  } | null>(null);
  const [currentNodeId, setCurrentNodeId] = useState('n1');
  const [storyTrail, setStoryTrail] = useState<string[]>(['n1']);

  const generateStory = async () => {
    setStoryLoading(true);
    setStoryError('');
    try {
      const res = await v40Post<NonNullable<typeof storyData>>('/api/v40/creative/interactive-story', {
        concept: storyConcept,
      });
      setStoryData(res);
      const start = res.story.startNodeId || res.story.nodes[0]?.id || 'n1';
      setCurrentNodeId(start);
      setStoryTrail([start]);
    } catch (e) {
      setStoryError(e instanceof Error ? e.message : 'Interactive story creation failed.');
    } finally {
      setStoryLoading(false);
    }
  };

  // ── #35 Audio Summarizer ──
  const [audioTranscript, setAudioTranscript] = useState(
    'Today we examined Fourier transforms and how any periodic waveform can be decomposed into orthogonal sine and cosine harmonics. In robotics and DSP, applying a low-pass filter in the frequency domain removes high-frequency IMU vibration noise before feeding pitch estimates into a PID loop.',
  );
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState('');
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [audioData, setAudioData] = useState<{
    summary: { headline: string; spokenBrief60Sec: string; keyPoints: string[]; actionItems: string[] };
    meta: V40ApiMeta;
  } | null>(null);
  const recogRef = useRef<{ stop: () => void } | null>(null);

  const toggleMicDictation = () => {
    if (listening && recogRef.current) {
      recogRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setMicNote('Browser microphone dictation is unavailable here; paste your lecture transcript directly below.');
      return;
    }
    setMicNote('');
    const recog = new Rec();
    recog.continuous = true;
    recog.interimResults = false;
    recog.lang = 'en-US';
    recog.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1]?.[0]?.transcript || '';
      if (last) setAudioTranscript((prev) => `${prev.trim()} ${last}`.trim());
    };
    recog.onerror = () => setListening(false);
    recog.onend = () => setListening(false);
    recogRef.current = recog;
    setListening(true);
    recog.start();
  };

  const summarizeAudio = async () => {
    setAudioLoading(true);
    setAudioError('');
    try {
      const res = await v40Post<NonNullable<typeof audioData>>('/api/v40/creative/audio-summarize', {
        transcript: audioTranscript,
      });
      setAudioData(res);
    } catch (e) {
      setAudioError(e instanceof Error ? e.message : 'Audio summarizer failed.');
    } finally {
      setAudioLoading(false);
    }
  };

  // ── #36 Multilingual Narrator ──
  const [multiText, setMultiText] = useState(
    'Photosynthesis converts solar energy, water, and carbon dioxide into glucose and oxygen inside plant chloroplasts.',
  );
  const [multiLang, setMultiLang] = useState('Spanish');
  const [multiLoading, setMultiLoading] = useState(false);
  const [multiError, setMultiError] = useState('');
  const [multiData, setMultiData] = useState<{
    narration: {
      targetLanguage: string;
      bcp47Locale: string;
      translatedNarration: string;
      phoneticGuide: string;
      glossary: Array<{ source: string; translated: string }>;
    };
    meta: V40ApiMeta;
  } | null>(null);

  const runMultilingual = async () => {
    setMultiLoading(true);
    setMultiError('');
    try {
      const res = await v40Post<NonNullable<typeof multiData>>('/api/v40/creative/multilingual-narrator', {
        text: multiText,
        targetLanguage: multiLang,
      });
      setMultiData(res);
    } catch (e) {
      setMultiError(e instanceof Error ? e.message : 'Multilingual narrator failed.');
    } finally {
      setMultiLoading(false);
    }
  };

  // ── #37 Music-to-Quiz Converter ──
  const [lyricsInput, setLyricsInput] = useState(
    'Verse 1: Mitosis splits one cell into two identical twins,\nProphase packs the chromatin before the dance begins,\nMetaphase aligns chromosomes right down the center line,\nAnaphase pulls chromatids apart on spindle fibers fine,\nTelophase reforms the nuclei and cytokinesis ends the climb.',
  );
  const [mqLoading, setMqLoading] = useState(false);
  const [mqError, setMqError] = useState('');
  const [mqData, setMqData] = useState<{
    quiz: {
      quizTitle: string;
      questions: Array<{
        question: string;
        options: string[];
        correctIndex: number;
        lyricCue: string;
        explanation: string;
      }>;
    };
    meta: V40ApiMeta;
  } | null>(null);
  const [mqAnswers, setMqAnswers] = useState<Record<number, number>>({});

  const convertMusicToQuiz = async () => {
    setMqLoading(true);
    setMqError('');
    setMqAnswers({});
    try {
      const res = await v40Post<NonNullable<typeof mqData>>('/api/v40/creative/music-to-quiz', {
        lyrics: lyricsInput,
      });
      setMqData(res);
    } catch (e) {
      setMqError(e instanceof Error ? e.message : 'Music-to-Quiz conversion failed.');
    } finally {
      setMqLoading(false);
    }
  };

  // ── #39 Diagram-to-3D (Three.js WebGL) ──
  const [d3dPrompt, setD3dPrompt] = useState('Planetary solar system model with central star, orbital rings, and 4 inner planets');
  const [d3dLoading, setD3dLoading] = useState(false);
  const [d3dError, setD3dError] = useState('');
  const [d3dSpec, setD3dSpec] = useState<{
    modelSpec: { modelName: string; subject: string; explanation: string; parts: Model3DPart[] };
    meta: V40ApiMeta;
  } | null>(null);
  const d3dMountRef = useRef<HTMLDivElement | null>(null);
  const [d3dWebglError, setD3dWebglError] = useState<string | null>(null);
  const [d3dRetryNonce, setD3dRetryNonce] = useState(0);

  const generateDiagram3d = async () => {
    setD3dLoading(true);
    setD3dError('');
    try {
      const res = await v40Post<NonNullable<typeof d3dSpec>>('/api/v22/creative/3d-spec', { prompt: d3dPrompt });
      setD3dSpec(res);
    } catch (e) {
      setD3dError(e instanceof Error ? e.message : 'Diagram-to-3D generation failed.');
    } finally {
      setD3dLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'diagram_3d' || !d3dSpec) return;
    const container = d3dMountRef.current;
    if (!container) return;

    const safe = createSafeWebGLRenderer({ antialias: true });
    if (!safe.renderer) {
      setD3dWebglError(safe.reason);
      return;
    }
    setD3dWebglError(null);

    const renderer = safe.renderer;
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);

    const camera = new THREE.PerspectiveCamera(42, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.set(4.5, 3.2, 5.2);

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(5, 8, 6);
    scene.add(key, new THREE.AmbientLight(0x555555, 0.7));

    const grid = new THREE.GridHelper(10, 20, 0x383838, 0x1a1a1a);
    grid.position.y = -2.2;
    scene.add(grid);

    const group = new THREE.Group();
    for (const part of d3dSpec.modelSpec.parts || []) {
      let geo: THREE.BufferGeometry;
      switch (part.shape) {
        case 'box':
          geo = new THREE.BoxGeometry(1, 1, 1);
          break;
        case 'cylinder':
          geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 22);
          break;
        case 'cone':
          geo = new THREE.ConeGeometry(0.55, 1.1, 22);
          break;
        case 'torus':
          geo = new THREE.TorusGeometry(0.8, 0.14, 14, 36);
          break;
        case 'octahedron':
          geo = new THREE.OctahedronGeometry(0.65);
          break;
        default:
          geo = new THREE.SphereGeometry(0.55, 24, 24);
      }
      const mat = new THREE.MeshStandardMaterial({
        color: parseMonochromeHex(part.shade),
        roughness: 0.38,
        metalness: 0.35,
        wireframe: Boolean(part.wireframe),
      });
      const mesh = new THREE.Mesh(geo, mat);
      const pos = Array.isArray(part.position) ? part.position : [0, 0, 0];
      const sc = Array.isArray(part.scale) ? part.scale : [1, 1, 1];
      const rot = Array.isArray(part.rotation) ? part.rotation : [0, 0, 0];
      mesh.position.set(Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0);
      mesh.scale.set(
        Math.max(0.1, Number(sc[0]) || 1),
        Math.max(0.1, Number(sc[1]) || 1),
        Math.max(0.1, Number(sc[2]) || 1),
      );
      mesh.rotation.set(Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0);
      group.add(mesh);
    }
    scene.add(group);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setD3dWebglError('WebGL context lost in browser GPU process.'),
      () => setD3dWebglError(null),
    );

    const ro = new ResizeObserver(() => {
      if (!container) return;
      camera.aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      group.rotation.y += 0.004;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      detachCtxListeners();
      controls.dispose();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose());
      });
      grid.geometry.dispose();
      (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((m) => m.dispose());
      env.dispose();
      disposeSafeWebGLRenderer(renderer, container);
    };
  }, [activeTab, d3dSpec, d3dRetryNonce]);

  // ── #40 Educational Comic Generator ──
  const [comicConcept, setComicConcept] = useState('Newton Third Law of Motion in Rocket Propulsion');
  const [comicLoading, setComicLoading] = useState(false);
  const [comicError, setComicError] = useState('');
  const [comicData, setComicData] = useState<{
    comic: {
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
    };
    meta: V40ApiMeta;
  } | null>(null);

  const generateComic = async () => {
    setComicLoading(true);
    setComicError('');
    try {
      const res = await v40Post<NonNullable<typeof comicData>>('/api/v30/creative/comic', { concept: comicConcept });
      setComicData(res);
    } catch (e) {
      setComicError(e instanceof Error ? e.message : 'Comic generation failed.');
    } finally {
      setComicLoading(false);
    }
  };

  const currentStoryNode = storyData?.story.nodes.find((n) => n.id === currentNodeId) || storyData?.story.nodes[0];
  const mqScore = mqData
    ? mqData.quiz.questions.reduce((acc, q, i) => (mqAnswers[i] === q.correctIndex ? acc + 1 : acc), 0)
    : 0;

  return (
    <div className="space-y-6 text-white">
      <div className="rounded-xl border border-[#292929] bg-[#111111] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX EDU AI · MEDIA STUDIO
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              Media & Creative Studio
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Narrated monochrome Canvas video, vector animation, interactive branching stories, multilingual audio, music-to-quiz, Diagram-to-3D, and ink comics.
            </p>
          </div>
          <button
            type="button"
            onClick={stopSpeech}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-white hover:text-white"
          >
            <VolumeX className="h-3.5 w-3.5" /> Stop Audio
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-white bg-white text-black'
                    : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="font-mono text-[10px] opacity-70">#{t.num}</span>
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* #31 Lecture-to-Video & #38 Presentation-to-Video */}
      {(activeTab === 'lecture_video' || activeTab === 'presentation_video') && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {activeTab === 'presentation_video' ? '#38 Presentation-to-Video Studio' : '#31 Lecture-to-Video Producer'}
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Produces timed monochrome Canvas video frames synchronized with browser Web Speech narration (free tier; paid Veo neural video is not activated).
              </p>
            </div>
            <button
              type="button"
              onClick={() => generateVideo(activeTab === 'presentation_video' ? 'presentation' : 'lecture')}
              disabled={videoLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {videoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
              Produce Narrated Video
            </button>
          </div>
          <textarea
            value={videoInput}
            onChange={(e) => setVideoInput(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-white focus:border-white focus:outline-none"
          />
          {videoError && <p className="text-xs text-[#D0D0D0]">{videoError}</p>}

          {videoData && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#A1A1AA]">
                {videoData.renderNotice}
              </div>
              <canvas
                ref={videoCanvasRef}
                width={760}
                height={420}
                className="w-full rounded-xl border border-[#292929] bg-black"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (videoPlaying) {
                        setVideoPlaying(false);
                        stopSpeech();
                      } else {
                        setVideoPlaying(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black"
                  >
                    {videoPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {videoPlaying ? 'Pause' : 'Play with Narration'}
                  </button>
                  {videoData.video.scenes.map((s, idx) => (
                    <button
                      key={s.sceneNumber}
                      type="button"
                      onClick={() => {
                        setVideoPlaying(false);
                        stopSpeech();
                        setSceneIdx(idx);
                      }}
                      className={`rounded border px-2.5 py-1 font-mono text-xs ${
                        idx === sceneIdx ? 'border-white bg-white text-black font-bold' : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                      }`}
                    >
                      S{s.sceneNumber}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      'scarvex_video_script.txt',
                      `${videoData.video.videoTitle}\n\n` +
                        videoData.video.scenes
                          .map(
                            (s) =>
                              `[Scene ${s.sceneNumber} — ${s.heading} (${s.durationSec}s)]\nPoints: ${s.onScreenPoints.join(' | ')}\nVoiceover: ${s.voiceoverScript}\n`,
                          )
                          .join('\n'),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white bg-black px-3 py-1.5 text-xs text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Export Script
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #32 Text-to-Animation */}
      {activeTab === 'text_anim' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={animTopic}
              onChange={(e) => setAnimTopic(e.target.value)}
              className="flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={generateAnimation}
              disabled={animLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {animLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generate Animation
            </button>
          </div>
          {animError && <p className="text-xs text-[#D0D0D0]">{animError}</p>}
          {animData && (
            <div className="space-y-3">
              <canvas
                ref={animCanvasRef}
                width={640}
                height={320}
                className="w-full max-w-3xl rounded-lg border border-[#292929] bg-[#111111]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAnimPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black"
                >
                  {animPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {animPlaying ? 'Pause' : 'Play'}
                </button>
                {animData.animation.frames.map((f, idx) => (
                  <button
                    key={f.frameNumber}
                    type="button"
                    onClick={() => {
                      setAnimPlaying(false);
                      setAnimFrameIdx(idx);
                    }}
                    className={`rounded border px-2.5 py-1 font-mono text-xs ${
                      idx === animFrameIdx ? 'border-white bg-white text-black font-bold' : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                    }`}
                  >
                    F{f.frameNumber}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #33 Documentary Builder */}
      {activeTab === 'documentary' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <input
              value={docTopic}
              onChange={(e) => setDocTopic(e.target.value)}
              placeholder="Documentary topic"
              className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
            />
            <input
              value={docAngle}
              onChange={(e) => setDocAngle(e.target.value)}
              placeholder="Editorial angle"
              className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={generateDoc}
              disabled={docLoading}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {docLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />}
              Build 4-Act Documentary
            </button>
          </div>
          {docError && <p className="text-xs text-[#D0D0D0]">{docError}</p>}
          {docData && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#292929] bg-[#111111] p-4">
                <div>
                  <h3 className="text-base font-bold text-white">{docData.documentary.title}</h3>
                  <p className="mt-1 text-xs text-[#A1A1AA]">{docData.documentary.logline}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      'scarvex_documentary.txt',
                      `${docData.documentary.title}\n${docData.documentary.logline}\n\n` +
                        docData.documentary.acts
                          .map((a) => `ACT ${a.actNumber}: ${a.title}\nVisual: ${a.visualDirection}\nNarration: ${a.narration}\nOverlay: ${a.keyFactOverlay}\n`)
                          .join('\n'),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white bg-black px-3 py-1.5 text-xs text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Export Script
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {docData.documentary.acts.map((act) => (
                  <div key={act.actNumber} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-[#A1A1AA]">ACT {act.actNumber}</span>
                      <button
                        type="button"
                        onClick={() => speakText(act.narration)}
                        className="inline-flex items-center gap-1 rounded border border-[#292929] px-2 py-0.5 text-[11px] text-[#D0D0D0] hover:border-white hover:text-white"
                      >
                        <Volume2 className="h-3 w-3" /> Narrate
                      </button>
                    </div>
                    <h4 className="text-sm font-semibold text-white">{act.title}</h4>
                    <p className="text-xs italic text-[#A1A1AA]">Visual: {act.visualDirection}</p>
                    <p className="text-xs leading-relaxed text-[#D0D0D0]">{act.narration}</p>
                    <p className="rounded border border-[#292929] bg-[#181818] px-2.5 py-1 font-mono text-[11px] text-white">
                      Fact Overlay: {act.keyFactOverlay}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #34 Interactive Story Creator */}
      {activeTab === 'story' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={storyConcept}
              onChange={(e) => setStoryConcept(e.target.value)}
              placeholder="Concept to weave into a branching adventure..."
              className="flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={generateStory}
              disabled={storyLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {storyLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
              Create Playable Story
            </button>
          </div>
          {storyError && <p className="text-xs text-[#D0D0D0]">{storyError}</p>}
          {storyData && currentStoryNode && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] uppercase text-[#A1A1AA]">
                    {storyData.story.storyTitle} · Path: {storyTrail.join(' → ')}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-white">{currentStoryNode.heading}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const start = storyData.story.startNodeId || 'n1';
                    setCurrentNodeId(start);
                    setStoryTrail([start]);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#292929] px-2.5 py-1 text-xs text-[#D0D0D0] hover:border-white hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restart
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#D0D0D0]">{currentStoryNode.narrative}</p>
              <div className="rounded-lg border border-[#292929] bg-[#181818] p-3 text-xs text-white">
                <span className="font-mono uppercase text-[#A1A1AA]">Concept Insight: </span>
                {currentStoryNode.conceptInsight}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(currentStoryNode.choices || []).map((ch, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCurrentNodeId(ch.nextNodeId);
                      setStoryTrail((prev) => [...prev, ch.nextNodeId]);
                    }}
                    className="rounded-lg border border-white bg-black px-4 py-2.5 text-left text-xs font-medium text-white hover:bg-white hover:text-black transition-colors"
                  >
                    → {ch.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #35 Audio Summarizer */}
      {activeTab === 'audio_summary' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Audio Lecture Dictation & Spoken Summary</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={toggleMicDictation}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
                  listening ? 'border-white bg-white text-black font-semibold' : 'border-white bg-black text-white'
                }`}
              >
                {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {listening ? 'Stop Mic' : 'Dictate via Mic'}
              </button>
              <button
                type="button"
                onClick={summarizeAudio}
                disabled={audioLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {audioLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Headphones className="h-3.5 w-3.5" />}
                Summarize Audio
              </button>
            </div>
          </div>
          {micNote && <p className="text-xs text-[#A1A1AA]">{micNote}</p>}
          <textarea
            value={audioTranscript}
            onChange={(e) => setAudioTranscript(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-white focus:border-white focus:outline-none"
          />
          {audioError && <p className="text-xs text-[#D0D0D0]">{audioError}</p>}
          {audioData && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{audioData.summary.headline}</h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => speakText(audioData.summary.spokenBrief60Sec)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Play 60s Brief
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      saveNote({
                        title: `Audio Brief: ${audioData.summary.headline}`,
                        subject: 'Lectures',
                        folder: 'Creative Studio',
                        content: `${audioData.summary.spokenBrief60Sec}\n\nKey Points:\n${audioData.summary.keyPoints.join('\n')}`,
                        tags: ['v4', 'audio-summary'],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-white px-3 py-1 text-xs text-white"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Note
                  </button>
                </div>
              </div>
              <p className="text-sm text-[#D0D0D0]">{audioData.summary.spokenBrief60Sec}</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                <div className="rounded-lg border border-[#292929] bg-[#181818] p-3">
                  <p className="font-mono uppercase text-[#A1A1AA]">Key Points</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#D0D0D0]">
                    {audioData.summary.keyPoints.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#292929] bg-[#181818] p-3">
                  <p className="font-mono uppercase text-[#A1A1AA]">Action Items</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#D0D0D0]">
                    {audioData.summary.actionItems.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #36 Multilingual Narrator */}
      {activeTab === 'multilingual' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Multilingual Educational Translator & Voice Narrator</h2>
            <div className="flex gap-2">
              <select
                value={multiLang}
                onChange={(e) => setMultiLang(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-white"
              >
                {['Spanish', 'French', 'German', 'Hindi', 'Japanese', 'Mandarin Chinese', 'Arabic'].map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={runMultilingual}
                disabled={multiLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {multiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                Translate & Prepare Audio
              </button>
            </div>
          </div>
          <textarea
            value={multiText}
            onChange={(e) => setMultiText(e.target.value)}
            rows={3}
            className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-white focus:border-white focus:outline-none"
          />
          {multiError && <p className="text-xs text-[#D0D0D0]">{multiError}</p>}
          {multiData && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#A1A1AA]">
                  {multiData.narration.targetLanguage} ({multiData.narration.bcp47Locale})
                </span>
                <button
                  type="button"
                  onClick={() => speakText(multiData.narration.translatedNarration, multiData.narration.bcp47Locale)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Speak Translation
                </button>
              </div>
              <p className="text-base text-white">{multiData.narration.translatedNarration}</p>
              {multiData.narration.phoneticGuide && (
                <p className="font-mono text-xs text-[#A1A1AA]">Phonetic Guide: {multiData.narration.phoneticGuide}</p>
              )}
              {multiData.narration.glossary.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {multiData.narration.glossary.map((g, idx) => (
                    <div key={idx} className="flex justify-between rounded border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs">
                      <span className="text-[#A1A1AA]">{g.source}</span>
                      <span className="font-medium text-white">{g.translated}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* #37 Music-to-Quiz Converter */}
      {activeTab === 'music_quiz' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Convert Educational Song Lyrics to Interactive Quiz</h2>
            <button
              type="button"
              onClick={convertMusicToQuiz}
              disabled={mqLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {mqLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Music className="h-3.5 w-3.5" />}
              Generate Lyric Quiz
            </button>
          </div>
          <textarea
            value={lyricsInput}
            onChange={(e) => setLyricsInput(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-white focus:border-white focus:outline-none"
          />
          {mqError && <p className="text-xs text-[#D0D0D0]">{mqError}</p>}
          {mqData && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-lg border border-[#292929] bg-[#111111] px-4 py-2 text-xs font-mono">
                <span className="text-white">{mqData.quiz.quizTitle}</span>
                <span className="text-[#D0D0D0]">Score: {mqScore} / {mqData.quiz.questions.length}</span>
              </div>
              {mqData.quiz.questions.map((q, qi) => {
                const chosen = mqAnswers[qi];
                return (
                  <div key={qi} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2.5">
                    <p className="text-sm font-medium text-white">Q{qi + 1}. {q.question}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.options.map((opt, oi) => {
                        const selected = chosen === oi;
                        return (
                          <button
                            key={oi}
                            type="button"
                            onClick={() => setMqAnswers((prev) => ({ ...prev, [qi]: oi }))}
                            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                              selected
                                ? 'border-white bg-white text-black font-semibold'
                                : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-white'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {chosen !== undefined && (
                      <div className="rounded-lg border border-[#292929] bg-[#181818] p-2.5 text-xs">
                        <p className="font-mono text-white">
                          {chosen === q.correctIndex ? 'CORRECT' : `CORRECT ANSWER: ${q.options[q.correctIndex] || ''}`}
                        </p>
                        <p className="mt-1 text-[#A1A1AA]">Lyric Cue: &ldquo;{q.lyricCue}&rdquo;</p>
                        <p className="mt-0.5 text-[#D0D0D0]">{q.explanation}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* #39 Diagram-to-3D */}
      {activeTab === 'diagram_3d' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={d3dPrompt}
              onChange={(e) => setD3dPrompt(e.target.value)}
              placeholder="Describe a scientific diagram to turn into an interactive 3D monochrome model..."
              className="flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={generateDiagram3d}
              disabled={d3dLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {d3dLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Box className="h-4 w-4" />}
              Convert to 3D Model
            </button>
          </div>
          {d3dError && <p className="text-xs text-[#D0D0D0]">{d3dError}</p>}
          {d3dSpec && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-2">
                <div className="relative h-[360px] w-full overflow-hidden rounded-xl border border-[#292929] bg-[#111111]">
                  <div ref={d3dMountRef} className="w-full h-full" />
                  {d3dWebglError && (
                    <div className="absolute inset-0 z-10">
                      <WebGLFallbackView
                        title={d3dSpec.modelSpec.modelName}
                        reason={d3dWebglError}
                        schematic="mesh"
                        metrics={[
                          { label: 'Subject', value: d3dSpec.modelSpec.subject },
                          { label: 'Parts', value: String(d3dSpec.modelSpec.parts.length) },
                        ]}
                        onRetry={() => setD3dRetryNonce((n) => n + 1)}
                        className="rounded-xl border-0"
                      />
                    </div>
                  )}
                </div>
                <p className="text-xs text-[#A1A1AA]">{d3dSpec.modelSpec.explanation}</p>
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">{d3dSpec.modelSpec.modelName}</h3>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('scarvex_diagram_3d.json', JSON.stringify(d3dSpec.modelSpec, null, 2))}
                    className="inline-flex items-center gap-1 rounded border border-[#292929] px-2 py-1 text-[11px] text-[#D0D0D0] hover:border-white hover:text-white"
                  >
                    <Download className="h-3 w-3" /> JSON
                  </button>
                </div>
                <div className="max-h-[290px] space-y-2 overflow-y-auto">
                  {d3dSpec.modelSpec.parts.map((p, idx) => (
                    <div key={idx} className="rounded-lg border border-[#292929] bg-[#181818] p-2.5 text-xs">
                      <p className="font-semibold text-white">{p.name} <span className="font-mono text-[10px] text-[#A1A1AA]">({p.shape})</span></p>
                      <p className="mt-0.5 text-[#A1A1AA]">{p.annotation}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #40 Educational Comic Generator */}
      {activeTab === 'comic' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={comicConcept}
              onChange={(e) => setComicConcept(e.target.value)}
              placeholder="Concept to illustrate as a 6-panel monochrome ink comic..."
              className="flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={generateComic}
              disabled={comicLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {comicLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />}
              Generate 6-Panel Comic
            </button>
          </div>
          {comicError && <p className="text-xs text-[#D0D0D0]">{comicError}</p>}
          {comicData && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">{comicData.comic.comicTitle}</h3>
                <span className="font-mono text-xs text-[#A1A1AA]">
                  Cast: {(comicData.comic.characters || []).join(', ')}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {comicData.comic.panels.map((panel) => (
                  <div
                    key={panel.panelNumber}
                    className="flex flex-col justify-between rounded-lg border-2 border-white bg-[#111111] p-4 space-y-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between border-b border-[#292929] pb-1.5 font-mono text-[11px]">
                        <span className="font-bold text-white">PANEL {panel.panelNumber}</span>
                        <span className="text-[#A1A1AA]">{panel.setting}</span>
                      </div>
                      <p className="text-xs italic text-[#A1A1AA]">[Ink Scene: {panel.visualSketchCue}]</p>
                      <div className="rounded-xl border border-white bg-white p-2.5 text-xs text-black">
                        <span className="font-bold uppercase">{panel.speaker}: </span>
                        {panel.speechBubble}
                      </div>
                    </div>
                    <div className="rounded border border-[#292929] bg-[#181818] px-2.5 py-1.5 font-mono text-[11px] text-[#D0D0D0]">
                      {panel.narrationCaption}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
