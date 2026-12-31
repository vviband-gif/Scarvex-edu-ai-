import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Activity,
  Atom,
  Bot,
  CircuitBoard,
  Cpu,
  FlaskConical,
  HeartPulse,
  LineChart,
  Loader2,
  Microscope,
  Orbit,
  Play,
  Radio,
  Sparkles,
  Square,
} from 'lucide-react';
import { ARDUINO_TEMPLATES } from '../../lib/arduinoSimulator';
import { evaluateSafeMath } from '../../lib/safeMathParser';
import { v30Post } from '../../lib/v30Client';
import {
  attachWebGLContextListeners,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import { updateProjectedLabelEl } from '../../lib/lab3dLabels';
import { ViewportFullscreenHud } from '../lab3d/ViewportFullscreenHud';

type LabTab =
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'robotics'
  | 'electronics'
  | 'arduino'
  | 'esp32'
  | 'graphing'
  | 'anatomy'
  | 'astronomy';

export function VirtualLabsV30View() {
  const [tab, setTab] = useState<LabTab>('physics');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [aiAnalysis, setAiAnalysis] = useState<{
    scientificExplanation: string;
    governingLaws: string[];
    diagnosticObservation: string;
    nextExperimentChallenge: string;
    safetyOrDesignNote: string;
  } | null>(null);

  const analyzeLab = async (labName: string, summary: string) => {
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await v30Post<{ analysis: NonNullable<typeof aiAnalysis> }>('/api/v30/labs/analyze', {
        labName,
        experimentSummary: summary,
      });
      setAiAnalysis(data.analysis);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Lab analysis failed');
    } finally {
      setBusy(false);
    }
  };

  // ── 11. Physics Lab (Pendulum & Damped Harmonic Oscillator) ──
  const [phyLen, setPhyLen] = useState(2.0);
  const [phyGrav, setPhyGrav] = useState(9.81);
  const [phyAmp, setPhyAmp] = useState(35);
  const [phyPlaying, setPhyPlaying] = useState(true);
  const phyCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (tab !== 'physics') return;
    const canvas = phyCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let t = 0;
    const omega = Math.sqrt(phyGrav / Math.max(0.2, phyLen));
    const draw = () => {
      if (phyPlaying) t += 0.03;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const pivotX = w * 0.35;
      const pivotY = 40;
      const theta = ((phyAmp * Math.PI) / 180) * Math.cos(omega * t);
      const pxLen = 85 + phyLen * 32;
      const bobX = pivotX + Math.sin(theta) * pxLen;
      const bobY = pivotY + Math.cos(theta) * pxLen;

      // Support beam
      ctx.strokeStyle = '#808080';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pivotX - 70, pivotY);
      ctx.lineTo(pivotX + 70, pivotY);
      ctx.stroke();

      // String & Bob
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY);
      ctx.lineTo(bobX, bobY);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(bobX, bobY, 14, 0, Math.PI * 2);
      ctx.fill();

      // Phase waveform on right
      ctx.strokeStyle = '#303030';
      ctx.strokeRect(w * 0.56, 26, w * 0.4, h - 52);
      ctx.strokeStyle = '#D0D0D0';
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const dt = i * 0.06;
        const val = Math.cos(omega * (t - dt));
        const gx = w * 0.58 + (i / 120) * (w * 0.36);
        const gy = h / 2 - val * 80;
        if (i === 0) ctx.moveTo(gx, gy);
        else ctx.lineTo(gx, gy);
      }
      ctx.stroke();

      const period = (2 * Math.PI) / omega;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '12px monospace';
      ctx.fillText(`T = ${period.toFixed(2)}s | ω = ${omega.toFixed(2)} rad/s | L = ${phyLen.toFixed(1)}m | g = ${phyGrav.toFixed(2)}m/s²`, 18, h - 14);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [tab, phyLen, phyGrav, phyAmp, phyPlaying]);

  // ── 12. Chemistry Lab (Acid-Base Titration) ──
  const [acidM, setAcidM] = useState(0.1);
  const [baseVol, setBaseVol] = useState(25);
  const chemCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const computeTitrationPh = (volBaseMl: number, molarityAcid: number) => {
    const va = 25;
    const molesAcid = (va / 1000) * molarityAcid;
    const molesBase = (volBaseMl / 1000) * 0.1;
    const totalL = (va + volBaseMl) / 1000;
    const diff = molesAcid - molesBase;
    if (Math.abs(diff) < 1e-7) return 7.0;
    if (diff > 0) return Math.max(0.5, -Math.log10(diff / totalL));
    return Math.min(13.5, 14 + Math.log10(Math.abs(diff) / totalL));
  };

  useEffect(() => {
    if (tab !== 'chemistry') return;
    const c = chemCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#303030';
    ctx.beginPath();
    ctx.moveTo(48, 20);
    ctx.lineTo(48, h - 35);
    ctx.lineTo(w - 20, h - 35);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let v = 0; v <= 60; v += 0.5) {
      const ph = computeTitrationPh(v, acidM);
      const px = 48 + (v / 60) * (w - 80);
      const py = h - 35 - (ph / 14) * (h - 65);
      if (v === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    const curPh = computeTitrationPh(baseVol, acidM);
    const mx = 48 + (baseVol / 60) * (w - 80);
    const my = h - 35 - (curPh / 14) * (h - 65);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(mx, my, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '12px monospace';
    ctx.fillText(`Added 0.1M NaOH: ${baseVol} mL | Current pH: ${curPh.toFixed(2)} | Equivalence: ${((25 * acidM) / 0.1).toFixed(1)} mL`, 56, 32);
  }, [tab, acidM, baseVol]);

  // ── 13. Biology Lab (Virtual Microscope) ──
  const [bioSpecimen, setBioSpecimen] = useState<'plant' | 'animal' | 'mitosis' | 'bacteria'>('plant');
  const [bioZoom, setBioZoom] = useState(400);
  const bioCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (tab !== 'biology') return;
    const c = bioCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // Circular microscope field of view
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.42;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    const scale = bioZoom / 400;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    if (bioSpecimen === 'plant') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeRect(-75, -55, 150, 110);
      ctx.strokeStyle = '#808080';
      ctx.strokeRect(-65, -45, 130, 90);
      ctx.fillStyle = '#303030';
      ctx.beginPath();
      ctx.ellipse(15, 0, 35, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-35, -15, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#D0D0D0';
      ctx.font = '10px monospace';
      ctx.fillText('Nucleus', -55, -35);
      ctx.fillText('Central Vacuole', -10, 35);
    } else if (bioSpecimen === 'animal') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 75, 55, 0.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#D0D0D0';
      ctx.font = '10px monospace';
      ctx.fillText('Nucleus', -18, -24);
      ctx.fillText('Mitochondria', 28, 30);
    } else if (bioSpecimen === 'mitosis') {
      ctx.strokeStyle = '#808080';
      ctx.beginPath();
      ctx.arc(0, 0, 72, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = -3; i <= 3; i++) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(-60, 0);
        ctx.lineTo(0, i * 14);
        ctx.lineTo(60, 0);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-5, i * 14 - 3, 10, 6);
      }
      ctx.fillStyle = '#D0D0D0';
      ctx.font = '10px monospace';
      ctx.fillText('Metaphase Plate', -44, -56);
    } else {
      ctx.strokeStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(-45, -18, 90, 36, 18);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(45, 0);
      ctx.bezierCurveTo(75, -25, 95, 25, 120, 0);
      ctx.stroke();
      ctx.fillStyle = '#D0D0D0';
      ctx.font = '10px monospace';
      ctx.fillText('Nucleoid & Flagellum', -48, -26);
    }
    ctx.restore();
    ctx.fillStyle = '#808080';
    ctx.font = '11px monospace';
    ctx.fillText(`Magnification: ${bioZoom}x | Specimen: ${bioSpecimen.toUpperCase()}`, 16, h - 12);
  }, [tab, bioSpecimen, bioZoom]);

  // ── 14. Robotics Simulator (2-DOF Articulated Arm Kinematics) ──
  const [theta1, setTheta1] = useState(40);
  const [theta2, setTheta2] = useState(35);
  const [gripperOpen, setGripperOpen] = useState(true);
  const roboCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const L1 = 100;
  const L2 = 85;
  const r1 = (theta1 * Math.PI) / 180;
  const r2 = ((theta1 + theta2) * Math.PI) / 180;
  const endX = L1 * Math.cos(r1) + L2 * Math.cos(r2);
  const endY = L1 * Math.sin(r1) + L2 * Math.sin(r2);

  useEffect(() => {
    if (tab !== 'robotics') return;
    const c = roboCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const baseX = w / 2;
    const baseY = h - 50;

    // Workspace envelope
    ctx.strokeStyle = '#1C1C1C';
    ctx.beginPath();
    ctx.arc(baseX, baseY, L1 + L2, Math.PI, 0);
    ctx.stroke();

    const j1x = baseX + L1 * Math.cos(r1);
    const j1y = baseY - L1 * Math.sin(r1);
    const efx = baseX + endX;
    const efy = baseY - endY;

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(j1x, j1y);
    ctx.lineTo(efx, efy);
    ctx.stroke();

    // Joints
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    [
      [baseX, baseY],
      [j1x, j1y],
    ].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // End effector claws
    const spread = gripperOpen ? 10 : 3;
    ctx.beginPath();
    ctx.moveTo(efx, efy);
    ctx.lineTo(efx + 12, efy - spread);
    ctx.moveTo(efx, efy);
    ctx.lineTo(efx + 12, efy + spread);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '12px monospace';
    ctx.fillText(
      `End Effector: (${endX.toFixed(1)}, ${endY.toFixed(1)}) mm | θ1=${theta1}° θ2=${theta2}° | Gripper: ${gripperOpen ? 'OPEN' : 'CLOSED'}`,
      18,
      24,
    );
  }, [tab, theta1, theta2, gripperOpen, endX, endY, r1]);

  // ── 15. Electronics Circuit Simulator ──
  const [elecV, setElecV] = useState(9);
  const [elecR, setElecR] = useState(330);
  const [elecCapUf, setElecCapUf] = useState(100);
  const ledDrop = 2.0;
  const elecCurrentMa = Math.max(0, ((elecV - ledDrop) / Math.max(1, elecR)) * 1000);
  const tauMs = (elecR * elecCapUf) / 1000;

  // ── 16. Arduino Programming Simulator ──
  const [ardTemplateIdx, setArdTemplateIdx] = useState(0);
  const [ardCode, setArdCode] = useState(ARDUINO_TEMPLATES[0]?.code || '');
  const [ardRunning, setArdRunning] = useState(false);
  const [ardUltrasonic, setArdUltrasonic] = useState(30);
  const [ardTick, setArdTick] = useState(0);
  const [ardSerial, setArdSerial] = useState<string[]>(['[BOOT] Arduino Uno 16MHz simulator ready.']);

  useEffect(() => {
    if (!ardRunning) return;
    const id = window.setInterval(() => {
      setArdTick((t) => {
        const next = t + 1;
        const d13 = next % 2 === 0 ? 'HIGH' : 'LOW';
        setArdSerial((prev) => [
          `[t=${next}] D13=${d13} | HC-SR04=${ardUltrasonic}cm | Servo=${ardUltrasonic < 25 ? '145°' : '45°'}`,
          ...prev.slice(0, 14),
        ]);
        return next;
      });
    }, 700);
    return () => window.clearInterval(id);
  }, [ardRunning, ardUltrasonic]);

  // ── 17. ESP32 Experiment Playground ──
  const [espPwm, setEspPwm] = useState(180);
  const [espTemp, setEspTemp] = useState(24.5);
  const [espHumidity, setEspHumidity] = useState(52);
  const [espInputV, setEspInputV] = useState(3.3);

  // ── 18. Mathematics Graphing Studio (Zero-eval safeMathParser) ──
  const [mathExpr1, setMathExpr1] = useState('sin(x) * 2 + x / 3');
  const [mathExpr2, setMathExpr2] = useState('x^2 / 4 - 2');
  const [mathDomain, setMathDomain] = useState(10);
  const [mathErr, setMathErr] = useState('');
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (tab !== 'graphing') return;
    const c = graphCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // Grid & axes
    ctx.strokeStyle = '#1C1C1C';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i++) {
      ctx.beginPath();
      ctx.moveTo((w * i) / 10, 0);
      ctx.lineTo((w * i) / 10, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (h * i) / 10);
      ctx.lineTo(w, (h * i) / 10);
      ctx.stroke();
    }
    ctx.strokeStyle = '#808080';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    const plotCurve = (expr: string, color: string, widthPx: number) => {
      if (!expr.trim()) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx;
      ctx.beginPath();
      let started = false;
      for (let px = 0; px <= w; px += 2) {
        const x = ((px / w) * 2 - 1) * mathDomain;
        const y = evaluateSafeMath(expr, x);
        if (!Number.isFinite(y) || Math.abs(y) > 500) {
          started = false;
          continue;
        }
        const py = h / 2 - (y / mathDomain) * (h / 2);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    };

    try {
      setMathErr('');
      plotCurve(mathExpr1, '#FFFFFF', 2.4);
      plotCurve(mathExpr2, '#808080', 1.8);
    } catch (e) {
      setMathErr(e instanceof Error ? e.message : 'Expression parse error');
    }
  }, [tab, mathExpr1, mathExpr2, mathDomain]);

  // ── 19. Human Anatomy Explorer (Three.js monochrome) ──
  const [anatomySystem, setAnatomySystem] = useState<'thorax' | 'cardio' | 'neural'>('thorax');
  const [anatomyWebglError, setAnatomyWebglError] = useState<string | null>(null);
  const [anatomyRetryNonce, setAnatomyRetryNonce] = useState(0);
  const [anatomyFullscreen, setAnatomyFullscreen] = useState(false);
  const [showAnatomyLabels, setShowAnatomyLabels] = useState(true);
  const showAnatomyLabelsRef = useRef(true);
  showAnatomyLabelsRef.current = showAnatomyLabels;
  const anatomyRef = useRef<HTMLDivElement | null>(null);
  const anatomyLabelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const anatomyLabels =
    anatomySystem === 'thorax'
      ? [
          { id: 'spine', label: 'Vertebral Spine' },
          { id: 'ribs', label: 'Rib Cage' },
          { id: 'sternum', label: 'Sternum' },
        ]
      : anatomySystem === 'cardio'
        ? [
            { id: 'ventricles', label: 'Heart Chambers' },
            { id: 'svc', label: 'Vena Cava' },
            { id: 'pulm', label: 'Pulmonary Artery' },
            { id: 'aorta', label: 'Aortic Arch' },
          ]
        : [
            { id: 'left_hemi', label: 'Left Hemisphere' },
            { id: 'right_hemi', label: 'Right Hemisphere' },
            { id: 'stem', label: 'Brainstem' },
          ];

  useEffect(() => {
    if (tab !== 'anatomy') return;
    const el = anatomyRef.current;
    if (!el) return;

    const safe = createSafeWebGLRenderer({ antialias: true });
    if (!safe.renderer) {
      setAnatomyWebglError(safe.reason);
      return;
    }
    setAnatomyWebglError(null);

    const width = el.clientWidth || 640;
    const height = 320;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#000000');
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.8, 6.2);
    const renderer = safe.renderer;
    renderer.setSize(width, height);
    el.replaceChildren(renderer.domElement);

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setAnatomyWebglError('WebGL context lost in browser GPU process.'),
      () => setAnatomyWebglError(null),
    );

    scene.add(new THREE.AmbientLight('#808080', 1.0));
    const dl = new THREE.DirectionalLight('#FFFFFF', 2.1);
    dl.position.set(4, 6, 5);
    scene.add(dl);

    const group = new THREE.Group();
    const mats: THREE.Material[] = [];
    const geoms: THREE.BufferGeometry[] = [];
    const addPart = (g: THREE.BufferGeometry, color: string, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], wire = false) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.15, wireframe: wire });
      geoms.push(g);
      mats.push(m);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(...pos);
      mesh.rotation.set(...rot);
      group.add(mesh);
      return mesh;
    };

    const labelAnchors: Array<{ id: string; obj: THREE.Object3D }> = [];
    if (anatomySystem === 'thorax') {
      labelAnchors.push({ id: 'spine', obj: addPart(new THREE.CylinderGeometry(0.18, 0.22, 3.2, 16), '#FFFFFF', [0, 0, -0.5]) });
      for (let i = -3; i <= 3; i++) {
        const rib = addPart(new THREE.TorusGeometry(1.1 - Math.abs(i) * 0.08, 0.06, 10, 32, Math.PI * 1.65), '#D0D0D0', [0, i * 0.34, 0], [Math.PI / 2, 0, 0.5]);
        if (i === 1) labelAnchors.push({ id: 'ribs', obj: rib });
      }
      labelAnchors.push({ id: 'sternum', obj: addPart(new THREE.BoxGeometry(0.28, 1.8, 0.14), '#FFFFFF', [0, 0.2, 1.0]) });
    } else if (anatomySystem === 'cardio') {
      labelAnchors.push({ id: 'ventricles', obj: addPart(new THREE.SphereGeometry(0.95, 24, 24), '#FFFFFF', [0, 0, 0]) });
      labelAnchors.push({ id: 'svc', obj: addPart(new THREE.CylinderGeometry(0.22, 0.22, 1.4, 16), '#D0D0D0', [-0.35, 1.0, 0], [0, 0, 0.3]) });
      labelAnchors.push({ id: 'pulm', obj: addPart(new THREE.CylinderGeometry(0.18, 0.18, 1.3, 16), '#808080', [0.45, 0.9, 0.2], [0, 0, -0.4]) });
      labelAnchors.push({ id: 'aorta', obj: addPart(new THREE.TorusGeometry(0.65, 0.12, 12, 28, Math.PI), '#D0D0D0', [0.1, 1.15, -0.1]) });
    } else {
      labelAnchors.push({ id: 'left_hemi', obj: addPart(new THREE.SphereGeometry(1.05, 24, 24), '#D0D0D0', [-0.35, 0.5, 0], [0, 0, 0], true) });
      labelAnchors.push({ id: 'right_hemi', obj: addPart(new THREE.SphereGeometry(1.05, 24, 24), '#FFFFFF', [0.35, 0.5, 0], [0, 0, 0], false) });
      labelAnchors.push({ id: 'stem', obj: addPart(new THREE.CylinderGeometry(0.22, 0.16, 1.9, 16), '#808080', [0, -0.95, -0.2]) });
    }
    scene.add(group);

    const anatomyRo = new ResizeObserver(() => {
      const w = Math.max(200, el.clientWidth);
      const h = Math.max(200, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    anatomyRo.observe(el);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      group.rotation.y += 0.008;
      renderer.render(scene, camera);
      const cw = el.clientWidth || width;
      const ch = el.clientHeight || height;
      for (const a of labelAnchors) {
        updateProjectedLabelEl(
          anatomyLabelElsRef.current[a.id],
          a.obj,
          camera,
          cw,
          ch,
          showAnatomyLabelsRef.current,
          0.5,
        );
      }
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      anatomyRo.disconnect();
      detachCtxListeners();
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      disposeSafeWebGLRenderer(renderer, el);
    };
  }, [tab, anatomySystem, anatomyRetryNonce]);

  // ── 20. Astronomy Laboratory (Three.js Solar Orbital Mechanics) ──
  const [astroSpeed, setAstroSpeed] = useState(1.0);
  const [astroWebglError, setAstroWebglError] = useState<string | null>(null);
  const [astroRetryNonce, setAstroRetryNonce] = useState(0);
  const [astroFullscreen, setAstroFullscreen] = useState(false);
  const [showAstroLabels, setShowAstroLabels] = useState(true);
  const showAstroLabelsRef = useRef(true);
  showAstroLabelsRef.current = showAstroLabels;
  const astroRef = useRef<HTMLDivElement | null>(null);
  const astroLabelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const astroSpeedRef = useRef(astroSpeed);
  astroSpeedRef.current = astroSpeed;

  useEffect(() => {
    if (tab !== 'astronomy') return;
    const el = astroRef.current;
    if (!el) return;

    const safe = createSafeWebGLRenderer({ antialias: true });
    if (!safe.renderer) {
      setAstroWebglError(safe.reason);
      return;
    }
    setAstroWebglError(null);

    const width = el.clientWidth || 640;
    const height = 320;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#000000');
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 200);
    camera.position.set(0, 7.5, 11.5);
    camera.lookAt(0, 0, 0);

    const renderer = safe.renderer;
    renderer.setSize(width, height);
    el.replaceChildren(renderer.domElement);

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setAstroWebglError('WebGL context lost in browser GPU process.'),
      () => setAstroWebglError(null),
    );

    scene.add(new THREE.AmbientLight('#808080', 0.9));
    scene.add(new THREE.PointLight('#FFFFFF', 3.5, 50));

    const geoms: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];

    const sunG = new THREE.SphereGeometry(1.05, 24, 24);
    const sunM = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    geoms.push(sunG);
    mats.push(sunM);
    const sunMesh = new THREE.Mesh(sunG, sunM);
    scene.add(sunMesh);

    const planets = [
      { name: 'Mercury', r: 2.0, size: 0.18, speed: 1.6, shade: '#808080' },
      { name: 'Venus', r: 3.1, size: 0.28, speed: 1.15, shade: '#D0D0D0' },
      { name: 'Earth', r: 4.4, size: 0.32, speed: 0.85, shade: '#FFFFFF' },
      { name: 'Mars', r: 5.8, size: 0.24, speed: 0.62, shade: '#D0D0D0' },
    ];

    const planetMeshes = planets.map((p) => {
      const orbitG = new THREE.RingGeometry(p.r - 0.02, p.r + 0.02, 64);
      const orbitM = new THREE.MeshBasicMaterial({ color: '#303030', side: THREE.DoubleSide });
      geoms.push(orbitG);
      mats.push(orbitM);
      const ring = new THREE.Mesh(orbitG, orbitM);
      ring.rotation.x = Math.PI / 2;
      scene.add(ring);

      const pg = new THREE.SphereGeometry(p.size, 20, 20);
      const pm = new THREE.MeshStandardMaterial({ color: p.shade, roughness: 0.5 });
      geoms.push(pg);
      mats.push(pm);
      const mesh = new THREE.Mesh(pg, pm);
      scene.add(mesh);
      return { mesh, ...p, angle: Math.random() * Math.PI * 2 };
    });

    const astroRo = new ResizeObserver(() => {
      const w = Math.max(200, el.clientWidth);
      const h = Math.max(200, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    astroRo.observe(el);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      planetMeshes.forEach((p) => {
        p.angle += 0.012 * p.speed * astroSpeedRef.current;
        p.mesh.position.set(Math.cos(p.angle) * p.r, 0, Math.sin(p.angle) * p.r);
      });
      renderer.render(scene, camera);
      const cw = el.clientWidth || width;
      const ch = el.clientHeight || height;
      updateProjectedLabelEl(
        astroLabelElsRef.current.Sun,
        sunMesh,
        camera,
        cw,
        ch,
        showAstroLabelsRef.current,
        0.7,
      );
      for (const p of planetMeshes) {
        updateProjectedLabelEl(
          astroLabelElsRef.current[p.name],
          p.mesh,
          camera,
          cw,
          ch,
          showAstroLabelsRef.current,
          0.9,
        );
      }
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      astroRo.disconnect();
      detachCtxListeners();
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      disposeSafeWebGLRenderer(renderer, el);
    };
  }, [tab, astroRetryNonce]);

  const tabs: Array<{ id: LabTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'physics', label: '11. Physics Lab', icon: Activity },
    { id: 'chemistry', label: '12. Chemistry Lab', icon: FlaskConical },
    { id: 'biology', label: '13. Biology Lab', icon: Microscope },
    { id: 'robotics', label: '14. Robotics Sim', icon: Bot },
    { id: 'electronics', label: '15. Circuit Sim', icon: CircuitBoard },
    { id: 'arduino', label: '16. Arduino Sim', icon: Cpu },
    { id: 'esp32', label: '17. ESP32 Lab', icon: Radio },
    { id: 'graphing', label: '18. Math Grapher', icon: LineChart },
    { id: 'anatomy', label: '19. 3D Anatomy', icon: HeartPulse },
    { id: 'astronomy', label: '20. Astronomy Lab', icon: Orbit },
  ];

  return (
    <div className="space-y-6 pb-12 text-[#FFFFFF]">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
        <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
          <Atom className="w-3.5 h-3.5 text-[#FFFFFF]" />
          SCARVEX EDU AI · VERSION 3.0 · VIRTUAL STEM & ROBOTICS LABORATORIES (MODULES 11–20)
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-1">
          Interactive STEM, Robotics & 3D Laboratories
        </h1>
        <p className="text-xs text-[#D0D0D0] mt-1">
          Real-time monochrome physics, chemistry, biology, robotics kinematics, circuits, Arduino/ESP32 microcontrollers, safe math graphing, 3D anatomy, and orbital mechanics.
        </p>
      </div>

      <div role="tablist" aria-label="Virtual Laboratories" className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#292929]">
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
                setAiAnalysis(null);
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

      {/* 11. PHYSICS LAB */}
      {tab === 'physics' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Physics Laboratory — Simple & Harmonic Pendulum</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPhyPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#292929] text-xs cursor-pointer"
              >
                {phyPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {phyPlaying ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  analyzeLab(
                    'Physics Pendulum Lab',
                    `Length=${phyLen}m, Gravity=${phyGrav}m/s^2, Amplitude=${phyAmp}deg, Period=${((2 * Math.PI) / Math.sqrt(phyGrav / phyLen)).toFixed(2)}s`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                AI Lab Analysis
              </button>
            </div>
          </div>
          <canvas ref={phyCanvasRef} width={720} height={280} className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Length: <strong className="font-mono">{phyLen.toFixed(1)} m</strong>
              <input type="range" min={0.5} max={4} step={0.1} value={phyLen} onChange={(e) => setPhyLen(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Gravity: <strong className="font-mono">{phyGrav.toFixed(2)} m/s²</strong>
              <input type="range" min={1.62} max={24.8} step={0.1} value={phyGrav} onChange={(e) => setPhyGrav(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Amplitude: <strong className="font-mono">{phyAmp}°</strong>
              <input type="range" min={5} max={65} value={phyAmp} onChange={(e) => setPhyAmp(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
          </div>
        </div>
      )}

      {/* 12. CHEMISTRY LAB */}
      {tab === 'chemistry' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Chemistry Laboratory — Acid-Base Titration Curve</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                analyzeLab(
                  'Chemistry Titration Lab',
                  `25mL HCl at ${acidM}M titrated with ${baseVol}mL of 0.1M NaOH. Measured pH=${computeTitrationPh(baseVol, acidM).toFixed(2)}.`,
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Analyze Titration
            </button>
          </div>
          <canvas ref={chemCanvasRef} width={720} height={280} className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              HCl Molarity: <strong className="font-mono">{acidM.toFixed(2)} M</strong>
              <input type="range" min={0.05} max={0.2} step={0.01} value={acidM} onChange={(e) => setAcidM(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              0.1M NaOH Added: <strong className="font-mono">{baseVol} mL</strong>
              <input type="range" min={0} max={60} step={1} value={baseVol} onChange={(e) => setBaseVol(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
          </div>
        </div>
      )}

      {/* 13. BIOLOGY LAB */}
      {tab === 'biology' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Biology Laboratory — Virtual Compound Microscope</h2>
            <div className="flex flex-wrap gap-1.5">
              {(['plant', 'animal', 'mitosis', 'bacteria'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setBioSpecimen(s)}
                  className={`px-3 py-1 rounded-lg border text-xs uppercase font-mono cursor-pointer ${
                    bioSpecimen === s ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-bold' : 'border-[#292929] text-[#D0D0D0]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <canvas ref={bioCanvasRef} width={720} height={280} className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-xs flex items-center gap-3">
              Objective Zoom: <strong className="font-mono">{bioZoom}×</strong>
              <input type="range" min={100} max={800} step={50} value={bioZoom} onChange={(e) => setBioZoom(Number(e.target.value))} className="accent-white" />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => analyzeLab('Biology Microscopy Lab', `Inspecting ${bioSpecimen} specimen at ${bioZoom}x magnification.`)}
              className="px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              Explain Specimen Organelles
            </button>
          </div>
        </div>
      )}

      {/* 14. ROBOTICS SIMULATOR */}
      {tab === 'robotics' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Robotics Simulator — 2-DOF Articulated Kinematics</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGripperOpen((g) => !g)}
                className="px-3 py-1.5 rounded-lg border border-[#292929] text-xs cursor-pointer"
              >
                Gripper: {gripperOpen ? 'OPEN' : 'CLOSED'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  analyzeLab(
                    '2-DOF Robotics Arm',
                    `L1=100mm, L2=85mm, theta1=${theta1}deg, theta2=${theta2}deg, EndEffector=(${endX.toFixed(1)}, ${endY.toFixed(1)})mm.`,
                  )
                }
                className="px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
              >
                Check Kinematics
              </button>
            </div>
          </div>
          <canvas ref={roboCanvasRef} width={720} height={280} className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Base Joint θ₁: <strong className="font-mono">{theta1}°</strong>
              <input type="range" min={10} max={170} value={theta1} onChange={(e) => setTheta1(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Elbow Joint θ₂: <strong className="font-mono">{theta2}°</strong>
              <input type="range" min={-120} max={120} value={theta2} onChange={(e) => setTheta2(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
          </div>
        </div>
      )}

      {/* 15. ELECTRONICS CIRCUIT SIMULATOR */}
      {tab === 'electronics' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Electronics Circuit Simulator (RC & LED Current Limiter)</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                analyzeLab(
                  'Electronics RC & LED Circuit',
                  `Vs=${elecV}V, R=${elecR}Ω, C=${elecCapUf}µF, LED drop=2V, Current=${elecCurrentMa.toFixed(1)}mA, RC tau=${tauMs.toFixed(1)}ms.`,
                )
              }
              className="px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              Verify Circuit Safety
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Supply Voltage: <strong className="font-mono">{elecV} V</strong>
              <input type="range" min={3} max={24} value={elecV} onChange={(e) => setElecV(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Series Resistor: <strong className="font-mono">{elecR} Ω</strong>
              <input type="range" min={47} max={2200} step={10} value={elecR} onChange={(e) => setElecR(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Filter Capacitor: <strong className="font-mono">{elecCapUf} µF</strong>
              <input type="range" min={10} max={1000} step={10} value={elecCapUf} onChange={(e) => setElecCapUf(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              <span className="text-[#A1A1AA] block">LED Current (I)</span>
              <span className="text-lg font-bold">{elecCurrentMa.toFixed(1)} mA</span>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              <span className="text-[#A1A1AA] block">Resistor Power</span>
              <span className="text-lg font-bold">{(((elecV - ledDrop) * elecCurrentMa) / 1000).toFixed(3)} W</span>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              <span className="text-[#A1A1AA] block">RC Time Constant τ</span>
              <span className="text-lg font-bold">{tauMs.toFixed(1)} ms</span>
            </div>
            <div className="rounded-xl border border-[#FFFFFF] bg-[#000000] p-3">
              <span className="text-[#A1A1AA] block">LED Thermal Status</span>
              <span className="text-lg font-bold">{elecCurrentMa > 25 ? 'OVER-CURRENT' : elecCurrentMa < 2 ? 'DIM' : 'NOMINAL'}</span>
            </div>
          </div>
        </div>
      )}

      {/* 16. ARDUINO PROGRAMMING SIMULATOR */}
      {tab === 'arduino' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Arduino Uno Programming Simulator</h2>
              <select
                value={ardTemplateIdx}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  setArdTemplateIdx(idx);
                  setArdCode(ARDUINO_TEMPLATES[idx]?.code || '');
                }}
                className="rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-1 text-xs text-[#FFFFFF]"
              >
                {ARDUINO_TEMPLATES.map((t, i) => (
                  <option key={t.id} value={i}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              value={ardCode}
              onChange={(e) => setArdCode(e.target.value)}
              rows={11}
              className="w-full rounded-xl border border-[#292929] bg-[#000000] p-3 font-mono text-xs text-[#FFFFFF]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setArdRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
              >
                {ardRunning ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {ardRunning ? 'Stop Sketch' : 'Compile & Simulate'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => analyzeLab('Arduino Sketch Audit', ardCode.slice(0, 2000))}
                className="px-3.5 py-2 rounded-xl border border-[#292929] text-xs cursor-pointer"
              >
                AI Code Review
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <h3 className="text-sm font-semibold">Live Pin States & Serial Monitor</h3>
            <div className="grid grid-cols-3 gap-2 font-mono text-xs text-center">
              <div className={`rounded-xl border p-3 ${ardRunning && ardTick % 2 === 0 ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]' : 'border-[#292929] bg-[#111111]'}`}>
                D13 LED<br />{ardRunning && ardTick % 2 === 0 ? 'HIGH' : 'LOW'}
              </div>
              <div className={`rounded-xl border p-3 ${ardRunning && ardTick % 2 === 1 ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]' : 'border-[#292929] bg-[#111111]'}`}>
                D12 LED<br />{ardRunning && ardTick % 2 === 1 ? 'HIGH' : 'LOW'}
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#111111] p-3">
                SERVO<br />{ardUltrasonic < 25 ? '145°' : '45°'}
              </div>
            </div>
            <label className="block text-xs">
              HC-SR04 Obstacle Distance: <strong className="font-mono">{ardUltrasonic} cm</strong>
              <input type="range" min={5} max={120} value={ardUltrasonic} onChange={(e) => setArdUltrasonic(Number(e.target.value))} className="w-full mt-1 accent-white" />
            </label>
            <div className="rounded-xl border border-[#292929] bg-[#000000] p-3 h-40 overflow-y-auto font-mono text-[11px] text-[#D0D0D0] space-y-1">
              {ardSerial.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 17. ESP32 EXPERIMENT PLAYGROUND */}
      {tab === 'esp32' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">ESP32 Dual-Core Wi-Fi / BLE IoT Playground</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                analyzeLab(
                  'ESP32 IoT Node',
                  `PWM=${espPwm}/255, DHT22 Temp=${espTemp}C, Humidity=${espHumidity}%, GPIO Input Logic=${espInputV}V.`,
                )
              }
              className="px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              Audit ESP32 Telemetry
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              GPIO18 LEDC PWM: <strong className="font-mono">{espPwm}/255</strong>
              <input type="range" min={0} max={255} value={espPwm} onChange={(e) => setEspPwm(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              DHT22 Temp: <strong className="font-mono">{espTemp.toFixed(1)} °C</strong>
              <input type="range" min={-10} max={60} step={0.5} value={espTemp} onChange={(e) => setEspTemp(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              Humidity: <strong className="font-mono">{espHumidity}%</strong>
              <input type="range" min={10} max={99} value={espHumidity} onChange={(e) => setEspHumidity(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3">
              GPIO Input Voltage: <strong className="font-mono">{espInputV.toFixed(1)} V</strong>
              <input type="range" min={1.8} max={5.0} step={0.1} value={espInputV} onChange={(e) => setEspInputV(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
          </div>
          <div className="rounded-xl border border-[#292929] bg-[#000000] p-4 font-mono text-xs space-y-2">
            <p className="text-[#A1A1AA]">MQTT / HTTP Telemetry Payload Preview:</p>
            <pre className="text-[#FFFFFF] whitespace-pre-wrap">
              {JSON.stringify(
                {
                  device: 'esp32-devkit-v1',
                  logicSafety: espInputV > 3.6 ? 'WARNING: Exceeds 3.3V GPIO max — add level shifter!' : 'SAFE (3.3V domain)',
                  pwmDutyPct: Math.round((espPwm / 255) * 100),
                  tempC: espTemp,
                  humidityPct: espHumidity,
                },
                null,
                2,
              )}
            </pre>
          </div>
        </div>
      )}

      {/* 18. MATHEMATICS GRAPHING STUDIO */}
      {tab === 'graphing' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Mathematics Graphing Studio (Safe Zero-Eval Parser)</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => analyzeLab('Math Graphing Studio', `f(x)=${mathExpr1}, g(x)=${mathExpr2}, domain=[-${mathDomain}, ${mathDomain}]`)}
              className="px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              Analyze Curves & Intersections
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <label className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2">
              <span className="text-[#A1A1AA]">f(x) [White]:</span>
              <input value={mathExpr1} onChange={(e) => setMathExpr1(e.target.value)} className="w-full bg-transparent font-mono text-[#FFFFFF] mt-1 focus:outline-none" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2">
              <span className="text-[#A1A1AA]">g(x) [Gray]:</span>
              <input value={mathExpr2} onChange={(e) => setMathExpr2(e.target.value)} className="w-full bg-transparent font-mono text-[#FFFFFF] mt-1 focus:outline-none" />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2">
              <span className="text-[#A1A1AA]">Domain ±{mathDomain}:</span>
              <input type="range" min={3} max={25} value={mathDomain} onChange={(e) => setMathDomain(Number(e.target.value))} className="w-full mt-2 accent-white" />
            </label>
          </div>
          {mathErr && <p className="text-xs font-mono text-[#FFFFFF]">Parser Notice: {mathErr}</p>}
          <canvas ref={graphCanvasRef} width={720} height={300} className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]" />
        </div>
      )}

      {/* 19. HUMAN ANATOMY EXPLORER */}
      {tab === 'anatomy' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">3D Human Anatomy Explorer (Monochrome WebGL)</h2>
            <div className="flex flex-wrap gap-1.5">
              {([['thorax', 'Skeletal Thorax'], ['cardio', 'Cardiovascular'], ['neural', 'Cranial & Neural']] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAnatomySystem(id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    anatomySystem === id ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold' : 'border-[#292929] text-[#D0D0D0]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => analyzeLab('Human Anatomy 3D', `Exploring ${anatomySystem} anatomical system and primary structures.`)}
                className="px-3.5 py-1.5 rounded-lg border border-[#FFFFFF] text-xs cursor-pointer"
              >
                Explain System
              </button>
            </div>
          </div>
          <div
            className={`w-full bg-[#000000] overflow-hidden ${
              anatomyFullscreen
                ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
                : 'relative h-[320px] rounded-xl border border-[#292929]'
            }`}
          >
            <div ref={anatomyRef} className="w-full h-full" />
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
              {anatomyLabels.map((lbl) => (
                <div
                  key={lbl.id}
                  ref={(node) => {
                    anatomyLabelElsRef.current[lbl.id] = node;
                  }}
                  style={{ opacity: 0, left: 0, top: 0 }}
                  className="pointer-events-none absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0a0a0f]/90 border border-white/20 text-[10px] font-medium text-white whitespace-nowrap shadow-md"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                  {lbl.label}
                </div>
              ))}
            </div>
            {anatomyWebglError && (
              <div className="absolute inset-0 z-10">
                <WebGLFallbackView
                  title={`Human Anatomy 3D: ${anatomySystem.toUpperCase()}`}
                  reason={anatomyWebglError}
                  schematic="anatomy"
                  metrics={[{ label: 'Active System', value: anatomySystem.toUpperCase() }]}
                  onRetry={() => setAnatomyRetryNonce((n) => n + 1)}
                  className="rounded-xl border-0"
                />
              </div>
            )}
            <ViewportFullscreenHud
              isFullscreen={anatomyFullscreen}
              onToggleFullscreen={() => setAnatomyFullscreen((f) => !f)}
              fullscreenPositionClass="top-2.5 right-2.5"
              toolsPositionClass="bottom-3 right-3"
              title="Anatomy 3D Tools"
              showLabels={showAnatomyLabels}
              onToggleLabels={() => setShowAnatomyLabels((v) => !v)}
            >
              <div className="grid grid-cols-3 gap-1">
                {([['thorax', 'Thorax'], ['cardio', 'Heart'], ['neural', 'Brain']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAnatomySystem(id)}
                    className={`rounded-lg border py-1.5 text-[10px] font-medium ${
                      anatomySystem === id ? 'border-white/50 bg-white text-black' : 'border-white/15 bg-white/5 text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </ViewportFullscreenHud>
          </div>
        </div>
      )}

      {/* 20. ASTRONOMY LABORATORY */}
      {tab === 'astronomy' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">3D Astronomy & Keplerian Orbital Mechanics Lab</h2>
            <div className="flex items-center gap-3 text-xs">
              <span>Orbital Speed: <strong className="font-mono">{astroSpeed.toFixed(1)}×</strong></span>
              <input type="range" min={0} max={4} step={0.2} value={astroSpeed} onChange={(e) => setAstroSpeed(Number(e.target.value))} className="accent-white" />
              <button
                type="button"
                disabled={busy}
                onClick={() => analyzeLab('Astronomy Orbital Lab', `Inner solar system simulation (Mercury, Venus, Earth, Mars) at ${astroSpeed}x time scale.`)}
                className="px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] font-semibold cursor-pointer"
              >
                Explain Kepler Laws
              </button>
            </div>
          </div>
          <div
            className={`w-full bg-[#000000] overflow-hidden ${
              astroFullscreen
                ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
                : 'relative h-[320px] rounded-xl border border-[#292929]'
            }`}
          >
            <div ref={astroRef} className="w-full h-full" />
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
              {['Sun', 'Mercury', 'Venus', 'Earth', 'Mars'].map((body) => (
                <div
                  key={body}
                  ref={(node) => {
                    astroLabelElsRef.current[body] = node;
                  }}
                  style={{ opacity: 0, left: 0, top: 0 }}
                  className="pointer-events-none absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0a0a0f]/90 border border-white/20 text-[10px] font-medium text-white whitespace-nowrap shadow-md"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                  {body}
                </div>
              ))}
            </div>
            {astroWebglError && (
              <div className="absolute inset-0 z-10">
                <WebGLFallbackView
                  title="Inner Solar System Keplerian Orbits"
                  reason={astroWebglError}
                  schematic="astronomy"
                  metrics={[
                    { label: 'Speed', value: `${astroSpeed.toFixed(1)}×` },
                    { label: 'Bodies', value: 'Mercury · Venus · Earth · Mars' },
                  ]}
                  onRetry={() => setAstroRetryNonce((n) => n + 1)}
                  className="rounded-xl border-0"
                />
              </div>
            )}
            <ViewportFullscreenHud
              isFullscreen={astroFullscreen}
              onToggleFullscreen={() => setAstroFullscreen((f) => !f)}
              fullscreenPositionClass="top-2.5 right-2.5"
              toolsPositionClass="bottom-3 right-3"
              title="Astronomy 3D Tools"
              showLabels={showAstroLabels}
              onToggleLabels={() => setShowAstroLabels((v) => !v)}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>Orbital Speed</span>
                  <span className="font-mono text-white">{astroSpeed.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.2}
                  value={astroSpeed}
                  onChange={(e) => setAstroSpeed(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>
            </ViewportFullscreenHud>
          </div>
        </div>
      )}

      {/* Shared AI Lab Analysis Panel */}
      {aiAnalysis && (
        <div className="rounded-2xl border border-[#FFFFFF] bg-[#111111] p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold font-mono uppercase">AI Lab Instructor Telemetry Analysis</h3>
          <p className="text-[#FFFFFF] leading-relaxed">{aiAnalysis.scientificExplanation}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-3">
              <p className="font-mono text-[#A1A1AA] uppercase mb-1">Governing Laws</p>
              <ul className="list-disc list-inside text-[#D0D0D0] space-y-0.5">
                {aiAnalysis.governingLaws.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-3 space-y-1">
              <p className="font-mono text-[#A1A1AA] uppercase">Next Experiment Challenge</p>
              <p className="text-[#D0D0D0]">{aiAnalysis.nextExperimentChallenge}</p>
              <p className="text-[#A1A1AA] pt-1">Note: {aiAnalysis.safetyOrDesignNote}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
