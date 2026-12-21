import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Compass,
  Eye,
  Hand,
  Keyboard,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Trophy,
  AlertTriangle,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { generateVrMission, type VrMissionData } from '../../lib/nextGenClient';
import { recordVerifiedProgressEvent } from '../../lib/progressTracker';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';

interface VrEnvDef {
  id: string;
  name: string;
  category: string;
  summary: string;
  objects: Array<{
    id: string;
    name: string;
    detail: string;
    shape: 'box' | 'sphere' | 'cylinder' | 'torus' | 'cone' | 'icosahedron';
    pos: [number, number, number];
    scale: [number, number, number];
    shade: number;
    animate?: 'spin' | 'orbit' | 'bob';
  }>;
}

const VR_ENVIRONMENTS: VrEnvDef[] = [
  {
    id: 'virtual_classroom',
    name: 'Virtual Classroom',
    category: 'General',
    summary: 'Spatial lecture hall with interactive podium, projection monolith, and acoustic geometry.',
    objects: [
      { id: 'board', name: 'Holographic Lecture Board', detail: 'Primary visual display plane for spatial equations and diagrams.', shape: 'box', pos: [0, 1.3, -2.5], scale: [4.2, 2.0, 0.14], shade: 0xe4e4e7 },
      { id: 'podium', name: 'Instructor Podium', detail: 'Interactive control desk anchoring classroom demonstrations.', shape: 'box', pos: [0, 0.45, -1.1], scale: [0.9, 0.9, 0.6], shade: 0x71717a },
      { id: 'globe', name: 'Classroom Reference Sphere', detail: 'Rotating demonstration globe for geography and astronomy lessons.', shape: 'sphere', pos: [1.5, 1.0, -1.0], scale: [0.45, 0.45, 0.45], shade: 0xd4d4d8, animate: 'spin' },
      { id: 'desk_l', name: 'Student Desk Cluster A', detail: 'Collaborative learner station with clear sightline to the board.', shape: 'box', pos: [-1.4, 0.3, 1.2], scale: [1.2, 0.6, 0.8], shade: 0x3f3f46 },
      { id: 'desk_r', name: 'Student Desk Cluster B', detail: 'Collaborative learner station for peer discussion.', shape: 'box', pos: [1.4, 0.3, 1.2], scale: [1.2, 0.6, 0.8], shade: 0x3f3f46 },
    ],
  },
  {
    id: 'science_lab',
    name: 'Virtual Science Lab',
    category: 'Science',
    summary: 'Optical bench, containment chambers, and precision measurement cylinders.',
    objects: [
      { id: 'bench', name: 'Optical Lab Bench', detail: 'Vibration-damped surface for precision physics and chemistry setups.', shape: 'box', pos: [0, 0.25, 0], scale: [4.2, 0.5, 1.8], shade: 0x27272a },
      { id: 'flask_a', name: 'Reaction Vessel A', detail: 'Graduated borosilicate column for volumetric synthesis.', shape: 'cylinder', pos: [-1.1, 1.0, 0], scale: [0.4, 1.0, 0.4], shade: 0xe4e4e7, animate: 'bob' },
      { id: 'prism', name: 'Refraction Prism', detail: 'Disperses incident monochromatic beams into angular spectra.', shape: 'cone', pos: [0, 1.0, 0], scale: [0.55, 0.95, 0.55], shade: 0xffffff, animate: 'spin' },
      { id: 'coil', name: 'Induction Solenoid', detail: 'Generates uniform axial magnetic field for electromagnetism trials.', shape: 'torus', pos: [1.2, 1.05, 0], scale: [0.5, 0.5, 0.5], shade: 0xa1a1aa, animate: 'spin' },
    ],
  },
  {
    id: 'historical_agora',
    name: 'Historical Agora',
    category: 'History',
    summary: 'Classical marble colonnade and amphitheater platform illustrating ancient civic architecture.',
    objects: [
      { id: 'stylobate', name: 'Stepped Stylobate Base', detail: 'Elevated stone foundation supporting classical Doric columns.', shape: 'box', pos: [0, 0.15, 0], scale: [4.8, 0.3, 3.6], shade: 0x52525b },
      { id: 'col_1', name: 'West Doric Column', detail: 'Load-bearing fluted column transferring entablature weight downward.', shape: 'cylinder', pos: [-1.8, 1.4, -1.2], scale: [0.32, 2.2, 0.32], shade: 0xe4e4e7 },
      { id: 'col_2', name: 'East Doric Column', detail: 'Symmetrical column framing the civic assembly space.', shape: 'cylinder', pos: [1.8, 1.4, -1.2], scale: [0.32, 2.2, 0.32], shade: 0xe4e4e7 },
      { id: 'pediment', name: 'Entablature Architrave', detail: 'Horizontal lintel beam spanning the column capitals.', shape: 'box', pos: [0, 2.6, -1.2], scale: [4.2, 0.35, 0.6], shade: 0xd4d4d8 },
      { id: 'rostrum', name: 'Orator Rostrum', detail: 'Central stone speaking platform used in public assemblies.', shape: 'cylinder', pos: [0, 0.6, 0.9], scale: [0.75, 0.6, 0.75], shade: 0xa1a1aa },
    ],
  },
  {
    id: 'space_exploration',
    name: 'Space Exploration',
    category: 'Astronomy',
    summary: 'Orbital mechanics observatory with central star, ringed gas giant, and orbiting satellite.',
    objects: [
      { id: 'star', name: 'Primary Star Core', detail: 'Gravitational center driving Keplerian elliptical orbits.', shape: 'sphere', pos: [0, 1.0, 0], scale: [0.95, 0.95, 0.95], shade: 0xffffff, animate: 'spin' },
      { id: 'planet_1', name: 'Inner Rocky Planet', detail: 'High orbital velocity body subject to stronger solar gravity.', shape: 'sphere', pos: [1.9, 1.0, 0], scale: [0.32, 0.32, 0.32], shade: 0xa1a1aa, animate: 'orbit' },
      { id: 'planet_2', name: 'Outer Ringed Giant', detail: 'Massive outer world stabilized by icy equatorial ring plane.', shape: 'sphere', pos: [-2.8, 1.1, 0.9], scale: [0.55, 0.55, 0.55], shade: 0xd4d4d8, animate: 'orbit' },
      { id: 'ring', name: 'Planetary Ring Belt', detail: 'Coplanar ice and silicate particles orbiting within the Roche limit.', shape: 'torus', pos: [0, 1.0, 0], scale: [2.2, 2.2, 0.15], shade: 0x52525b },
    ],
  },
  {
    id: 'human_anatomy',
    name: 'Human Anatomy',
    category: 'Biology',
    summary: 'Spatial anatomical torso model showcasing thoracic chambers, spine axis, and vascular rings.',
    objects: [
      { id: 'spine', name: 'Vertebral Column Axis', detail: 'Segmented dorsal support housing the central spinal cord.', shape: 'cylinder', pos: [0, 1.2, -0.6], scale: [0.24, 2.6, 0.24], shade: 0xa1a1aa },
      { id: 'heart', name: 'Four-Chambered Heart', detail: 'Muscular pump driving pulmonary and systemic circulation.', shape: 'icosahedron', pos: [-0.25, 1.45, 0.25], scale: [0.52, 0.62, 0.48], shade: 0xffffff, animate: 'bob' },
      { id: 'lung_l', name: 'Left Lung Lobe', detail: 'Two-lobed respiratory organ optimized for alveolar gas exchange.', shape: 'sphere', pos: [-0.9, 1.45, 0], scale: [0.45, 0.85, 0.45], shade: 0x71717a },
      { id: 'lung_r', name: 'Right Lung Lobe', detail: 'Three-lobed respiratory chamber flanking the mediastinum.', shape: 'sphere', pos: [0.85, 1.45, 0], scale: [0.48, 0.88, 0.45], shade: 0x71717a },
      { id: 'aorta', name: 'Aortic Arch Loop', detail: 'Major systemic artery distributing oxygenated blood from the left ventricle.', shape: 'torus', pos: [-0.1, 2.0, 0.2], scale: [0.35, 0.35, 0.35], shade: 0xe4e4e7 },
    ],
  },
  {
    id: 'chemistry_chamber',
    name: 'Virtual Chemistry',
    category: 'Chemistry',
    summary: 'Crystalline lattice and tetrahedral molecular bond simulator.',
    objects: [
      { id: 'carbon', name: 'Central Carbon Atom (sp³)', detail: 'Tetravalent core forming 109.5° covalent bonds.', shape: 'sphere', pos: [0, 1.2, 0], scale: [0.6, 0.6, 0.6], shade: 0xffffff },
      { id: 'ligand_1', name: 'Apical Ligand 1', detail: 'Top tetrahedral substituent along the vertical symmetry axis.', shape: 'sphere', pos: [0, 2.35, 0], scale: [0.35, 0.35, 0.35], shade: 0xa1a1aa, animate: 'bob' },
      { id: 'ligand_2', name: 'Basal Ligand 2', detail: 'Equatorial covalent bond partner positioned at 109.5°.', shape: 'sphere', pos: [1.05, 0.65, 0.5], scale: [0.35, 0.35, 0.35], shade: 0xd4d4d8 },
      { id: 'ligand_3', name: 'Basal Ligand 3', detail: 'Equatorial covalent bond partner maintaining VSEPR equilibrium.', shape: 'sphere', pos: [-1.05, 0.65, 0.5], scale: [0.35, 0.35, 0.35], shade: 0xd4d4d8 },
      { id: 'orbital', name: 'Molecular Orbital Shell', detail: 'Delocalized probability density surface enclosing bonding electrons.', shape: 'torus', pos: [0, 1.2, 0], scale: [1.3, 1.3, 0.2], shade: 0x52525b, animate: 'spin' },
    ],
  },
  {
    id: 'physics_arena',
    name: 'Physics Simulations',
    category: 'Physics',
    summary: 'Harmonic oscillator, gyroscope ring, and conservation-of-momentum apparatus.',
    objects: [
      { id: 'frame', name: 'Rigid Support Gantry', detail: 'Zero-deflection reference frame for harmonic pendulum trials.', shape: 'box', pos: [0, 2.4, 0], scale: [3.0, 0.2, 0.4], shade: 0x52525b },
      { id: 'bob_1', name: 'Harmonic Mass Bob', detail: 'Oscillating inertial mass demonstrating T = 2π√(L/g).', shape: 'sphere', pos: [-0.8, 1.0, 0], scale: [0.45, 0.45, 0.45], shade: 0xffffff, animate: 'bob' },
      { id: 'gyro', name: 'Angular Momentum Gyroscope', detail: 'Spinning rotor resisting external torque via L = Iω.', shape: 'torus', pos: [1.0, 1.15, 0], scale: [0.65, 0.65, 0.25], shade: 0xe4e4e7, animate: 'spin' },
      { id: 'base', name: 'Calibration Track', detail: 'Metric scale rail for velocity and impulse measurements.', shape: 'box', pos: [0, 0.12, 0], scale: [4.0, 0.24, 1.2], shade: 0x27272a },
    ],
  },
  {
    id: 'math_studio',
    name: 'Mathematics Visualization',
    category: 'Mathematics',
    summary: '3D geometric solids, polyhedral duality, and coordinate reference planes.',
    objects: [
      { id: 'ico', name: 'Regular Icosahedron', detail: 'Platonic solid with 20 equilateral triangular faces and Euler χ = 2.', shape: 'icosahedron', pos: [0, 1.35, 0], scale: [0.95, 0.95, 0.95], shade: 0xffffff, animate: 'spin' },
      { id: 'torus_knot', name: 'Topological Torus', detail: 'Genus-1 orientable surface with Euler characteristic χ = 0.', shape: 'torus', pos: [-1.8, 1.2, 0.2], scale: [0.65, 0.65, 0.3], shade: 0xd4d4d8, animate: 'spin' },
      { id: 'cone_sec', name: 'Conic Section Cone', detail: 'Generates circles, ellipses, parabolas, and hyperbolas upon planar slicing.', shape: 'cone', pos: [1.8, 1.15, 0.2], scale: [0.65, 1.3, 0.65], shade: 0xa1a1aa },
    ],
  },
  {
    id: 'engineering_workshop',
    name: 'Engineering Workshop',
    category: 'Engineering',
    summary: 'Turbine rotor assembly, bearing housing, and structural load truss.',
    objects: [
      { id: 'shaft', name: 'Central Drive Shaft', detail: 'Transmits rotational torque T = P/ω across coupled stages.', shape: 'cylinder', pos: [0, 1.1, 0], scale: [0.28, 2.8, 0.28], shade: 0xa1a1aa, animate: 'spin' },
      { id: 'rotor', name: 'Turbine Impeller Ring', detail: 'High-inertia rotor stage converting fluid flow into mechanical work.', shape: 'torus', pos: [0, 1.2, 0], scale: [1.0, 1.0, 0.3], shade: 0xffffff, animate: 'spin' },
      { id: 'housing', name: 'Bearing Block Base', detail: 'Machined cast housing supporting radial and axial shaft loads.', shape: 'box', pos: [0, 0.35, 0], scale: [2.6, 0.6, 1.4], shade: 0x3f3f46 },
    ],
  },
  {
    id: 'robotics_arena',
    name: 'Robotics Experimentation',
    category: 'Robotics',
    summary: 'Autonomous rover chassis, LiDAR turret, and articulated manipulator arm.',
    objects: [
      { id: 'chassis', name: 'Autonomous Rover Chassis', detail: 'Differential-drive aluminum platform housing battery and MCU.', shape: 'box', pos: [0, 0.55, 0], scale: [2.1, 0.55, 1.4], shade: 0x52525b },
      { id: 'lidar', name: '360° LiDAR Sensor Turret', detail: 'Time-of-flight laser scanner constructing SLAM occupancy maps.', shape: 'cylinder', pos: [0, 1.15, 0], scale: [0.42, 0.45, 0.42], shade: 0xffffff, animate: 'spin' },
      { id: 'wheel_fl', name: 'Drive Wheel Assembly', detail: 'Encoder-equipped traction wheel for closed-loop odometry.', shape: 'cylinder', pos: [-1.15, 0.4, 0.6], scale: [0.38, 0.25, 0.38], shade: 0xd4d4d8 },
      { id: 'target', name: 'Navigation Waypoint Beacon', detail: 'Spatial obstacle / goal marker used for path-planning calibration.', shape: 'cone', pos: [2.0, 0.75, -1.2], scale: [0.45, 1.1, 0.45], shade: 0xa1a1aa, animate: 'bob' },
    ],
  },
];

function createPrimitive(shape: VrEnvDef['objects'][number]['shape']): THREE.BufferGeometry {
  switch (shape) {
    case 'sphere':
      return new THREE.SphereGeometry(0.65, 28, 20);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
    case 'torus':
      return new THREE.TorusGeometry(0.7, 0.18, 16, 40);
    case 'cone':
      return new THREE.ConeGeometry(0.6, 1.1, 24);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(0.65, 0);
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

export function VRExperienceLabView() {
  const { activeUid, awardXp } = useStudy();

  const [activeEnvId, setActiveEnvId] = useState<string>(VR_ENVIRONMENTS[0].id);
  const activeEnv = useMemo(
    () => VR_ENVIRONMENTS.find((e) => e.id === activeEnvId) || VR_ENVIRONMENTS[0],
    [activeEnvId],
  );

  const [playing, setPlaying] = useState(true);
  const [selectedObjId, setSelectedObjId] = useState<string | null>(null);
  const [xrSupported, setXrSupported] = useState<boolean | null>(null);
  const [xrSessionActive, setXrSessionActive] = useState(false);
  const [xrStatusMsg, setXrStatusMsg] = useState<string | null>(null);

  // Camera Hand-Gesture Recognition (Permission-Gated)
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [gestureError, setGestureError] = useState<string | null>(null);
  const [gestureSensitivity, setGestureSensitivity] = useState(50);
  const [detectedGesture, setDetectedGesture] = useState<string>('Idle (No gesture)');
  const [calibratedBaseline, setCalibratedBaseline] = useState(12);

  // AI Gamified VR Missions
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [mission, setMission] = useState<VrMissionData | null>(null);
  const [missionLoading, setMissionLoading] = useState(false);
  const [missionError, setMissionError] = useState<string | null>(null);
  const [checkedObjectives, setCheckedObjectives] = useState<Record<string, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [missionSubmitted, setMissionSubmitted] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [webglRetryNonce, setWebglRetryNonce] = useState(0);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rootGroupRef = useRef<THREE.Group | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stateRef = useRef({ playing, selectedObjId, rotVelY: 0, rotVelX: 0, zoomDelta: 0 });
  stateRef.current.playing = playing;
  stateRef.current.selectedObjId = selectedObjId;

  // Honest WebXR detection
  useEffect(() => {
    let mounted = true;
    const xr = (navigator as unknown as { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (!xr?.isSessionSupported) {
      setXrSupported(false);
      return;
    }
    xr.isSessionSupported('immersive-vr')
      .then((ok) => {
        if (mounted) setXrSupported(Boolean(ok));
      })
      .catch(() => {
        if (mounted) setXrSupported(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Track real elapsed seconds in VR lab
  useEffect(() => {
    const id = window.setInterval(() => setSessionSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeEnvId]);

  // Keyboard navigation fallback (Arrows rotate, +/- zoom, Space pause/play, R reset)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'ArrowLeft') {
        if (rootGroupRef.current) rootGroupRef.current.rotation.y -= 0.14;
      } else if (e.code === 'ArrowRight') {
        if (rootGroupRef.current) rootGroupRef.current.rotation.y += 0.14;
      } else if (e.code === 'ArrowUp') {
        if (cameraRef.current) cameraRef.current.position.y = Math.min(7, cameraRef.current.position.y + 0.25);
      } else if (e.code === 'ArrowDown') {
        if (cameraRef.current) cameraRef.current.position.y = Math.max(0.6, cameraRef.current.position.y - 0.25);
      } else if (e.key === '+' || e.key === '=') {
        if (cameraRef.current) cameraRef.current.position.z = Math.max(2.2, cameraRef.current.position.z - 0.4);
      } else if (e.key === '-') {
        if (cameraRef.current) cameraRef.current.position.z = Math.min(12, cameraRef.current.position.z + 0.4);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'r') {
        if (cameraRef.current && controlsRef.current) {
          cameraRef.current.position.set(0, 2.5, 6.2);
          controlsRef.current.target.set(0, 1.0, 0);
          controlsRef.current.update();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Build Three.js VR / 3D Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const safe = createSafeWebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setWebglError(safe.reason);
      return;
    }
    setWebglError(null);

    const renderer = safe.renderer;
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.xr.enabled = true;
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    scene.fog = new THREE.Fog(0x050505, 10, 24);

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setWebglError('WebGL context lost in browser GPU process.'),
      () => setWebglError(null),
    );

    const camera = new THREE.PerspectiveCamera(
      55,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      60,
    );
    camera.position.set(0, 2.5, 6.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 1.0, 0);
    controls.minDistance = 2.0;
    controls.maxDistance = 14;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x181818, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(4, 8, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xd4d4d8, 0.9);
    fill.position.set(-5, 4, -4);
    scene.add(fill);

    const grid = new THREE.GridHelper(18, 36, 0x3f3f46, 0x181818);
    scene.add(grid);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    rootGroupRef.current = rootGroup;

    const entries: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      def: VrEnvDef['objects'][number];
      basePos: THREE.Vector3;
    }> = [];

    for (const def of activeEnv.objects) {
      const geo = createPrimitive(def.shape);
      const mat = new THREE.MeshStandardMaterial({
        color: def.shade,
        roughness: 0.38,
        metalness: 0.28,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(def.pos[0], def.pos[1], def.pos[2]);
      mesh.scale.set(def.scale[0], def.scale[1], def.scale[2]);
      mesh.userData = { objId: def.id };
      rootGroup.add(mesh);
      entries.push({ mesh, mat, def, basePos: mesh.position.clone() });
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dx = 0;
    let dy = 0;
    const onDown = (ev: PointerEvent) => {
      dx = ev.clientX;
      dy = ev.clientY;
    };
    const onUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - dx, ev.clientY - dy) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(
        entries.map((e) => e.mesh),
        false,
      );
      if (hits.length > 0) {
        setSelectedObjId(String(hits[0].object.userData?.objId || ''));
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const t = clock.getElapsedTime();
      const st = stateRef.current;

      if (Math.abs(st.rotVelY) > 0.0005) {
        rootGroup.rotation.y += st.rotVelY;
        st.rotVelY *= 0.88;
      }
      if (Math.abs(st.zoomDelta) > 0.001) {
        camera.position.z = Math.max(2.2, Math.min(12, camera.position.z + st.zoomDelta));
        st.zoomDelta *= 0.85;
      }

      for (const e of entries) {
        const isSel = st.selectedObjId === e.def.id;
        e.mat.emissive.setHex(isSel ? 0x52525b : 0x000000);
        e.mat.emissiveIntensity = isSel ? 0.9 : 0;

        if (st.playing) {
          if (e.def.animate === 'spin') {
            e.mesh.rotation.y = t * 0.9;
          } else if (e.def.animate === 'bob') {
            e.mesh.position.y = e.basePos.y + Math.sin(t * 2.2) * 0.12;
          } else if (e.def.animate === 'orbit') {
            const r = Math.hypot(e.basePos.x, e.basePos.z) || 2.0;
            const ang = Math.atan2(e.basePos.z, e.basePos.x) + t * 0.55;
            e.mesh.position.x = Math.cos(ang) * r;
            e.mesh.position.z = Math.sin(ang) * r;
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      detachCtxListeners();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      entries.forEach((e) => {
        e.mesh.geometry.dispose();
        e.mat.dispose();
      });
      env.dispose();
      disposeSafeWebGLRenderer(renderer, container);
      rendererRef.current = null;
    };
  }, [activeEnv, webglRetryNonce]);

  // Real Camera Optical Hand-Gesture Tracker (Permission-Gated)
  useEffect(() => {
    if (!gestureEnabled) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let prevFrame: Uint8ClampedArray | null = null;
    let lastOpenPalmMs = 0;

    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 72;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const startCamera = async () => {
      setGestureError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setGestureError('Camera API is not supported in this browser. Use mouse, touch, or keyboard controls.');
        setGestureEnabled(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const analyze = () => {
          if (cancelled) return;
          if (videoRef.current && ctx && videoRef.current.readyState >= 2) {
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            if (prevFrame) {
              const threshold = Math.max(14, 48 - Math.round(gestureSensitivity * 0.35));
              let motionPixels = 0;
              let sumX = 0;
              let sumY = 0;
              for (let i = 0; i < img.length; i += 4) {
                const diff =
                  Math.abs(img[i] - prevFrame[i]) +
                  Math.abs(img[i + 1] - prevFrame[i + 1]) +
                  Math.abs(img[i + 2] - prevFrame[i + 2]);
                if (diff > threshold * 3) {
                  motionPixels += 1;
                  const px = (i / 4) % canvas.width;
                  const py = Math.floor(i / 4 / canvas.width);
                  sumX += px;
                  sumY += py;
                }
              }

              const motionRatio = (motionPixels / (canvas.width * canvas.height)) * 100;
              if (motionRatio > calibratedBaseline * 2.4) {
                // Wide Open Palm Motion -> Toggle Pause / Interact
                const now = Date.now();
                if (now - lastOpenPalmMs > 1800) {
                  lastOpenPalmMs = now;
                  setPlaying((p) => !p);
                  setDetectedGesture('Open Palm — Toggled Play/Pause');
                }
              } else if (motionRatio > calibratedBaseline * 0.65 && motionPixels > 12) {
                const cx = sumX / motionPixels;
                const cy = sumY / motionPixels;
                const normX = (cx / canvas.width - 0.5) * 2; // -1..1
                const normY = (cy / canvas.height - 0.5) * 2;
                if (Math.abs(normX) > 0.22) {
                  stateRef.current.rotVelY = -normX * 0.045;
                  setDetectedGesture(normX < 0 ? 'Hand Swipe Right — Rotating View' : 'Hand Swipe Left — Rotating View');
                } else if (Math.abs(normY) > 0.25) {
                  stateRef.current.zoomDelta = normY * 0.14;
                  setDetectedGesture(normY < 0 ? 'Hand Raised — Zooming In' : 'Hand Lowered — Zooming Out');
                } else {
                  // Focused center pinch-like motion -> select next object
                  setDetectedGesture('Pinch / Point Center — Inspecting Object');
                  if (activeEnv.objects.length > 0) {
                    setSelectedObjId(activeEnv.objects[0].id);
                  }
                }
              } else {
                setDetectedGesture('Camera Active — Ready for Hand Gesture');
              }
            }
            prevFrame = new Uint8ClampedArray(img);
          }
          rafId = requestAnimationFrame(analyze);
        };
        rafId = requestAnimationFrame(analyze);
      } catch (err) {
        setGestureError(
          err instanceof Error
            ? `Camera permission denied or unavailable (${err.message}). Mouse, touch, and keyboard controls remain active.`
            : 'Camera unavailable.',
        );
        setGestureEnabled(false);
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [gestureEnabled, gestureSensitivity, calibratedBaseline, activeEnv.objects]);

  const handleEnterWebXR = async () => {
    setXrStatusMsg(null);
    const xr = (navigator as unknown as { xr?: { requestSession?: (m: string) => Promise<XRSession> } }).xr;
    if (!xr?.requestSession || !rendererRef.current) {
      setXrStatusMsg('No compatible WebXR VR headset detected. Continue exploring in interactive 3D mode.');
      return;
    }
    try {
      const session = await xr.requestSession('immersive-vr');
      await rendererRef.current.xr.setSession(session);
      setXrSessionActive(true);
      session.addEventListener('end', () => setXrSessionActive(false));
    } catch (err) {
      setXrStatusMsg(
        `Could not start WebXR headset session: ${err instanceof Error ? err.message : 'No headset connected.'}`,
      );
    }
  };

  const handleGenerateMission = async () => {
    setMissionLoading(true);
    setMissionError(null);
    setMissionSubmitted(false);
    setCheckedObjectives({});
    setQuizAnswers({});
    try {
      const res = await generateVrMission({
        environmentName: activeEnv.name,
        difficulty,
        focusTopic: activeEnv.summary,
      });
      setMission(res.mission);
    } catch (err) {
      setMissionError(err instanceof Error ? err.message : 'Failed to generate VR mission.');
    } finally {
      setMissionLoading(false);
    }
  };

  const handleCompleteMission = async () => {
    if (!mission) return;
    setMissionSubmitted(true);
    const qs = mission.verificationQuiz || [];
    let correct = 0;
    qs.forEach((q, idx) => {
      if (quizAnswers[idx] === q.correctIndex) correct += 1;
    });
    const accuracy = qs.length > 0 ? Math.round((correct / qs.length) * 100) : 100;
    const completedObjCount = Object.values(checkedObjectives).filter(Boolean).length;

    if (activeUid) {
      recordVerifiedProgressEvent(activeUid, {
        category: 'vr_lab',
        title: `${activeEnv.name}: ${mission.missionTitle}`,
        subject: activeEnv.category,
        durationSeconds: sessionSeconds,
        correctCount: correct,
        incorrectCount: Math.max(0, qs.length - correct),
        accuracy,
        completedSteps: completedObjCount,
        totalSteps: mission.objectives.length,
        completed: true,
      });
    }
    await awardXp(Math.max(20, Math.round(accuracy * 0.45)), {
      lessonCompleted: true,
      reason: `VR Lab Mission: ${activeEnv.name}`,
    });
  };

  const selectedObj = activeEnv.objects.find((o) => o.id === selectedObjId) || null;

  return (
    <div className="space-y-5 pb-10">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Eye className="w-5 h-5 text-[#FFFFFF]" />
            <h1 className="text-xl font-bold text-[#FFFFFF]">AI VR Experience Lab</h1>
            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-mono uppercase bg-[#181818] border border-[#292929] text-[#E4E4E7]">
              {xrSessionActive
                ? 'WebXR Headset Active'
                : xrSupported
                  ? 'WebXR Headset Ready'
                  : 'Interactive 3D Preview (No VR Headset Detected)'}
            </span>
          </div>
          <p className="text-xs text-[#A1A1AA]">
            Explore 10 interactive 3D/VR educational environments with WebXR headset support, optional camera hand-gesture controls, and full mouse/touch/keyboard fallbacks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleEnterWebXR()}
            disabled={!xrSupported}
            className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] disabled:opacity-40"
          >
            <Eye className="w-4 h-4" />
            {xrSupported ? 'Enter WebXR VR Headset' : 'VR Headset Required for WebXR'}
          </button>
          <button
            type="button"
            onClick={() => setGestureEnabled((v) => !v)}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
              gestureEnabled
                ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                : 'bg-[#181818] text-[#FFFFFF] border-[#292929] hover:border-[#FFFFFF]'
            }`}
          >
            {gestureEnabled ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            {gestureEnabled ? 'Stop Hand Gestures' : 'Enable Camera Hand Gestures'}
          </button>
        </div>
      </div>

      {(xrStatusMsg || gestureError) && (
        <div className="rounded-xl bg-[#181818] border border-[#52525B] px-4 py-3 text-xs text-[#FFFFFF] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{xrStatusMsg || gestureError}</span>
        </div>
      )}

      {/* 10 VR Environment Selector Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {VR_ENVIRONMENTS.map((env) => {
          const active = env.id === activeEnvId;
          return (
            <button
              key={env.id}
              type="button"
              onClick={() => {
                setActiveEnvId(env.id);
                setSelectedObjId(null);
                setMission(null);
                setMissionSubmitted(false);
                setSessionSeconds(0);
              }}
              className={`p-3 rounded-xl border text-left transition-colors ${
                active
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#111111] text-[#FFFFFF] border-[#292929] hover:border-[#71717A]'
              }`}
            >
              <p className={`text-[10px] font-mono uppercase ${active ? 'text-[#27272A]' : 'text-[#A1A1AA]'}`}>
                {env.category}
              </p>
              <p className="text-xs font-bold mt-0.5 truncate">{env.name}</p>
            </button>
          );
        })}
      </div>

      {/* Main 3D Viewport + Spatial Inspector & Gesture Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-2xl bg-[#111111] border border-[#292929] overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#292929] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#FFFFFF]">{activeEnv.name}</h2>
              <p className="text-[11px] text-[#A1A1AA]">{activeEnv.summary}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] inline-flex items-center gap-1"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (cameraRef.current && controlsRef.current) {
                    cameraRef.current.position.set(0, 2.5, 6.2);
                    controlsRef.current.target.set(0, 1.0, 0);
                    controlsRef.current.update();
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#E4E4E7] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="relative h-[400px] sm:h-[460px] bg-[#000000]">
            <div ref={mountRef} className="w-full h-full" />
            {webglError && (
              <div className="absolute inset-0 z-10 p-3">
                <WebGLFallbackView
                  title={`VR Environment: ${activeEnv.name}`}
                  subtitle="Interactive 2D Spatial Overview"
                  reason={webglError}
                  schematic="vr"
                  metrics={[
                    { label: 'Category', value: activeEnv.category },
                    { label: 'Objects', value: String(activeEnv.objects.length) },
                  ]}
                  onRetry={() => setWebglRetryNonce((n) => n + 1)}
                />
              </div>
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-[#292929] bg-[#111111] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
            <span className="inline-flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" />
              Controls: Drag to Orbit · Scroll to Zoom · Click Object to Inspect · Arrows/Space/+/−/R
            </span>
            <span className="font-mono">
              Session: {Math.floor(sessionSeconds / 60)}m {sessionSeconds % 60}s
            </span>
          </div>
        </div>

        {/* Right Side Panel: Object Inspector + Hand Gesture Calibration */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              Interactive Scene Objects
            </h3>
            {selectedObj ? (
              <div className="rounded-xl bg-[#181818] border border-[#52525B] p-3 space-y-1">
                <p className="text-sm font-bold text-[#FFFFFF]">{selectedObj.name}</p>
                <p className="text-xs text-[#E4E4E7]">{selectedObj.detail}</p>
              </div>
            ) : (
              <p className="text-xs text-[#A1A1AA]">Click any 3D element in the room or pick below to inspect.</p>
            )}
            <div className="space-y-1.5">
              {activeEnv.objects.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSelectedObjId(o.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                    selectedObjId === o.id
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                      : 'bg-[#181818] text-[#E4E4E7] border-[#292929] hover:border-[#71717A]'
                  }`}
                >
                  {o.name}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA] flex items-center gap-1.5">
              <Hand className="w-3.5 h-3.5" />
              Hand-Gesture Tracking & Calibration
            </h3>
            <p className="text-[11px] text-[#A1A1AA]">
              Optional webcam motion tracking maps Open Palm (pause/resume), Left/Right Swipe (rotate), Up/Down (zoom), and Center Pinch (inspect). Camera stays 100% local in your browser.
            </p>
            {gestureEnabled && (
              <div className="space-y-2">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="w-full h-28 object-cover rounded-xl border border-[#292929] grayscale bg-[#000000]"
                />
                <div className="rounded-lg bg-[#181818] border border-[#292929] px-3 py-1.5 text-[11px] font-mono text-[#FFFFFF]">
                  {detectedGesture}
                </div>
              </div>
            )}
            <div>
              <div className="flex justify-between text-[11px] text-[#E4E4E7] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Sliders className="w-3 h-3" /> Sensitivity
                </span>
                <span className="font-mono">{gestureSensitivity}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={95}
                value={gestureSensitivity}
                onChange={(e) => setGestureSensitivity(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <button
              type="button"
              onClick={() => setCalibratedBaseline((b) => (b === 12 ? 16 : 12))}
              className="w-full py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#E4E4E7] hover:border-[#FFFFFF]"
            >
              Calibrate Room Lighting Threshold ({calibratedBaseline}%)
            </button>
          </div>
        </div>
      </div>

      {/* Gamified AI VR Mission Builder & Verified Progress */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
              <Trophy className="w-4 h-4" />
              Gamified VR Educational Mission
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Generate an interactive spatial challenge for {activeEnv.name} and record verified completion XP.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
              className="rounded-lg bg-[#181818] border border-[#292929] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
            <button
              type="button"
              onClick={() => void handleGenerateMission()}
              disabled={missionLoading}
              className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {missionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {missionLoading ? 'Generating Mission...' : 'Generate AI VR Mission'}
            </button>
          </div>
        </div>

        {missionError && (
          <div className="rounded-xl bg-[#181818] border border-[#52525B] px-3.5 py-2 text-xs text-[#FFFFFF]">
            {missionError}
          </div>
        )}

        {mission && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#292929]">
            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-[#FFFFFF]">{mission.missionTitle}</h4>
              <p className="text-xs text-[#A1A1AA]">{mission.briefing}</p>
              <div className="space-y-2">
                {mission.objectives.map((obj) => (
                  <label
                    key={obj.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#181818] border border-[#292929] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedObjectives[obj.id])}
                      onChange={() =>
                        setCheckedObjectives((prev) => ({ ...prev, [obj.id]: !prev[obj.id] }))
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-xs text-[#FFFFFF]">{obj.instruction}</p>
                      {obj.hint && <p className="text-[11px] text-[#71717A] mt-0.5">Hint: {obj.hint}</p>}
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                Mission Verification Assessment
              </h4>
              {mission.verificationQuiz.map((q, idx) => (
                <div key={idx} className="rounded-xl bg-[#181818] border border-[#292929] p-3 space-y-2">
                  <p className="text-xs font-semibold text-[#FFFFFF]">
                    {idx + 1}. {q.question}
                  </p>
                  <div className="space-y-1">
                    {q.options.map((opt, oIdx) => (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() => setQuizAnswers((prev) => ({ ...prev, [idx]: oIdx }))}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs border ${
                          quizAnswers[idx] === oIdx
                            ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                            : 'bg-[#111111] text-[#E4E4E7] border-[#292929]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {missionSubmitted && (
                    <p className="text-[11px] text-[#A1A1AA] border-t border-[#292929] pt-1.5">
                      {quizAnswers[idx] === q.correctIndex ? 'Correct — ' : 'Review — '}
                      {q.explanation}
                    </p>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => void handleCompleteMission()}
                disabled={missionSubmitted}
                className="w-full py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#E4E4E7] disabled:opacity-40"
              >
                <CheckCircle2 className="w-4 h-4" />
                {missionSubmitted ? 'Mission Recorded to Verified Progress' : 'Complete Mission & Record Progress'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default VRExperienceLabView;
