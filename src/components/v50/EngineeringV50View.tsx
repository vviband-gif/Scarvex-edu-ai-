import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Activity,
  Bot,
  Box,
  CircuitBoard,
  Code2,
  Cpu,
  Download,
  FolderKanban,
  Layers,
  Microchip,
  Play,
  SlidersHorizontal,
  Square,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  ARDUINO_TEMPLATES,
  createDefaultWorkbench,
  evaluateArduinoWorkbench,
} from '../../lib/arduinoSimulator';
import { v50Post, type V50ApiMeta } from '../../lib/v50Client';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import { updateProjectedLabelEl } from '../../lib/lab3dLabels';
import {
  loadV50Store,
  makeV50Id,
  saveV50Store,
  type V50EngPortfolioItem,
  type V50StoreState,
} from '../../lib/v50Store';
import { ScultaCadView } from '../lab3d/ScultaCadView';
import { ViewportFullscreenHud } from '../lab3d/ViewportFullscreenHud';

type EngTab =
  | 'robot_arch'
  | 'arduino_gen'
  | 'esp32_gen'
  | 'circuit_gen'
  | 'components'
  | 'cad_3d'
  | 'sensors'
  | 'playground'
  | 'troubleshoot'
  | 'portfolio'
  | 'trellis_3d';

const ENG_TABS: Array<{ id: EngTab; label: string; badge: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'robot_arch', label: 'Robot Architecture', badge: '#21', icon: Bot },
  { id: 'arduino_gen', label: 'Arduino Generator', badge: '#22', icon: Cpu },
  { id: 'esp32_gen', label: 'ESP32 Builder', badge: '#23', icon: Microchip },
  { id: 'circuit_gen', label: 'Circuit Diagrams', badge: '#24', icon: CircuitBoard },
  { id: 'components', label: 'Component Library', badge: '#25', icon: Layers },
  { id: 'cad_3d', label: 'Mechanical CAD 3D', badge: '#26', icon: Box },
  { id: 'sensors', label: 'Sensor Visualizer', badge: '#27', icon: Activity },
  { id: 'playground', label: 'Robotics Playground', badge: '#28', icon: Code2 },
  { id: 'troubleshoot', label: 'Hardware Troubleshooter', badge: '#29', icon: Wrench },
  { id: 'portfolio', label: 'Engineering Portfolio', badge: '#30', icon: FolderKanban },
  { id: 'trellis_3d', label: 'Sculta CAD + Poly Haven', badge: '3D', icon: Box },
];

interface ComponentCatalogItem {
  part: string;
  category: string;
  voltage: string;
  current: string;
  pins: string;
  notes: string;
}

const COMPONENT_CATALOG: ComponentCatalogItem[] = [
  { part: 'Arduino Uno R3 (ATmega328P)', category: 'MCU', voltage: '5.0V Logic / 7–12V VIN', current: '20mA per GPIO (40mA abs max)', pins: '14 Digital (6 PWM), 6 Analog', notes: '5V tolerant GPIO; ideal for foundational robotics labs.' },
  { part: 'ESP32-WROOM-32', category: 'MCU', voltage: '3.3V Logic (NOT 5V tolerant)', current: '12mA recommended per GPIO', pins: '34 GPIO, 12-bit ADC, I2C, SPI, Wi-Fi/BLE', notes: 'Avoid boot-strap conflicts on GPIO 0, 2, 12, 15.' },
  { part: 'TB6612FNG Dual H-Bridge', category: 'Motor Driver', voltage: 'VM 4.5–13.5V, VCC 2.7–5.5V', current: '1.2A continuous / 3.2A peak', pins: 'PWMA/B, AIN1/2, BIN1/2, STBY', notes: 'MOSFET-based; much lower voltage drop than L298N.' },
  { part: 'L298N Dual H-Bridge', category: 'Motor Driver', voltage: '5–35V Motor Supply', current: '2A per bridge (requires heatsink)', pins: 'ENA/B, IN1–IN4, +12V, GND', notes: '~2V BJT drop across driver; common ground required.' },
  { part: 'HC-SR04 Ultrasonic Sensor', category: 'Sensor', voltage: '5.0V (use 1k/2k divider on ECHO for ESP32)', current: '15mA active', pins: 'VCC, TRIG, ECHO, GND', notes: '2cm–400cm acoustic rangefinder; speed of sound 343 m/s.' },
  { part: 'MPU-6050 6-Axis IMU', category: 'Sensor', voltage: '3.3V–5V (onboard regulator)', current: '3.9mA', pins: 'VCC, GND, SCL, SDA (I2C 0x68)', notes: '3-axis accelerometer + 3-axis gyroscope for tilt fusion.' },
  { part: 'IRLZ44N Logic-Level N-MOSFET', category: 'Power Switching', voltage: 'Vds 55V, Vgs(th) 1–2V', current: '47A continuous (with cooling)', pins: 'Gate, Drain, Source', notes: 'Always include 10k pull-down on Gate and flyback diode for inductive loads.' },
  { part: '220Ω Metal Film Resistor (1/4W)', category: 'Passive', voltage: 'Max 250V', current: 'Max 33mA @ 0.25W', pins: '2-pin axial', notes: 'Standard LED current limiter: I = (Vs - Vf) / 220Ω.' },
  { part: 'SG90 Micro Servo', category: 'Actuator', voltage: '4.8–6.0V', current: '100–650mA stall', pins: 'Signal (50Hz PWM), VCC, GND', notes: 'Power from dedicated 5V rail, never ESP32 3.3V pin.' },
  { part: 'LM2596 Buck Converter', category: 'Power', voltage: 'In 4.5–40V → Out 1.25–37V', current: '3A max', pins: 'IN+, IN-, OUT+, OUT-', notes: 'High-efficiency step-down regulator for LiPo battery packs.' },
];

type CadPreset = 'bracket' | 'actuator' | 'chassis';

function MechanicalCadCanvas({
  preset,
  lengthMm,
  heightMm,
  boreMm,
  explode,
}: {
  preset: CadPreset;
  lengthMm: number;
  heightMm: number;
  boreMm: number;
  explode: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const targetExplodeRef = useRef(explode);
  targetExplodeRef.current = explode;
  const [webglError, setWebglError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [showLabels, setShowLabels] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;
  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const partLabels =
    preset === 'bracket'
      ? ['Base Plate', 'Upright Gusset', 'Center Rib', 'Bearing Housing', 'Inner Race']
      : preset === 'actuator'
        ? ['Stator Body', 'Ring Gear', 'Planet Gear 1', 'Output Flange', 'Drive Shaft']
        : ['Lower Deck', 'Top Deck', 'LiDAR Mast', 'Front Wheel', 'Rear Wheel'];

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
    const isSoftwareGl = safe.isSoftwareGl;
    renderer.setSize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    if (!isSoftwareGl) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    el.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0A0A0A');

    const camera = new THREE.PerspectiveCamera(42, Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight), 0.1, 100);
    camera.position.set(4.2, 3.1, 4.8);

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.2;
    controls.maxDistance = 12;

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setWebglError('WebGL context lost in browser GPU process.'),
      () => setWebglError(null),
    );

    // Monochrome studio lights & technical grid
    const hemi = new THREE.HemisphereLight('#FFFFFF', '#141414', 0.85);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.2);
    keyLight.position.set(5, 7, 4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
    }
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#D0D0D0', 0.9);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(10, 20, '#404040', '#1C1C1C');
    grid.position.y = -1.1;
    scene.add(grid);

    // Composite monochrome CAD assembly
    const assembly = new THREE.Group();
    scene.add(assembly);

    const matDarkAnodized = new THREE.MeshStandardMaterial({ color: '#1C1C1C', metalness: 0.72, roughness: 0.38 });
    const matSteel = new THREE.MeshStandardMaterial({ color: '#A8A8A8', metalness: 0.85, roughness: 0.24 });
    const matMachined = new THREE.MeshStandardMaterial({ color: '#E8E8E8', metalness: 0.65, roughness: 0.3 });
    const matPolymer = new THREE.MeshStandardMaterial({ color: '#383838', metalness: 0.12, roughness: 0.72 });

    const sL = lengthMm / 100;
    const sH = heightMm / 60;
    const sB = boreMm / 30;

    const parts: Array<{ mesh: THREE.Object3D; basePos: THREE.Vector3; explodeOffset: THREE.Vector3; label?: string }> = [];
    const addPart = (mesh: THREE.Object3D, basePos: THREE.Vector3, explodeOffset: THREE.Vector3, label?: string) => {
      mesh.position.copy(basePos);
      mesh.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = !isSoftwareGl;
          child.receiveShadow = !isSoftwareGl;
        }
      });
      assembly.add(mesh);
      parts.push({ mesh, basePos, explodeOffset, label });
    };

    if (preset === 'bracket') {
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(2.4 * sL, 0.24, 1.4), matDarkAnodized);
      addPart(basePlate, new THREE.Vector3(0, -0.7, 0), new THREE.Vector3(0, -0.5, 0), 'Base Plate');

      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.5 * sH, 1.35), matMachined);
      addPart(upright, new THREE.Vector3(-0.95 * sL, 0.05 * sH, 0), new THREE.Vector3(-0.6, 0.3, 0), 'Upright Gusset');

      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1 * sL, 0.85 * sH, 0.16), matPolymer);
      addPart(rib, new THREE.Vector3(-0.35 * sL, -0.15, 0), new THREE.Vector3(0, 0.4, 0), 'Center Rib');

      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * sB, 0.55 * sB, 0.52, 32), matSteel);
      housing.rotation.z = Math.PI / 2;
      addPart(housing, new THREE.Vector3(-0.68 * sL, 0.35 * sH, 0), new THREE.Vector3(0.7, 0.5, 0), 'Bearing Housing');

      const innerRace = new THREE.Mesh(new THREE.TorusGeometry(0.32 * sB, 0.09, 16, 32), matMachined);
      innerRace.rotation.y = Math.PI / 2;
      addPart(innerRace, new THREE.Vector3(-0.4 * sL, 0.35 * sH, 0), new THREE.Vector3(1.2, 0.5, 0), 'Inner Race');

      [-0.45, 0.45].forEach((zOff, idx) => {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.42, 6), matSteel);
        addPart(bolt, new THREE.Vector3(0.75 * sL, -0.52, zOff), new THREE.Vector3(0.2, 0.65 + idx * 0.15, zOff * 0.4));
      });
    } else if (preset === 'actuator') {
      const stator = new THREE.Mesh(new THREE.CylinderGeometry(0.9 * sB, 0.9 * sB, 1.2 * sL, 32), matDarkAnodized);
      stator.rotation.z = Math.PI / 2;
      addPart(stator, new THREE.Vector3(-0.4, 0, 0), new THREE.Vector3(-0.7, 0, 0), 'Stator Body');

      const ringGear = new THREE.Mesh(new THREE.TorusGeometry(0.82 * sB, 0.16, 16, 36), matSteel);
      ringGear.rotation.y = Math.PI / 2;
      addPart(ringGear, new THREE.Vector3(0.35 * sL, 0, 0), new THREE.Vector3(0.3, 0, 0), 'Ring Gear');

      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2;
        const planet = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * sB, 0.24 * sB, 0.32, 18), matMachined);
        planet.rotation.z = Math.PI / 2;
        const py = Math.sin(ang) * 0.45 * sB;
        const pz = Math.cos(ang) * 0.45 * sB;
        addPart(planet, new THREE.Vector3(0.35 * sL, py, pz), new THREE.Vector3(0.65, py * 0.8, pz * 0.8), i === 0 ? 'Planet Gear 1' : undefined);
      }

      const outputFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.68 * sB, 0.72 * sB, 0.22 * sH, 28), matMachined);
      outputFlange.rotation.z = Math.PI / 2;
      addPart(outputFlange, new THREE.Vector3(0.75 * sL, 0, 0), new THREE.Vector3(1.25, 0, 0), 'Output Flange');

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * sB, 0.18 * sB, 1.3 * sL, 20), matSteel);
      shaft.rotation.z = Math.PI / 2;
      addPart(shaft, new THREE.Vector3(0.95 * sL, 0, 0), new THREE.Vector3(1.7, 0, 0), 'Drive Shaft');
    } else {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6 * sL, 0.16, 1.65), matDarkAnodized);
      addPart(deck, new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, -0.35, 0), 'Lower Deck');

      const topDeck = new THREE.Mesh(new THREE.BoxGeometry(2.2 * sL, 0.12, 1.35), matMachined);
      addPart(topDeck, new THREE.Vector3(0, 0.45 * sH, 0), new THREE.Vector3(0, 0.8, 0), 'Top Deck');

      const lidarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * sB, 0.42 * sB, 0.34, 24), matSteel);
      addPart(lidarMast, new THREE.Vector3(0.35 * sL, 0.72 * sH, 0), new THREE.Vector3(0, 1.35, 0), 'LiDAR Mast');

      const wheelCoords: Array<[number, number]> = [
        [-0.85 * sL, 0.98],
        [-0.85 * sL, -0.98],
        [0.85 * sL, 0.98],
        [0.85 * sL, -0.98],
      ];
      wheelCoords.forEach(([wx, wz], idx) => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * sB, 0.42 * sB, 0.24, 24), matPolymer);
        wheel.rotation.x = Math.PI / 2;
        addPart(wheel, new THREE.Vector3(wx, -0.45, wz), new THREE.Vector3(wx * 0.25, -0.25, wz * 0.55), idx === 0 ? 'Rear Wheel' : idx === 2 ? 'Front Wheel' : undefined);
      });
    }

    let currentExplode = targetExplodeRef.current;
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      currentExplode += (targetExplodeRef.current - currentExplode) * 0.12;
      for (const p of parts) {
        p.mesh.position.copy(p.basePos).addScaledVector(p.explodeOffset, currentExplode);
      }
      controls.update();
      renderer.render(scene, camera);
      const cw = el.clientWidth || 640;
      const ch = el.clientHeight || 380;
      for (const p of parts) {
        if (!p.label) continue;
        updateProjectedLabelEl(labelElsRef.current[p.label], p.mesh, camera, cw, ch, showLabelsRef.current, 0.55);
      }
    };
    animate();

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
  }, [preset, lengthMm, heightMm, boreMm, retryNonce]);

  return (
    <div
      className={`w-full overflow-hidden bg-[#111111] ${
        isFullscreen
          ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
          : 'relative h-[380px] rounded-xl border border-[#292929]'
      }`}
    >
      <div ref={hostRef} className="w-full h-full" />
      <button
        type="button"
        onClick={() => setShowLabels((v) => !v)}
        aria-pressed={showLabels}
        className={`absolute top-2.5 right-14 z-20 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium ${
          showLabels ? 'bg-white text-black border-white' : 'bg-[#0a0a0f]/90 text-white border-white/20'
        }`}
      >
        <Tag className="w-3 h-3" />
        Labels
      </button>
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {partLabels.map((lbl) => (
          <div
            key={lbl}
            ref={(node) => {
              labelElsRef.current[lbl] = node;
            }}
            style={{ opacity: 0, left: 0, top: 0 }}
            className="pointer-events-none absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0a0a0f]/90 border border-white/20 text-[10px] font-medium text-white whitespace-nowrap shadow-md"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
            {lbl}
          </div>
        ))}
      </div>
      {webglError && (
        <div className="absolute inset-0 z-10">
          <WebGLFallbackView
            title={`Parametric CAD Assembly: ${preset.toUpperCase()}`}
            reason={webglError}
            schematic={preset === 'actuator' ? 'gearbox' : 'cad'}
            metrics={[
              { label: 'Length', value: `${lengthMm} mm` },
              { label: 'Height', value: `${heightMm} mm` },
              { label: 'Bore', value: `${boreMm} mm` },
            ]}
            onRetry={() => setRetryNonce((n) => n + 1)}
            className="rounded-xl border-0"
          />
        </div>
      )}
      <ViewportFullscreenHud
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((f) => !f)}
        fullscreenPositionClass="top-2.5 right-2.5"
        toolsPositionClass="bottom-3 right-3"
        title="CAD Assembly Tools"
        showLabels={showLabels}
        onToggleLabels={() => setShowLabels((v) => !v)}
      />
    </div>
  );
}

export function EngineeringV50View() {
  const { activeUid } = useStudy();
  const [tab, setTab] = useState<EngTab>('robot_arch');
  const [store, setStore] = useState<V50StoreState>(() => loadV50Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastMeta, setLastMeta] = useState<V50ApiMeta | null>(null);

  const persistStore = (updater: (prev: V50StoreState) => V50StoreState) => {
    setStore((prev) => {
      const next = updater(prev);
      saveV50Store(activeUid, next);
      return next;
    });
  };

  // #21 Robot Architecture
  const [mission, setMission] = useState('Indoor autonomous warehouse mapping rover with obstacle avoidance and 2kg payload');
  const [archRes, setArchRes] = useState<{
    architectureName: string;
    subsystems: Array<{ layer: string; components: string[]; specNote: string }>;
    powerBudgetSummary: string;
    controlLoopHz: number;
    failureModes: string[];
  } | null>(null);

  // #22 Arduino & #23 ESP32
  const [arduinoIdea, setArduinoIdea] = useState('Ultrasonic obstacle-avoiding rover with 2 LEDs, servo scanner, and LCD telemetry');
  const [esp32Idea, setEsp32Idea] = useState('3.3V smart environmental telemetry node reading distance and PWM dimming status LED');
  const [mcuRes, setMcuRes] = useState<{
    projectTitle: string;
    board: string;
    bom: string[];
    wiringTable: Array<{ pin: string; component: string; notes: string }>;
    firmwareCode: string;
    safetyCheck: string;
  } | null>(null);

  // #24 Circuit Diagram
  const [circuitDesc, setCircuitDesc] = useState('5V regulated LED current-limiter circuit with 220 ohm resistor and tactile switch');
  const [circuitRes, setCircuitRes] = useState<{
    title: string;
    supplyVoltage: string;
    nodes: Array<{ id: string; label: string; kind: string; value: string; x: number; y: number }>;
    wires: Array<{ from: string; to: string; signal: string }>;
    analysisNotes: string[];
  } | null>(null);

  // #25 Component Library
  const [compSearch, setCompSearch] = useState('');

  // #26 Mechanical CAD
  const [cadPreset, setCadPreset] = useState<CadPreset>('bracket');
  const [cadLength, setCadLength] = useState(100);
  const [cadHeight, setCadHeight] = useState(60);
  const [cadBore, setCadBore] = useState(30);
  const [cadExplode, setCadExplode] = useState(0);
  const [cadDockOpen, setCadDockOpen] = useState(true);

  // #27 Sensor Data Visualizer
  const sensorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sensorChannel, setSensorChannel] = useState<'ultrasonic' | 'imu_pitch' | 'motor_current' | 'thermal'>('ultrasonic');
  const [sensorRunning, setSensorRunning] = useState(true);
  const [sensorNoise, setSensorNoise] = useState(4);

  // #28 Robotics Programming Playground
  const [workbench, setWorkbench] = useState(() => createDefaultWorkbench(true));
  const [simRunning, setSimRunning] = useState(false);
  const [simElapsed, setSimElapsed] = useState(0);

  // #29 Hardware Troubleshooter
  const [hwSetup, setHwSetup] = useState('ESP32 driving SG90 servo and HC-SR04 ultrasonic sensor via USB power');
  const [hwSymptom, setHwSymptom] = useState('ESP32 randomly resets with brownout detector message whenever servo moves');
  const [hwDiag, setHwDiag] = useState<{
    immediateSafetyAction: string;
    probableCauses: Array<{ likelihood: string; cause: string; multimeterTest: string; fix: string }>;
    verificationChecklist: string[];
  } | null>(null);

  // #30 Engineering Portfolio
  const [pfTitle, setPfTitle] = useState('');
  const [pfPlatform, setPfPlatform] = useState<V50EngPortfolioItem['platform']>('ESP32');
  const [pfSpecs, setPfSpecs] = useState('');
  const [pfOutcome, setPfOutcome] = useState('');

  // Playground clock
  useEffect(() => {
    if (!simRunning) return;
    const id = window.setInterval(() => setSimElapsed((t) => t + 0.12), 120);
    return () => window.clearInterval(id);
  }, [simRunning]);

  const simRuntime = useMemo(
    () => evaluateArduinoWorkbench(workbench, simRunning, simElapsed),
    [workbench, simRunning, simElapsed],
  );

  // Live Monochrome Canvas Sensor Oscilloscope (#27)
  useEffect(() => {
    if (tab !== 'sensors') return;
    const canvas = sensorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const samples: number[] = Array.from({ length: 140 }, () => 50);
    let phase = 0;
    let raf = 0;
    let lastTick = performance.now();

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      if (sensorRunning && now - lastTick >= 45) {
        lastTick = now;
        phase += 0.14;
        const base =
          sensorChannel === 'ultrasonic'
            ? 52 + Math.sin(phase) * 28 + Math.cos(phase * 0.4) * 10
            : sensorChannel === 'imu_pitch'
              ? 50 + Math.sin(phase * 1.3) * 32
              : sensorChannel === 'motor_current'
                ? 42 + (Math.sin(phase * 2.1) > 0 ? 28 : 4) + Math.cos(phase * 4) * 5
                : 35 + ((phase * 2) % 45);
        const jitter = (Math.random() - 0.5) * sensorNoise * 2;
        samples.push(Math.max(4, Math.min(96, base + jitter)));
        if (samples.length > 140) samples.shift();
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      // Graticule grid
      ctx.strokeStyle = '#1C1C1C';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= w; gx += 64) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy <= h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Waveform trace
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      samples.forEach((val, idx) => {
        const x = (idx / (samples.length - 1)) * w;
        const y = h - (val / 100) * (h - 24) - 12;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      const latest = samples[samples.length - 1];
      ctx.fillStyle = '#D0D0D0';
      ctx.font = '11px monospace';
      ctx.fillText(`CHANNEL: ${sensorChannel.toUpperCase()}  |  VALUE: ${latest.toFixed(1)}  |  NOISE: ±${sensorNoise}`, 12, 18);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [tab, sensorChannel, sensorRunning, sensorNoise]);

  const runRobotArch = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ architecture: NonNullable<typeof archRes>; meta: V50ApiMeta }>(
        '/api/v50/eng/robot-arch',
        { mission },
      );
      setArchRes(resp.architecture);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Architecture generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runMcuGen = async (board: 'arduino' | 'esp32') => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const resp = await v50Post<{ project: NonNullable<typeof mcuRes>; meta: V50ApiMeta }>(
        '/api/v50/eng/mcu-project',
        { board, idea: board === 'esp32' ? esp32Idea : arduinoIdea },
      );
      setMcuRes(resp.project);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Microcontroller blueprint generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runCircuitGen = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ diagram: NonNullable<typeof circuitRes>; meta: V50ApiMeta }>(
        '/api/v50/eng/circuit-diagram',
        { description: circuitDesc },
      );
      setCircuitRes(resp.diagram);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Circuit diagram generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runTroubleshoot = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ diagnosis: NonNullable<typeof hwDiag>; meta: V50ApiMeta }>(
        '/api/v50/eng/troubleshoot',
        { setup: hwSetup, symptom: hwSymptom },
      );
      setHwDiag(resp.diagnosis);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Hardware diagnostics failed.');
    } finally {
      setBusy(false);
    }
  };

  const filteredComponents = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    return COMPONENT_CATALOG.filter(
      (c) =>
        !q ||
        c.part.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q),
    );
  }, [compSearch]);

  const exportCadJson = () => {
    const spec = {
      generator: 'SCARVEX Mechanical CAD Workspace',
      preset: cadPreset,
      dimensionsMm: { length: cadLength, height: cadHeight, bore: cadBore },
      explodedFactor: cadExplode,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scarvex-cad-${cadPreset}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPortfolioMd = () => {
    const md = store.engPortfolio
      .map((p) => `# ${p.title}\n- Platform: ${p.platform}\n- Hardware Specs: ${p.specs}\n- Measured Outcome: ${p.outcome}\n`)
      .join('\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scarvex-v5-engineering-portfolio.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
          <Cpu className="w-3.5 h-3.5 text-[#FFFFFF]" />
          SCARVEX EDU AI · ENGINEERING LAB
        </div>
        <h2 className="text-xl font-bold text-[#FFFFFF] tracking-tight mt-1">
          SCARVEX ENGINEERING — Robotics, Embedded Systems &amp; 3D Mechanical CAD
        </h2>
        <p className="text-xs text-[#A1A1AA] mt-1">
          10 engineering workstations spanning robot architecture, Arduino/ESP32 generators, schematic synthesis, Three.js parametric CAD, sensor oscilloscopes, and deterministic firmware simulation.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {ENG_TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
                setNotice('');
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
      {notice && (
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">{notice}</div>
      )}
      {lastMeta && (
        <div className="text-[11px] font-mono text-[#A1A1AA] flex flex-wrap gap-3 px-1">
          <span>MODEL: {lastMeta.model}</span>
          <span>PROVIDER: {lastMeta.providerLabel}</span>
          <span>LATENCY: {lastMeta.latencyMs}ms</span>
        </div>
      )}

      {/* #21 ROBOT ARCHITECTURE DESIGNER */}
      {tab === 'robot_arch' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#21 Robot Architecture Designer</h3>
          <textarea
            value={mission}
            onChange={(e) => setMission(e.target.value)}
            rows={2}
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={runRobotArch}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Designing Subsystems...' : 'Generate Layered Architecture'}
          </button>

          {archRes && (
            <div className="space-y-4 border-t border-[#292929] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-bold text-[#FFFFFF]">{archRes.architectureName}</h4>
                <span className="rounded border border-[#FFFFFF] px-2.5 py-1 text-[11px] font-mono text-[#FFFFFF]">
                  CONTROL LOOP: {archRes.controlLoopHz} Hz
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {archRes.subsystems.map((sub, i) => (
                  <div key={i} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{sub.layer}</div>
                    <div className="text-xs font-semibold text-[#FFFFFF]">{sub.components.join(' · ')}</div>
                    <p className="text-xs text-[#D0D0D0]">{sub.specNote}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 text-xs text-[#D0D0D0]">
                <strong className="text-[#FFFFFF]">Power Budget:</strong> {archRes.powerBudgetSummary}
              </div>
              {archRes.failureModes.length > 0 && (
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Failure Mode Mitigations</div>
                  {archRes.failureModes.map((fm, i) => (
                    <p key={i} className="text-xs text-[#D0D0D0]">• {fm}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* #22 ARDUINO & #23 ESP32 GENERATORS */}
      {(tab === 'arduino_gen' || tab === 'esp32_gen') && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">
            {tab === 'esp32_gen'
              ? '#23 ESP32 Project Builder (3.3V Logic-Safe)'
              : '#22 Arduino Project Generator (5V Uno R3)'}
          </h3>
          <textarea
            value={tab === 'esp32_gen' ? esp32Idea : arduinoIdea}
            onChange={(e) => (tab === 'esp32_gen' ? setEsp32Idea(e.target.value) : setArduinoIdea(e.target.value))}
            rows={2}
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => runMcuGen(tab === 'esp32_gen' ? 'esp32' : 'arduino')}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Generating Blueprint...' : `Build ${tab === 'esp32_gen' ? 'ESP32' : 'Arduino'} Project`}
          </button>

          {mcuRes && (
            <div className="space-y-4 border-t border-[#292929] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-[#FFFFFF]">{mcuRes.projectTitle}</h4>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">{mcuRes.board}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWorkbench((prev) => ({
                      ...prev,
                      board: mcuRes.board.toLowerCase().includes('esp32') ? 'esp32' : 'arduino_uno',
                      supplyVoltage: mcuRes.board.toLowerCase().includes('esp32') ? 3.3 : 5.0,
                      code: mcuRes.firmwareCode || prev.code,
                    }));
                    setTab('playground');
                    setNotice('Loaded generated firmware into #28 Robotics Programming Playground.');
                  }}
                  className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#222222]"
                >
                  Load Sketch into Playground →
                </button>
              </div>
              <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-3 text-xs text-[#FFFFFF]">
                <strong>Electrical Safety Check:</strong> {mcuRes.safetyCheck}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Bill of Materials</div>
                  {mcuRes.bom.map((b, i) => (
                    <div key={i} className="text-xs text-[#D0D0D0]">• {b}</div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Wiring Table</div>
                  {mcuRes.wiringTable.map((w, i) => (
                    <div key={i} className="text-xs text-[#D0D0D0]">
                      <span className="font-mono text-[#FFFFFF]">{w.pin}</span> → {w.component} ({w.notes})
                    </div>
                  ))}
                </div>
              </div>
              <pre className="rounded-xl border border-[#292929] bg-[#000000] p-4 text-xs font-mono text-[#D0D0D0] overflow-x-auto">
                {mcuRes.firmwareCode}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* #24 CIRCUIT DIAGRAM GENERATOR */}
      {tab === 'circuit_gen' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#24 Circuit Diagram &amp; Netlist Generator</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={circuitDesc}
              onChange={(e) => setCircuitDesc(e.target.value)}
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runCircuitGen}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {busy ? 'Synthesizing Schematic...' : 'Generate Schematic'}
            </button>
          </div>
          {circuitRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <div className="flex items-center justify-between text-xs font-mono text-[#D0D0D0]">
                <span className="text-[#FFFFFF] font-semibold">{circuitRes.title}</span>
                <span>SUPPLY: {circuitRes.supplyVoltage}</span>
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#000000] p-3">
                <svg viewBox="0 0 560 260" className="w-full h-auto" role="img" aria-label={circuitRes.title}>
                  {circuitRes.wires.map((w, idx) => {
                    const a = circuitRes.nodes.find((n) => n.id === w.from);
                    const b = circuitRes.nodes.find((n) => n.id === w.to);
                    if (!a || !b) return null;
                    return (
                      <g key={idx}>
                        <polyline
                          points={`${a.x},${a.y} ${b.x},${a.y} ${b.x},${b.y}`}
                          fill="none"
                          stroke="#808080"
                          strokeWidth={1.6}
                        />
                        <text
                          x={Math.round((a.x + b.x) / 2)}
                          y={a.y - 5}
                          fill="#D0D0D0"
                          fontSize="8.5"
                          textAnchor="middle"
                        >
                          {w.signal}
                        </text>
                      </g>
                    );
                  })}
                  {circuitRes.nodes.map((n) => (
                    <g key={n.id}>
                      <rect
                        x={n.x - 46}
                        y={n.y - 18}
                        width={92}
                        height={36}
                        rx={4}
                        fill="#141414"
                        stroke="#FFFFFF"
                        strokeWidth={1.4}
                      />
                      <text x={n.x} y={n.y - 2} fill="#FFFFFF" fontSize="9" fontWeight="600" textAnchor="middle">
                        {n.label.slice(0, 15)}
                      </text>
                      <text x={n.x} y={n.y + 11} fill="#808080" fontSize="8" textAnchor="middle">
                        {n.value}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
              {circuitRes.analysisNotes.map((note, idx) => (
                <p key={idx} className="text-xs text-[#D0D0D0]">• {note}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* #25 ELECTRONIC COMPONENT LIBRARY */}
      {tab === 'components' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#25 Electronic Component Reference Library</h3>
          <input
            value={compSearch}
            onChange={(e) => setCompSearch(e.target.value)}
            placeholder="Filter by part name, category (MCU, Motor Driver, Sensor, MOSFET)..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredComponents.map((c) => (
              <div key={c.part} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#FFFFFF]">{c.part}</span>
                  <span className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] font-mono text-[#D0D0D0]">
                    {c.category}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[#D0D0D0]">Voltage: {c.voltage} · Current: {c.current}</div>
                <div className="text-[11px] font-mono text-[#A1A1AA]">Pins: {c.pins}</div>
                <p className="text-xs text-[#D0D0D0]">{c.notes}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #26 MECHANICAL CAD WORKSPACE (THREE.JS MONOCHROME) */}
      {tab === 'cad_3d' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#FFFFFF]">#26 Mechanical CAD Workspace (Three.js WebGL)</h3>
              <p className="text-xs text-[#A1A1AA]">Drag to orbit, scroll to zoom. Parametric dimensions rebuild multi-part geometry live.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCadDockOpen((v) => !v)}
                className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {cadDockOpen ? 'Hide Controls' : 'Show Controls'}
              </button>
              <button
                type="button"
                onClick={exportCadJson}
                className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export CAD JSON
              </button>
            </div>
          </div>

          <MechanicalCadCanvas
            preset={cadPreset}
            lengthMm={cadLength}
            heightMm={cadHeight}
            boreMm={cadBore}
            explode={cadExplode}
          />

          {cadDockOpen && (
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-[#A1A1AA] uppercase">Assembly Preset</label>
                <select
                  value={cadPreset}
                  onChange={(e) => setCadPreset(e.target.value as CadPreset)}
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-2 text-xs text-[#FFFFFF]"
                >
                  <option value="bracket">Bracket &amp; Bearing Mount</option>
                  <option value="actuator">Planetary Actuator</option>
                  <option value="chassis">Rover Chassis Frame</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-[#A1A1AA] uppercase">Length: {cadLength}mm</label>
                <input type="range" min={70} max={150} value={cadLength} onChange={(e) => setCadLength(Number(e.target.value))} className="w-full accent-[#FFFFFF]" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-[#A1A1AA] uppercase">Height: {cadHeight}mm</label>
                <input type="range" min={40} max={100} value={cadHeight} onChange={(e) => setCadHeight(Number(e.target.value))} className="w-full accent-[#FFFFFF]" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-[#A1A1AA] uppercase">Bore / Diameter: {cadBore}mm</label>
                <input type="range" min={18} max={48} value={cadBore} onChange={(e) => setCadBore(Number(e.target.value))} className="w-full accent-[#FFFFFF]" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-[#A1A1AA] uppercase">Exploded View: {Math.round(cadExplode * 100)}%</label>
                <input type="range" min={0} max={100} value={Math.round(cadExplode * 100)} onChange={(e) => setCadExplode(Number(e.target.value) / 100)} className="w-full accent-[#FFFFFF]" />
              </div>
            </div>
          )}
        </div>
      )}

      {/* #27 SENSOR DATA VISUALIZATION */}
      {tab === 'sensors' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#27 Live Sensor Telemetry Oscilloscope</h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sensorChannel}
                onChange={(e) => setSensorChannel(e.target.value as typeof sensorChannel)}
                className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF]"
              >
                <option value="ultrasonic">HC-SR04 Ultrasonic (cm)</option>
                <option value="imu_pitch">MPU-6050 IMU Pitch (°)</option>
                <option value="motor_current">Motor Shunt Current (mA)</option>
                <option value="thermal">Driver Thermal Ramp (°C)</option>
              </select>
              <button
                type="button"
                onClick={() => setSensorRunning((r) => !r)}
                className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000]"
              >
                {sensorRunning ? 'Freeze Trace' : 'Resume Trace'}
              </button>
            </div>
          </div>
          <canvas
            ref={sensorCanvasRef}
            width={760}
            height={260}
            className="w-full rounded-xl border border-[#292929] bg-[#000000]"
          />
          <div className="flex items-center gap-3 text-xs text-[#D0D0D0]">
            <span className="font-mono text-[#A1A1AA]">SIMULATED SENSOR NOISE (±{sensorNoise})</span>
            <input
              type="range"
              min={0}
              max={15}
              value={sensorNoise}
              onChange={(e) => setSensorNoise(Number(e.target.value))}
              className="w-48 accent-[#FFFFFF]"
            />
          </div>
        </div>
      )}

      {/* #28 ROBOTICS PROGRAMMING PLAYGROUND */}
      {tab === 'playground' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#28 Deterministic Robotics Programming Playground</h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={workbench.templateId}
                onChange={(e) => {
                  const tpl = ARDUINO_TEMPLATES.find((t) => t.id === e.target.value);
                  if (!tpl) return;
                  setWorkbench((prev) => ({
                    ...prev,
                    templateId: tpl.id,
                    board: tpl.board,
                    supplyVoltage: tpl.board === 'esp32' ? 3.3 : 5.0,
                    code: tpl.code,
                  }));
                }}
                className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF]"
              >
                {ARDUINO_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSimRunning((r) => !r)}
                className="rounded-lg bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
              >
                {simRunning ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {simRunning ? 'Stop Simulation' : 'Run Sketch'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <textarea
              value={workbench.code}
              onChange={(e) => setWorkbench((prev) => ({ ...prev, code: e.target.value }))}
              rows={13}
              className="rounded-xl border border-[#292929] bg-[#000000] p-3 text-xs font-mono text-[#FFFFFF]"
            />
            <div className="space-y-3">
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-2">
                <label className="text-[11px] font-mono text-[#A1A1AA]">
                  OBSTACLE DISTANCE (HC-SR04): {workbench.obstacleDistanceCm} cm
                </label>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={workbench.obstacleDistanceCm}
                  onChange={(e) =>
                    setWorkbench((prev) => ({ ...prev, obstacleDistanceCm: Number(e.target.value) }))
                  }
                  className="w-full accent-[#FFFFFF]"
                />
              </div>

              <div className="rounded-xl border border-[#FFFFFF] bg-[#000000] p-3.5 font-mono text-xs space-y-1">
                <div className="text-[10px] text-[#A1A1AA]">16x2 LCD OUTPUT</div>
                <div className="text-[#FFFFFF] font-bold">{simRuntime.lcdLine1}</div>
                <div className="text-[#D0D0D0]">{simRuntime.lcdLine2}</div>
              </div>

              <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 font-mono text-[11px] text-[#D0D0D0] space-y-1">
                {simRuntime.serialLog.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>

              {simRuntime.warnings.length > 0 && (
                <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-3 text-xs text-[#FFFFFF] space-y-1">
                  {simRuntime.warnings.map((w, i) => (
                    <div key={i}>WARNING: {w}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* #29 HARDWARE TROUBLESHOOTER */}
      {tab === 'troubleshoot' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#29 Bench Hardware Troubleshooter</h3>
          <input
            value={hwSetup}
            onChange={(e) => setHwSetup(e.target.value)}
            placeholder="Hardware setup..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-sm text-[#FFFFFF]"
          />
          <textarea
            value={hwSymptom}
            onChange={(e) => setHwSymptom(e.target.value)}
            rows={3}
            placeholder="Observed symptom or malfunction..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={runTroubleshoot}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Running Root-Cause Analysis...' : 'Diagnose Hardware Fault'}
          </button>

          {hwDiag && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-3.5 text-xs text-[#FFFFFF]">
                <strong>IMMEDIATE SAFETY ACTION:</strong> {hwDiag.immediateSafetyAction}
              </div>
              <div className="space-y-2.5">
                {hwDiag.probableCauses.map((c, idx) => (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                    <div className="text-[11px] font-mono text-[#FFFFFF]">{c.likelihood.toUpperCase()} LIKELIHOOD — {c.cause}</div>
                    <p className="text-xs text-[#D0D0D0]"><strong>Multimeter Test:</strong> {c.multimeterTest}</p>
                    <p className="text-xs text-[#FFFFFF]"><strong>Fix:</strong> {c.fix}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #30 ENGINEERING PORTFOLIO */}
      {tab === 'portfolio' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#30 Engineering Project Portfolio</h3>
            <button
              type="button"
              onClick={exportPortfolioMd}
              className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
            >
              Export Portfolio Markdown
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              value={pfTitle}
              onChange={(e) => setPfTitle(e.target.value)}
              placeholder="Project Title..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={pfPlatform}
              onChange={(e) => setPfPlatform(e.target.value as V50EngPortfolioItem['platform'])}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="ESP32">ESP32</option>
              <option value="Arduino">Arduino</option>
              <option value="CAD / Mechanical">CAD / Mechanical</option>
              <option value="Circuit / PCB">Circuit / PCB</option>
            </select>
            <input
              value={pfSpecs}
              onChange={(e) => setPfSpecs(e.target.value)}
              placeholder="Hardware BOM & technical specs..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={pfOutcome}
              onChange={(e) => setPfOutcome(e.target.value)}
              placeholder="Measured performance outcome..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!pfTitle.trim()) return;
              persistStore((prev) => ({
                ...prev,
                engPortfolio: [
                  {
                    id: makeV50Id('ep'),
                    title: pfTitle.trim(),
                    platform: pfPlatform,
                    specs: pfSpecs.trim(),
                    outcome: pfOutcome.trim(),
                  },
                  ...prev.engPortfolio,
                ],
              }));
              setPfTitle('');
              setPfSpecs('');
              setPfOutcome('');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
          >
            Add Engineering Project
          </button>

          <div className="space-y-2.5">
            {store.engPortfolio.map((item) => (
              <div key={item.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#FFFFFF]">{item.title}</span>
                    <span className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] font-mono text-[#D0D0D0]">
                      {item.platform}
                    </span>
                  </div>
                  <p className="text-xs text-[#D0D0D0]"><strong>Specs:</strong> {item.specs}</p>
                  <p className="text-xs text-[#A1A1AA]"><strong>Outcome:</strong> {item.outcome}</p>
                </div>
                <button
                  type="button"
                  aria-label="Delete project"
                  onClick={() =>
                    persistStore((prev) => ({
                      ...prev,
                      engPortfolio: prev.engPortfolio.filter((x) => x.id !== item.id),
                    }))
                  }
                  className="text-[#A1A1AA] hover:text-[#FFFFFF] p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'trellis_3d' && (
        <ScultaCadView heading="Sculta CAD & Poly Haven Studio — SCARVEX LABS" />
      )}
    </div>
  );
}
