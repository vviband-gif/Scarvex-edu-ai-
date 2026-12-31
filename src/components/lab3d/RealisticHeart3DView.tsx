import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Activity,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { ViewportFullscreenHud } from './ViewportFullscreenHud';

export interface RealisticHeart3DViewProps {
  initialBpm?: number;
  heightClass?: string;
  onBpmChange?: (bpm: number) => void;
  title?: string;
}

type VisualMode = 'realistic' | 'xray';
type CamViewId = 'anterior' | 'posterior' | 'left' | 'superior';

interface AnatLabelDef {
  id: string;
  text: string;
  tone: 'red' | 'blue';
  anchor: THREE.Vector3;
}

const ANAT_LABELS: AnatLabelDef[] = [
  { id: 'aorta', text: 'Aortic Arch', tone: 'red', anchor: new THREE.Vector3(0.08, 1.56, -0.04) },
  { id: 'svc', text: 'Superior Vena Cava', tone: 'blue', anchor: new THREE.Vector3(-0.78, 1.32, -0.14) },
  { id: 'pulm', text: 'Pulmonary Trunk', tone: 'blue', anchor: new THREE.Vector3(0.14, 0.92, 0.62) },
  { id: 'ra', text: 'Right Atrium', tone: 'blue', anchor: new THREE.Vector3(-0.88, 0.42, 0.16) },
  { id: 'la', text: 'Left Atrium', tone: 'red', anchor: new THREE.Vector3(0.76, 0.56, -0.34) },
  { id: 'rv', text: 'Right Ventricle', tone: 'blue', anchor: new THREE.Vector3(-0.36, -0.28, 0.72) },
  { id: 'lv', text: 'Left Ventricle', tone: 'red', anchor: new THREE.Vector3(0.56, -0.34, 0.48) },
  { id: 'lad', text: 'LAD Coronary Artery', tone: 'red', anchor: new THREE.Vector3(0.16, -0.12, 0.74) },
  { id: 'apex', text: 'Cardiac Apex', tone: 'red', anchor: new THREE.Vector3(0.42, -1.24, 0.14) },
];

const CAMERA_VIEWS: Record<CamViewId, { pos: [number, number, number]; target: [number, number, number] }> = {
  anterior: { pos: [0.35, 0.35, 4.9], target: [0, 0.08, 0] },
  posterior: { pos: [-0.25, 0.45, -4.9], target: [0, 0.08, 0] },
  left: { pos: [4.8, 0.4, 0.85], target: [0, 0.08, 0] },
  superior: { pos: [0.1, 4.9, 1.1], target: [0, 0.2, 0] },
};

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function smoothNoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);

  const c000 = hash3(xi, yi, zi);
  const c100 = hash3(xi + 1, yi, zi);
  const c010 = hash3(xi, yi + 1, zi);
  const c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1);
  const c101 = hash3(xi + 1, yi, zi + 1);
  const c011 = hash3(xi, yi + 1, zi + 1);
  const c111 = hash3(xi + 1, yi + 1, zi + 1);

  const x00 = c000 + u * (c100 - c000);
  const x10 = c010 + u * (c110 - c010);
  const x01 = c001 + u * (c101 - c001);
  const x11 = c011 + u * (c111 - c011);
  const y0 = x00 + v * (x10 - x00);
  const y1 = x01 + v * (x11 - x01);
  return y0 + w * (y1 - y0);
}

function fbm(x: number, y: number, z: number): number {
  return (
    0.55 * smoothNoise(x, y, z) +
    0.3 * smoothNoise(x * 2.1, y * 2.1, z * 2.1) +
    0.15 * smoothNoise(x * 4.3, y * 4.3, z * 4.3)
  );
}

function createMyocardiumTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const grad = dCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#721926');
  grad.addColorStop(0.5, '#58111c');
  grad.addColorStop(1, '#3e0a13');
  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5c5c5c'; // wet glossy epicardium base (~0.36)
  rCtx.fillRect(0, 0, size, size);

  // Organic tissue blotches + subtle epicardial adipose patches
  for (let i = 0; i < 460; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 10 + Math.random() * 44;
    const g = dCtx.createRadialGradient(x, y, 0, x, y, r);
    const pick = Math.random();
    if (pick < 0.45) {
      g.addColorStop(0, 'rgba(155, 34, 46, 0.18)');
      g.addColorStop(1, 'rgba(155, 34, 46, 0)');
    } else if (pick < 0.86) {
      g.addColorStop(0, 'rgba(34, 6, 12, 0.25)');
      g.addColorStop(1, 'rgba(34, 6, 12, 0)');
    } else {
      g.addColorStop(0, 'rgba(176, 128, 62, 0.16)');
      g.addColorStop(1, 'rgba(176, 128, 62, 0)');
    }
    dCtx.fillStyle = g;
    dCtx.beginPath();
    dCtx.arc(x, y, r, 0, Math.PI * 2);
    dCtx.fill();

    const bg = bCtx.createRadialGradient(x, y, 0, x, y, r);
    const tone = pick < 0.5 ? 172 : 86;
    bg.addColorStop(0, `rgba(${tone},${tone},${tone},0.16)`);
    bg.addColorStop(1, `rgba(${tone},${tone},${tone},0)`);
    bCtx.fillStyle = bg;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();

    const rg = rCtx.createRadialGradient(x, y, 0, x, y, r);
    const rTone = pick > 0.86 ? 132 : 76;
    rg.addColorStop(0, `rgba(${rTone},${rTone},${rTone},0.22)`);
    rg.addColorStop(1, `rgba(${rTone},${rTone},${rTone},0)`);
    rCtx.fillStyle = rg;
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Helical striated myocardial muscle fibers
  for (let i = 0; i < 720; i++) {
    const sx = Math.random() * size;
    const sy = Math.random() * size;
    const len = 30 + Math.random() * 95;
    const angle = 0.48 + (Math.random() - 0.5) * 0.26;
    const ex = sx + Math.cos(angle) * len;
    const ey = sy + Math.sin(angle) * len;
    dCtx.strokeStyle =
      Math.random() > 0.5 ? 'rgba(168, 44, 56, 0.16)' : 'rgba(28, 5, 10, 0.2)';
    dCtx.lineWidth = 0.8 + Math.random() * 1.4;
    dCtx.beginPath();
    dCtx.moveTo(sx, sy);
    dCtx.lineTo(ex, ey);
    dCtx.stroke();

    bCtx.strokeStyle =
      Math.random() > 0.5 ? 'rgba(205,205,205,0.16)' : 'rgba(55,55,55,0.16)';
    bCtx.lineWidth = 0.9 + Math.random() * 1.2;
    bCtx.beginPath();
    bCtx.moveTo(sx, sy);
    bCtx.lineTo(ex, ey);
    bCtx.stroke();
  }

  // Micro-capillary branching network
  for (let i = 0; i < 42; i++) {
    let x = Math.random() * size;
    let y = Math.random() * size;
    let ang = Math.random() * Math.PI * 2;
    dCtx.beginPath();
    dCtx.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      ang += (Math.random() - 0.5) * 0.65;
      x += Math.cos(ang) * 10;
      y += Math.sin(ang) * 10;
      dCtx.lineTo(x, y);
    }
    dCtx.strokeStyle =
      i % 3 === 0 ? 'rgba(72, 22, 62, 0.26)' : 'rgba(130, 18, 28, 0.22)';
    dCtx.lineWidth = 0.9;
    dCtx.stroke();
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, roughnessMap };
}

function displaceOrganic(geo: THREE.BufferGeometry, amp: number, freq: number, seed = 0): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.copy(v).normalize();
    const d = (fbm(v.x * freq + seed, v.y * freq + seed, v.z * freq + seed) - 0.5) * 2 * amp;
    v.addScaledVector(n, d);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

// Lead II ECG waveform amplitude for normalized cardiac phase p in [0, 1)
function sampleEcgLeadII(p: number): number {
  const g = (mu: number, sigma: number, amp: number) => {
    const d = p - mu;
    return amp * Math.exp(-(d * d) / (2 * sigma * sigma));
  };
  return (
    g(0.11, 0.024, 0.16) + // P wave (atrial depolarization)
    g(0.245, 0.008, -0.18) + // Q dip
    g(0.268, 0.009, 1.0) + // R spike (ventricular depolarization)
    g(0.292, 0.009, -0.28) + // S dip
    g(0.51, 0.048, 0.28) // T wave (ventricular repolarization)
  );
}

// Physiological activation curves from normalized cardiac phase p in [0, 1)
function sampleCardiacMechanics(p: number): {
  atrial: number;
  ventricular: number;
  arterial: number;
  phaseLabel: string;
} {
  const bell = (start: number, peak: number, end: number) => {
    if (p < start || p > end) return 0;
    if (p < peak) {
      const t = (p - start) / Math.max(0.001, peak - start);
      return t * t * (3 - 2 * t);
    }
    const t = (end - p) / Math.max(0.001, end - peak);
    return t * t * (3 - 2 * t);
  };
  const atrial = bell(0.06, 0.15, 0.26);
  const ventricular = bell(0.24, 0.34, 0.56);
  const arterial = bell(0.30, 0.42, 0.72);
  let phaseLabel = 'Diastole';
  if (p >= 0.06 && p < 0.24) phaseLabel = 'Atrial Systole';
  else if (p >= 0.24 && p < 0.34) phaseLabel = 'Ventricular Systole';
  else if (p >= 0.34 && p < 0.56) phaseLabel = 'Ejection';
  return { atrial, ventricular, arterial, phaseLabel };
}

export function RealisticHeart3DView({
  initialBpm = 72,
  heightClass = 'h-[480px] sm:h-[560px]',
  onBpmChange,
  title = 'Human Heart 3D',
}: RealisticHeart3DViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const ecgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [bpm, setBpm] = useState(initialBpm);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState<VisualMode>('realistic');
  const [showFlow, setShowFlow] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : false));
  const [activeCam, setActiveCam] = useState<CamViewId>('anterior');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const [phaseLabel, setPhaseLabel] = useState('Diastole');
  const [atriaPct, setAtriaPct] = useState(0);
  const [ventPct, setVentPct] = useState(0);
  const [aortaPct, setAortaPct] = useState(0);

  const stateRef = useRef({
    bpm,
    playing,
    speed,
    mode,
    showFlow,
    showLabels,
    autoRotate,
    soundOn,
  });
  stateRef.current = { bpm, playing, speed, mode, showFlow, showLabels, autoRotate, soundOn };

  const audioCtxRef = useRef<AudioContext | null>(null);
  const camAnimRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_VIEWS.anterior.pos),
    target: new THREE.Vector3(...CAMERA_VIEWS.anterior.target),
  });

  // Sync external initialBpm updates
  useEffect(() => {
    setBpm((prev) => (Math.abs(prev - initialBpm) >= 1 ? Math.round(initialBpm) : prev));
  }, [initialBpm]);

  const handleBpmSelect = (next: number) => {
    const clamped = Math.max(35, Math.min(180, Math.round(next)));
    setBpm(clamped);
    onBpmChange?.(clamped);
  };

  const handleCamPreset = (camId: CamViewId) => {
    setActiveCam(camId);
    const v = CAMERA_VIEWS[camId];
    camAnimRef.current = {
      active: true,
      pos: new THREE.Vector3(...v.pos),
      target: new THREE.Vector3(...v.target),
    };
  };

  const toggleSound = () => {
    if (!soundOn) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        if (audioCtxRef.current.state === 'suspended') {
          void audioCtxRef.current.resume();
        }
        setSoundOn(true);
      } catch {
        setSoundOn(false);
      }
    } else {
      setSoundOn(false);
    }
  };

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Main Three.js & ECG Effect
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = Math.max(260, host.clientWidth || 640);
    const height = Math.max(300, host.clientHeight || 480);

    const safe = createSafeWebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setWebglError(`WebGL unavailable (${safe.reason}).`);
      return;
    }

    const renderer = safe.renderer;
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 80);
    camera.position.set(...CAMERA_VIEWS.anterior.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.4;
    controls.maxDistance = 9.5;
    controls.target.set(...CAMERA_VIEWS.anterior.target);
    controls.autoRotate = stateRef.current.autoRotate;
    controls.autoRotateSpeed = 0.7;

    // Dramatic medical-atlas 3-point lighting rig
    scene.add(new THREE.HemisphereLight(0xffebe8, 0x160f1a, 0.85));

    const key = new THREE.DirectionalLight(0xfff1eb, 2.75);
    key.position.set(4.5, 6.2, 5.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0x9bc4ff, 1.05);
    fill.position.set(-5.0, 2.0, 3.8);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xff6b82, 1.85);
    rim.position.set(-2.5, 4.0, -5.5);
    scene.add(rim);

    // Subtle dark pedestal glow plane
    const texSet = createMyocardiumTextures();
    const myoMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: texSet.map,
      bumpMap: texSet.bumpMap,
      bumpScale: 0.055,
      roughnessMap: texSet.roughnessMap,
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      transparent: false,
      opacity: 1,
    });

    const rightChamberMat = new THREE.MeshPhysicalMaterial({
      color: 0xc2929e,
      map: texSet.map,
      bumpMap: texSet.bumpMap,
      bumpScale: 0.05,
      roughnessMap: texSet.roughnessMap,
      roughness: 0.46,
      metalness: 0.05,
      clearcoat: 0.58,
      clearcoatRoughness: 0.26,
      transparent: false,
      opacity: 1,
    });

    const arteryMat = new THREE.MeshPhysicalMaterial({
      color: 0xb92b3a,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
    });

    const veinMat = new THREE.MeshPhysicalMaterial({
      color: 0x2f5f94,
      roughness: 0.38,
      metalness: 0.06,
      clearcoat: 0.5,
      clearcoatRoughness: 0.28,
    });

    const fatMat = new THREE.MeshStandardMaterial({
      color: 0xcfa45a,
      roughness: 0.68,
      metalness: 0.02,
    });

    const coronaryRedMat = new THREE.MeshStandardMaterial({
      color: 0xd93346,
      roughness: 0.32,
      metalness: 0.08,
    });

    const coronaryBlueMat = new THREE.MeshStandardMaterial({
      color: 0x3b76b8,
      roughness: 0.36,
      metalness: 0.08,
    });

    const innerGlowRedMat = new THREE.MeshBasicMaterial({
      color: 0xff4d6d,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });

    const innerGlowBlueMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });

    // Heart master assembly
    const heartRoot = new THREE.Group();
    scene.add(heartRoot);

    const ventGroup = new THREE.Group();
    const atriaGroup = new THREE.Group();
    const aortaGroup = new THREE.Group();
    heartRoot.add(ventGroup, atriaGroup, aortaGroup);

    // Sculpted Left Ventricle (tapered conical apex angled toward left-inferior-anterior)
    const lvGeo = new THREE.SphereGeometry(0.84, 48, 36);
    lvGeo.scale(0.84, 1.32, 0.78);
    {
      const pos = lvGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (y < 0) {
          const t = Math.min(1, -y / 1.12);
          const taper = 1 - t * 0.44;
          pos.setXYZ(i, x * taper + t * 0.24, y, z * taper + t * 0.08);
        }
      }
      pos.needsUpdate = true;
    }
    displaceOrganic(lvGeo, 0.035, 3.2, 1.3);
    const leftVent = new THREE.Mesh(lvGeo, myoMat);
    leftVent.position.set(0.28, -0.22, -0.02);
    leftVent.rotation.z = 0.22;
    leftVent.castShadow = true;
    leftVent.receiveShadow = true;
    ventGroup.add(leftVent);

    // Sculpted Right Ventricle (anterior crescentic pouch)
    const rvGeo = new THREE.SphereGeometry(0.74, 42, 32);
    rvGeo.scale(0.84, 1.16, 0.72);
    displaceOrganic(rvGeo, 0.032, 3.4, 4.7);
    const rightVent = new THREE.Mesh(rvGeo, rightChamberMat);
    rightVent.position.set(-0.28, -0.14, 0.2);
    rightVent.rotation.z = -0.16;
    rightVent.castShadow = true;
    ventGroup.add(rightVent);

    // Inner glowing chambers visible in Translucent (X-ray) mode
    const lvCore = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 20), innerGlowRedMat);
    lvCore.scale.set(0.72, 1.25, 0.68);
    lvCore.position.set(0.28, -0.22, 0.0);
    lvCore.rotation.z = 0.2;
    ventGroup.add(lvCore);

    const rvCore = new THREE.Mesh(new THREE.SphereGeometry(0.4, 20, 20), innerGlowBlueMat);
    rvCore.scale.set(0.74, 1.12, 0.62);
    rvCore.position.set(-0.28, -0.14, 0.16);
    ventGroup.add(rvCore);

    // Right Atrium & Auricle
    const raGeo = new THREE.SphereGeometry(0.48, 32, 24);
    raGeo.scale(0.95, 1.05, 0.9);
    displaceOrganic(raGeo, 0.028, 3.8, 7.1);
    const rightAtrium = new THREE.Mesh(raGeo, rightChamberMat);
    rightAtrium.position.set(-0.62, 0.44, 0.04);
    rightAtrium.castShadow = true;
    atriaGroup.add(rightAtrium);

    const raCore = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), innerGlowBlueMat);
    raCore.position.set(-0.62, 0.44, 0.04);
    atriaGroup.add(raCore);

    // Left Atrium & Auricle
    const laGeo = new THREE.SphereGeometry(0.46, 32, 24);
    laGeo.scale(1.06, 0.92, 0.92);
    displaceOrganic(laGeo, 0.026, 3.8, 9.2);
    const leftAtrium = new THREE.Mesh(laGeo, myoMat);
    leftAtrium.position.set(0.5, 0.56, -0.26);
    leftAtrium.castShadow = true;
    atriaGroup.add(leftAtrium);

    const laCore = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 16), innerGlowRedMat);
    laCore.position.set(0.5, 0.56, -0.26);
    atriaGroup.add(laCore);

    // Aortic Arch + 3 Major Superior Branches + Descending Aorta
    const aortaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.08, 0.42, 0.06),
      new THREE.Vector3(0.16, 1.08, 0.06),
      new THREE.Vector3(0.06, 1.48, -0.06),
      new THREE.Vector3(-0.18, 1.38, -0.34),
      new THREE.Vector3(-0.26, 0.55, -0.62),
      new THREE.Vector3(-0.2, -0.95, -0.66),
    ]);
    const aortaMesh = new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 56, 0.21, 18, false), arteryMat);
    aortaMesh.castShadow = true;
    aortaGroup.add(aortaMesh);

    const addBranch = (pts: THREE.Vector3[], radius: number, mat: THREE.Material, target: THREE.Group) => {
      const m = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, radius, 12, false),
        mat,
      );
      m.castShadow = true;
      target.add(m);
    };

    // Brachiocephalic trunk, left common carotid, left subclavian
    addBranch([new THREE.Vector3(0.12, 1.44, -0.04), new THREE.Vector3(0.02, 1.88, -0.02)], 0.085, arteryMat, aortaGroup);
    addBranch([new THREE.Vector3(-0.02, 1.46, -0.14), new THREE.Vector3(-0.08, 1.94, -0.12)], 0.068, arteryMat, aortaGroup);
    addBranch([new THREE.Vector3(-0.14, 1.4, -0.26), new THREE.Vector3(-0.24, 1.86, -0.26)], 0.065, arteryMat, aortaGroup);

    // Superior & Inferior Vena Cava
    addBranch([new THREE.Vector3(-0.74, 1.62, -0.14), new THREE.Vector3(-0.68, 0.9, -0.08), new THREE.Vector3(-0.62, 0.48, -0.02)], 0.17, veinMat, heartRoot);
    addBranch([new THREE.Vector3(-0.62, 0.36, -0.16), new THREE.Vector3(-0.56, -0.95, -0.32)], 0.17, veinMat, heartRoot);

    // Pulmonary Trunk bifurcating into Left & Right Pulmonary Arteries
    addBranch(
      [new THREE.Vector3(-0.22, 0.28, 0.44), new THREE.Vector3(-0.02, 0.88, 0.42), new THREE.Vector3(0.12, 1.02, 0.14)],
      0.165,
      veinMat,
      aortaGroup,
    );
    addBranch([new THREE.Vector3(0.12, 1.02, 0.14), new THREE.Vector3(0.95, 1.02, -0.08)], 0.11, veinMat, aortaGroup);
    addBranch([new THREE.Vector3(0.12, 1.02, 0.14), new THREE.Vector3(-0.88, 0.96, -0.2)], 0.105, veinMat, aortaGroup);

    // 4 Pulmonary Veins entering Left Atrium
    addBranch([new THREE.Vector3(1.12, 0.66, -0.28), new THREE.Vector3(0.56, 0.6, -0.28)], 0.075, arteryMat, atriaGroup);
    addBranch([new THREE.Vector3(1.06, 0.44, -0.44), new THREE.Vector3(0.56, 0.48, -0.36)], 0.072, arteryMat, atriaGroup);
    addBranch([new THREE.Vector3(-0.22, 0.66, -0.58), new THREE.Vector3(0.34, 0.6, -0.36)], 0.072, arteryMat, atriaGroup);
    addBranch([new THREE.Vector3(-0.18, 0.44, -0.62), new THREE.Vector3(0.34, 0.46, -0.42)], 0.068, arteryMat, atriaGroup);

    // Coronary arteries + cardiac veins + epicardial fat ridges hugging the surface
    const ladCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.14, 0.56, 0.36),
      new THREE.Vector3(0.06, 0.24, 0.68),
      new THREE.Vector3(0.16, -0.18, 0.66),
      new THREE.Vector3(0.28, -0.68, 0.46),
      new THREE.Vector3(0.36, -1.06, 0.18),
    ]);
    ventGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 32, 0.032, 8, false), coronaryRedMat));
    ventGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 26, 0.068, 8, false), fatMat));

    addBranch(
      [new THREE.Vector3(0.06, 0.24, 0.68), new THREE.Vector3(0.56, 0.08, 0.62), new THREE.Vector3(0.82, -0.32, 0.28)],
      0.024,
      coronaryRedMat,
      ventGroup,
    );
    addBranch(
      [new THREE.Vector3(-0.08, 0.48, 0.54), new THREE.Vector3(-0.56, 0.18, 0.54), new THREE.Vector3(-0.62, -0.38, 0.44)],
      0.024,
      coronaryRedMat,
      ventGroup,
    );
    addBranch(
      [new THREE.Vector3(0.12, 0.26, 0.7), new THREE.Vector3(0.22, -0.22, 0.67), new THREE.Vector3(0.34, -0.74, 0.46)],
      0.022,
      coronaryBlueMat,
      ventGroup,
    );

    // Blood Flow Particle Streams (Deoxygenated Blue + Oxygenated Red)
    const flowGroup = new THREE.Group();
    heartRoot.add(flowGroup);

    const bluePath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.74, 1.56, -0.14),
      new THREE.Vector3(-0.64, 0.54, 0.02),
      new THREE.Vector3(-0.34, -0.18, 0.22),
      new THREE.Vector3(-0.16, 0.42, 0.44),
      new THREE.Vector3(0.12, 1.0, 0.14),
      new THREE.Vector3(0.86, 1.02, -0.06),
    ]);
    const redPath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.06, 0.62, -0.28),
      new THREE.Vector3(0.48, 0.54, -0.24),
      new THREE.Vector3(0.28, -0.24, 0.04),
      new THREE.Vector3(0.12, 0.56, 0.06),
      new THREE.Vector3(0.08, 1.44, -0.06),
      new THREE.Vector3(-0.22, 1.15, -0.42),
      new THREE.Vector3(-0.2, -0.88, -0.66),
    ]);

    const PARTICLE_COUNT = 34;
    const pGeo = new THREE.SphereGeometry(0.042, 8, 8);
    const bluePMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
    const redPMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

    const blueParticles: Array<{ mesh: THREE.Mesh; offset: number }> = [];
    const redParticles: Array<{ mesh: THREE.Mesh; offset: number }> = [];

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const bm = new THREE.Mesh(pGeo, bluePMat);
      flowGroup.add(bm);
      blueParticles.push({ mesh: bm, offset: i / PARTICLE_COUNT });

      const rm = new THREE.Mesh(pGeo, redPMat);
      flowGroup.add(rm);
      redParticles.push({ mesh: rm, offset: i / PARTICLE_COUNT });
    }

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      if (!host) return;
      const w = Math.max(260, host.clientWidth);
      const h = Math.max(300, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    ro.observe(host);

    const detachCtx = attachWebGLContextListeners(
      renderer.domElement,
      () => setWebglError('WebGL context lost.'),
      () => setWebglError(null),
    );

    // Web Audio Lub-Dub synthesizer
    const playHeartThump = (freq: number, gainPeak: number, dur: number) => {
      const ctx = audioCtxRef.current;
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.48, now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    };

    // ECG Lead II rolling buffer
    const ecgBuffer = new Float32Array(220);
    let ecgHead = 0;

    let cyclePhase = 0;
    let lastTime = performance.now();
    let lastUiUpdate = 0;
    let firedLub = false;
    let firedDub = false;
    let rafId = 0;
    const proj = new THREE.Vector3();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = stateRef.current;
      controls.autoRotate = s.autoRotate && !camAnimRef.current.active;

      if (camAnimRef.current.active) {
        camera.position.lerp(camAnimRef.current.pos, 0.12);
        controls.target.lerp(camAnimRef.current.target, 0.12);
        if (camera.position.distanceTo(camAnimRef.current.pos) < 0.04) {
          camAnimRef.current.active = false;
        }
      }
      controls.update();

      // Advance cardiac cycle phase
      if (s.playing) {
        const prevPhase = cyclePhase;
        cyclePhase = (cyclePhase + dt * (s.bpm / 60) * s.speed) % 1;
        if (cyclePhase < prevPhase) {
          firedLub = false;
          firedDub = false;
        }
        if (s.soundOn) {
          if (!firedLub && cyclePhase >= 0.25) {
            firedLub = true;
            playHeartThump(68, 0.22, 0.14);
          }
          if (!firedDub && cyclePhase >= 0.54) {
            firedDub = true;
            playHeartThump(86, 0.15, 0.1);
          }
        }

        // Push ECG sample
        ecgBuffer[ecgHead] = sampleEcgLeadII(cyclePhase);
        ecgHead = (ecgHead + 1) % ecgBuffer.length;
      }

      const mech = sampleCardiacMechanics(cyclePhase);

      // Realistic physiological squeezing + slight wringing torsion
      atriaGroup.scale.set(
        1 - mech.atrial * 0.095,
        1 - mech.atrial * 0.075,
        1 - mech.atrial * 0.09,
      );
      ventGroup.scale.set(
        1 - mech.ventricular * 0.105,
        1 - mech.ventricular * 0.06,
        1 - mech.ventricular * 0.095,
      );
      ventGroup.rotation.y = mech.ventricular * 0.085;
      aortaGroup.scale.setScalar(1 + mech.arterial * 0.042);

      // Visual mode toggle (Realistic vs Translucent X-Ray)
      const isXray = s.mode === 'xray';
      myoMat.transparent = isXray;
      myoMat.opacity = isXray ? 0.34 : 1;
      myoMat.depthWrite = !isXray;
      rightChamberMat.transparent = isXray;
      rightChamberMat.opacity = isXray ? 0.3 : 1;
      rightChamberMat.depthWrite = !isXray;
      innerGlowRedMat.opacity = isXray ? 0.52 + mech.ventricular * 0.22 : 0;
      innerGlowBlueMat.opacity = isXray ? 0.48 + mech.atrial * 0.22 : 0;

      // Animated Blood Flow Particles
      flowGroup.visible = s.showFlow;
      if (s.showFlow) {
        const flowSpeed = s.playing ? (s.bpm / 72) * 0.32 * s.speed : 0;
        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const bp = blueParticles[i];
          const rp = redParticles[i];
          bp.offset = (bp.offset + dt * flowSpeed) % 1;
          rp.offset = (rp.offset + dt * flowSpeed) % 1;
          bluePath.getPointAt(bp.offset, bp.mesh.position);
          redPath.getPointAt(rp.offset, rp.mesh.position);
        }
      }

      renderer.render(scene, camera);

      // Update projected 3D labels
      const cw = host.clientWidth || width;
      const ch = host.clientHeight || height;
      for (const lbl of ANAT_LABELS) {
        const el = labelRefs.current[lbl.id];
        if (!el) continue;
        if (!s.showLabels) {
          el.style.opacity = '0';
          continue;
        }
        proj.copy(lbl.anchor).applyMatrix4(heartRoot.matrixWorld).project(camera);
        if (proj.z < -1 || proj.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        const x = (proj.x * 0.5 + 0.5) * cw;
        const y = (-proj.y * 0.5 + 0.5) * ch;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.style.opacity = '1';
      }

      // Render ECG Lead II Oscilloscope
      const ecgCanvas = ecgCanvasRef.current;
      if (ecgCanvas) {
        const eCtx = ecgCanvas.getContext('2d');
        if (eCtx) {
          const ew = ecgCanvas.width;
          const eh = ecgCanvas.height;
          eCtx.clearRect(0, 0, ew, eh);
          eCtx.fillStyle = 'rgba(4, 10, 8, 0.85)';
          eCtx.fillRect(0, 0, ew, eh);

          // Grid lines
          eCtx.strokeStyle = 'rgba(16, 185, 129, 0.12)';
          eCtx.lineWidth = 1;
          for (let gx = 0; gx < ew; gx += 22) {
            eCtx.beginPath();
            eCtx.moveTo(gx, 0);
            eCtx.lineTo(gx, eh);
            eCtx.stroke();
          }
          eCtx.beginPath();
          eCtx.moveTo(0, eh * 0.68);
          eCtx.lineTo(ew, eh * 0.68);
          eCtx.stroke();

          // Trace
          eCtx.strokeStyle = '#34d399';
          eCtx.lineWidth = 1.8;
          eCtx.beginPath();
          for (let i = 0; i < ecgBuffer.length; i++) {
            const idx = (ecgHead + i) % ecgBuffer.length;
            const x = (i / (ecgBuffer.length - 1)) * ew;
            const y = eh * 0.68 - ecgBuffer[idx] * eh * 0.54;
            if (i === 0) eCtx.moveTo(x, y);
            else eCtx.lineTo(x, y);
          }
          eCtx.stroke();
        }
      }

      // Throttle React bar updates (~12 fps)
      if (now - lastUiUpdate > 85) {
        lastUiUpdate = now;
        setPhaseLabel(mech.phaseLabel);
        setAtriaPct(Math.round(mech.atrial * 100));
        setVentPct(Math.round(mech.ventricular * 100));
        setAortaPct(Math.round(mech.arterial * 100));
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      detachCtx();
      controls.dispose();
      env.dispose();
      texSet.map.dispose();
      texSet.bumpMap.dispose();
      texSet.roughnessMap.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry?.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m?.dispose();
        }
      });
      disposeSafeWebGLRenderer(renderer, host);
    };
  }, []);

  return (
    <div
      className={`w-full overflow-hidden text-[#eef1f5] select-none ${
        isFullscreen
          ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
          : `relative ${heightClass} rounded-2xl border border-white/10`
      }`}
      style={{
        background: 'radial-gradient(circle at 50% 44%, #1a0f14 0%, #0b0a10 44%, #040508 100%)',
      }}
    >
      {/* 3D WebGL Host */}
      <div ref={hostRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* 3D Projected Anatomical Labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {ANAT_LABELS.map((lbl) => (
          <div
            key={lbl.id}
            ref={(el) => {
              labelRefs.current[lbl.id] = el;
            }}
            style={{ opacity: 0, transform: 'translate(-50%, -50%)' }}
            className="absolute flex items-center gap-1.5 whitespace-nowrap transition-opacity duration-150"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                lbl.tone === 'blue'
                  ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
                  : 'bg-rose-400 shadow-[0_0_8px_#f43f5e]'
              }`}
            />
            <span className="px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md border border-white/15 text-[10px] font-medium text-slate-100">
              {lbl.text}
            </span>
          </div>
        ))}
      </div>

      {/* WebGL Error */}
      {webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#09070c]/95 p-6 text-center">
          <div className="rounded-xl border border-white/15 bg-black/60 px-5 py-4 max-w-xs text-xs text-slate-300">
            {webglError}
          </div>
        </div>
      )}

      {/* Top Left Header */}
      <div className="absolute top-3 left-3 z-20 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 px-3 py-2 flex items-center gap-2.5">
        <div className="w-7 h-7 rounded-lg bg-rose-500/20 border border-rose-400/35 flex items-center justify-center text-rose-400">
          <Activity className="w-4 h-4" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-white">{title}</span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-400/25">
              {phaseLabel}
            </span>
          </div>
          <p className="text-[10px] text-slate-400 hidden sm:block">
            Drag to orbit · Scroll to zoom · Synchronized ECG &amp; blood flow
          </p>
        </div>
      </div>

      {/* Top Right Quick Actions */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleSound}
          className={`rounded-xl px-2.5 py-2 text-[11px] font-medium border backdrop-blur-md inline-flex items-center gap-1.5 transition-colors ${
            soundOn
              ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
              : 'bg-black/60 border-white/10 text-slate-300 hover:bg-white/10'
          }`}
          title="Toggle Lub-Dub Heartbeat Audio"
        >
          {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{soundOn ? 'Audio On' : 'Audio Off'}</span>
        </button>
        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          className={`rounded-xl px-2.5 py-2 text-[11px] font-medium border backdrop-blur-md inline-flex items-center gap-1.5 transition-colors ${
            panelOpen
              ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
              : 'bg-black/60 border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          {panelOpen ? <X className="w-3.5 h-3.5" /> : <SlidersHorizontal className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">Controls</span>
        </button>
        <button
          type="button"
          onClick={() => setIsFullscreen((v) => !v)}
          title={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
          className={`rounded-xl px-2.5 py-2 text-[11px] font-medium border backdrop-blur-md inline-flex items-center gap-1.5 transition-colors ${
            isFullscreen
              ? 'bg-white border-white text-black'
              : 'bg-black/60 border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Collapsible Controls Drawer */}
      {panelOpen && (
        <aside className="absolute top-14 right-3 z-20 w-60 sm:w-64 max-h-[calc(100%-4.5rem)] overflow-y-auto rounded-2xl bg-[#0c0d14]/88 backdrop-blur-xl border border-white/10 p-3.5 space-y-3.5 text-xs">
          {/* BPM */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Heart Rate
              </span>
              <span className="font-mono font-semibold text-white tabular-nums">{bpm} BPM</span>
            </div>
            <input
              type="range"
              min={35}
              max={180}
              step={1}
              value={bpm}
              onChange={(e) => handleBpmSelect(Number(e.target.value))}
              className="w-full accent-rose-500"
            />
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['Rest', 60],
                  ['Normal', 72],
                  ['Jog', 115],
                  ['Sprint', 155],
                ] as const
              ).map(([label, val]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => handleBpmSelect(val)}
                  className={`py-1 rounded-lg border text-[10px] font-medium ${
                    Math.abs(bpm - val) <= 2
                      ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Motion */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Motion
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className={`flex-1 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1 ${
                  playing
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              {[0.25, 0.5, 1].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={`px-2 py-1.5 rounded-lg border text-[10px] font-medium ${
                    speed === sp
                      ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                      : 'bg-white/5 border-white/10 text-slate-300'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          {/* Visual Modes */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Visual Mode
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMode('realistic')}
                className={`py-1.5 rounded-lg border text-[10.5px] font-medium ${
                  mode === 'realistic'
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                Realistic
              </button>
              <button
                type="button"
                onClick={() => setMode('xray')}
                className={`py-1.5 rounded-lg border text-[10.5px] font-medium ${
                  mode === 'xray'
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                Translucent
              </button>
              <button
                type="button"
                onClick={() => setShowFlow((v) => !v)}
                className={`py-1.5 rounded-lg border text-[10.5px] font-medium ${
                  showFlow
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                Blood Flow
              </button>
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                className={`py-1.5 rounded-lg border text-[10.5px] font-medium ${
                  showLabels
                    ? 'bg-sky-500/25 border-sky-400/50 text-sky-100'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                Labels
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`w-full py-1.5 rounded-lg border text-[10.5px] font-medium ${
                autoRotate
                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-100'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              Auto-Rotate: {autoRotate ? 'On' : 'Off'}
            </button>
          </div>

          {/* Camera Views */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Camera View
            </span>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['anterior', 'Front'],
                  ['posterior', 'Back'],
                  ['left', 'Left'],
                  ['superior', 'Top'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleCamPreset(id)}
                  className={`py-1 rounded-lg border text-[10px] font-medium ${
                    activeCam === id
                      ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                      : 'bg-white/5 border-white/10 text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Contraction Telemetry Bars */}
          <div className="pt-2 border-t border-white/10 space-y-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Contraction
            </span>
            <div className="space-y-1.5 text-[10px]">
              <div>
                <div className="flex justify-between text-slate-400 mb-0.5">
                  <span>Atrial Systole</span>
                  <span className="tabular-nums text-slate-200">{atriaPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-amber-400 rounded-full" style={{ width: `${atriaPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-400 mb-0.5">
                  <span>Ventricular Systole</span>
                  <span className="tabular-nums text-slate-200">{ventPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-rose-500 rounded-full" style={{ width: `${ventPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-400 mb-0.5">
                  <span>Arterial Pulse</span>
                  <span className="tabular-nums text-slate-200">{aortaPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-sky-400 rounded-full" style={{ width: `${aortaPct}%` }} />
                </div>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Bottom Left Live ECG Lead II Oscilloscope */}
      <div className="absolute bottom-3 left-3 z-20 rounded-xl bg-black/70 backdrop-blur-md border border-white/10 px-2.5 py-2 w-[210px] sm:w-[250px]">
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              ECG Lead II
            </span>
          </div>
          <span className="text-[10px] font-mono text-emerald-300 tabular-nums">{bpm} BPM</span>
        </div>
        <canvas
          ref={ecgCanvasRef}
          width={240}
          height={48}
          className="w-full h-11 block rounded-md border border-white/10"
        />
      </div>

      {/* Bottom Right Flow Legend */}
      <div className="hidden md:flex absolute bottom-12 right-3 z-10 items-center gap-3 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 px-3 py-1.5 text-[10px] text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8]" />
          Deoxygenated
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_6px_#fb7185]" />
          Oxygenated
        </span>
      </div>

      <ViewportFullscreenHud
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((v) => !v)}
        showFullscreenButton={false}
        toolsPositionClass="bottom-3 right-3"
        title="Heart Adjustments & Tools"
        showLabels={showLabels}
        onToggleLabels={() => setShowLabels((v) => !v)}
        autoRotate={autoRotate}
        onToggleAutoRotate={() => setAutoRotate((v) => !v)}
        onResetView={() => handleCamPreset('anterior')}
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-300">
            <span>Heart Rate</span>
            <span className="font-mono text-white">{bpm} BPM</span>
          </div>
          <input
            type="range"
            min={35}
            max={180}
            value={bpm}
            onChange={(e) => handleBpmSelect(Number(e.target.value))}
            className="w-full accent-rose-500"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
              playing ? 'border-rose-400/50 bg-rose-500/25 text-white' : 'border-white/15 bg-white/5 text-zinc-200'
            }`}
          >
            {playing ? 'Pause Beat' : 'Resume Beat'}
          </button>
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'realistic' ? 'xray' : 'realistic'))}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
              mode === 'xray' ? 'border-sky-400/50 bg-sky-500/25 text-white' : 'border-white/15 bg-white/5 text-zinc-200'
            }`}
          >
            {mode === 'xray' ? 'Solid Mode' : 'Translucent'}
          </button>
          <button
            type="button"
            onClick={() => setShowFlow((v) => !v)}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
              showFlow ? 'border-rose-400/50 bg-rose-500/25 text-white' : 'border-white/15 bg-white/5 text-zinc-200'
            }`}
          >
            Blood Flow
          </button>
          <button
            type="button"
            onClick={toggleSound}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
              soundOn ? 'border-emerald-400/50 bg-emerald-500/25 text-white' : 'border-white/15 bg-white/5 text-zinc-200'
            }`}
          >
            {soundOn ? 'Audio On' : 'Audio Off'}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {[0.25, 0.5, 1].map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => setSpeed(sp)}
              className={`rounded-lg border py-1 text-[10px] font-mono ${
                speed === sp ? 'border-white/50 bg-white text-black font-semibold' : 'border-white/15 bg-white/5 text-zinc-200'
              }`}
            >
              {sp}x
            </button>
          ))}
        </div>
      </ViewportFullscreenHud>
    </div>
  );
}
