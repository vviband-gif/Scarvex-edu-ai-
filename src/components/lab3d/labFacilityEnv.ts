import * as THREE from 'three';
import type { LabSceneFamily } from '../../types/lab3d';
import type { SceneInspectionInfo } from './lab3dSceneBuilders';

export type LabLightingMode = 'day' | 'night';

export interface FacilityEquipmentLabel {
  id: string;
  label: string;
  role: string;
  anchor: THREE.Object3D;
}

export interface FacilityInteractive {
  id: string;
  kind: 'door' | 'drawer' | 'prop';
  object: THREE.Object3D;
  label: string;
  role: string;
  description: string;
  isOpen?: boolean;
  baseX?: number;
  baseZ?: number;
  baseRotY?: number;
  targetRotY?: number;
  targetZ?: number;
}

export interface BuiltFacilityEnv {
  root: THREE.Group;
  interactives: FacilityInteractive[];
  clickables: THREE.Object3D[];
  draggableProps: THREE.Object3D[];
  labels: FacilityEquipmentLabel[];
  lights: {
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    accent: THREE.PointLight;
  };
  applyLightingMode: (mode: LabLightingMode, scene: THREE.Scene) => void;
  update: (timeSec: number, dt: number, mode: LabLightingMode) => void;
  dispose: () => void;
}

const ACCENT_BY_FAMILY: Record<string, { hex: number; css: string; wing: string }> = {
  physics: { hex: 0x22d3ee, css: '#22D3EE', wing: 'PHYSICS WING · OPTICS & MECHANICS' },
  chemistry: { hex: 0x10b981, css: '#10B981', wing: 'CHEMISTRY WING · MOLECULAR SYNTHESIS' },
  biology: { hex: 0x10b981, css: '#10B981', wing: 'BIOLOGY WING · LIFE SCIENCES' },
  astronomy: { hex: 0x8b5cf6, css: '#8B5CF6', wing: 'OBSERVATORY DOME · ORBITAL MECHANICS' },
  robotics: { hex: 0xf97316, css: '#F97316', wing: 'ROBOTICS BAY · MECHATRONICS' },
  electronics: { hex: 0x22d3ee, css: '#22D3EE', wing: 'ELECTRONICS BENCH · CIRCUITS & MCU' },
  engineering: { hex: 0xf97316, css: '#F97316', wing: 'ENGINEERING LAB · STRUCTURES & MOTION' },
  mathematics: { hex: 0x8b5cf6, css: '#8B5CF6', wing: 'COMPUTATIONAL LAB · TOPOLOGY' },
  environmental: { hex: 0x10b981, css: '#10B981', wing: 'EARTH SCIENCES · CLIMATE BASIN' },
  computer_science: { hex: 0x22d3ee, css: '#22D3EE', wing: 'COMPUTING LAB · ALGORITHMS' },
};

function resolveWingTheme(sceneFamily: LabSceneFamily) {
  if (sceneFamily.startsWith('chem_')) return ACCENT_BY_FAMILY.chemistry;
  if (sceneFamily.startsWith('bio_')) return ACCENT_BY_FAMILY.biology;
  if (sceneFamily.startsWith('astro_')) return ACCENT_BY_FAMILY.astronomy;
  if (sceneFamily.startsWith('robo_')) return ACCENT_BY_FAMILY.robotics;
  if (sceneFamily.startsWith('elec_')) return ACCENT_BY_FAMILY.electronics;
  if (sceneFamily.startsWith('eng_')) return ACCENT_BY_FAMILY.engineering;
  if (sceneFamily.startsWith('math_')) return ACCENT_BY_FAMILY.mathematics;
  if (sceneFamily.startsWith('env_')) return ACCENT_BY_FAMILY.environmental;
  if (sceneFamily.startsWith('cs_')) return ACCENT_BY_FAMILY.computer_science;
  return ACCENT_BY_FAMILY.physics;
}

function isSpaceFamily(sceneFamily: LabSceneFamily): boolean {
  return sceneFamily.startsWith('astro_');
}

function createLabTileTexture(maxAnisotropy: number): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  if (ctx && rctx) {
    ctx.fillStyle = '#182233';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#808080';
    rctx.fillRect(0, 0, size, size);

    const cells = 4;
    const step = size / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const checker = (x + y) % 2 === 0;
        ctx.fillStyle = checker ? '#1b2638' : '#162030';
        ctx.fillRect(x * step + 3, y * step + 3, step - 6, step - 6);

        // subtle mineral speckle for realistic ceramic lab floor
        for (let s = 0; s < 18; s++) {
          const sx = x * step + 6 + ((x * 73 + y * 31 + s * 47) % (step - 12));
          const sy = y * step + 6 + ((x * 19 + y * 83 + s * 29) % (step - 12));
          ctx.fillStyle = s % 2 === 0 ? 'rgba(245,243,238,0.035)' : 'rgba(10,16,28,0.14)';
          ctx.fillRect(sx, sy, 3, 3);
        }

        // grout lines slightly rougher
        rctx.fillStyle = checker ? '#525252' : '#5c5c5c';
        rctx.fillRect(x * step + 3, y * step + 3, step - 6, step - 6);
      }
    }

    // subtle cyan corner alignment tick on major tile intersection
    ctx.fillStyle = 'rgba(34,211,238,0.18)';
    ctx.fillRect(0, 0, 12, 2);
    ctx.fillRect(0, 0, 2, 12);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap };
}

function createWallPanelTexture(accentCss: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Upper matte architectural cleanroom panel (warm-slate)
    ctx.fillStyle = '#1f293b';
    ctx.fillRect(0, 0, 512, 340);
    // Lower deep navy wainscoting
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 340, 512, 172);
    // Subtle vertical panel joints
    ctx.strokeStyle = 'rgba(245,243,238,0.06)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 512; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    // Crisp subtle horizontal accent stripe separating wainscot & cleanroom panel
    ctx.fillStyle = accentCss;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 336, 512, 4);
    ctx.globalAlpha = 1;
    // Recessed baseboard
    ctx.fillStyle = '#090e1a';
    ctx.fillRect(0, 488, 512, 24);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMonitorCanvas(wing: string, accentCss: string, phase: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  drawMonitorFrame(c, wing, accentCss, phase);
  return c;
}

function drawMonitorFrame(c: HTMLCanvasElement, wing: string, accentCss: string, phase: number) {
  const ctx = c.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#0a101d';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = 'rgba(245,243,238,0.1)';
  ctx.lineWidth = 1;
  for (let x = 24; x < 488; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 56);
    ctx.lineTo(x, 212);
    ctx.stroke();
  }
  for (let y = 56; y <= 212; y += 31) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(488, y);
    ctx.stroke();
  }

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = accentCss;
  ctx.fillRect(0, 40, 512, 2);
  ctx.fillStyle = '#F5F3EE';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('SCARVEX RESEARCH FACILITY', 18, 26);
  ctx.fillStyle = accentCss;
  ctx.font = '12px monospace';
  ctx.fillText('SIMULATION', 410, 25);

  // Wing subtitle
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px monospace';
  ctx.fillText(wing, 24, 72);

  // Dual animated telemetry waveforms
  ctx.strokeStyle = accentCss;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 140; i++) {
    const px = 24 + (i / 140) * 464;
    const py = 135 + Math.sin(i * 0.14 + phase) * 28 + Math.cos(i * 0.05 - phase * 0.7) * 10;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 140; i++) {
    const px = 24 + (i / 140) * 464;
    const py = 165 + Math.cos(i * 0.1 + phase * 1.2) * 18;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Bottom readout bar
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '12px monospace';
  ctx.fillText(`TEMP: 21.4°C   HUM: 46%   AIR: HEPA ISO-6   PHASE: ${(phase % 6.28).toFixed(2)} rad`, 24, 236);
}

function buildBenchMicroscope(accentHex: number, isSoftwareGl: boolean): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.88 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.05 });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: accentHex,
    roughness: 0.08,
    metalness: 0.1,
    transmission: isSoftwareGl ? 0 : 0.75,
    transparent: true,
    opacity: isSoftwareGl ? 0.6 : 1,
    clearcoat: 1,
  });

  // Grounded heavy horseshoe base (bottom at y=0)
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.56), baseMat);
  base.position.set(0, 0.035, 0);
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Curved arm column
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.66, 0.12), steelMat);
  arm.position.set(0, 0.38, -0.18);
  arm.rotation.x = 0.22;
  arm.castShadow = true;
  g.add(arm);

  // Specimen stage
  const stage = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.32), rubberMat);
  stage.position.set(0, 0.32, 0.04);
  stage.castShadow = true;
  g.add(stage);

  // Slide glass on stage
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.01, 0.07), lensMat);
  slide.position.set(0, 0.34, 0.04);
  g.add(slide);

  // Focusing knobs (both sides)
  const knobGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.05, 16);
  const knobL = new THREE.Mesh(knobGeo, rubberMat);
  knobL.rotation.z = Math.PI / 2;
  knobL.position.set(-0.1, 0.22, -0.15);
  const knobR = knobL.clone();
  knobR.position.x = 0.1;
  g.add(knobL, knobR);

  // Objective turret & 3 objectives
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.05, 16), steelMat);
  turret.position.set(0, 0.56, 0.03);
  g.add(turret);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const obj = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.12, 10), steelMat);
    obj.position.set(Math.cos(a) * 0.05, 0.49, 0.03 + Math.sin(a) * 0.05);
    g.add(obj);
  }

  // Head & angled eyepiece tube
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), baseMat);
  head.position.set(0, 0.68, -0.02);
  g.add(head);

  const eyeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.24, 14), steelMat);
  eyeTube.position.set(0, 0.82, 0.08);
  eyeTube.rotation.x = 0.62;
  g.add(eyeTube);

  const eyepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.042, 0.05, 14), rubberMat);
  eyepiece.position.set(0, 0.91, 0.15);
  eyepiece.rotation.x = 0.62;
  g.add(eyepiece);

  // Stage illuminator LED
  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.025, 16),
    new THREE.MeshStandardMaterial({ color: 0xf5f3ee, emissive: accentHex, emissiveIntensity: 0.7 }),
  );
  lamp.position.set(0, 0.08, 0.04);
  g.add(lamp);

  return g;
}

function buildTestTubeRack(isSoftwareGl: boolean): THREE.Group {
  const g = new THREE.Group();
  const rackMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.55 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.05,
    metalness: 0,
    transmission: isSoftwareGl ? 0 : 0.85,
    transparent: true,
    opacity: isSoftwareGl ? 0.35 : 1,
    depthWrite: false,
  });

  // Base + top plate + 4 pillars
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.035, 0.24), rackMat);
  base.position.y = 0.0175;
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.025, 0.24), rackMat);
  top.position.y = 0.28;
  g.add(base, top);

  for (const sx of [-0.34, 0.34]) {
    for (const sz of [-0.09, 0.09]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8), rackMat);
      post.position.set(sx, 0.15, sz);
      g.add(post);
    }
  }

  const reagentColors = [0x22d3ee, 0x10b981, 0x8b5cf6, 0xf97316, 0x38bdf8];
  reagentColors.forEach((col, i) => {
    const x = -0.24 + i * 0.12;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 14), glassMat);
    tube.position.set(x, 0.25, 0);
    tube.renderOrder = 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.005, 8, 16), glassMat);
    rim.position.set(x, 0.46, 0);
    rim.rotation.x = Math.PI / 2;

    const liqHeight = 0.14 + (i % 3) * 0.06;
    const liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, liqHeight, 12),
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.18,
        metalness: 0.05,
        emissive: col,
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.85,
      }),
    );
    liquid.position.set(x, 0.06 + liqHeight / 2, 0);
    g.add(liquid, tube, rim);
  });

  return g;
}

function buildGlasswareSet(isSoftwareGl: boolean): { group: THREE.Group; flameMesh: THREE.Mesh; innerFlame: THREE.Mesh } {
  const group = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f4ff,
    roughness: 0.06,
    metalness: 0,
    transmission: isSoftwareGl ? 0 : 0.86,
    transparent: true,
    opacity: isSoftwareGl ? 0.34 : 1,
    ior: 1.5,
    thickness: 0.15,
    depthWrite: false,
  });

  // Erlenmeyer flask via LatheGeometry
  const flaskPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.16, 0),
    new THREE.Vector2(0.15, 0.08),
    new THREE.Vector2(0.055, 0.32),
    new THREE.Vector2(0.055, 0.46),
    new THREE.Vector2(0.068, 0.48),
  ];
  const flask = new THREE.Mesh(new THREE.LatheGeometry(flaskPts, 24), glassMat);
  flask.position.set(-0.24, 0, 0.04);
  flask.renderOrder = 2;

  const flaskLiquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.145, 0.16, 20),
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      roughness: 0.2,
      emissive: 0x10b981,
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.82,
    }),
  );
  flaskLiquid.position.set(-0.24, 0.082, 0.04);

  // Graduated beaker
  const beaker = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 22, 1, true), glassMat);
  beaker.position.set(0.08, 0.14, 0.08);
  beaker.renderOrder = 2;
  const beakerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 22), glassMat);
  beakerBase.position.set(0.08, 0.008, 0.08);
  const beakerLiquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.13, 20),
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      roughness: 0.2,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.14,
      transparent: true,
      opacity: 0.78,
    }),
  );
  beakerLiquid.position.set(0.08, 0.072, 0.08);

  // Bunsen Burner (grounded steel base + barrel + subtle blue/orange flame)
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.86 });
  const burnerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.045, 20), metalMat);
  burnerBase.position.set(0.36, 0.0225, -0.02);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.28, 16), metalMat);
  barrel.position.set(0.36, 0.16, -0.02);
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.04, 16),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 }),
  );
  collar.position.set(0.36, 0.09, -0.02);

  const flameMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.16, 14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }),
  );
  flameMesh.position.set(0.36, 0.38, -0.02);

  const innerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.022, 0.09, 12),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.78 }),
  );
  innerFlame.position.set(0.36, 0.35, -0.02);

  group.add(flaskLiquid, flask, beakerBase, beakerLiquid, beaker, burnerBase, barrel, collar, flameMesh, innerFlame);
  return { group, flameMesh, innerFlame };
}

function buildLabWorkstation(width: number, depth: number, height: number): {
  group: THREE.Group;
  drawerFront: THREE.Group;
} {
  const group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.28 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.8 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, roughness: 0.25, metalness: 0.85 });

  // Chemical-resistant epoxy countertop
  const top = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, depth), topMat);
  top.position.y = height - 0.04;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  // Legs
  for (const sx of [-width / 2 + 0.14, width / 2 - 0.14]) {
    for (const sz of [-depth / 2 + 0.12, depth / 2 - 0.12]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, height - 0.08, 0.07), frameMat);
      leg.position.set(sx, (height - 0.08) / 2, sz);
      leg.castShadow = true;
      group.add(leg);
    }
  }

  // Right under-bench cabinet body
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(width * 0.34, height - 0.18, depth - 0.18), cabinetMat);
  cabBody.position.set(width * 0.26, (height - 0.18) / 2 + 0.06, -0.02);
  cabBody.receiveShadow = true;
  group.add(cabBody);

  // Interactive slide-out drawer group
  const drawerFront = new THREE.Group();
  drawerFront.position.set(width * 0.26, height - 0.28, depth / 2 - 0.08);
  const drawerBox = new THREE.Mesh(new THREE.BoxGeometry(width * 0.31, 0.22, 0.56), cabinetMat);
  drawerBox.position.set(0, 0, -0.28);
  const face = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.32, 0.24, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x263449, roughness: 0.45, metalness: 0.35 }),
  );
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.026, 0.045), handleMat);
  handle.position.set(0, 0, 0.035);
  drawerFront.add(drawerBox, face, handle);
  group.add(drawerFront);

  return { group, drawerFront };
}

function tagObj(
  obj: THREE.Object3D,
  info: SceneInspectionInfo,
  clickables: THREE.Object3D[],
) {
  obj.userData.inspect = info;
  clickables.push(obj);
}

export function buildLabFacilityEnv(
  sceneFamily: LabSceneFamily,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): BuiltFacilityEnv {
  const root = new THREE.Group();
  root.name = 'scarvex_research_facility';
  const theme = resolveWingTheme(sceneFamily);
  const spaceMode = isSpaceFamily(sceneFamily);

  const interactives: FacilityInteractive[] = [];
  const clickables: THREE.Object3D[] = [];
  const draggableProps: THREE.Object3D[] = [];
  const labels: FacilityEquipmentLabel[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  // Lighting Rig (warm key + cool sky/ground fill + wing accent glow)
  const hemi = new THREE.HemisphereLight(0xf5f3ee, 0x0f172a, spaceMode ? 0.55 : 0.85);
  const key = new THREE.DirectionalLight(0xfff7ed, spaceMode ? 1.85 : 1.55);
  key.position.set(8, 12, 9);
  if (!isSoftwareGl) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 40;
    const d = 14;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
  }
  const fill = new THREE.DirectionalLight(0x93c5fd, spaceMode ? 0.45 : 0.62);
  fill.position.set(-9, 7, -8);

  const accent = new THREE.PointLight(theme.hex, spaceMode ? 2.2 : 1.4, 22, 1.8);
  accent.position.set(0, 5.2, -3.5);

  // Subtle floor & wall textures
  const tile = createLabTileTexture(maxAnisotropy);
  const wallTex = createWallPanelTexture(theme.css, maxAnisotropy);
  disposables.push(tile.map, tile.roughnessMap, wallTex);

  const roomW = 24;
  const roomD = 22;
  const roomH = 8.4;

  // Ground / Lab Floor (placed at y = -0.04 so experiment grids & objects at y=0 never Z-fight)
  if (!spaceMode) {
    const floorMat = new THREE.MeshStandardMaterial({
      map: tile.map,
      roughnessMap: tile.roughnessMap,
      roughness: 0.52,
      metalness: 0.14,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.04;
    floor.receiveShadow = true;
    root.add(floor);

    // Subtle scientific floor perimeter ring around center apparatus zone
    const zoneRing = new THREE.Mesh(
      new THREE.RingGeometry(4.4, 4.52, 64),
      new THREE.MeshBasicMaterial({
        color: theme.hex,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    zoneRing.rotation.x = -Math.PI / 2;
    zoneRing.position.y = -0.025;
    root.add(zoneRing);

    // Back wall + left wall + right glass partition wall
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.78,
      metalness: 0.08,
    });

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomH), wallMat);
    backWall.position.set(0, roomH / 2 - 0.04, -roomD / 2);
    backWall.receiveShadow = true;
    root.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(roomD, roomH), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-roomW / 2, roomH / 2 - 0.04, 0);
    leftWall.receiveShadow = true;
    root.add(leftWall);

    // Right wall with glass cleanroom observation partition
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.08,
      metalness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.72,
      transparent: true,
      opacity: isSoftwareGl ? 0.2 : 0.92,
      depthWrite: false,
    });
    const mullionMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.85 });

    const rightLow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, roomD), mullionMat);
    rightLow.position.set(roomW / 2, 0.66, 0);
    const rightTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, roomD), mullionMat);
    rightTop.position.set(roomW / 2, roomH - 0.64, 0);
    const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(roomD, roomH - 2.6), glassMat);
    rightGlass.rotation.y = -Math.PI / 2;
    rightGlass.position.set(roomW / 2 - 0.05, roomH / 2 - 0.1, 0);
    root.add(rightLow, rightTop, rightGlass);

    for (let z = -8; z <= 8; z += 4) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.22, roomH, 0.16), mullionMat);
      mullion.position.set(roomW / 2, roomH / 2 - 0.04, z);
      root.add(mullion);
    }

    // Ceiling with recessed acoustic panels & warm-white linear light bars
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.04 }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = roomH - 0.04;
    root.add(ceiling);

    const lightBarMat = new THREE.MeshStandardMaterial({
      color: 0xf5f3ee,
      emissive: 0xe2e8f0,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    for (const lz of [-6, 0, 6]) {
      for (const lx of [-5, 5]) {
        const fixture = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 0.42), lightBarMat);
        fixture.position.set(lx, roomH - 0.1, lz);
        root.add(fixture);
      }
    }

    // Interactive Hinged Lab Airlock Door on back-left wall
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 4.4, 0.28), mullionMat);
    doorFrame.position.set(-7.2, 2.16, -roomD / 2 + 0.08);
    root.add(doorFrame);

    const doorPivot = new THREE.Group();
    doorPivot.position.set(-8.2, 0, -roomD / 2 + 0.2);
    const doorLeaf = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 4.1, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.52 }),
    );
    doorLeaf.position.set(1.0, 2.05, 0);
    const doorWin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 0.14), glassMat);
    doorWin.position.set(1.0, 2.55, 0);
    const doorHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.48, 0.18),
      new THREE.MeshStandardMaterial({ color: theme.hex, roughness: 0.2, metalness: 0.85 }),
    );
    doorHandle.position.set(1.75, 1.85, 0.06);
    doorPivot.add(doorLeaf, doorWin, doorHandle);
    root.add(doorPivot);

    interactives.push({
      id: 'lab_airlock_door',
      kind: 'door',
      object: doorPivot,
      label: 'Cleanroom Door',
      role: 'Facility Access',
      description: 'Click to smoothly open or close the ISO-6 cleanroom laboratory door.',
      isOpen: false,
      baseRotY: 0,
      targetRotY: 0,
    });
    tagObj(
      doorPivot,
      {
        id: 'lab_airlock_door',
        name: 'ISO-6 Cleanroom Door',
        role: 'Interactive Door (Click to Toggle)',
        description: 'Pressurized laboratory entry door with observation glazing and safety latch.',
      },
      clickables,
    );
    doorPivot.userData.interactiveId = 'lab_airlock_door';
  } else {
    // Space Observatory Mode: immersive starfield + subtle orbital ring floor (no ceiling blocking planets)
    const starGeo = new THREE.BufferGeometry();
    const starCount = 900;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 36 + (i % 19) * 1.4;
      const theta = ((i * 2.39996) % (Math.PI * 2));
      const phi = Math.acos(1 - 2 * ((i + 0.5) / starCount));
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.22, transparent: true, opacity: 0.85 });
    const stars = new THREE.Points(starGeo, starMat);
    root.add(stars);
    disposables.push(starGeo, starMat);

    const obsDeck = new THREE.Mesh(
      new THREE.RingGeometry(8.5, 11.5, 64),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }),
    );
    obsDeck.rotation.x = -Math.PI / 2;
    obsDeck.position.y = -4.5;
    root.add(obsDeck);
  }

  // Animated Facility Diagnostic Wall Monitor (non-space wings)
  let monitorCanvas: HTMLCanvasElement | null = null;
  let monitorTex: THREE.CanvasTexture | null = null;
  if (!spaceMode) {
    monitorCanvas = createMonitorCanvas(theme.wing, theme.css, 0);
    monitorTex = new THREE.CanvasTexture(monitorCanvas);
    monitorTex.colorSpace = THREE.SRGBColorSpace;
    monitorTex.anisotropy = maxAnisotropy;
    disposables.push(monitorTex);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 3.45, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.8 }),
    );
    frame.position.set(1.2, 4.4, -roomD / 2 + 0.12);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(6.48, 3.16),
      new THREE.MeshBasicMaterial({ map: monitorTex }),
    );
    screen.position.set(1.2, 4.4, -roomD / 2 + 0.21);
    root.add(frame, screen);
  }

  // Rear / Side Laboratory Workstations with realistic draggable equipment (non-space wings)
  let flameMesh: THREE.Mesh | null = null;
  let innerFlame: THREE.Mesh | null = null;

  if (!spaceMode) {
    const benchH = 1.48;
    const benchLeft = buildLabWorkstation(5.6, 1.5, benchH);
    benchLeft.group.position.set(-5.8, -0.04, -7.8);
    root.add(benchLeft.group);

    interactives.push({
      id: 'bench_drawer_left',
      kind: 'drawer',
      object: benchLeft.drawerFront,
      label: 'Equipment Drawer',
      role: 'Interactive Storage',
      description: 'Click to slide open or close the chemical-resistant instrument drawer.',
      isOpen: false,
      baseZ: benchLeft.drawerFront.position.z,
      targetZ: benchLeft.drawerFront.position.z,
    });
    tagObj(
      benchLeft.drawerFront,
      {
        id: 'bench_drawer_left',
        name: 'Equipment Storage Drawer',
        role: 'Interactive Drawer (Click to Toggle)',
        description: 'Stores safety goggles, glass pipettes, calipers, and calibration weights.',
      },
      clickables,
    );
    benchLeft.drawerFront.userData.interactiveId = 'bench_drawer_left';

    const benchRight = buildLabWorkstation(5.6, 1.5, benchH);
    benchRight.group.position.set(5.8, -0.04, -7.8);
    root.add(benchRight.group);

    // Microscope (draggable prop on left bench)
    const scope = buildBenchMicroscope(theme.hex, isSoftwareGl);
    scope.position.set(-7.1, benchH - 0.04, -7.7);
    scope.scale.setScalar(1.35);
    scope.userData.draggable = true;
    root.add(scope);
    draggableProps.push(scope);
    tagObj(
      scope,
      {
        id: 'prop_microscope',
        name: 'Compound Research Microscope',
        role: 'Bench Equipment (Inspect / Move / Rotate)',
        description: 'Optical bright-field microscope with revolving objective turret, focusing knobs, and specimen stage.',
      },
      clickables,
    );
    labels.push({ id: 'lbl_microscope', label: 'Microscope', role: 'Optics', anchor: scope });

    // Test-tube rack (draggable prop on left bench)
    const rack = buildTestTubeRack(isSoftwareGl);
    rack.position.set(-4.8, benchH - 0.04, -7.7);
    rack.scale.setScalar(1.35);
    rack.userData.draggable = true;
    root.add(rack);
    draggableProps.push(rack);
    tagObj(
      rack,
      {
        id: 'prop_test_tubes',
        name: 'Borosilicate Test Tube Rack',
        role: 'Chemistry Equipment (Inspect / Move / Rotate)',
        description: 'Rack of 5 borosilicate tubes containing simulated indicator solutions (virtual safe demo only).',
      },
      clickables,
    );
    labels.push({ id: 'lbl_tubes', label: 'Test Tube Rack', role: 'Reagents', anchor: rack });

    // Glassware & Bunsen burner (draggable prop on right bench)
    const glassSet = buildGlasswareSet(isSoftwareGl);
    flameMesh = glassSet.flameMesh;
    innerFlame = glassSet.innerFlame;
    glassSet.group.position.set(4.9, benchH - 0.04, -7.7);
    glassSet.group.scale.setScalar(1.35);
    glassSet.group.userData.draggable = true;
    root.add(glassSet.group);
    draggableProps.push(glassSet.group);
    tagObj(
      glassSet.group,
      {
        id: 'prop_glassware',
        name: 'Flask, Beaker & Bunsen Burner',
        role: 'Thermal Simulation (Safety Notice)',
        description: 'Simulated glassware and low-pressure Bunsen burner. In a real lab, always wear goggles and tie back hair.',
      },
      clickables,
    );
    labels.push({ id: 'lbl_glass', label: 'Bunsen & Flasks', role: 'Glassware', anchor: glassSet.group });
  }

  let lastMonitorRedraw = 0;

  const applyLightingMode = (mode: LabLightingMode, scene: THREE.Scene) => {
    if (spaceMode) {
      scene.background = new THREE.Color(mode === 'day' ? 0x0b1220 : 0x04070e);
      scene.fog = new THREE.FogExp2(mode === 'day' ? 0x0b1220 : 0x04070e, 0.012);
      hemi.intensity = mode === 'day' ? 0.65 : 0.4;
      key.intensity = mode === 'day' ? 2.0 : 1.5;
      accent.intensity = mode === 'day' ? 2.4 : 1.8;
      return;
    }

    if (mode === 'day') {
      scene.background = new THREE.Color(0x131d2f);
      scene.fog = new THREE.FogExp2(0x131d2f, 0.02);
      hemi.color.setHex(0xf5f3ee);
      hemi.groundColor.setHex(0x1e293b);
      hemi.intensity = 1.05;
      key.color.setHex(0xfff7ed);
      key.intensity = 1.8;
      fill.color.setHex(0xbae6fd);
      fill.intensity = 0.72;
      accent.intensity = 1.1;
    } else {
      scene.background = new THREE.Color(0x070b14);
      scene.fog = new THREE.FogExp2(0x070b14, 0.028);
      hemi.color.setHex(0x64748b);
      hemi.groundColor.setHex(0x090e1a);
      hemi.intensity = 0.52;
      key.color.setHex(0x93c5fd);
      key.intensity = 0.95;
      fill.color.setHex(0x6366f1);
      fill.intensity = 0.42;
      accent.intensity = 2.4;
    }
  };

  const update = (timeSec: number, dt: number, mode: LabLightingMode) => {
    // Animate cleanroom door & drawer smoothly
    for (const item of interactives) {
      if (item.kind === 'door' && item.targetRotY !== undefined) {
        item.object.rotation.y = THREE.MathUtils.damp(
          item.object.rotation.y,
          item.targetRotY,
          6,
          dt,
        );
      } else if (item.kind === 'drawer' && item.targetZ !== undefined) {
        item.object.position.z = THREE.MathUtils.damp(
          item.object.position.z,
          item.targetZ,
          8,
          dt,
        );
      }
    }

    // Subtle Bunsen burner flame flicker
    if (flameMesh && innerFlame) {
      const f = 1 + Math.sin(timeSec * 14) * 0.08 + Math.cos(timeSec * 23) * 0.05;
      flameMesh.scale.set(1, f, 1);
      innerFlame.scale.set(1, 0.92 + Math.sin(timeSec * 19) * 0.1, 1);
    }

    // Subtle animated environmental accent breathing
    const baseAccent = spaceMode ? 2.1 : mode === 'night' ? 2.3 : 1.05;
    accent.intensity = baseAccent + Math.sin(timeSec * 0.9) * 0.18;

    // Update wall monitor canvas at ~8 fps for crisp animated screen with near-zero CPU cost
    if (monitorCanvas && monitorTex && timeSec - lastMonitorRedraw > 0.12) {
      lastMonitorRedraw = timeSec;
      drawMonitorFrame(monitorCanvas, theme.wing, theme.css, timeSec * 1.4);
      monitorTex.needsUpdate = true;
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    for (const d of disposables) d.dispose();
  };

  return {
    root,
    interactives,
    clickables,
    draggableProps,
    labels,
    lights: { hemi, key, fill, accent },
    applyLightingMode,
    update,
    dispose,
  };
}
