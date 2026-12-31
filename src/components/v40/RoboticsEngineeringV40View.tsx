import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Activity,
  Bot,
  Calculator,
  Cog,
  Cpu,
  Download,
  FolderKanban,
  Gauge,
  GraduationCap,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  Zap,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  ARDUINO_TEMPLATES,
  createDefaultWorkbench,
  evaluateArduinoWorkbench,
} from '../../lib/arduinoSimulator';
import { v40Post, type V40ApiMeta } from '../../lib/v40Client';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import { updateProjectedLabelEl } from '../../lib/lab3dLabels';
import { ViewportFullscreenHud } from '../lab3d/ViewportFullscreenHud';
import {
  loadV40Store,
  makeV40Id,
  saveV40Store,
  type V40RoboticsProject,
  type V40StoreState,
} from '../../lib/v40Store';

type RoboticsTab =
  | 'robot_builder'
  | 'arduino'
  | 'esp32'
  | 'circuit'
  | 'sensors'
  | 'motor_pid'
  | 'tutor'
  | 'mechanical'
  | 'projects'
  | 'workshop';

const TABS: Array<{ id: RoboticsTab; num: number; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'robot_builder', num: 21, label: 'Virtual Robot Builder', icon: Bot },
  { id: 'arduino', num: 22, label: 'Arduino Simulator', icon: Cpu },
  { id: 'esp32', num: 23, label: 'ESP32 Simulator', icon: Radio },
  { id: 'circuit', num: 24, label: 'Circuit Designer', icon: Zap },
  { id: 'sensors', num: 25, label: 'Sensor Visualization', icon: Activity },
  { id: 'motor_pid', num: 26, label: 'Motor Control (PID)', icon: Gauge },
  { id: 'tutor', num: 27, label: 'Robotics Tutor', icon: GraduationCap },
  { id: 'mechanical', num: 28, label: 'Mechanical Assembly', icon: Cog },
  { id: 'projects', num: 29, label: 'Project Library', icon: FolderKanban },
  { id: 'workshop', num: 30, label: 'Engineering Workshop', icon: Calculator },
];

type RobotArchetype = 'rover' | 'arm' | 'quadrotor';

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        for (const val of Object.values(m)) {
          if (val && typeof val === 'object' && 'isTexture' in val) {
            (val as THREE.Texture).dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function buildMonochromeRobotGroup(archetype: RobotArchetype): {
  group: THREE.Group;
  animatedParts: THREE.Object3D[];
  partSpecs: Array<{ name: string; basePos: THREE.Vector3; explodeDir: THREE.Vector3; massG: number }>;
} {
  const group = new THREE.Group();
  const animatedParts: THREE.Object3D[] = [];
  const partSpecs: Array<{ name: string; basePos: THREE.Vector3; explodeDir: THREE.Vector3; massG: number }> = [];

  const matWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.2 });
  const matLight = new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.35, metalness: 0.45 });
  const matMid = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.45, metalness: 0.6 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.65, metalness: 0.35 });
  const matTire = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.88, metalness: 0.08 });

  const registerPart = (obj: THREE.Object3D, name: string, explodeDir: THREE.Vector3, massG: number) => {
    obj.userData.basePos = obj.position.clone();
    obj.userData.explodeDir = explodeDir.clone();
    obj.userData.partLabel = name;
    group.add(obj);
    partSpecs.push({ name, basePos: obj.position.clone(), explodeDir, massG });
  };

  if (archetype === 'rover') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.36, 1.55), matDark);
    chassis.position.set(0, 0.52, 0);
    registerPart(chassis, 'Aluminum Main Chassis', new THREE.Vector3(0, 0, 0), 420);

    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 1.3), matLight);
    topDeck.position.set(0, 0.82, 0);
    registerPart(topDeck, 'Controller Top Deck', new THREE.Vector3(0, 0.75, 0), 165);

    const battery = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.24, 0.65), matMid);
    battery.position.set(-0.48, 1.0, 0);
    registerPart(battery, '3S LiPo Battery Pack', new THREE.Vector3(-0.6, 1.15, 0), 210);

    const mcu = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.46), matWhite);
    mcu.position.set(0.32, 0.94, 0);
    registerPart(mcu, 'ESP32 Control Board', new THREE.Vector3(0.45, 1.1, 0), 42);

    const lidarBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.22, 24), matMid);
    lidarBase.position.set(0.05, 1.08, 0);
    registerPart(lidarBase, '360° LiDAR Scanner', new THREE.Vector3(0, 1.55, 0), 145);
    animatedParts.push(lidarBase);

    const sensorBar = new THREE.Group();
    const sensorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.68), matWhite);
    const eyeL = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 18), matMid);
    eyeL.rotation.z = Math.PI / 2;
    eyeL.position.set(0.08, 0, -0.18);
    const eyeR = eyeL.clone();
    eyeR.position.set(0.08, 0, 0.18);
    sensorBar.add(sensorPlate, eyeL, eyeR);
    sensorBar.position.set(1.24, 0.62, 0);
    registerPart(sensorBar, 'HC-SR04 Ultrasonic Array', new THREE.Vector3(1.1, 0.3, 0), 38);

    const wheelCoords: Array<[number, number, string]> = [
      [0.82, 0.92, 'Front-Right Wheel'],
      [0.82, -0.92, 'Front-Left Wheel'],
      [-0.82, 0.92, 'Rear-Right Wheel'],
      [-0.82, -0.92, 'Rear-Left Wheel'],
    ];
    for (const [wx, wz, label] of wheelCoords) {
      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 24), matTire);
      tire.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 12), matWhite);
      rim.rotation.x = Math.PI / 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.3), matMid);
      wheel.add(tire, rim, spoke);
      wheel.position.set(wx, 0.42, wz);
      registerPart(wheel, label, new THREE.Vector3(wx * 0.45, -0.1, Math.sign(wz) * 0.85), 115);
      animatedParts.push(wheel);
    }
  } else if (archetype === 'arm') {
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 0.28, 28), matDark);
    pedestal.position.set(0, 0.14, 0);
    registerPart(pedestal, 'Weighted Base Pedestal', new THREE.Vector3(0, -0.2, 0), 680);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.42, 24), matLight);
    turret.position.set(0, 0.49, 0);
    registerPart(turret, 'Yaw Turntable Servo (J1)', new THREE.Vector3(0, 0.4, 0), 210);

    const shoulderJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.56, 20), matWhite);
    shoulderJoint.rotation.x = Math.PI / 2;
    shoulderJoint.position.set(0, 0.82, 0);
    registerPart(shoulderJoint, 'Shoulder Pitch Actuator (J2)', new THREE.Vector3(0, 0.75, 0), 185);

    const armPivot = new THREE.Group();
    armPivot.position.set(0, 0.82, 0);

    const lowerLink = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.35, 0.26), matMid);
    lowerLink.position.set(0.28, 0.62, 0);
    lowerLink.rotation.z = -0.35;
    armPivot.add(lowerLink);

    const elbowJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.44, 18), matWhite);
    elbowJoint.rotation.x = Math.PI / 2;
    elbowJoint.position.set(0.54, 1.24, 0);
    armPivot.add(elbowJoint);

    const upperLink = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 0.2), matLight);
    upperLink.position.set(1.06, 1.36, 0);
    upperLink.rotation.z = 0.2;
    armPivot.add(upperLink);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 16), matDark);
    wrist.rotation.z = Math.PI / 2;
    wrist.position.set(1.66, 1.48, 0);
    armPivot.add(wrist);

    const jawTop = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.16), matWhite);
    jawTop.position.set(1.94, 1.59, 0);
    const jawBot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.16), matWhite);
    jawBot.position.set(1.94, 1.37, 0);
    armPivot.add(jawTop, jawBot);

    registerPart(armPivot, 'Articulated Linkage & Parallel Gripper (J3–J4)', new THREE.Vector3(0.75, 1.15, 0), 540);
    animatedParts.push(armPivot);
  } else {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 1), matDark);
    core.scale.set(1.25, 0.55, 1.25);
    core.position.set(0, 1.15, 0);
    registerPart(core, 'Flight Controller Core', new THREE.Vector3(0, 0.35, 0), 240);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), matWhite);
    dome.position.set(0, 1.34, 0);
    registerPart(dome, 'GPS & Optical Flow Dome', new THREE.Vector3(0, 1.25, 0), 55);

    const skidL = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 12), matMid);
    skidL.rotation.z = Math.PI / 2;
    skidL.position.set(0, 0.58, 0.52);
    registerPart(skidL, 'Right Landing Skid', new THREE.Vector3(0, -0.65, 0.65), 48);

    const skidR = skidL.clone();
    skidR.position.set(0, 0.58, -0.52);
    registerPart(skidR, 'Left Landing Skid', new THREE.Vector3(0, -0.65, -0.65), 48);

    const angles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
    angles.forEach((ang, idx) => {
      const armUnit = new THREE.Group();
      const boom = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.1), matLight);
      boom.position.set(Math.cos(ang) * 0.65, 1.15, Math.sin(ang) * 0.65);
      boom.rotation.y = -ang;
      const motorBell = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 18), matMid);
      motorBell.position.set(Math.cos(ang) * 1.15, 1.26, Math.sin(ang) * 1.15);
      const prop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.1), matWhite);
      prop.position.set(Math.cos(ang) * 1.15, 1.39, Math.sin(ang) * 1.15);
      armUnit.add(boom, motorBell);
      registerPart(armUnit, `Brushless Arm Assembly M${idx + 1}`, new THREE.Vector3(Math.cos(ang) * 0.85, 0.1, Math.sin(ang) * 0.85), 95);
      registerPart(prop, `Rotor Blade M${idx + 1}`, new THREE.Vector3(Math.cos(ang) * 0.85, 0.95, Math.sin(ang) * 0.85), 18);
      animatedParts.push(prop);
    });
  }

  return { group, animatedParts, partSpecs };
}

function createGearMesh(teeth: number, radius: number, thickness: number, material: THREE.Material): THREE.Group {
  const gear = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius * 0.88, thickness, 28), material);
  disc.rotation.x = Math.PI / 2;
  gear.add(disc);
  const toothGeo = new THREE.BoxGeometry((2 * Math.PI * radius) / (teeth * 2.1), radius * 0.26, thickness * 0.92);
  for (let i = 0; i < teeth; i++) {
    const angle = (i / teeth) * Math.PI * 2;
    const tooth = new THREE.Mesh(toothGeo, material);
    tooth.position.set(Math.cos(angle) * (radius * 0.95), Math.sin(angle) * (radius * 0.95), 0);
    tooth.rotation.z = angle + Math.PI / 2;
    gear.add(tooth);
  }
  return gear;
}

export function RoboticsEngineeringV40View() {
  const { activeUid, saveNote } = useStudy();
  const [activeTab, setActiveTab] = useState<RoboticsTab>('robot_builder');
  const [store, setStore] = useState<V40StoreState>(() => loadV40Store(activeUid));

  useEffect(() => {
    setStore(loadV40Store(activeUid));
  }, [activeUid]);

  const updateStore = (updater: (prev: V40StoreState) => V40StoreState) => {
    setStore((prev) => {
      const next = updater(prev);
      saveV40Store(activeUid, next);
      return next;
    });
  };

  // ── #21 Virtual Robot Builder (Three.js) ──
  const [archetype, setArchetype] = useState<RobotArchetype>('rover');
  const [robotExplode, setRobotExplode] = useState(0);
  const [robotRunning, setRobotRunning] = useState(true);
  const [robotPartsInfo, setRobotPartsInfo] = useState<Array<{ name: string; massG: number }>>([]);
  const [robotLabels, setRobotLabels] = useState<Array<{ id: string; label: string }>>([]);
  const [showRobotLabels, setShowRobotLabels] = useState(true);
  const [robotFullscreen, setRobotFullscreen] = useState(false);
  const [robotWebglError, setRobotWebglError] = useState<string | null>(null);
  const [robotRetryNonce, setRobotRetryNonce] = useState(0);
  const robotMountRef = useRef<HTMLDivElement | null>(null);
  const robotLabelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const showRobotLabelsRef = useRef(showRobotLabels);
  const robotExplodeRef = useRef(robotExplode);
  const robotRunningRef = useRef(robotRunning);
  robotExplodeRef.current = robotExplode;
  robotRunningRef.current = robotRunning;
  showRobotLabelsRef.current = showRobotLabels;

  useEffect(() => {
    if (activeTab !== 'robot_builder') return;
    const built = buildMonochromeRobotGroup(archetype);
    setRobotPartsInfo(built.partSpecs.map((p) => ({ name: p.name, massG: p.massG })));
    const robotLabelAnchors: Array<{ id: string; label: string; obj: THREE.Object3D }> = [];
    built.group.children.forEach((child, idx) => {
      const label = child.userData.partLabel as string | undefined;
      if (label && robotLabelAnchors.length < 8) {
        robotLabelAnchors.push({ id: `r_${idx}`, label, obj: child });
      }
    });
    setRobotLabels(robotLabelAnchors.map(({ id, label }) => ({ id, label })));

    const container = robotMountRef.current;
    if (!container) {
      disposeObject3D(built.group);
      return;
    }

    const safe = createSafeWebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setRobotWebglError(safe.reason);
      disposeObject3D(built.group);
      return;
    }
    setRobotWebglError(null);

    const renderer = safe.renderer;
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);

    const camera = new THREE.PerspectiveCamera(42, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.set(3.8, 2.7, 4.1);

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(5, 8, 6);
    const rimLight = new THREE.DirectionalLight(0xd0d0d0, 1.1);
    rimLight.position.set(-5, 4, -5);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x1a1a1a, 0.7);
    scene.add(keyLight, rimLight, hemi);

    const grid = new THREE.GridHelper(10, 20, 0x404040, 0x1e1e1e);
    scene.add(grid);

    scene.add(built.group);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.85, 0);

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setRobotWebglError('WebGL context lost in browser GPU process.'),
      () => setRobotWebglError(null),
    );

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const ex = robotExplodeRef.current;

      built.group.children.forEach((child) => {
        const bp = child.userData.basePos as THREE.Vector3 | undefined;
        const dir = child.userData.explodeDir as THREE.Vector3 | undefined;
        if (bp && dir) {
          child.position.copy(bp).addScaledVector(dir, ex);
        }
      });

      if (robotRunningRef.current) {
        if (archetype === 'rover') {
          built.animatedParts.forEach((p, idx) => {
            if (idx === 0) p.rotation.y += dt * 3.0;
            else p.rotation.z -= dt * 3.5;
          });
        } else if (archetype === 'arm') {
          if (built.animatedParts[0]) {
            built.animatedParts[0].rotation.y = Math.sin(elapsed * 0.9) * 0.65;
          }
        } else {
          built.animatedParts.forEach((p, idx) => {
            p.rotation.y += dt * (idx % 2 === 0 ? 18 : -18);
          });
        }
      }

      controls.update();
      renderer.render(scene, camera);

      const lw = Math.max(1, container.clientWidth);
      const lh = Math.max(1, container.clientHeight);
      for (const anchor of robotLabelAnchors) {
        updateProjectedLabelEl(
          robotLabelElsRef.current[anchor.id],
          anchor.obj,
          camera,
          lw,
          lh,
          showRobotLabelsRef.current,
          0.52,
        );
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      detachCtxListeners();
      controls.dispose();
      disposeObject3D(built.group);
      grid.geometry.dispose();
      (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((m) => m.dispose());
      env.dispose();
      disposeSafeWebGLRenderer(renderer, container);
    };
  }, [activeTab, archetype, robotRetryNonce]);

  // ── #22 Arduino Simulator ──
  const [arduinoWb, setArduinoWb] = useState(() => createDefaultWorkbench(true));
  const [arduinoRunning, setArduinoRunning] = useState(true);
  const [arduinoElapsed, setArduinoElapsed] = useState(0);
  const [arduinoResistor, setArduinoResistor] = useState(220);

  useEffect(() => {
    if (activeTab !== 'arduino' || !arduinoRunning) return;
    const id = window.setInterval(() => {
      setArduinoElapsed((e) => e + 0.15);
    }, 150);
    return () => window.clearInterval(id);
  }, [activeTab, arduinoRunning]);

  const arduinoRuntime = useMemo(
    () => evaluateArduinoWorkbench(arduinoWb, arduinoRunning, arduinoElapsed, undefined, arduinoResistor),
    [arduinoWb, arduinoRunning, arduinoElapsed, arduinoResistor],
  );

  // ── #23 ESP32 Simulator ──
  const [espPins, setEspPins] = useState<Record<number, boolean>>({
    2: true,
    4: false,
    5: true,
    13: false,
    18: true,
    19: false,
    21: true,
    22: true,
  });
  const [espPwm, setEspPwm] = useState(180);
  const [espAdc, setEspAdc] = useState(2048);
  const [espWifiEnabled, setEspWifiEnabled] = useState(true);
  const [espBleEnabled, setEspBleEnabled] = useState(true);
  const espVoltageMv = Math.round((espAdc / 4095) * 3300);
  const espRssi = espWifiEnabled ? -52 - Math.round((espPwm / 255) * 14) : -127;

  // ── #24 Circuit Designer ──
  const [cktVoltage, setCktVoltage] = useState(9);
  const [cktResistance, setCktResistance] = useState(330);
  const [cktCapacitanceUf, setCktCapacitanceUf] = useState(100);
  const [cktSwitchClosed, setCktSwitchClosed] = useState(true);
  const [cktHasLed, setCktHasLed] = useState(true);

  const cktMetrics = useMemo(() => {
    const vDrop = cktHasLed ? 2.0 : 0;
    const vNet = Math.max(0, cktVoltage - vDrop);
    const currentAmps = cktSwitchClosed ? vNet / Math.max(1, cktResistance) : 0;
    const currentMa = currentAmps * 1000;
    const powerMw = cktVoltage * currentMa;
    const tauMs = cktResistance * (cktCapacitanceUf * 1e-6) * 1000;
    const safeLed = !cktHasLed || currentMa <= 25;
    return { currentMa, powerMw, tauMs, safeLed };
  }, [cktVoltage, cktResistance, cktCapacitanceUf, cktSwitchClosed, cktHasLed]);

  // ── #25 Sensor Visualization (Canvas Oscilloscope) ──
  const [sensorKind, setSensorKind] = useState<'ultrasonic' | 'imu' | 'dht22' | 'lidar'>('ultrasonic');
  const [sensorFreq, setSensorFreq] = useState(1.8);
  const [sensorNoise, setSensorNoise] = useState(0.08);
  const [sensorPaused, setSensorPaused] = useState(false);
  const [sensorReadout, setSensorReadout] = useState({ current: 0, min: 0, max: 0, unit: 'cm' });
  const sensorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (activeTab !== 'sensors') return;
    const canvas = sensorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const samples: number[] = Array.from({ length: 180 }, () => 0);
    let phase = 0;
    let rafId = 0;
    let frameCount = 0;

    const unitMap = { ultrasonic: 'cm', imu: 'deg', dht22: '°C', lidar: 'm' };

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      if (!sensorPaused) {
        phase += 0.045 * sensorFreq;
        let val = 0;
        const jitter = (Math.sin(phase * 13.7) * 0.5 + Math.cos(phase * 23.1) * 0.5) * sensorNoise;
        if (sensorKind === 'ultrasonic') val = 45 + Math.sin(phase) * 28 + jitter * 40;
        else if (sensorKind === 'imu') val = Math.sin(phase * 1.2) * 32 + Math.cos(phase * 0.5) * 12 + jitter * 25;
        else if (sensorKind === 'dht22') val = 24.5 + Math.sin(phase * 0.25) * 3.2 + jitter * 4;
        else val = 3.2 + Math.abs(Math.sin(phase * 1.5)) * 4.5 + jitter * 2;
        samples.push(val);
        if (samples.length > 180) samples.shift();
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#0A0A0A';
      ctx.fillRect(0, 0, w, h);

      // Monochrome oscilloscope grid
      ctx.strokeStyle = '#1C1C1C';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy <= h; gy += 36) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      const minVal = Math.min(...samples);
      const maxVal = Math.max(...samples);
      const span = Math.max(0.5, maxVal - minVal);

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      samples.forEach((v, idx) => {
        const x = (idx / (samples.length - 1)) * w;
        const norm = (v - minVal) / span;
        const y = h - 22 - norm * (h - 44);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      frameCount++;
      if (frameCount % 8 === 0) {
        setSensorReadout({
          current: samples[samples.length - 1] ?? 0,
          min: minVal,
          max: maxVal,
          unit: unitMap[sensorKind],
        });
      }
    };
    draw();
    return () => cancelAnimationFrame(rafId);
  }, [activeTab, sensorKind, sensorFreq, sensorNoise, sensorPaused]);

  // ── #26 Motor Control Simulation (PID Step Response) ──
  const [pidKp, setPidKp] = useState(1.6);
  const [pidKi, setPidKi] = useState(0.45);
  const [pidKd, setPidKd] = useState(0.22);
  const [pidSetpoint, setPidSetpoint] = useState(120);
  const [pidLoad, setPidLoad] = useState(0.15);
  const pidCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const pidResult = useMemo(() => {
    const dt = 0.025;
    const steps = 160;
    const rpmSeries: number[] = [];
    let rpm = 0;
    let vel = 0;
    let integral = 0;
    let prevErr = pidSetpoint;
    let maxRpm = 0;

    for (let i = 0; i < steps; i++) {
      const err = pidSetpoint - rpm;
      integral = Math.max(-400, Math.min(400, integral + err * dt));
      const deriv = (err - prevErr) / dt;
      prevErr = err;
      const u = pidKp * err + pidKi * integral + pidKd * deriv;
      const accel = u * 0.9 - vel * (1.8 + pidLoad * 2.5) - rpm * pidLoad * 0.25;
      vel += accel * dt;
      rpm = Math.max(0, rpm + vel * dt);
      if (rpm > maxRpm) maxRpm = rpm;
      rpmSeries.push(rpm);
    }

    const finalRpm = rpmSeries[rpmSeries.length - 1] ?? 0;
    const overshootPct = pidSetpoint > 0 ? Math.max(0, ((maxRpm - pidSetpoint) / pidSetpoint) * 100) : 0;
    const steadyErr = Math.abs(pidSetpoint - finalRpm);
    return { rpmSeries, overshootPct, steadyErr, finalRpm };
  }, [pidKp, pidKi, pidKd, pidSetpoint, pidLoad]);

  useEffect(() => {
    if (activeTab !== 'motor_pid') return;
    const canvas = pidCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0A0A0A';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#1C1C1C';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= w; gx += 60) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= h; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const yMax = Math.max(pidSetpoint * 1.5, ...pidResult.rpmSeries, 50);
    const toY = (val: number) => h - 24 - (val / yMax) * (h - 44);

    // Setpoint dashed line
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#808080';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, toY(pidSetpoint));
    ctx.lineTo(w, toY(pidSetpoint));
    ctx.stroke();
    ctx.restore();

    // Actual RPM curve
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    pidResult.rpmSeries.forEach((v, idx) => {
      const x = (idx / (pidResult.rpmSeries.length - 1)) * w;
      const y = toY(v);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#D0D0D0';
    ctx.font = '11px monospace';
    ctx.fillText(`Setpoint: ${pidSetpoint} RPM (dashed)`, 12, 18);
    ctx.fillText(`Actual Response (solid white)`, 12, 34);
  }, [activeTab, pidResult, pidSetpoint]);

  // ── #27 Robotics Tutor ──
  const [tutorQuestion, setTutorQuestion] = useState(
    'How do I wire an L298N H-bridge motor driver to an Arduino Uno with separate 9V motor power and avoid ground loop issues?',
  );
  const [tutorContext, setTutorContext] = useState('Arduino Uno, L298N H-Bridge, 2x 6V DC Motors, 9V Pack');
  const [tutorLoading, setTutorLoading] = useState(false);
  const [tutorError, setTutorError] = useState('');
  const [tutorOut, setTutorOut] = useState<{
    tutor: {
      conceptSummary: string;
      stepByStepGuide: string[];
      wiringOrFormulaNote: string;
      sampleCode: string;
      hardwareSafetyWarning: string;
    };
    meta: V40ApiMeta;
  } | null>(null);

  const runRoboticsTutor = async () => {
    setTutorLoading(true);
    setTutorError('');
    try {
      const res = await v40Post<NonNullable<typeof tutorOut>>('/api/v40/robotics/tutor', {
        question: tutorQuestion,
        hardwareContext: tutorContext,
      });
      setTutorOut(res);
    } catch (e) {
      setTutorError(e instanceof Error ? e.message : 'Robotics Tutor failed.');
    } finally {
      setTutorLoading(false);
    }
  };

  // ── #28 Mechanical Assembly Studio (Three.js Planetary Gear Train) ──
  const [gearInputRpm, setGearInputRpm] = useState(60);
  const [sunTeeth, setSunTeeth] = useState(12);
  const [ringTeeth, setRingTeeth] = useState(36);
  const [gearExplode, setGearExplode] = useState(0);
  const [showGearLabels, setShowGearLabels] = useState(true);
  const [gearFullscreen, setGearFullscreen] = useState(false);
  const [gearWebglError, setGearWebglError] = useState<string | null>(null);
  const [gearRetryNonce, setGearRetryNonce] = useState(0);
  const gearMountRef = useRef<HTMLDivElement | null>(null);
  const gearLabelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const showGearLabelsRef = useRef(showGearLabels);
  const gearInputRpmRef = useRef(gearInputRpm);
  const gearExplodeRef = useRef(gearExplode);
  gearInputRpmRef.current = gearInputRpm;
  gearExplodeRef.current = gearExplode;
  showGearLabelsRef.current = showGearLabels;

  const gearRatio = 1 + ringTeeth / Math.max(6, sunTeeth);
  const carrierRpm = gearInputRpm / gearRatio;

  useEffect(() => {
    if (activeTab !== 'mechanical') return;
    const container = gearMountRef.current;
    if (!container) return;

    const safe = createSafeWebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setGearWebglError(safe.reason);
      return;
    }
    setGearWebglError(null);

    const renderer = safe.renderer;
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);

    const camera = new THREE.PerspectiveCamera(40, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.set(0, 1.4, 5.2);

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(4, 6, 7);
    const fill = new THREE.DirectionalLight(0x909090, 1.0);
    fill.position.set(-4, -3, 4);
    scene.add(key, fill, new THREE.AmbientLight(0x404040, 0.7));

    const assembly = new THREE.Group();
    const matSun = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.65 });
    const matPlanet = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, roughness: 0.38, metalness: 0.55 });
    const matRing = new THREE.MeshStandardMaterial({ color: 0x353535, roughness: 0.55, metalness: 0.45 });
    const matShaft = new THREE.MeshStandardMaterial({ color: 0x707070, roughness: 0.3, metalness: 0.8 });

    const sunRadius = 0.65;
    const planetRadius = 0.55;
    const orbitR = sunRadius + planetRadius;

    const sunGear = createGearMesh(sunTeeth, sunRadius, 0.34, matSun);
    const driveShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 20), matShaft);
    driveShaft.rotation.x = Math.PI / 2;
    driveShaft.position.z = -0.35;
    sunGear.add(driveShaft);
    assembly.add(sunGear);

    const carrierGroup = new THREE.Group();
    const planetGears: THREE.Group[] = [];
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const p = createGearMesh(10, planetRadius, 0.3, matPlanet);
      p.position.set(Math.cos(ang) * orbitR, Math.sin(ang) * orbitR, 0);
      carrierGroup.add(p);
      planetGears.push(p);

      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.62, 14), matShaft);
      pin.rotation.x = Math.PI / 2;
      pin.position.set(Math.cos(ang) * orbitR, Math.sin(ang) * orbitR, 0.24);
      carrierGroup.add(pin);
    }

    const carrierPlate = new THREE.Mesh(new THREE.TorusGeometry(orbitR, 0.07, 12, 36), matSun);
    carrierPlate.position.z = 0.45;
    carrierGroup.add(carrierPlate);
    assembly.add(carrierGroup);

    const ringHousing = new THREE.Mesh(new THREE.TorusGeometry(orbitR + planetRadius + 0.16, 0.18, 16, 48), matRing);
    assembly.add(ringHousing);

    scene.add(assembly);

    const gearLabelAnchors: Array<{ id: string; obj: THREE.Object3D }> = [
      { id: 'sun', obj: sunGear },
      { id: 'planet', obj: planetGears[0] },
      { id: 'carrier', obj: carrierPlate },
      { id: 'ring', obj: ringHousing },
    ];

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setGearWebglError('WebGL context lost in browser GPU process.'),
      () => setGearWebglError(null),
    );

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const ratioLocal = 1 + ringTeeth / Math.max(6, sunTeeth);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const omegaSun = (gearInputRpmRef.current * Math.PI * 2) / 60;
      sunGear.rotation.z += omegaSun * dt;
      carrierGroup.rotation.z += (omegaSun / ratioLocal) * dt;
      planetGears.forEach((p) => {
        p.rotation.z -= omegaSun * (sunRadius / planetRadius) * dt;
      });

      const ex = gearExplodeRef.current;
      sunGear.position.z = -ex * 0.85;
      carrierGroup.position.z = ex * 0.55;
      ringHousing.position.z = ex * 1.15;

      controls.update();
      renderer.render(scene, camera);

      const lw = Math.max(1, container.clientWidth);
      const lh = Math.max(1, container.clientHeight);
      for (const anchor of gearLabelAnchors) {
        updateProjectedLabelEl(
          gearLabelElsRef.current[anchor.id],
          anchor.obj,
          camera,
          lw,
          lh,
          showGearLabelsRef.current,
          0.55,
        );
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      detachCtxListeners();
      controls.dispose();
      disposeObject3D(assembly);
      env.dispose();
      disposeSafeWebGLRenderer(renderer, container);
    };
  }, [activeTab, sunTeeth, ringTeeth, gearRetryNonce]);

  // ── #29 Robotics Project Library ──
  const [projSearch, setProjSearch] = useState('');
  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjBoard, setNewProjBoard] = useState<V40RoboticsProject['board']>('ESP32');
  const [newProjDiff, setNewProjDiff] = useState<V40RoboticsProject['difficulty']>('Intermediate');
  const [newProjBom, setNewProjBom] = useState('');
  const [newProjSummary, setNewProjSummary] = useState('');

  const addRoboticsProject = () => {
    if (!newProjTitle.trim()) return;
    const item: V40RoboticsProject = {
      id: makeV40Id('rp'),
      title: newProjTitle.trim(),
      board: newProjBoard,
      difficulty: newProjDiff,
      bom: newProjBom
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      summary: newProjSummary.trim() || 'Custom mechatronics build.',
    };
    updateStore((prev) => ({ ...prev, roboticsProjects: [item, ...prev.roboticsProjects] }));
    setNewProjTitle('');
    setNewProjBom('');
    setNewProjSummary('');
  };

  const downloadProjectBom = (proj: V40RoboticsProject) => {
    const content = [
      `SCARVEX ROBOTICS PROJECT BOM — ${proj.title}`,
      `Board: ${proj.board} | Difficulty: ${proj.difficulty}`,
      `Summary: ${proj.summary}`,
      '',
      'Bill of Materials:',
      ...proj.bom.map((b, i) => `  ${i + 1}. ${b}`),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_bom.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── #30 Engineering Workshop Calculators ──
  const [beamMomentNm, setBeamMomentNm] = useState(45);
  const [beamDistMm, setBeamDistMm] = useState(12);
  const [beamInertiaMm4, setBeamInertiaMm4] = useState(18000);
  const [torqueInNm, setTorqueInNm] = useState(1.2);
  const [gearZ1, setGearZ1] = useState(14);
  const [gearZ2, setGearZ2] = useState(56);
  const [gearEff, setGearEff] = useState(0.92);
  const [battMah, setBattMah] = useState(2200);
  const [loadMa, setLoadMa] = useState(480);
  const [divVin, setDivVin] = useState(12);
  const [divR1, setDivR1] = useState(10000);
  const [divR2, setDivR2] = useState(4700);

  const beamStressMpa = ((beamMomentNm * 1000) * beamDistMm) / Math.max(1, beamInertiaMm4);
  const torqueOutNm = torqueInNm * (gearZ2 / Math.max(1, gearZ1)) * gearEff;
  const battHours = (battMah * 0.85) / Math.max(1, loadMa);
  const divVout = (divVin * divR2) / Math.max(1, divR1 + divR2);

  const filteredProjects = useMemo(() => {
    const q = projSearch.trim().toLowerCase();
    if (!q) return store.roboticsProjects;
    return store.roboticsProjects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.board.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.bom.some((b) => b.toLowerCase().includes(q)),
    );
  }, [projSearch, store.roboticsProjects]);

  return (
    <div className="space-y-6 text-white">
      <div className="rounded-xl border border-[#292929] bg-[#111111] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX EDU AI · ROBOTICS & CIRCUITS
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              Robotics & Engineering Studio
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              3D WebGL robot & planetary gear assemblies, deterministic Arduino/ESP32 firmware, circuit & PID labs, and AI Robotics Tutor.
            </p>
          </div>
          <span className="rounded border border-[#292929] bg-[#181818] px-3 py-1.5 font-mono text-xs text-[#D0D0D0]">
            Three.js + Canvas Physics · 10 Modules
          </span>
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

      {/* #21 Virtual Robot Builder */}
      {activeTab === 'robot_builder' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-[#292929] bg-[#111111] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {(['rover', 'arm', 'quadrotor'] as RobotArchetype[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setArchetype(k)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      archetype === k
                        ? 'border-white bg-white text-black'
                        : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-white'
                    }`}
                  >
                    {k === 'rover' ? '4WD Autonomous Rover' : k === 'arm' ? '4-DOF Articulated Arm' : 'Quadrotor UAV'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setRobotRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white bg-black px-3 py-1.5 text-xs text-white hover:bg-[#222222]"
              >
                {robotRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {robotRunning ? 'Pause Kinematics' : 'Run Kinematics'}
              </button>
            </div>
            <div
              className={`w-full overflow-hidden bg-[#111111] ${
                robotFullscreen
                  ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
                  : 'relative h-[380px] rounded-lg border border-[#292929]'
              }`}
            >
              <div ref={robotMountRef} className="w-full h-full" />
              {!robotWebglError && (
                <>
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    {robotLabels.map((item) => (
                      <div
                        key={item.id}
                        ref={(el) => {
                          robotLabelElsRef.current[item.id] = el;
                        }}
                        style={{ opacity: 0 }}
                        className="absolute top-0 left-0 whitespace-nowrap rounded-md border border-white/25 bg-[#0a0a0f]/90 px-2 py-0.5 text-[10px] font-medium text-white shadow-md transition-opacity duration-150"
                      >
                        {item.label}
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRobotLabels((v) => !v)}
                    className={`absolute top-2.5 right-14 z-10 inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      showRobotLabels
                        ? 'border-white/40 bg-white text-black'
                        : 'border-white/20 bg-[#0a0a0f]/90 text-white/80 hover:text-white'
                    }`}
                  >
                    <Tag className="h-3 w-3" />
                    Labels
                  </button>
                </>
              )}
              {robotWebglError && (
                <div className="absolute inset-0 z-10">
                  <WebGLFallbackView
                    title={
                      archetype === 'rover'
                        ? '4WD Autonomous Rover Blueprint'
                        : archetype === 'arm'
                          ? '4-DOF Articulated Arm Blueprint'
                          : 'Quadrotor UAV Blueprint'
                    }
                    reason={robotWebglError}
                    schematic={archetype}
                    metrics={[
                      { label: 'Components', value: String(robotPartsInfo.length) },
                      { label: 'Total Mass', value: `${robotPartsInfo.reduce((acc, p) => acc + p.massG, 0)} g` },
                      { label: 'Exploded', value: `${Math.round(robotExplode * 100)}%` },
                    ]}
                    onRetry={() => setRobotRetryNonce((n) => n + 1)}
                    className="rounded-lg border-0"
                  />
                </div>
              )}
              <ViewportFullscreenHud
                isFullscreen={robotFullscreen}
                onToggleFullscreen={() => setRobotFullscreen((f) => !f)}
                fullscreenPositionClass="top-2.5 right-2.5"
                toolsPositionClass="bottom-3 right-3"
                title="Robot Builder Tools"
                showLabels={showRobotLabels}
                onToggleLabels={() => setShowRobotLabels((v) => !v)}
                autoRotate={robotRunning}
                onToggleAutoRotate={() => setRobotRunning((r) => !r)}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-300">
                    <span>Explode Assembly</span>
                    <span className="font-mono text-white">{Math.round(robotExplode * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={robotExplode}
                    onChange={(e) => setRobotExplode(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </div>
              </ViewportFullscreenHud>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
              <label className="flex flex-1 items-center gap-3 text-xs text-[#D0D0D0]">
                <span className="font-mono uppercase text-[#A1A1AA]">Exploded View</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={robotExplode}
                  onChange={(e) => setRobotExplode(Number(e.target.value))}
                  className="flex-1 accent-white"
                />
                <span className="font-mono text-white">{Math.round(robotExplode * 100)}%</span>
              </label>
              <span className="font-mono text-xs text-[#A1A1AA]">Drag to orbit · Scroll to zoom</span>
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white">Sub-Assembly Bill of Parts</h2>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3 flex justify-between text-xs font-mono">
              <span className="text-[#A1A1AA]">Total Components: {robotPartsInfo.length}</span>
              <span className="text-white">
                Est. Mass: {robotPartsInfo.reduce((acc, p) => acc + p.massG, 0)} g
              </span>
            </div>
            <div className="max-h-[310px] space-y-2 overflow-y-auto pr-1">
              {robotPartsInfo.map((p, idx) => (
                <div
                  key={`${p.name}_${idx}`}
                  className="flex items-center justify-between rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs"
                >
                  <span className="text-[#D0D0D0]">{p.name}</span>
                  <span className="font-mono text-[#A1A1AA]">{p.massG} g</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* #22 Arduino Simulator */}
      {activeTab === 'arduino' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Arduino Sketch Editor</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setArduinoRunning((r) => !r)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#E4E4E7]"
                >
                  {arduinoRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {arduinoRunning ? 'Pause MCU' : 'Run Sketch'}
                </button>
                <button
                  type="button"
                  onClick={() => setArduinoElapsed(0)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white bg-black px-2.5 py-1.5 text-xs text-white hover:bg-[#222222]"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ARDUINO_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() =>
                    setArduinoWb((prev) => ({
                      ...prev,
                      board: tpl.board,
                      supplyVoltage: tpl.board === 'esp32' ? 3.3 : 5.0,
                      code: tpl.code,
                      templateId: tpl.id,
                    }))
                  }
                  className={`rounded border px-2.5 py-1 text-[11px] transition-colors ${
                    arduinoWb.templateId === tpl.id
                      ? 'border-white bg-white text-black font-semibold'
                      : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-white'
                  }`}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
            <textarea
              value={arduinoWb.code}
              onChange={(e) => setArduinoWb((prev) => ({ ...prev, code: e.target.value }))}
              rows={14}
              spellCheck={false}
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 font-mono text-xs text-white focus:border-white focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-4">
            <h2 className="text-sm font-semibold text-white">Live Hardware & Serial Monitor</h2>

            {/* 16x2 Monochrome LCD */}
            <div className="rounded-lg border-2 border-[#D0D0D0] bg-[#000000] p-3 font-mono">
              <p className="text-[10px] uppercase tracking-widest text-[#A1A1AA]">16×2 I2C LCD</p>
              <p className="mt-1 text-sm tracking-wider text-white">{arduinoRuntime.lcdLine1}</p>
              <p className="text-sm tracking-wider text-[#D0D0D0]">{arduinoRuntime.lcdLine2}</p>
            </div>

            {/* GPIO Pin States */}
            <div className="grid grid-cols-4 gap-2">
              {[13, 12, 11, 9].map((pin) => {
                const high = Boolean(arduinoRuntime.digitalPins[pin]) || (arduinoRuntime.pwmPins[pin] ?? 0) > 10;
                return (
                  <div
                    key={pin}
                    className={`rounded-lg border p-2.5 text-center font-mono text-xs ${
                      high ? 'border-white bg-white text-black font-bold' : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
                    }`}
                  >
                    <div>D{pin}</div>
                    <div className="mt-0.5 text-[10px]">
                      {pin === 11 && (arduinoRuntime.pwmPins[11] ?? 0) > 0
                        ? `PWM ${arduinoRuntime.pwmPins[11]}`
                        : high
                          ? 'HIGH'
                          : 'LOW'}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Interactive Inputs */}
            <div className="space-y-2 rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs">
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">HC-SR04 Obstacle Distance</span>
                <input
                  type="range"
                  min={5}
                  max={120}
                  value={arduinoWb.obstacleDistanceCm}
                  onChange={(e) => setArduinoWb((p) => ({ ...p, obstacleDistanceCm: Number(e.target.value) }))}
                  className="w-40 accent-white"
                />
                <span className="w-14 text-right font-mono text-white">{arduinoWb.obstacleDistanceCm} cm</span>
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">Series Limiter Resistor</span>
                <input
                  type="range"
                  min={47}
                  max={1000}
                  step={10}
                  value={arduinoResistor}
                  onChange={(e) => setArduinoResistor(Number(e.target.value))}
                  className="w-40 accent-white"
                />
                <span className="w-14 text-right font-mono text-white">{arduinoResistor} Ω</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono text-xs">
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-2.5">
                <p className="text-[10px] text-[#A1A1AA]">SERVO ANGLE</p>
                <p className="mt-0.5 text-base font-bold text-white">{arduinoRuntime.servoAngle}°</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-2.5">
                <p className="text-[10px] text-[#A1A1AA]">TOTAL CURRENT</p>
                <p className="mt-0.5 text-base font-bold text-white">{arduinoRuntime.totalCurrentMa.toFixed(1)} mA</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-2.5">
                <p className="text-[10px] text-[#A1A1AA]">POWER DRAW</p>
                <p className="mt-0.5 text-base font-bold text-white">{arduinoRuntime.powerMw.toFixed(0)} mW</p>
              </div>
            </div>

            {arduinoRuntime.warnings.length > 0 && (
              <div className="rounded-lg border border-white bg-[#222222] p-3 text-xs text-white">
                <p className="font-semibold uppercase tracking-wider">Circuit Safety Warning</p>
                {arduinoRuntime.warnings.map((w, i) => (
                  <p key={i} className="mt-1 text-[#D0D0D0]">• {w}</p>
                ))}
              </div>
            )}

            <div className="rounded-lg border border-[#292929] bg-[#000000] p-3 font-mono text-[11px] text-[#D0D0D0] space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">Serial Monitor @ 115200 baud</p>
              {arduinoRuntime.serialLog.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* #23 ESP32 Simulator */}
      {activeTab === 'esp32' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">ESP32-WROOM-32 Dual-Core Bench</h2>
                <p className="text-xs text-[#A1A1AA]">3.3V Logic · 12-bit ADC · 802.11 b/g/n Wi-Fi · BLE 4.2</p>
              </div>
              <span className="rounded border border-[#292929] bg-[#111111] px-2.5 py-1 font-mono text-xs text-white">
                240 MHz · 3.3V
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {Object.entries(espPins).map(([pin, state]) => (
                <button
                  key={pin}
                  type="button"
                  onClick={() => setEspPins((prev) => ({ ...prev, [Number(pin)]: !prev[Number(pin)] }))}
                  className={`rounded-lg border p-2.5 text-center font-mono text-xs transition-colors ${
                    state ? 'border-white bg-white text-black font-bold' : 'border-[#292929] bg-[#111111] text-[#A1A1AA] hover:border-white'
                  }`}
                >
                  <div>GPIO {pin}</div>
                  <div className="text-[10px]">{state ? '3.3V HIGH' : '0V LOW'}</div>
                </button>
              ))}
            </div>

            <div className="space-y-3 rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs">
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">LEDC PWM Duty (GPIO 18)</span>
                <input
                  type="range"
                  min={0}
                  max={255}
                  value={espPwm}
                  onChange={(e) => setEspPwm(Number(e.target.value))}
                  className="w-40 accent-white"
                />
                <span className="w-20 text-right font-mono text-white">{espPwm} ({Math.round((espPwm / 255) * 100)}%)</span>
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">ADC1_CH0 (GPIO 36)</span>
                <input
                  type="range"
                  min={0}
                  max={4095}
                  value={espAdc}
                  onChange={(e) => setEspAdc(Number(e.target.value))}
                  className="w-40 accent-white"
                />
                <span className="w-20 text-right font-mono text-white">{espAdc} ({espVoltageMv} mV)</span>
              </label>
              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setEspWifiEnabled((w) => !w)}
                  className={`flex-1 rounded-lg border py-1.5 font-mono text-xs ${
                    espWifiEnabled ? 'border-white bg-white text-black font-semibold' : 'border-[#292929] bg-[#181818] text-[#A1A1AA]'
                  }`}
                >
                  Wi-Fi STA: {espWifiEnabled ? 'CONNECTED' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setEspBleEnabled((b) => !b)}
                  className={`flex-1 rounded-lg border py-1.5 font-mono text-xs ${
                    espBleEnabled ? 'border-white bg-white text-black font-semibold' : 'border-[#292929] bg-[#181818] text-[#A1A1AA]'
                  }`}
                >
                  BLE Beacon: {espBleEnabled ? 'ADVERTISING' : 'OFF'}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Simulated IoT Telemetry Packet</h2>
            <pre className="overflow-x-auto rounded-lg border border-[#292929] bg-[#000000] p-4 font-mono text-xs text-[#D0D0D0]">
{JSON.stringify(
  {
    device: 'SCARVEX-ESP32-NODE-01',
    logicLevelV: 3.3,
    wifi: { enabled: espWifiEnabled, rssiDbm: espRssi, ip: espWifiEnabled ? '192.168.4.21' : null },
    ble: { advertising: espBleEnabled, serviceUuid: '0x181A-ENV-SENSING' },
    adcRaw: espAdc,
    adcMillivolts: espVoltageMv,
    pwmDutyCyclePct: Number(((espPwm / 255) * 100).toFixed(1)),
    activeHighGpios: Object.entries(espPins)
      .filter(([, v]) => v)
      .map(([k]) => Number(k)),
  },
  null,
  2,
)}
            </pre>
            <p className="text-xs text-[#A1A1AA]">
              Note: This sandbox simulates ESP32 GPIO, ADC, PWM, and telemetry frames deterministically in the browser without requiring physical USB serial hardware.
            </p>
          </div>
        </div>
      )}

      {/* #24 Circuit Designer */}
      {activeTab === 'circuit' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Interactive Monochrome DC/RC Circuit</h2>
            <svg viewBox="0 0 520 260" className="w-full rounded-lg border border-[#292929] bg-[#111111]">
              {/* Main loop wires */}
              <rect x="65" y="45" width="390" height="170" fill="none" stroke="#808080" strokeWidth="2" />
              {/* Battery Source left */}
              <rect x="45" y="100" width="40" height="60" fill="#0A0A0A" />
              <line x1="48" y1="115" x2="82" y2="115" stroke="#FFFFFF" strokeWidth="3" />
              <line x1="56" y1="130" x2="74" y2="130" stroke="#D0D0D0" strokeWidth="2" />
              <line x1="48" y1="145" x2="82" y2="145" stroke="#FFFFFF" strokeWidth="3" />
              <text x="20" y="134" fill="#FFFFFF" fontSize="12" fontFamily="monospace">{cktVoltage}V</text>

              {/* Top Switch */}
              <rect x="130" y="32" width="70" height="26" fill="#0A0A0A" />
              <circle cx="138" cy="45" r="4" fill="#FFFFFF" />
              <circle cx="192" cy="45" r="4" fill="#FFFFFF" />
              <line
                x1="138"
                y1="45"
                x2="192"
                y2={cktSwitchClosed ? 45 : 26}
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
              <text x="142" y="22" fill="#808080" fontSize="10" fontFamily="monospace">
                {cktSwitchClosed ? 'SW CLOSED' : 'SW OPEN'}
              </text>

              {/* Top Resistor */}
              <rect x="260" y="30" width="110" height="30" fill="#0A0A0A" />
              <polyline
                points="265,45 275,34 288,56 301,34 314,56 327,34 340,56 353,34 365,45"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.2"
              />
              <text x="290" y="22" fill="#FFFFFF" fontSize="11" fontFamily="monospace">{cktResistance}Ω</text>

              {/* Right Load (LED or Direct) */}
              <rect x="435" y="95" width="40" height="70" fill="#0A0A0A" />
              {cktHasLed ? (
                <>
                  <polygon
                    points="443,112 467,112 455,136"
                    fill={cktSwitchClosed && cktMetrics.currentMa > 0.5 ? '#FFFFFF' : '#303030'}
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  <line x1="442" y1="136" x2="468" y2="136" stroke="#FFFFFF" strokeWidth="2.5" />
                  <text x="414" y="175" fill="#D0D0D0" fontSize="10" fontFamily="monospace">LED (2V)</text>
                </>
              ) : (
                <line x1="455" y1="95" x2="455" y2="165" stroke="#FFFFFF" strokeWidth="2" />
              )}

              {/* Parallel Capacitor */}
              <line x1="340" y1="45" x2="340" y2="115" stroke="#808080" strokeWidth="1.5" strokeDasharray="4 3" />
              <line x1="322" y1="115" x2="358" y2="115" stroke="#D0D0D0" strokeWidth="2.5" />
              <line x1="322" y1="127" x2="358" y2="127" stroke="#D0D0D0" strokeWidth="2.5" />
              <line x1="340" y1="127" x2="340" y2="215" stroke="#808080" strokeWidth="1.5" strokeDasharray="4 3" />
              <text x="295" y="150" fill="#808080" fontSize="10" fontFamily="monospace">{cktCapacitanceUf}µF</text>

              {/* Ground symbol */}
              <line x1="255" y1="215" x2="255" y2="232" stroke="#D0D0D0" strokeWidth="2" />
              <line x1="240" y1="232" x2="270" y2="232" stroke="#D0D0D0" strokeWidth="2" />
              <line x1="246" y1="238" x2="264" y2="238" stroke="#808080" strokeWidth="2" />
              <line x1="251" y1="244" x2="259" y2="244" stroke="#808080" strokeWidth="2" />
            </svg>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Component Parameters & Ohm&apos;s Law Solver</h2>
            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">Supply Voltage (V)</span>
                <input type="range" min={1} max={24} step={0.5} value={cktVoltage} onChange={(e) => setCktVoltage(Number(e.target.value))} className="w-44 accent-white" />
                <span className="w-16 text-right font-mono text-white">{cktVoltage.toFixed(1)} V</span>
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">Series Resistance (R)</span>
                <input type="range" min={22} max={4700} step={10} value={cktResistance} onChange={(e) => setCktResistance(Number(e.target.value))} className="w-44 accent-white" />
                <span className="w-16 text-right font-mono text-white">{cktResistance} Ω</span>
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">Decoupling Capacitance (C)</span>
                <input type="range" min={1} max={1000} step={5} value={cktCapacitanceUf} onChange={(e) => setCktCapacitanceUf(Number(e.target.value))} className="w-44 accent-white" />
                <span className="w-16 text-right font-mono text-white">{cktCapacitanceUf} µF</span>
              </label>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCktSwitchClosed((s) => !s)}
                  className={`flex-1 rounded-lg border py-2 font-mono text-xs ${cktSwitchClosed ? 'border-white bg-white text-black font-semibold' : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'}`}
                >
                  Switch: {cktSwitchClosed ? 'CLOSED (ON)' : 'OPEN (OFF)'}
                </button>
                <button
                  type="button"
                  onClick={() => setCktHasLed((l) => !l)}
                  className={`flex-1 rounded-lg border py-2 font-mono text-xs ${cktHasLed ? 'border-white bg-white text-black font-semibold' : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'}`}
                >
                  LED Load: {cktHasLed ? 'ACTIVE (2.0V)' : 'BYPASSED'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">BRANCH CURRENT (I)</p>
                <p className="mt-1 text-lg font-bold text-white">{cktMetrics.currentMa.toFixed(2)} mA</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">TOTAL POWER (P)</p>
                <p className="mt-1 text-lg font-bold text-white">{cktMetrics.powerMw.toFixed(1)} mW</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">RC TIME CONSTANT (τ)</p>
                <p className="mt-1 text-lg font-bold text-white">{cktMetrics.tauMs.toFixed(1)} ms</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">SAFETY STATUS</p>
                <p className="mt-1 text-sm font-bold text-white">
                  {cktMetrics.safeLed ? 'WITHIN SAFE LIMIT' : 'OVERCURRENT (>25mA)'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* #25 Sensor Visualization */}
      {activeTab === 'sensors' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {([
                ['ultrasonic', 'HC-SR04 Ultrasonic'],
                ['imu', 'MPU-6050 IMU Pitch'],
                ['dht22', 'DHT22 Temperature'],
                ['lidar', '2D LiDAR Sweep'],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSensorKind(k)}
                  className={`rounded-lg border px-3 py-1.5 text-xs ${
                    sensorKind === k ? 'border-white bg-white text-black font-semibold' : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSensorPaused((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white bg-black px-3 py-1.5 text-xs text-white"
            >
              {sensorPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {sensorPaused ? 'Resume Trace' : 'Freeze Trace'}
            </button>
          </div>

          <canvas
            ref={sensorCanvasRef}
            width={760}
            height={260}
            className="w-full rounded-lg border border-[#292929] bg-[#111111]"
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs">
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">Signal Frequency</span>
                <input type="range" min={0.4} max={5} step={0.1} value={sensorFreq} onChange={(e) => setSensorFreq(Number(e.target.value))} className="w-44 accent-white" />
                <span className="font-mono text-white">{sensorFreq.toFixed(1)} Hz</span>
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-[#D0D0D0]">Sensor Noise Floor</span>
                <input type="range" min={0} max={0.5} step={0.02} value={sensorNoise} onChange={(e) => setSensorNoise(Number(e.target.value))} className="w-44 accent-white" />
                <span className="font-mono text-white">{Math.round(sensorNoise * 100)}%</span>
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono text-xs">
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">LIVE</p>
                <p className="mt-1 text-base font-bold text-white">{sensorReadout.current.toFixed(1)} {sensorReadout.unit}</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">MIN</p>
                <p className="mt-1 text-base font-bold text-[#D0D0D0]">{sensorReadout.min.toFixed(1)} {sensorReadout.unit}</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">MAX</p>
                <p className="mt-1 text-base font-bold text-[#D0D0D0]">{sensorReadout.max.toFixed(1)} {sensorReadout.unit}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* #26 Motor Control Simulation (PID) */}
      {activeTab === 'motor_pid' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Closed-Loop DC Motor PID Step Response</h2>
            <canvas
              ref={pidCanvasRef}
              width={680}
              height={280}
              className="w-full rounded-lg border border-[#292929] bg-[#111111]"
            />
            <div className="grid grid-cols-3 gap-3 font-mono text-xs">
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">FINAL RPM</p>
                <p className="mt-1 text-base font-bold text-white">{pidResult.finalRpm.toFixed(1)} RPM</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">OVERSHOOT</p>
                <p className="mt-1 text-base font-bold text-white">{pidResult.overshootPct.toFixed(1)}%</p>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">STEADY-STATE ERR</p>
                <p className="mt-1 text-base font-bold text-white">{pidResult.steadyErr.toFixed(2)} RPM</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-white">PID Controller Gains</h2>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Proportional (Kp)</span><span className="font-mono">{pidKp.toFixed(2)}</span></div>
              <input type="range" min={0.1} max={5} step={0.05} value={pidKp} onChange={(e) => setPidKp(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Integral (Ki)</span><span className="font-mono">{pidKi.toFixed(2)}</span></div>
              <input type="range" min={0} max={2.5} step={0.05} value={pidKi} onChange={(e) => setPidKi(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Derivative (Kd)</span><span className="font-mono">{pidKd.toFixed(2)}</span></div>
              <input type="range" min={0} max={1.5} step={0.02} value={pidKd} onChange={(e) => setPidKd(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Target Setpoint</span><span className="font-mono">{pidSetpoint} RPM</span></div>
              <input type="range" min={30} max={300} step={10} value={pidSetpoint} onChange={(e) => setPidSetpoint(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Mechanical Load</span><span className="font-mono">{pidLoad.toFixed(2)}</span></div>
              <input type="range" min={0} max={0.8} step={0.05} value={pidLoad} onChange={(e) => setPidLoad(Number(e.target.value))} className="w-full accent-white" />
            </label>
          </div>
        </div>
      )}

      {/* #27 Robotics Tutor */}
      {activeTab === 'tutor' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">AI Robotics & Mechatronics Tutor</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <input
              value={tutorContext}
              onChange={(e) => setTutorContext(e.target.value)}
              placeholder="Hardware stack (e.g., ESP32, MPU-6050, TB6612FNG)"
              className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={runRoboticsTutor}
              disabled={tutorLoading}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {tutorLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />}
              Ask Robotics Tutor
            </button>
          </div>
          <textarea
            value={tutorQuestion}
            onChange={(e) => setTutorQuestion(e.target.value)}
            rows={3}
            className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-white focus:border-white focus:outline-none"
          />
          {tutorError && <p className="text-xs text-[#D0D0D0]">{tutorError}</p>}
          {tutorOut && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#111111] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white">{tutorOut.tutor.conceptSummary}</p>
                <button
                  type="button"
                  onClick={() =>
                    saveNote({
                      title: `Robotics Tutor: ${tutorQuestion.slice(0, 48)}`,
                      subject: 'Robotics',
                      folder: 'Robotics Lab',
                      content: `${tutorOut.tutor.conceptSummary}\n\nSteps:\n${tutorOut.tutor.stepByStepGuide.join('\n')}\n\nWiring/Formula:\n${tutorOut.tutor.wiringOrFormulaNote}\n\nSafety:\n${tutorOut.tutor.hardwareSafetyWarning}`,
                      tags: ['v4', 'robotics'],
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white px-3 py-1 text-xs text-white hover:bg-[#222222]"
                >
                  <Save className="h-3.5 w-3.5" /> Save Note
                </button>
              </div>
              {tutorOut.tutor.stepByStepGuide.length > 0 && (
                <ol className="list-decimal space-y-1.5 pl-5 text-xs text-[#D0D0D0]">
                  {tutorOut.tutor.stepByStepGuide.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              )}
              {tutorOut.tutor.wiringOrFormulaNote && (
                <div className="rounded-lg border border-[#292929] bg-[#181818] p-3 text-xs text-[#D0D0D0]">
                  <span className="font-mono uppercase text-[#A1A1AA]">Wiring & Formula Note: </span>
                  {tutorOut.tutor.wiringOrFormulaNote}
                </div>
              )}
              {tutorOut.tutor.sampleCode && (
                <pre className="overflow-x-auto rounded-lg border border-[#292929] bg-[#000000] p-3 font-mono text-xs text-white">
                  {tutorOut.tutor.sampleCode}
                </pre>
              )}
              {tutorOut.tutor.hardwareSafetyWarning && (
                <div className="rounded-lg border border-white bg-[#222222] p-3 text-xs text-white">
                  <span className="font-mono uppercase">Hardware Safety: </span>
                  {tutorOut.tutor.hardwareSafetyWarning}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* #28 Mechanical Assembly Studio */}
      {activeTab === 'mechanical' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-[#292929] bg-[#111111] p-4">
            <h2 className="mb-3 text-sm font-semibold text-white">3D Planetary Gearbox Assembly</h2>
            <div
              className={`w-full overflow-hidden bg-[#111111] ${
                gearFullscreen
                  ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
                  : 'relative h-[360px] rounded-lg border border-[#292929]'
              }`}
            >
              <div ref={gearMountRef} className="w-full h-full" />
              {!gearWebglError && (
                <>
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    {[
                      { id: 'sun', label: `Sun Gear (${sunTeeth}T)` },
                      { id: 'planet', label: 'Planet Gear (10T)' },
                      { id: 'carrier', label: 'Carrier Plate' },
                      { id: 'ring', label: `Ring Housing (${ringTeeth}T)` },
                    ].map((item) => (
                      <div
                        key={item.id}
                        ref={(el) => {
                          gearLabelElsRef.current[item.id] = el;
                        }}
                        style={{ opacity: 0 }}
                        className="absolute top-0 left-0 whitespace-nowrap rounded-md border border-white/25 bg-[#0a0a0f]/90 px-2 py-0.5 text-[10px] font-medium text-white shadow-md transition-opacity duration-150"
                      >
                        {item.label}
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGearLabels((v) => !v)}
                    className={`absolute top-2.5 right-14 z-10 inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      showGearLabels
                        ? 'border-white/40 bg-white text-black'
                        : 'border-white/20 bg-[#0a0a0f]/90 text-white/80 hover:text-white'
                    }`}
                  >
                    <Tag className="h-3 w-3" />
                    Labels
                  </button>
                </>
              )}
              {gearWebglError && (
                <div className="absolute inset-0 z-10">
                  <WebGLFallbackView
                    title="Planetary Gearbox Assembly Blueprint"
                    reason={gearWebglError}
                    schematic="gearbox"
                    metrics={[
                      { label: 'Gear Ratio', value: `${gearRatio.toFixed(2)}:1` },
                      { label: 'Carrier', value: `${carrierRpm.toFixed(1)} RPM` },
                      { label: 'Torque', value: `${(gearRatio * 0.94).toFixed(2)}×` },
                    ]}
                    onRetry={() => setGearRetryNonce((n) => n + 1)}
                    className="rounded-lg border-0"
                  />
                </div>
              )}
              <ViewportFullscreenHud
                isFullscreen={gearFullscreen}
                onToggleFullscreen={() => setGearFullscreen((f) => !f)}
                fullscreenPositionClass="top-2.5 right-2.5"
                toolsPositionClass="bottom-3 right-3"
                title="Gearbox Adjustments & Tools"
                showLabels={showGearLabels}
                onToggleLabels={() => setShowGearLabels((v) => !v)}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-300">
                    <span>Input Sun RPM</span>
                    <span className="font-mono text-white">{gearInputRpm} RPM</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={180}
                    value={gearInputRpm}
                    onChange={(e) => setGearInputRpm(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-300">
                    <span>Axial Explode</span>
                    <span className="font-mono text-white">{Math.round(gearExplode * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={gearExplode}
                    onChange={(e) => setGearExplode(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </div>
              </ViewportFullscreenHud>
            </div>
          </div>
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-white">Gear Train Kinematics</h2>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Input Sun RPM</span><span className="font-mono">{gearInputRpm} RPM</span></div>
              <input type="range" min={0} max={180} value={gearInputRpm} onChange={(e) => setGearInputRpm(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Sun Gear Teeth (Zs)</span><span className="font-mono">{sunTeeth}T</span></div>
              <input type="range" min={8} max={20} step={2} value={sunTeeth} onChange={(e) => setSunTeeth(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Ring Gear Teeth (Zr)</span><span className="font-mono">{ringTeeth}T</span></div>
              <input type="range" min={24} max={60} step={4} value={ringTeeth} onChange={(e) => setRingTeeth(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between"><span>Axial Exploded Offset</span><span className="font-mono">{Math.round(gearExplode * 100)}%</span></div>
              <input type="range" min={0} max={1} step={0.05} value={gearExplode} onChange={(e) => setGearExplode(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <div className="space-y-2 rounded-lg border border-[#292929] bg-[#111111] p-3 font-mono">
              <div className="flex justify-between"><span className="text-[#A1A1AA]">Gear Ratio (1 + Zr/Zs):</span><span className="text-white">{gearRatio.toFixed(2)} : 1</span></div>
              <div className="flex justify-between"><span className="text-[#A1A1AA]">Carrier Output RPM:</span><span className="text-white">{carrierRpm.toFixed(1)} RPM</span></div>
              <div className="flex justify-between"><span className="text-[#A1A1AA]">Torque Multiplier:</span><span className="text-white">{(gearRatio * 0.94).toFixed(2)}×</span></div>
            </div>
          </div>
        </div>
      )}

      {/* #29 Robotics Project Library */}
      {activeTab === 'projects' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Add Custom Robotics Project</h2>
              <input
                value={projSearch}
                onChange={(e) => setProjSearch(e.target.value)}
                placeholder="Search projects or BOM parts..."
                className="w-64 rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-white focus:border-white focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
              <input
                value={newProjTitle}
                onChange={(e) => setNewProjTitle(e.target.value)}
                placeholder="Project title"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
              />
              <select
                value={newProjBoard}
                onChange={(e) => setNewProjBoard(e.target.value as V40RoboticsProject['board'])}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white"
              >
                <option value="Arduino Uno">Arduino Uno</option>
                <option value="ESP32">ESP32</option>
                <option value="Dual-Board">Dual-Board</option>
              </select>
              <select
                value={newProjDiff}
                onChange={(e) => setNewProjDiff(e.target.value as V40RoboticsProject['difficulty'])}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
              <button
                type="button"
                onClick={addRoboticsProject}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <input
                value={newProjBom}
                onChange={(e) => setNewProjBom(e.target.value)}
                placeholder="BOM parts (comma-separated, e.g., ESP32, MPU-6050, Servo)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
              />
              <input
                value={newProjSummary}
                onChange={(e) => setNewProjSummary(e.target.value)}
                placeholder="Brief engineering summary"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((proj) => (
              <div key={proj.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 font-mono text-[10px] text-[#D0D0D0]">
                      {proj.board} · {proj.difficulty}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateStore((prev) => ({
                          ...prev,
                          roboticsProjects: prev.roboticsProjects.filter((p) => p.id !== proj.id),
                        }))
                      }
                      className="text-[#A1A1AA] hover:text-white"
                      aria-label="Remove project"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{proj.title}</h3>
                  <p className="text-xs text-[#A1A1AA]">{proj.summary}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {proj.bom.map((b, i) => (
                      <span key={i} className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] text-[#D0D0D0]">
                        {b}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadProjectBom(proj)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white bg-black px-3 py-1.5 text-xs text-white hover:bg-[#222222]"
                >
                  <Download className="h-3.5 w-3.5" /> Download BOM (.txt)
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #30 Engineering Workshop Calculators */}
      {activeTab === 'workshop' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-white">1. Beam Bending Stress (σ = M·y / I)</h3>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Moment (N·m)</span>
                <input type="number" value={beamMomentNm} onChange={(e) => setBeamMomentNm(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">y dist (mm)</span>
                <input type="number" value={beamDistMm} onChange={(e) => setBeamDistMm(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Inertia I (mm⁴)</span>
                <input type="number" value={beamInertiaMm4} onChange={(e) => setBeamInertiaMm4(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3 font-mono">
              Max Bending Stress: <span className="text-base font-bold text-white">{beamStressMpa.toFixed(2)} MPa</span>
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-white">2. Gear Reduction & Output Torque</h3>
            <div className="grid grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">τ_in (N·m)</span>
                <input type="number" step={0.1} value={torqueInNm} onChange={(e) => setTorqueInNm(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Drive Z1</span>
                <input type="number" value={gearZ1} onChange={(e) => setGearZ1(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Driven Z2</span>
                <input type="number" value={gearZ2} onChange={(e) => setGearZ2(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Eff (η)</span>
                <input type="number" step={0.02} min={0.1} max={1} value={gearEff} onChange={(e) => setGearEff(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3 font-mono">
              Output Torque: <span className="text-base font-bold text-white">{torqueOutNm.toFixed(2)} N·m</span> ({(gearZ2 / Math.max(1, gearZ1)).toFixed(2)}:1)
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-white">3. Robotics Battery Runtime (85% Safe DoD)</h3>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Battery Capacity (mAh)</span>
                <input type="number" value={battMah} onChange={(e) => setBattMah(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Average Draw (mA)</span>
                <input type="number" value={loadMa} onChange={(e) => setLoadMa(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3 font-mono">
              Estimated Runtime: <span className="text-base font-bold text-white">{battHours.toFixed(2)} hours</span> ({Math.round(battHours * 60)} min)
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-white">4. Sensor Voltage Divider (Vout)</h3>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">Vin (V)</span>
                <input type="number" value={divVin} onChange={(e) => setDivVin(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">R1 (Ω)</span>
                <input type="number" value={divR1} onChange={(e) => setDivR1(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1AA]">R2 (Ω)</span>
                <input type="number" value={divR2} onChange={(e) => setDivR2(Number(e.target.value))} className="w-full rounded border border-[#292929] bg-[#111111] px-2 py-1.5 font-mono text-white" />
              </label>
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3 font-mono">
              Vout: <span className="text-base font-bold text-white">{divVout.toFixed(2)} V</span>{' '}
              <span className="text-[#A1A1AA]">({divVout <= 3.3 ? 'ESP32 3.3V Safe' : 'Exceeds 3.3V GPIO'})</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
