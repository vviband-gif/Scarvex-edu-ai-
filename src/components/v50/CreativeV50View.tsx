import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BookOpen,
  Box,
  Download,
  Film,
  Gamepad2,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Mic,
  Music,
  PenTool,
  Play,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v50Post, type V50ApiMeta } from '../../lib/v50Client';
import { loadV50Store, makeV50Id, saveV50Store, type V50StoreState } from '../../lib/v50Store';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import { Trellis3DWorkspace } from '../trellis/Trellis3DWorkspace';

type CreativeTab =
  | 'course'
  | 'lesson_video'
  | 'whiteboard'
  | 'podcast'
  | 'music_video'
  | 'quiz_video'
  | 'pres_3d'
  | 'flashcards'
  | 'illustration'
  | 'game_builder'
  | 'trellis_3d';

const CREATIVE_TABS: Array<{ id: CreativeTab; label: string; badge: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'course', label: 'Course Creator', badge: '#31', icon: BookOpen },
  { id: 'lesson_video', label: 'Lesson Video', badge: '#32', icon: Film },
  { id: 'whiteboard', label: 'Whiteboard Anim', badge: '#33', icon: PenTool },
  { id: 'podcast', label: 'Edu Podcast', badge: '#34', icon: Mic },
  { id: 'music_video', label: 'Music Video', badge: '#35', icon: Music },
  { id: 'quiz_video', label: 'Quiz Video', badge: '#36', icon: HelpCircle },
  { id: 'pres_3d', label: '3D Presentation', badge: '#37', icon: Box },
  { id: 'flashcards', label: 'Flashcard Designer', badge: '#38', icon: Layers },
  { id: 'illustration', label: 'Textbook Figure', badge: '#39', icon: ImageIcon },
  { id: 'game_builder', label: 'Learning Game', badge: '#40', icon: Gamepad2 },
  { id: 'trellis_3d', label: 'TRELLIS 3D Engine', badge: '3D', icon: Box },
];

interface Slide3DItem {
  title: string;
  subtitle: string;
  metric: string;
}

function Presentation3DStage({ slides, activeIndex }: { slides: Slide3DItem[]; activeIndex: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef(activeIndex);
  activeRef.current = activeIndex;
  const [webglError, setWebglError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const safe = createSafeWebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setWebglError(safe.reason);
      return;
    }
    setWebglError(null);

    const renderer = safe.renderer;
    renderer.setSize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    if (!safe.isSoftwareGl) {
      renderer.shadowMap.enabled = true;
    }

    el.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0A0A0A');

    const camera = new THREE.PerspectiveCamera(44, Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight), 0.1, 100);
    camera.position.set(0, 1.4, 5.4);

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setWebglError('WebGL context lost in browser GPU process.'),
      () => setWebglError(null),
    );

    scene.add(new THREE.HemisphereLight('#FFFFFF', '#141414', 0.9));
    const dir = new THREE.DirectionalLight('#FFFFFF', 2.0);
    dir.position.set(4, 6, 5);
    scene.add(dir);

    const floor = new THREE.GridHelper(18, 24, '#383838', '#1C1C1C');
    floor.position.y = -1.35;
    scene.add(floor);

    const textures: THREE.CanvasTexture[] = [];
    const monoliths: THREE.Group[] = [];

    slides.forEach((sl, idx) => {
      const grp = new THREE.Group();
      grp.position.set(idx * 4.2, 0, 0);

      // Frame pedestal
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.18, 0.75),
        new THREE.MeshStandardMaterial({ color: '#1C1C1C', metalness: 0.7, roughness: 0.35 }),
      );
      base.position.y = -1.15;
      grp.add(base);

      // Metallic rear chassis
      const chassis = new THREE.Mesh(
        new THREE.BoxGeometry(3.15, 1.9, 0.14),
        new THREE.MeshStandardMaterial({ color: '#303030', metalness: 0.8, roughness: 0.28 }),
      );
      chassis.position.z = -0.06;
      grp.add(chassis);

      // Dynamic monochrome slide canvas texture
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 380;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(0, 0, 640, 380);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.strokeRect(14, 14, 612, 352);
        ctx.fillStyle = '#808080';
        ctx.font = 'bold 18px monospace';
        ctx.fillText(`SLIDE 0${idx + 1} · SCARVEX 3D STAGE`, 38, 62);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(sl.title.slice(0, 28), 38, 138);
        ctx.fillStyle = '#D0D0D0';
        ctx.font = '20px sans-serif';
        ctx.fillText(sl.subtitle.slice(0, 48), 38, 198);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(38, 255, 220, 56);
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 20px monospace';
        ctx.fillText(sl.metric.slice(0, 18), 52, 290);
      }
      const tex = new THREE.CanvasTexture(c);
      textures.push(tex);

      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(2.95, 1.72),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.1 }),
      );
      panel.position.z = 0.025;
      grp.add(panel);

      scene.add(grp);
      monoliths.push(grp);
    });

    let rafId = 0;
    const animate = (t: number) => {
      rafId = requestAnimationFrame(animate);
      const targetX = activeRef.current * 4.2;
      controls.target.x += (targetX - controls.target.x) * 0.09;
      camera.position.x += (targetX - camera.position.x) * 0.07;
      monoliths.forEach((m, i) => {
        m.position.y = Math.sin(t * 0.0014 + i) * 0.05;
      });
      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      detachCtxListeners();
      controls.dispose();
      textures.forEach((tx) => tx.dispose());
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
      env.dispose();
      disposeSafeWebGLRenderer(renderer, el);
    };
  }, [slides, retryNonce]);

  const activeSlide = slides[activeIndex] || slides[0];
  return (
    <div className="relative w-full h-[350px] rounded-xl border border-[#292929] bg-[#111111] overflow-hidden">
      <div ref={hostRef} className="w-full h-full" />
      {webglError && (
        <div className="absolute inset-0 z-10">
          <WebGLFallbackView
            title={activeSlide ? `Slide ${activeIndex + 1}: ${activeSlide.title}` : '3D Presentation Stage'}
            reason={webglError}
            schematic="mesh"
            metrics={activeSlide ? [{ label: 'Key Metric', value: activeSlide.metric }] : undefined}
            onRetry={() => setRetryNonce((n) => n + 1)}
            className="rounded-xl border-0"
          />
        </div>
      )}
    </div>
  );
}

export function CreativeV50View() {
  const { activeUid } = useStudy();
  const [tab, setTab] = useState<CreativeTab>('course');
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

  // #31 Course Creator
  const [courseTitle, setCourseTitle] = useState('Applied Embedded Robotics & Control Systems');
  const [courseAudience, setCourseAudience] = useState('Undergraduate Engineering Students');
  const [courseRes, setCourseRes] = useState<{
    courseTitle: string;
    overview: string;
    modules: Array<{ moduleNumber: number; title: string; outcomes: string[]; lessons: string[]; handsOnLab: string }>;
    capstoneProject: string;
  } | null>(null);

  // #32 Lesson Video & #35 Music Video (uses V4.0 lecture-video storyboard + monochrome Canvas + Web Audio / Speech)
  const [videoTopic, setVideoTopic] = useState('Fourier Transform & Frequency Domain Intuition');
  const [videoScenes, setVideoScenes] = useState<Array<{ sceneNumber: number; heading: string; bullets: string[]; narration: string; durationSec: number }>>([]);
  const [videoIdx, setVideoIdx] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const lessonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // #33 Whiteboard Animation
  const [wbConcept, setWbConcept] = useState('How PID Feedback Stabilizes a Quadcopter');
  const [wbSteps, setWbSteps] = useState<Array<{ step: number; narration: string; shape: string; x: number; y: number; x2?: number; y2?: number; label: string }>>([]);
  const [wbCount, setWbCount] = useState(0);
  const wbCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // #34 Educational Podcast
  const [podTopic, setPodTopic] = useState('Why Superconductors Expel Magnetic Fields (Meissner Effect)');
  const [podRes, setPodRes] = useState<{
    episodeTitle: string;
    summary: string;
    turns: Array<{ speaker: string; line: string; keyConcept: string }>;
  } | null>(null);

  // #35 Music Video Web Audio synth
  const [musicPlaying, setMusicPlaying] = useState(false);
  const musicCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // #36 Interactive Quiz Video
  const [qvTopic, setQvTopic] = useState('Newton Laws & Free Body Diagrams');
  const [qvSegments, setQvSegments] = useState<Array<{
    segmentNumber: number;
    heading: string;
    visualBullets: string[];
    voiceover: string;
    checkpointQuestion: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>>([]);
  const [qvIdx, setQvIdx] = useState(0);
  const [qvPick, setQvPick] = useState<number | null>(null);

  // #37 3D Presentation
  const [slides3d, setSlides3d] = useState<Slide3DItem[]>([
    { title: 'SCARVEX Platform Architecture', subtitle: 'Six interconnected learning & engineering systems', metric: '60+4 MODULES' },
    { title: 'Deterministic Verification', subtitle: 'Physics, circuits & rubric audits with zero guesswork', metric: '100% RIGOR' },
    { title: 'Real-Time Collaboration', subtitle: 'Live WebSocket study notes & peer reviews', metric: 'WS SYNC' },
  ]);
  const [slide3dIdx, setSlide3dIdx] = useState(0);
  const [newSlideTitle, setNewSlideTitle] = useState('');
  const [newSlideSub, setNewSlideSub] = useState('');
  const [newSlideMetric, setNewSlideMetric] = useState('');

  // #38 Flashcard Designer
  const [fcDeck, setFcDeck] = useState('Physics II');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [fcTag, setFcTag] = useState('Exam');
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});

  // #39 Textbook Illustration
  const [illSubject, setIllSubject] = useState('Carnot Heat Engine Thermodynamic Cycle');
  const [illRes, setIllRes] = useState<{
    figureNumber: string;
    title: string;
    caption: string;
    shapes: Array<{ kind: string; x: number; y: number; w?: number; h?: number; r?: number; x2?: number; y2?: number; label?: string }>;
    callouts: Array<{ x: number; y: number; text: string }>;
  } | null>(null);
  const illSvgRef = useRef<SVGSVGElement | null>(null);

  // #40 Learning Game Builder
  const [gameTopic, setGameTopic] = useState('Data Structures & Big-O Complexity');
  const [gameRes, setGameRes] = useState<{
    gameTitle: string;
    rules: string;
    rounds: Array<{ round: number; scenario: string; options: string[]; correctIndex: number; points: number; debrief: string }>;
  } | null>(null);
  const [gameRoundIdx, setGameRoundIdx] = useState(0);
  const [gameScore, setGameScore] = useState(0);
  const [gamePicked, setGamePicked] = useState<number | null>(null);

  // Cleanup speech & Web Audio on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Draw #32 Lesson Video canvas
  useEffect(() => {
    if (tab !== 'lesson_video') return;
    const canvas = lessonCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scene = videoScenes[videoIdx];
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#303030';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

    ctx.fillStyle = '#808080';
    ctx.font = '12px monospace';
    ctx.fillText(
      scene ? `SCENE ${scene.sceneNumber} / ${videoScenes.length} · MONOCHROME CANVAS RENDERER` : 'READY — GENERATE A LESSON STORYBOARD',
      36,
      50,
    );

    if (scene) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(scene.heading.slice(0, 48), 36, 98);
      ctx.fillStyle = '#D0D0D0';
      ctx.font = '16px sans-serif';
      scene.bullets.slice(0, 4).forEach((b, i) => {
        ctx.fillText(`• ${b.slice(0, 68)}`, 44, 150 + i * 36);
      });
      ctx.fillStyle = '#808080';
      ctx.font = '12px monospace';
      ctx.fillText(`NARRATION: ${scene.narration.slice(0, 82)}`, 36, canvas.height - 34);
    }
  }, [tab, videoScenes, videoIdx]);

  // Auto-advance #32 lesson playback
  useEffect(() => {
    if (!videoPlaying || videoScenes.length === 0) return;
    const cur = videoScenes[videoIdx];
    if (cur && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(cur.narration));
    }
    const timer = window.setTimeout(() => {
      if (videoIdx + 1 < videoScenes.length) setVideoIdx((v) => v + 1);
      else setVideoPlaying(false);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [videoPlaying, videoIdx, videoScenes]);

  // Draw #33 Whiteboard Animation
  useEffect(() => {
    if (tab !== 'whiteboard') return;
    const canvas = wbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#D0D0D0';
    ctx.lineWidth = 1;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

    wbSteps.slice(0, wbCount).forEach((st) => {
      ctx.strokeStyle = '#000000';
      ctx.fillStyle = '#000000';
      ctx.lineWidth = 2;
      const x = Math.max(40, Math.min(560, Number(st.x) || 120));
      const y = Math.max(40, Math.min(270, Number(st.y) || 140));
      if (st.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(x, y, 36, 0, Math.PI * 2);
        ctx.stroke();
      } else if (st.shape === 'arrow') {
        const x2 = Math.max(40, Math.min(580, Number(st.x2) || x + 110));
        const y2 = Math.max(40, Math.min(270, Number(st.y2) || y));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      } else {
        ctx.strokeRect(x - 56, y - 24, 112, 48);
      }
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(st.label.slice(0, 18), x, y + 4);
      ctx.textAlign = 'left';
    });
  }, [tab, wbSteps, wbCount]);

  // #35 Monochrome Music Video Synth & Visualizer
  useEffect(() => {
    if (tab !== 'music_video') return;
    const canvas = musicCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let step = 0;
    const notesHz = [220, 261.63, 293.66, 329.63, 392.0, 440.0];
    let audioInterval: number | null = null;

    if (musicPlaying) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC && !audioCtxRef.current) {
        audioCtxRef.current = new AC();
      }
      const ac = audioCtxRef.current;
      audioInterval = window.setInterval(() => {
        if (!ac) return;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'triangle';
        osc.frequency.value = notesHz[step % notesHz.length];
        gain.gain.setValueAtTime(0.08, ac.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.32);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start();
        osc.stop(ac.currentTime + 0.34);
        step += 1;
      }, 420);
    }

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const bars = 32;
      const bw = canvas.width / bars;
      for (let i = 0; i < bars; i++) {
        const amp = musicPlaying
          ? 24 + Math.abs(Math.sin(t * 0.006 + i * 0.45)) * 135
          : 14 + Math.abs(Math.sin(i * 0.4)) * 24;
        ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#808080';
        ctx.fillRect(i * bw + 4, canvas.height - amp - 24, bw - 8, amp);
      }
      ctx.fillStyle = '#D0D0D0';
      ctx.font = '12px monospace';
      ctx.fillText(
        `TOPIC: ${videoTopic.slice(0, 44)} · ${musicPlaying ? 'WEB AUDIO SYNTH ACTIVE' : 'PAUSED'}`,
        16,
        24,
      );
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      if (audioInterval !== null) window.clearInterval(audioInterval);
    };
  }, [tab, musicPlaying, videoTopic]);

  const runCourse = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ course: NonNullable<typeof courseRes>; meta: V50ApiMeta }>(
        '/api/v50/creative/course',
        { title: courseTitle, audience: courseAudience },
      );
      setCourseRes(resp.course);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Course creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runLessonStoryboard = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{
        storyboard: { scenes: typeof videoScenes };
        meta?: V50ApiMeta;
      }>('/api/v40/creative/lecture-video', { topic: videoTopic });
      setVideoScenes(resp.storyboard?.scenes || []);
      setVideoIdx(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Storyboard generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runWhiteboard = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ whiteboard: { steps: typeof wbSteps }; meta: V50ApiMeta }>(
        '/api/v50/creative/whiteboard',
        { concept: wbConcept },
      );
      setWbSteps(resp.whiteboard.steps || []);
      setWbCount(1);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Whiteboard animation generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runPodcast = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ podcast: NonNullable<typeof podRes>; meta: V50ApiMeta }>(
        '/api/v50/creative/podcast',
        { topic: podTopic },
      );
      setPodRes(resp.podcast);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Podcast synthesis failed.');
    } finally {
      setBusy(false);
    }
  };

  const runQuizVideo = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ quizVideo: { segments: typeof qvSegments }; meta: V50ApiMeta }>(
        '/api/v50/creative/quiz-video',
        { topic: qvTopic },
      );
      setQvSegments(resp.quizVideo.segments || []);
      setQvIdx(0);
      setQvPick(null);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Quiz video generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runIllustration = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ illustration: NonNullable<typeof illRes>; meta: V50ApiMeta }>(
        '/api/v50/creative/illustration',
        { subject: illSubject },
      );
      setIllRes(resp.illustration);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Illustration generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runGameBuilder = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ game: NonNullable<typeof gameRes>; meta: V50ApiMeta }>(
        '/api/v50/creative/game-builder',
        { topic: gameTopic },
      );
      setGameRes(resp.game);
      setGameRoundIdx(0);
      setGameScore(0);
      setGamePicked(null);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Game generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadSvg = () => {
    if (!illSvgRef.current) return;
    const xml = new XMLSerializer().serializeToString(illSvgRef.current);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scarvex-v5-textbook-figure.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  const speakPodcast = () => {
    if (!podRes || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    podRes.turns.forEach((turn, i) => {
      const utt = new SpeechSynthesisUtterance(`${turn.speaker}: ${turn.line}`);
      utt.pitch = i % 2 === 0 ? 0.92 : 1.12;
      window.speechSynthesis.speak(utt);
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
          <Sparkles className="w-3.5 h-3.5 text-[#FFFFFF]" />
          SCARVEX EDU AI · CREATIVE SUITE
        </div>
        <h2 className="text-xl font-bold text-[#FFFFFF] tracking-tight mt-1">
          SCARVEX CREATIVE — Course, Animation, Podcast, 3D Stage &amp; Game Studio
        </h2>
        <p className="text-xs text-[#A1A1AA] mt-1">
          10 monochrome creative production tools built on HTML5 Canvas, Three.js WebGL, SVG technical illustration, Web Audio synthesis, and Web Speech narration (zero paid media APIs silently enabled).
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {CREATIVE_TABS.map((item) => {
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

      {/* #31 COURSE CREATOR */}
      {tab === 'course' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#31 Complete Course Creator</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
            <input
              value={courseAudience}
              onChange={(e) => setCourseAudience(e.target.value)}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={runCourse}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {busy ? 'Designing Curriculum...' : 'Generate 4-Module Course'}
            </button>
            {courseRes && (
              <button
                type="button"
                onClick={() => {
                  const md = `# ${courseRes.courseTitle}\n\n${courseRes.overview}\n\n${courseRes.modules
                    .map(
                      (m) =>
                        `## Module ${m.moduleNumber}: ${m.title}\nOutcomes:\n${m.outcomes.map((o) => `- ${o}`).join('\n')}\nLessons:\n${m.lessons.map((l) => `- ${l}`).join('\n')}\nLab: ${m.handsOnLab}`,
                    )
                    .join('\n\n')}\n\n## Capstone\n${courseRes.capstoneProject}`;
                  const blob = new Blob([md], { type: 'text/markdown' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'scarvex-v5-course-syllabus.md';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-2.5 text-xs text-[#FFFFFF]"
              >
                Export Syllabus .md
              </button>
            )}
          </div>
          {courseRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <h4 className="text-base font-bold text-[#FFFFFF]">{courseRes.courseTitle}</h4>
              <p className="text-xs text-[#D0D0D0]">{courseRes.overview}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {courseRes.modules.map((m) => (
                  <div key={m.moduleNumber} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                    <div className="text-xs font-bold text-[#FFFFFF]">Module {m.moduleNumber}: {m.title}</div>
                    <div className="text-[11px] text-[#D0D0D0]">
                      <strong>Lessons:</strong> {m.lessons.join(' · ')}
                    </div>
                    <div className="text-[11px] text-[#A1A1AA]">
                      <strong>Lab:</strong> {m.handsOnLab}
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-3.5 text-xs text-[#FFFFFF]">
                <strong>Capstone Project:</strong> {courseRes.capstoneProject}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #32 LESSON VIDEO GENERATOR */}
      {tab === 'lesson_video' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#32 Monochrome Lesson Video Generator (Canvas + Web Speech)</h3>
          <p className="text-xs text-[#A1A1AA]">
            Uses AI storyboards rendered onto an interactive 16:9 HTML5 Canvas with browser speech narration; paid external video generation (Veo) is intentionally not enabled silently.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={videoTopic}
              onChange={(e) => setVideoTopic(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runLessonStoryboard}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
            >
              {busy ? 'Generating Storyboard...' : 'Generate Lesson Video'}
            </button>
          </div>
          <canvas ref={lessonCanvasRef} width={760} height={360} className="w-full rounded-xl border border-[#292929] bg-[#000000]" />
          {videoScenes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setVideoPlaying((p) => !p)}
                className="rounded-lg bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
              >
                {videoPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {videoPlaying ? 'Pause' : 'Play Narrated Video'}
              </button>
              {videoScenes.map((sc, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setVideoIdx(i)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-mono ${
                    videoIdx === i ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]' : 'border-[#292929] bg-[#181818] text-[#D0D0D0]'
                  }`}
                >
                  Scene {sc.sceneNumber}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* #33 WHITEBOARD ANIMATION */}
      {tab === 'whiteboard' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#33 Sequential Ink Whiteboard Animation</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={wbConcept}
              onChange={(e) => setWbConcept(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runWhiteboard}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
            >
              {busy ? 'Sketching Steps...' : 'Generate Whiteboard Sequence'}
            </button>
          </div>
          <canvas ref={wbCanvasRef} width={640} height={320} className="w-full rounded-xl border border-[#292929] bg-[#FFFFFF]" />
          {wbSteps.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#D0D0D0]">
                Step {wbCount}/{wbSteps.length}: {wbSteps[Math.max(0, wbCount - 1)]?.narration}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setWbCount((c) => Math.max(1, c - 1))}
                  className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF]"
                >
                  Prev Stroke
                </button>
                <button
                  type="button"
                  onClick={() => setWbCount((c) => Math.min(wbSteps.length, c + 1))}
                  className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000]"
                >
                  Next Stroke
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #34 EDUCATIONAL PODCAST */}
      {tab === 'podcast' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#34 Dual-Host Educational Podcast Studio</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={podTopic}
              onChange={(e) => setPodTopic(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runPodcast}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
            >
              {busy ? 'Writing Script...' : 'Generate Episode'}
            </button>
          </div>
          {podRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-[#FFFFFF]">{podRes.episodeTitle}</h4>
                  <p className="text-xs text-[#A1A1AA]">{podRes.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={speakPodcast}
                  className="rounded-lg bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Play Audio Transcript
                </button>
              </div>
              <div className="space-y-2">
                {podRes.turns.map((t, i) => (
                  <div key={i} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#A1A1AA]">
                      <span className="text-[#FFFFFF]">{t.speaker}</span>
                      <span>{t.keyConcept}</span>
                    </div>
                    <p className="text-xs text-[#D0D0D0] leading-relaxed">{t.line}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #35 MUSIC VIDEO CREATOR */}
      {tab === 'music_video' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#FFFFFF]">#35 Monochrome Educational Music Video Visualizer</h3>
              <p className="text-xs text-[#A1A1AA]">Synthesizes rhythmic harmonic pulses in Web Audio paired with a real-time Canvas frequency bar stage.</p>
            </div>
            <button
              type="button"
              onClick={() => setMusicPlaying((p) => !p)}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
            >
              {musicPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {musicPlaying ? 'Stop Synth Visualizer' : 'Start Synth Visualizer'}
            </button>
          </div>
          <canvas ref={musicCanvasRef} width={760} height={260} className="w-full rounded-xl border border-[#292929] bg-[#000000]" />
        </div>
      )}

      {/* #36 INTERACTIVE QUIZ VIDEO */}
      {tab === 'quiz_video' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#36 Interactive Checkpoint Quiz Video</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={qvTopic}
              onChange={(e) => setQvTopic(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runQuizVideo}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
            >
              {busy ? 'Building Checkpoints...' : 'Build Quiz Video'}
            </button>
          </div>
          {qvSegments.length > 0 && (() => {
            const seg = qvSegments[qvIdx];
            if (!seg) return null;
            return (
              <div className="space-y-4 border-t border-[#292929] pt-4">
                <div className="rounded-xl border border-[#FFFFFF] bg-[#000000] p-5 space-y-2">
                  <div className="text-[11px] font-mono text-[#A1A1AA]">
                    SEGMENT {seg.segmentNumber} OF {qvSegments.length} · PAUSED AT CHECKPOINT
                  </div>
                  <h4 className="text-lg font-bold text-[#FFFFFF]">{seg.heading}</h4>
                  {seg.visualBullets.map((b, i) => (
                    <div key={i} className="text-xs text-[#D0D0D0]">• {b}</div>
                  ))}
                  <p className="text-xs text-[#A1A1AA] pt-2 italic">Voiceover: {seg.voiceover}</p>
                </div>

                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-[#FFFFFF]">Checkpoint: {seg.checkpointQuestion}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {seg.options.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setQvPick(idx)}
                        className={`rounded-lg border p-2.5 text-left text-xs ${
                          qvPick !== null && idx === seg.correctIndex
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                            : qvPick === idx
                              ? 'border-[#808080] bg-[#111111] text-[#FFFFFF]'
                              : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                        }`}
                      >
                        {String.fromCharCode(65 + idx)}. {opt}
                      </button>
                    ))}
                  </div>
                  {qvPick !== null && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#292929] pt-2.5">
                      <p className="text-xs text-[#D0D0D0]">{seg.explanation}</p>
                      {qvIdx + 1 < qvSegments.length && (
                        <button
                          type="button"
                          onClick={() => {
                            setQvIdx((v) => v + 1);
                            setQvPick(null);
                          }}
                          className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000]"
                        >
                          Continue to Segment {qvIdx + 2} →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* #37 3D PRESENTATION */}
      {tab === 'pres_3d' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#FFFFFF]">#37 Three.js 3D Monochrome Presentation Stage</h3>
              <p className="text-xs text-[#A1A1AA]">Step through floating 3D slide monoliths with smooth camera damping or orbit freely.</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSlide3dIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF]"
              >
                ← Prev Slide
              </button>
              <span className="px-2 py-1.5 text-xs font-mono text-[#D0D0D0]">
                {slide3dIdx + 1} / {slides3d.length}
              </span>
              <button
                type="button"
                onClick={() => setSlide3dIdx((i) => Math.min(slides3d.length - 1, i + 1))}
                className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000]"
              >
                Next Slide →
              </button>
            </div>
          </div>

          <Presentation3DStage slides={slides3d} activeIndex={slide3dIdx} />

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              value={newSlideTitle}
              onChange={(e) => setNewSlideTitle(e.target.value)}
              placeholder="New Slide Title..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={newSlideSub}
              onChange={(e) => setNewSlideSub(e.target.value)}
              placeholder="Subtitle..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={newSlideMetric}
              onChange={(e) => setNewSlideMetric(e.target.value)}
              placeholder="Highlight Metric..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newSlideTitle.trim()) return;
                setSlides3d((prev) => [
                  ...prev,
                  {
                    title: newSlideTitle.trim(),
                    subtitle: newSlideSub.trim() || 'SCARVEX Presentation Deck',
                    metric: newSlideMetric.trim() || 'KEY POINT',
                  },
                ]);
                setSlide3dIdx(slides3d.length);
                setNewSlideTitle('');
                setNewSlideSub('');
                setNewSlideMetric('');
              }}
              className="rounded-xl bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000]"
            >
              Add 3D Slide
            </button>
          </div>
        </div>
      )}

      {/* #38 FLASHCARD DESIGNER */}
      {tab === 'flashcards' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#38 Monochrome Flashcard Designer</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input value={fcDeck} onChange={(e) => setFcDeck(e.target.value)} placeholder="Deck Name" className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]" />
            <input value={fcTag} onChange={(e) => setFcTag(e.target.value)} placeholder="Tag" className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]" />
            <input value={fcFront} onChange={(e) => setFcFront(e.target.value)} placeholder="Front prompt / question..." className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]" />
            <input value={fcBack} onChange={(e) => setFcBack(e.target.value)} placeholder="Back answer / derivation..." className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!fcFront.trim() || !fcBack.trim()) return;
              persistStore((prev) => ({
                ...prev,
                customFlashcards: [
                  { id: makeV50Id('fc5'), deck: fcDeck.trim() || 'General', front: fcFront.trim(), back: fcBack.trim(), tag: fcTag.trim() || 'Study' },
                  ...prev.customFlashcards,
                ],
              }));
              setFcFront('');
              setFcBack('');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000]"
          >
            Create Flashcard
          </button>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {store.customFlashcards.map((fc) => {
              const flipped = Boolean(flippedIds[fc.id]);
              return (
                <div key={fc.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#A1A1AA]">
                    <span>{fc.deck} · {fc.tag}</span>
                    <button
                      type="button"
                      aria-label="Delete flashcard"
                      onClick={() =>
                        persistStore((prev) => ({
                          ...prev,
                          customFlashcards: prev.customFlashcards.filter((x) => x.id !== fc.id),
                        }))
                      }
                      className="hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFlippedIds((p) => ({ ...p, [fc.id]: !p[fc.id] }))}
                    className={`w-full rounded-lg border p-4 text-left transition-colors ${
                      flipped
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                        : 'border-[#292929] bg-[#111111] text-[#FFFFFF]'
                    }`}
                  >
                    <div className="text-[10px] font-mono uppercase opacity-70">{flipped ? 'ANSWER' : 'QUESTION (CLICK TO FLIP)'}</div>
                    <p className="text-xs mt-1 leading-relaxed">{flipped ? fc.back : fc.front}</p>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* #39 TEXTBOOK ILLUSTRATION */}
      {tab === 'illustration' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#39 Monochrome Technical Textbook Illustration Studio</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={illSubject}
              onChange={(e) => setIllSubject(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runIllustration}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
            >
              {busy ? 'Drafting Vector Figure...' : 'Generate Figure'}
            </button>
            {illRes && (
              <button
                type="button"
                onClick={downloadSvg}
                className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-3.5 py-2 text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download SVG
              </button>
            )}
          </div>
          {illRes && (
            <div className="space-y-2 border-t border-[#292929] pt-4">
              <div className="rounded-xl border border-[#292929] bg-[#FFFFFF] p-4">
                <svg ref={illSvgRef} viewBox="0 0 600 340" className="w-full h-auto" xmlns="http://www.w3.org/2000/svg">
                  <rect width="600" height="340" fill="#FFFFFF" />
                  <text x="20" y="28" fill="#000000" fontSize="13" fontWeight="bold" fontFamily="monospace">
                    {illRes.figureNumber}: {illRes.title}
                  </text>
                  {illRes.shapes.map((sh, i) => {
                    if (sh.kind === 'circle') {
                      return (
                        <g key={i}>
                          <circle cx={sh.x} cy={sh.y} r={sh.r || 32} fill="none" stroke="#000000" strokeWidth={1.8} />
                          {sh.label && <text x={sh.x} y={sh.y + 4} fill="#000000" fontSize="10" textAnchor="middle">{sh.label}</text>}
                        </g>
                      );
                    }
                    if (sh.kind === 'line') {
                      return (
                        <line key={i} x1={sh.x} y1={sh.y} x2={sh.x2 || sh.x + 80} y2={sh.y2 || sh.y} stroke="#000000" strokeWidth={1.6} />
                      );
                    }
                    return (
                      <g key={i}>
                        <rect x={sh.x} y={sh.y} width={sh.w || 100} height={sh.h || 50} fill="#F4F4F4" stroke="#000000" strokeWidth={1.6} />
                        {sh.label && (
                          <text x={sh.x + (sh.w || 100) / 2} y={sh.y + (sh.h || 50) / 2 + 4} fill="#000000" fontSize="10" textAnchor="middle">
                            {sh.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {illRes.callouts.map((c, i) => (
                    <text key={i} x={c.x} y={c.y} fill="#303030" fontSize="10" fontFamily="monospace">
                      [{i + 1}] {c.text}
                    </text>
                  ))}
                </svg>
              </div>
              <p className="text-xs text-[#D0D0D0]">{illRes.caption}</p>
            </div>
          )}
        </div>
      )}

      {/* #40 LEARNING GAME BUILDER */}
      {tab === 'game_builder' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#40 Playable Learning Game Builder</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={gameTopic}
              onChange={(e) => setGameTopic(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runGameBuilder}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
            >
              {busy ? 'Generating Rounds...' : 'Build 5-Round Game'}
            </button>
          </div>
          {gameRes && gameRes.rounds.length > 0 && (() => {
            const r = gameRes.rounds[gameRoundIdx];
            if (!r) return null;
            return (
              <div className="space-y-3 border-t border-[#292929] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-base font-bold text-[#FFFFFF]">{gameRes.gameTitle}</h4>
                    <p className="text-xs text-[#A1A1AA]">{gameRes.rules}</p>
                  </div>
                  <div className="rounded-lg border border-[#FFFFFF] bg-[#181818] px-3 py-1.5 text-xs font-mono text-[#FFFFFF]">
                    SCORE: {gameScore} PTS · ROUND {gameRoundIdx + 1}/{gameRes.rounds.length}
                  </div>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3">
                  <p className="text-sm font-medium text-[#FFFFFF]">{r.scenario}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {r.options.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={gamePicked !== null}
                        onClick={() => {
                          setGamePicked(idx);
                          if (idx === r.correctIndex) setGameScore((s) => s + (r.points || 100));
                        }}
                        className={`rounded-lg border p-2.5 text-left text-xs ${
                          gamePicked !== null && idx === r.correctIndex
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                            : gamePicked === idx
                              ? 'border-[#808080] bg-[#111111] text-[#FFFFFF]'
                              : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                        }`}
                      >
                        {String.fromCharCode(65 + idx)}. {opt}
                      </button>
                    ))}
                  </div>
                  {gamePicked !== null && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#292929] pt-2.5">
                      <p className="text-xs text-[#D0D0D0]">{r.debrief}</p>
                      {gameRoundIdx + 1 < gameRes.rounds.length ? (
                        <button
                          type="button"
                          onClick={() => {
                            setGameRoundIdx((i) => i + 1);
                            setGamePicked(null);
                          }}
                          className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000]"
                        >
                          Next Round →
                        </button>
                      ) : (
                        <span className="text-xs font-mono text-[#FFFFFF]">FINAL SCORE: {gameScore} PTS</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'trellis_3d' && (
        <Trellis3DWorkspace contextModule="scarvex_build" heading="Microsoft TRELLIS 3D Engine — SCARVEX Build" />
      )}
    </div>
  );
}
