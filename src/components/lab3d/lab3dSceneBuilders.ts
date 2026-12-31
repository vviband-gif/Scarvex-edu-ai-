import * as THREE from 'three';
import { getElementInfo } from '../../lib/lab3dCatalog';
import type { ArduinoRuntimeState, LabSceneFamily } from '../../types/lab3d';

export interface SceneInspectionInfo {
  id: string;
  name: string;
  role: string;
  description: string;
}

export interface BuiltLabScene {
  root: THREE.Group;
  clickables: THREE.Object3D[];
  recommendedCamera: { pos: [number, number, number]; target: [number, number, number] };
  update: (
    simTime: number,
    dt: number,
    params: Record<string, number>,
    arduino?: ArduinoRuntimeState,
  ) => void;
  dispose: () => void;
}

function tagInspectable(
  obj: THREE.Object3D,
  id: string,
  name: string,
  role: string,
  description: string,
  clickables: THREE.Object3D[],
) {
  obj.userData.inspect = { id, name, role, description } as SceneInspectionInfo;
  clickables.push(obj);
}

function createArrowGroup(colorHex: number, length = 2): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.35,
    metalness: 0.2,
    emissive: colorHex,
    emissiveIntensity: 0.22,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, Math.max(0.2, length - 0.32), 12), mat);
  shaft.position.y = Math.max(0.2, length - 0.32) / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.34, 14), mat);
  head.position.y = Math.max(0.2, length - 0.32) + 0.16;
  g.add(shaft, head);
  return g;
}

function makeLcdCanvasTexture(line1: string, line2: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#D0D0D0';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 144);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px monospace';
    ctx.fillText((line1 || 'SCARVEX 3D LAB').slice(0, 18), 26, 68);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '28px monospace';
    ctx.fillText((line2 || 'SYSTEM READY').slice(0, 20), 26, 122);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function updateLcdTexture(tex: THREE.CanvasTexture, line1: string, line2: string) {
  const canvas = tex.image as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#D0D0D0';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px monospace';
  ctx.fillText((line1 || 'SCARVEX 3D LAB').slice(0, 18), 26, 68);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '28px monospace';
  ctx.fillText((line2 || 'READY').slice(0, 20), 26, 122);
  tex.needsUpdate = true;
}

function makeBreadboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#eceef2';
    ctx.fillRect(0, 0, 512, 256);
    // Power rails (realistic red + / blue -)
    ctx.fillStyle = '#d94848';
    ctx.fillRect(16, 12, 480, 4);
    ctx.fillRect(16, 224, 480, 4);
    ctx.fillStyle = '#2f6fd6';
    ctx.fillRect(16, 26, 480, 4);
    ctx.fillRect(16, 238, 480, 4);
    // Center DIP IC trough
    ctx.fillStyle = '#cfd5df';
    ctx.fillRect(12, 118, 488, 20);
    ctx.fillStyle = '#b4bcc8';
    ctx.fillRect(12, 118, 488, 3);
    // Tie-point metallic sockets
    for (let x = 26; x < 490; x += 15) {
      for (let row = 0; row < 5; row++) {
        ctx.fillStyle = '#202630';
        ctx.fillRect(x, 44 + row * 14, 6, 6);
        ctx.fillRect(x, 148 + row * 14, 6, 6);
        ctx.fillStyle = '#9aa3b2';
        ctx.fillRect(x + 1, 45 + row * 14, 2, 2);
        ctx.fillRect(x + 1, 149 + row * 14, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOpticalBenchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b212b';
    ctx.fillRect(0, 0, 512, 512);
    // Fine brushed anodized streak lines
    for (let y = 0; y < 512; y += 2) {
      const a = 0.02 + ((y * 37) % 10) * 0.004;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(0, y, 512, 1);
    }
    // M6 tapped hole grid
    for (let y = 16; y < 512; y += 32) {
      for (let x = 16; x < 512; x += 32) {
        ctx.fillStyle = '#0d1117';
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(175, 195, 220, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 4.1, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function makeSpurGearMesh(teeth: number, radius: number, thickness: number, color: number): THREE.Group {
  const group = new THREE.Group();
  const safeColor = color === 0x808080 ? 0xbec8d6 : color;
  const metalMat = new THREE.MeshPhysicalMaterial({
    color: safeColor,
    roughness: 0.22,
    metalness: 0.88,
    clearcoat: 0.25,
    clearcoatRoughness: 0.24,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0xc99650,
    roughness: 0.24,
    metalness: 0.9,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.94,
  });

  // True beveled involute-style extruded gear tooth profile
  const shape = new THREE.Shape();
  const toothH = Math.min(0.24, radius * 0.22);
  const rRoot = Math.max(0.18, radius - toothH * 0.34);
  const rTip = radius + toothH * 0.72;
  const step = (Math.PI * 2) / Math.max(6, teeth);
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.3;
    const a3 = a0 + step * 0.52;
    const a4 = a0 + step * 0.64;
    if (i === 0) shape.moveTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
    else shape.lineTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
    shape.lineTo(Math.cos(a1) * rRoot, Math.sin(a1) * rRoot);
    shape.lineTo(Math.cos(a2) * rTip, Math.sin(a2) * rTip);
    shape.lineTo(Math.cos(a3) * rTip, Math.sin(a3) * rTip);
    shape.lineTo(Math.cos(a4) * rRoot, Math.sin(a4) * rRoot);
  }
  shape.closePath();

  const bore = new THREE.Path();
  bore.absarc(0, 0, Math.max(0.08, radius * 0.18), 0, Math.PI * 2, true);
  shape.holes.push(bore);

  if (radius > 0.72) {
    const spokes = 5;
    for (let s = 0; s < spokes; s++) {
      const sa0 = (s / spokes) * Math.PI * 2 + 0.18;
      const sa1 = ((s + 1) / spokes) * Math.PI * 2 - 0.18;
      const hole = new THREE.Path();
      hole.absarc(0, 0, radius * 0.68, sa0, sa1, false);
      hole.absarc(0, 0, radius * 0.38, sa1, sa0, true);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.03, thickness * 0.08),
    bevelSize: Math.min(0.025, radius * 0.022),
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  const body = new THREE.Mesh(geo, metalMat);
  group.add(body);

  // Brass keyed hub + steel shaft + retaining ring
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.3, radius * 0.3, thickness * 1.48, 24), hubMat);
  hub.rotation.x = Math.PI / 2;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, thickness * 2.1, 18), steelMat);
  shaft.rotation.x = Math.PI / 2;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.24, Math.min(0.026, radius * 0.03), 8, 24), steelMat);
  collar.position.z = thickness * 0.78;
  group.add(hub, shaft, collar);
  return group;
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        if (std.roughnessMap) std.roughnessMap.dispose();
        if (std.normalMap) std.normalMap.dispose();
        m.dispose();
      }
    }
  });
}

// ============================================================================
// MASTER FACTORY FOR ALL 34 SCIENTIFIC 3D LAB SCENES
// ============================================================================
export function buildLab3DScene(
  family: LabSceneFamily,
  initialParams: Record<string, number>,
  isSoftwareGl: boolean,
): BuiltLabScene {
  const root = new THREE.Group();
  const clickables: THREE.Object3D[] = [];
  const disposableTextures: THREE.Texture[] = [];

  const cleanup = () => {
    disposableTextures.forEach((t) => t.dispose());
    disposeObject3D(root);
  };

  // Helper reusable anodized optical breadboard platform with isolator feet & corner bolts
  const addLabPlatform = (w = 10, d = 6, y = -0.16) => {
    const benchTex = makeOpticalBenchTexture();
    disposableTextures.push(benchTex);
    const plat = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.32, d),
      new THREE.MeshStandardMaterial({
        map: benchTex,
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.55,
      }),
    );
    plat.position.y = y;
    plat.receiveShadow = !isSoftwareGl;
    root.add(plat);
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b5568, roughness: 0.26, metalness: 0.85 });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.06, d + 0.14), trimMat);
    trim.position.y = y + 0.135;
    const lowerSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.08, 0.06, d + 0.08),
      new THREE.MeshStandardMaterial({ color: 0x222936, roughness: 0.52, metalness: 0.65 }),
    );
    lowerSkirt.position.y = y - 0.15;
    root.add(trim, lowerSkirt);

    // 4 machined rubber vibration-isolator feet + top corner hex bolts
    const footGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.18, 16);
    const footMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.88, metalness: 0.08 });
    const boltGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.05, 6);
    const boltMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.18, metalness: 0.92 });
    const ox = w * 0.5 - 0.42;
    const oz = d * 0.5 - 0.42;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const foot = new THREE.Mesh(footGeo, footMat);
        foot.position.set(sx * ox, y - 0.26, sz * oz);
        const bolt = new THREE.Mesh(boltGeo, boltMat);
        bolt.position.set(sx * (ox + 0.14), y + 0.175, sz * (oz + 0.14));
        root.add(foot, bolt);
      }
    }
  };

  // ---------------- 1. PHYSICS: PROJECTILE ----------------
  if (family === 'physics_projectile') {
    addLabPlatform(12, 4.4);
    const cannonGroup = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 0.35, 28),
      new THREE.MeshStandardMaterial({ color: 0x2d3748, roughness: 0.32, metalness: 0.82 }),
    );
    base.position.y = 0.18;
    const barrelPivot = new THREE.Group();
    barrelPivot.position.set(0, 0.45, 0);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.2, 1.3, 28),
      new THREE.MeshStandardMaterial({ color: 0xc2ccd9, roughness: 0.2, metalness: 0.9 }),
    );
    barrel.rotation.z = -Math.PI / 2;
    barrel.position.x = 0.55;
    barrelPivot.add(barrel);
    cannonGroup.add(base, barrelPivot);
    cannonGroup.position.set(-4.6, 0, 0);
    root.add(cannonGroup);
    tagInspectable(cannonGroup, 'cannon', 'Ballistic Launcher', 'Launch Actuator', 'Sets initial speed v₀ and elevation angle θ.', clickables);

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 28, 24),
      new THREE.MeshStandardMaterial({ color: 0xd98a4e, roughness: 0.18, metalness: 0.9, emissive: 0x994c1a, emissiveIntensity: 0.18 }),
    );
    ball.castShadow = !isSoftwareGl;
    root.add(ball);
    tagInspectable(ball, 'projectile', 'Projectile Sphere', 'Test Mass', 'Moves along exact parabola x(t)=v₀cos(θ)t, y(t)=h₀+v₀sin(θ)t−½gt².', clickables);

    const apexBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({ color: 0x4ea8ff, roughness: 0.22, metalness: 0.4, emissive: 0x1d70c8, emissiveIntensity: 0.5 }),
    );
    root.add(apexBeacon);
    tagInspectable(apexBeacon, 'apex', 'Apex Beacon', 'Maximum Height', 'Vertical velocity vy = 0 m/s at this exact peak.', clickables);

    const targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.06, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.35, metalness: 0.5, emissive: 0x808080, emissiveIntensity: 0.35 }),
    );
    targetRing.rotation.x = Math.PI / 2;
    targetRing.position.y = 0.04;
    root.add(targetRing);

    const lineGeo = new THREE.BufferGeometry();
    const linePoints = new Float32Array(42 * 3);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePoints, 3));
    const trajLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0x808080 }),
    );
    root.add(trajLine);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0.5, 4.8, 10.5], target: [0, 1.8, 0] },
      update: (simTime, _dt, params) => {
        const v0 = params.velocity ?? 22;
        const deg = params.angle ?? 45;
        const g = Math.max(0.5, params.gravity ?? 9.81);
        const h0 = params.height ?? 1;
        const rad = (deg * Math.PI) / 180;
        const vx = v0 * Math.cos(rad);
        const vy = v0 * Math.sin(rad);
        const tFlight = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g;
        const range = Math.max(1, vx * tFlight);
        const maxH = Math.max(1, h0 + (vy * vy) / (2 * g));
        const scaleX = Math.min(0.24, 9.2 / Math.max(10, range));
        const scaleY = Math.min(0.24, 4.6 / Math.max(8, maxH));
        const sc = Math.min(scaleX, scaleY);

        cannonGroup.position.set(-4.6, h0 * sc, 0);
        barrelPivot.rotation.z = rad;

        const attr = trajLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < 42; i++) {
          const t = (i / 41) * tFlight;
          const x = -4.6 + vx * t * sc;
          const y = Math.max(0.05, (h0 + vy * t - 0.5 * g * t * t) * sc);
          attr.setXYZ(i, x, y, 0);
        }
        attr.needsUpdate = true;

        const tApex = vy / g;
        apexBeacon.position.set(-4.6 + vx * tApex * sc, maxH * sc, 0);
        apexBeacon.rotation.y = simTime * 2.2;
        targetRing.position.x = -4.6 + range * sc;

        const tNow = Math.min(simTime % (tFlight + 0.6), tFlight);
        ball.position.set(
          -4.6 + vx * tNow * sc,
          Math.max(0.22, (h0 + vy * tNow - 0.5 * g * tNow * tNow) * sc),
          0,
        );
      },
      dispose: cleanup,
    };
  }

  // ---------------- 2. PHYSICS: INCLINED PLANE & FRICTION ----------------
  if (family === 'physics_incline_friction') {
    addLabPlatform(10, 5);
    const rampPivot = new THREE.Group();
    rampPivot.position.set(3.4, 0.08, 0);
    const rampBoard = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.22, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.65, metalness: 0.35 }),
    );
    rampBoard.position.set(-3.6, 0, 0);
    rampPivot.add(rampBoard);

    const block = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.72, 1.0),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.65 }),
    );
    block.position.set(-5.8, 0.48, 0);
    rampPivot.add(block);

    const normalArrow = createArrowGroup(0x808080, 1.5);
    normalArrow.position.set(0, 0.35, 0);
    block.add(normalArrow);

    const frictionArrow = createArrowGroup(0x808080, 1.3);
    frictionArrow.rotation.z = Math.PI / 2;
    frictionArrow.position.set(-0.5, 0, 0);
    block.add(frictionArrow);

    root.add(rampPivot);
    tagInspectable(block, 'block', 'Sliding Mass Block', 'Newtonian Body', 'Accelerates downslope when mg·sin(θ) exceeds static friction μ·mg·cos(θ).', clickables);
    tagInspectable(rampBoard, 'ramp', 'Inclined Plane', 'Friction Surface', 'Adjustable incline from 5° to 60°.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 4.2, 9.2], target: [0, 1.5, 0] },
      update: (simTime, _dt, params) => {
        const deg = params.inclineAngle ?? 28;
        const mu = params.frictionMu ?? 0.25;
        const g = params.gravity ?? 9.81;
        const mass = params.mass ?? 5;
        const rad = (deg * Math.PI) / 180;
        rampPivot.rotation.z = -rad;

        const accel = Math.max(0, g * (Math.sin(rad) - mu * Math.cos(rad)));
        const scaleM = 0.75 + (mass / 25) * 0.55;
        block.scale.setScalar(scaleM);
        block.position.y = 0.12 + 0.36 * scaleM;

        if (accel > 0.01) {
          const cycleT = simTime % 3.2;
          const dist = Math.min(5.6, 0.5 * accel * cycleT * cycleT * 0.55);
          block.position.x = -6.0 + dist;
        } else {
          block.position.x = -5.6;
        }
        frictionArrow.scale.y = Math.max(0.2, mu * 1.4);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 3. PHYSICS: PENDULUM & SHM ----------------
  if (family === 'physics_pendulum') {
    addLabPlatform(8, 5);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.35, metalness: 0.75 });
    const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 5.2, 12), frameMat);
    leftLeg.position.set(-2.4, 2.6, 0);
    const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 5.2, 12), frameMat);
    rightLeg.position.set(2.4, 2.6, 0);
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 5.2, 12), frameMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(0, 5.15, 0);
    root.add(leftLeg, rightLeg, topBar);

    const pivot = new THREE.Group();
    pivot.position.set(0, 5.1, 0);
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 3.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.25, metalness: 0.85 }),
    );
    rod.position.y = -1.6;
    const bob = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.18, metalness: 0.88, emissive: 0x808080, emissiveIntensity: 0.18 }),
    );
    bob.position.y = -3.2;
    pivot.add(rod, bob);
    root.add(pivot);
    tagInspectable(bob, 'bob', 'Brass Pendulum Bob', 'SHM Mass', 'Period T = 2π√(L/g) independent of bob mass.', clickables);
    tagInspectable(topBar, 'pivot', 'Precision Fulcrum', 'Pivot Axis', 'Low-friction suspension gantry.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.4, 8.6], target: [0, 2.6, 0] },
      update: (simTime, _dt, params) => {
        const L = params.length ?? 2.2;
        const deg0 = params.startAngle ?? 30;
        const g = params.gravity ?? 9.81;
        const gamma = params.damping ?? 0.03;
        const visualL = 1.2 + ((L - 0.5) / 4.5) * 3.1;
        rod.scale.y = visualL / 3.2;
        rod.position.y = -visualL / 2;
        bob.position.y = -visualL;
        const omega = Math.sqrt(g / L);
        const rad0 = (deg0 * Math.PI) / 180;
        const theta = rad0 * Math.exp(-gamma * (simTime % 18)) * Math.cos(omega * simTime);
        pivot.rotation.z = theta;
      },
      dispose: cleanup,
    };
  }

  // ---------------- 4. PHYSICS: COLLISIONS ----------------
  if (family === 'physics_collision') {
    addLabPlatform(11, 4);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.8 });
    const rail1 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.1, 0.16), railMat);
    rail1.position.set(0, 0.06, -0.35);
    const rail2 = rail1.clone();
    rail2.position.z = 0.35;
    root.add(rail1, rail2);

    const s1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.2, metalness: 0.8 }),
    );
    const s2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.2, metalness: 0.8 }),
    );
    root.add(s1, s2);
    tagInspectable(s1, 'sphere1', 'Incident Sphere m₁', 'Projectile Mass', 'Carries initial linear momentum p₁ = m₁v₁.', clickables);
    tagInspectable(s2, 'sphere2', 'Target Sphere m₂', 'Target Mass', 'Receives momentum impulse on collision.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.6, 8.8], target: [0, 0.6, 0] },
      update: (simTime, _dt, params) => {
        const m1 = params.mass1 ?? 3;
        const v1 = params.vel1 ?? 6;
        const m2 = params.mass2 ?? 4;
        const e = params.restitution ?? 1;
        const r1 = 0.32 + (m1 / 10) * 0.32;
        const r2 = 0.32 + (m2 / 10) * 0.32;
        s1.scale.setScalar(r1 / 0.45);
        s2.scale.setScalar(r2 / 0.45);
        s1.position.y = r1 + 0.1;
        s2.position.y = r2 + 0.1;

        const v1p = ((m1 - e * m2) * v1) / (m1 + m2);
        const v2p = ((1 + e) * m1 * v1) / (m1 + m2);
        const tImpact = 3.2 / Math.max(1, v1 * 0.55);
        const tCycle = simTime % (tImpact + 2.4);

        if (tCycle < tImpact) {
          const frac = tCycle / tImpact;
          s1.position.x = -3.8 + frac * (3.8 - (r1 + r2));
          s2.position.x = 0;
        } else {
          const dtAfter = tCycle - tImpact;
          s1.position.x = Math.max(-4.5, Math.min(4.5, -(r1 + r2) + v1p * 0.45 * dtAfter));
          s2.position.x = Math.max(-4.5, Math.min(4.5, v2p * 0.45 * dtAfter));
        }
      },
      dispose: cleanup,
    };
  }

  // ---------------- 5. PHYSICS: 3D WAVE PROPAGATION ----------------
  if (family === 'physics_wave') {
    const seg = isSoftwareGl ? 24 : 38;
    const geo = new THREE.PlaneGeometry(9, 9, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });
    const waveMesh = new THREE.Mesh(geo, mat);
    waveMesh.position.y = 1.2;
    root.add(waveMesh);
    tagInspectable(waveMesh, 'wave_mesh', '3D Wave Field', 'Superposition Medium', 'Displays single-source and dual-source constructive/destructive interference.', clickables);

    const colorLow = new THREE.Color(0x303030);
    const colorMid = new THREE.Color(0x808080);
    const colorHigh = new THREE.Color(0x808080);
    const tmpCol = new THREE.Color();

    return {
      root,
      clickables,
      recommendedCamera: { pos: [6.8, 5.8, 7.6], target: [0, 1.0, 0] },
      update: (simTime, _dt, params) => {
        const A = (params.amplitude ?? 0.9) * 0.55;
        const f = params.frequency ?? 2.0;
        const lam = params.wavelength ?? 3.0;
        const dual = (params.interference ?? 1) >= 0.5;
        const k = (2 * Math.PI) / lam;
        const w = 2 * Math.PI * f;
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const col = geo.attributes.color as THREE.BufferAttribute;

        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const r1 = Math.hypot(x + (dual ? 1.8 : 0), z);
          let y = (A * Math.sin(k * r1 - w * simTime)) / (1 + 0.14 * r1);
          if (dual) {
            const r2 = Math.hypot(x - 1.8, z);
            y += (A * Math.sin(k * r2 - w * simTime)) / (1 + 0.14 * r2);
          }
          pos.setY(i, y);
          const t = THREE.MathUtils.clamp((y + 1.2) / 2.4, 0, 1);
          if (t < 0.5) tmpCol.copy(colorLow).lerp(colorMid, t * 2);
          else tmpCol.copy(colorMid).lerp(colorHigh, (t - 0.5) * 2);
          col.setXYZ(i, tmpCol.r, tmpCol.g, tmpCol.b);
        }
        pos.needsUpdate = true;
        col.needsUpdate = true;
        geo.computeVertexNormals();
      },
      dispose: cleanup,
    };
  }

  // ---------------- 6. PHYSICS: OPTICS BENCH ----------------
  if (family === 'physics_optics') {
    addLabPlatform(12, 4);
    const axisLine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 11.4, 8),
      new THREE.MeshBasicMaterial({ color: 0x808080 }),
    );
    axisLine.rotation.z = Math.PI / 2;
    axisLine.position.y = 1.6;
    root.add(axisLine);

    const lensMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 24, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0x808080,
        roughness: 0.08,
        metalness: 0.05,
        transparent: true,
        opacity: 0.58,
      }),
    );
    lensMesh.scale.set(0.22, 1.25, 1.0);
    lensMesh.position.set(0, 1.6, 0);
    root.add(lensMesh);
    tagInspectable(lensMesh, 'lens', 'Optical Lens', 'Refraction Element', 'Bends rays according to thin lens formula 1/f = 1/d_o + 1/d_i.', clickables);

    const objArrow = createArrowGroup(0x808080, 1.35);
    objArrow.position.set(-4.0, 1.6, 0);
    root.add(objArrow);
    tagInspectable(objArrow, 'object_arrow', 'Illuminated Object', 'Ray Emitter', 'Move object distance d₀ to shift real vs virtual image.', clickables);

    const imgArrow = createArrowGroup(0x808080, 1.35);
    imgArrow.position.set(4.0, 1.6, 0);
    root.add(imgArrow);

    const fPinLeft = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.4, roughness: 0.3 }));
    const fPinRight = fPinLeft.clone();
    fPinLeft.position.set(-2.2, 1.6, 0);
    fPinRight.position.set(2.2, 1.6, 0);
    root.add(fPinLeft, fPinRight);

    const makeRay = (hex: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 3), 3));
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: hex }));
      root.add(l);
      return l;
    };
    const ray1 = makeRay(0x38bdf8);
    const ray2 = makeRay(0xf59e0b);
    const ray3 = makeRay(0x34d399);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.6, 9.8], target: [0, 1.6, 0] },
      update: (_simTime, _dt, params) => {
        const fAbs = params.focalLength ?? 2.2;
        const concave = (params.lensMode ?? 0) >= 0.5;
        const f = concave ? -fAbs : fAbs;
        const dObj = params.objectDistance ?? 4.5;
        const sc = 0.65;
        const xObj = -dObj * sc;
        const hObj = 1.25;
        objArrow.position.set(xObj, 1.6, 0);
        fPinLeft.position.x = -fAbs * sc;
        fPinRight.position.x = fAbs * sc;
        lensMesh.scale.set(concave ? 0.12 : 0.24, 1.25, 1.0);

        const denom = 1 / f - 1 / dObj;
        const dImg = Math.abs(denom) < 0.05 ? 10 : Math.max(-8, Math.min(8, 1 / denom));
        const mag = Math.max(-2.4, Math.min(2.4, -dImg / dObj));
        const xImg = dImg * sc;
        const hImg = hObj * mag;

        imgArrow.position.set(xImg, 1.6, 0);
        imgArrow.scale.set(1, Math.max(0.25, Math.abs(mag)), 1);
        imgArrow.rotation.z = hImg >= 0 ? 0 : Math.PI;

        const setTri = (line: THREE.Line, p0: [number, number], p1: [number, number], p2: [number, number]) => {
          const a = line.geometry.getAttribute('position') as THREE.BufferAttribute;
          a.setXYZ(0, p0[0], p0[1], 0);
          a.setXYZ(1, p1[0], p1[1], 0);
          a.setXYZ(2, p2[0], p2[1], 0);
          a.needsUpdate = true;
        };
        setTri(ray1, [xObj, 1.6 + hObj], [0, 1.6 + hObj], [xImg, 1.6 + hImg]);
        setTri(ray2, [xObj, 1.6 + hObj], [0, 1.6], [xImg, 1.6 + hImg]);
        setTri(ray3, [xObj, 1.6 + hObj], [0, 1.6 + hObj * 0.45], [xImg, 1.6 + hImg]);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 7. PHYSICS: ELECTROMAGNETIC INDUCTION ----------------
  if (family === 'physics_electromagnetism') {
    addLabPlatform(10, 5);
    const coilGroup = new THREE.Group();
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc87542, roughness: 0.24, metalness: 0.92 });
    for (let i = 0; i < 12; i++) {
      const turn = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 14, 36), copperMat);
      turn.rotation.y = Math.PI / 2;
      turn.position.set(-1.3 + i * 0.24, 1.6, 0);
      coilGroup.add(turn);
    }
    root.add(coilGroup);
    tagInspectable(coilGroup, 'coil', 'Copper Solenoid', 'Inductor Coil', 'Changing magnetic flux induces alternating EMF ε = −N dΦ/dt.', clickables);

    const magnetGroup = new THREE.Group();
    const north = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.45, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xdc4446, roughness: 0.32, metalness: 0.35 }),
    );
    north.position.x = 0.55;
    const south = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.45, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.32, metalness: 0.35 }),
    );
    south.position.x = -0.55;
    magnetGroup.add(north, south);
    for (let i = 0; i < 3; i++) {
      const fieldLoop = new THREE.Mesh(
        new THREE.TorusGeometry(0.95 + i * 0.35, 0.018, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 }),
      );
      fieldLoop.rotation.x = (i * Math.PI) / 3;
      magnetGroup.add(fieldLoop);
    }
    magnetGroup.position.set(-2.4, 1.6, 0);
    root.add(magnetGroup);
    tagInspectable(magnetGroup, 'magnet', 'Dipole Bar Magnet', 'Magnetic Flux Source', 'Reciprocates inside solenoid to vary magnetic flux.', clickables);

    // Galvanometer gauge
    const meter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 0.22, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.65 }),
    );
    meter.rotation.x = Math.PI / 2;
    meter.position.set(3.2, 1.8, 0);
    const needlePivot = new THREE.Group();
    needlePivot.position.set(3.2, 1.6, 0.14);
    const needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.58, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.65 }),
    );
    needle.position.y = 0.25;
    needlePivot.add(needle);
    root.add(meter, needlePivot);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [1.5, 4.0, 8.6], target: [0.5, 1.6, 0] },
      update: (simTime, _dt, params) => {
        const w = params.magnetSpeed ?? 2.2;
        const N = params.coilTurns ?? 18;
        const B = params.fieldStrength ?? 1.0;
        magnetGroup.position.x = -0.3 + Math.sin(w * simTime) * 2.2;
        const emfNorm = Math.cos(w * simTime) * (N / 20) * B * 0.65;
        needlePivot.rotation.z = THREE.MathUtils.clamp(-emfNorm, -1.1, 1.1);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 8. PHYSICS: FREE FALL DROP TOWER ----------------
  if (family === 'physics_gravity_freefall') {
    addLabPlatform(8, 5);
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 6.2, 20),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.78 }),
    );
    tower.position.set(0, 3.1, -0.8);
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.16, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.82 }),
    );
    arm.position.set(0, 6.1, -0.5);
    root.add(tower, arm);

    const vacBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 28, 28),
      new THREE.MeshStandardMaterial({ color: 0xd9e2ec, roughness: 0.18, metalness: 0.92 }),
    );
    const dragBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 28, 28),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.65 }),
    );
    vacBall.position.set(-1.1, 5.6, 0);
    dragBall.position.set(1.1, 5.6, 0);
    root.add(vacBall, dragBall);
    tagInspectable(dragBall, 'drop_ball', 'Air-Drag Sphere', 'Falling Mass', 'Approaches terminal velocity when aerodynamic drag balances weight.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.8, 9.5], target: [0, 2.8, 0] },
      update: (simTime, _dt, params) => {
        const h = params.dropHeight ?? 35;
        const g = params.gravity ?? 9.81;
        const cd = params.dragCoeff ?? 0.08;
        const m = params.mass ?? 4;
        const tVac = Math.sqrt((2 * h) / g);
        const tNow = simTime % (tVac + 1.0);
        const yVac = Math.max(0, h - 0.5 * g * tNow * tNow);
        const vTerm = cd > 0.001 ? Math.sqrt((m * g) / cd) : 999;
        const distDrag = cd > 0.001 ? ((vTerm * vTerm) / g) * Math.log(Math.cosh((g * tNow) / vTerm)) : 0.5 * g * tNow * tNow;
        const yDrag = Math.max(0, h - distDrag);
        vacBall.position.y = 0.34 + (yVac / h) * 5.2;
        dragBall.position.y = 0.34 + (yDrag / h) * 5.2;
      },
      dispose: cleanup,
    };
  }

  // ---------------- 9. CHEMISTRY: BOHR ATOM ----------------
  if (family === 'chemistry_atom_bohr') {
    const atomGroup = new THREE.Group();
    atomGroup.position.y = 2.0;
    root.add(atomGroup);

    const nucGroup = new THREE.Group();
    const pMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.26, metalness: 0.32 });
    const nMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.36, metalness: 0.45 });
    for (let i = 0; i < 12; i++) {
      const sph = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), i % 2 === 0 ? pMat : nMat);
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 12);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      sph.position.set(0.24 * Math.sin(phi) * Math.cos(theta), 0.24 * Math.cos(phi), 0.24 * Math.sin(phi) * Math.sin(theta));
      nucGroup.add(sph);
    }
    atomGroup.add(nucGroup);
    tagInspectable(nucGroup, 'nucleus', 'Atomic Nucleus', 'Proton-Neutron Core', 'Positively charged core determining atomic number Z.', clickables);

    const shellGroup = new THREE.Group();
    atomGroup.add(shellGroup);
    const eMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.85, roughness: 0.18 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.42 });

    let lastZ = -1;
    let electronOrbiters: Array<{ mesh: THREE.Mesh; radius: number; phase: number; speed: number; tilt: number }> = [];

    const rebuildShells = (z: number, showRings: boolean) => {
      disposeObject3D(shellGroup);
      shellGroup.clear();
      electronOrbiters = [];
      const el = getElementInfo(z);
      el.shells.forEach((count, shellIdx) => {
        const rad = 1.15 + shellIdx * 0.78;
        const tilt = (shellIdx % 2 === 0 ? 1 : -1) * 0.28 * shellIdx;
        if (showRings) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.018, 8, 48), ringMat);
          ring.rotation.x = Math.PI / 2 + tilt;
          shellGroup.add(ring);
        }
        for (let e = 0; e < count; e++) {
          const em = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), eMat);
          tagInspectable(em, 'electron', `${el.sym} Electron (Shell ${shellIdx + 1})`, 'Orbital Electron', `Shell configuration: ${el.shells.join(', ')}.`, clickables);
          shellGroup.add(em);
          electronOrbiters.push({
            mesh: em,
            radius: rad,
            phase: (e / count) * Math.PI * 2,
            speed: (2.2 / (shellIdx + 1)) * (shellIdx % 2 === 0 ? 1 : -1),
            tilt,
          });
        }
      });
    };

    rebuildShells(Math.round(initialParams.atomicNumber ?? 6), true);
    lastZ = Math.round(initialParams.atomicNumber ?? 6);
    let lastShow = 1;

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.8, 7.6], target: [0, 2.0, 0] },
      update: (simTime, _dt, params) => {
        const z = Math.round(params.atomicNumber ?? 6);
        const show = (params.showOrbitals ?? 1) >= 0.5 ? 1 : 0;
        if (z !== lastZ || show !== lastShow) {
          rebuildShells(z, show === 1);
          lastZ = z;
          lastShow = show;
        }
        const spd = params.orbitSpeed ?? 1.0;
        nucGroup.rotation.y = simTime * 0.6;
        for (const orb of electronOrbiters) {
          const a = orb.phase + simTime * orb.speed * spd;
          const x = Math.cos(a) * orb.radius;
          const z0 = Math.sin(a) * orb.radius;
          orb.mesh.position.set(x, -z0 * Math.sin(orb.tilt), z0 * Math.cos(orb.tilt));
        }
      },
      dispose: cleanup,
    };
  }

  // ---------------- 10. CHEMISTRY: 3D MOLECULES ----------------
  if (family === 'chemistry_molecule') {
    const molGroup = new THREE.Group();
    molGroup.position.y = 2.0;
    root.add(molGroup);

    const addAtom = (pos: [number, number, number], r: number, color: number, name: string) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 20, 20),
        new THREE.MeshStandardMaterial({ color, roughness: 0.24, metalness: 0.25 }),
      );
      m.position.set(...pos);
      m.userData.basePos = new THREE.Vector3(...pos);
      tagInspectable(m, 'central_atom', name, 'Bonded Atom', 'Part of the 3D VSEPR molecular geometry.', clickables);
      molGroup.add(m);
      return m;
    };

    const addBond = (a: [number, number, number], b: [number, number, number], double = false) => {
      const va = new THREE.Vector3(...a);
      const vb = new THREE.Vector3(...b);
      const dir = vb.clone().sub(va);
      const len = dir.length();
      const offsets = double ? [-0.08, 0.08] : [0];
      for (const off of offsets) {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, len, 12),
          new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.35, metalness: 0.6 }),
        );
        cyl.position.copy(va).add(vb).multiplyScalar(0.5);
        cyl.position.z += off;
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        molGroup.add(cyl);
      }
    };

    let currentIdx = -1;
    let atomMeshes: THREE.Mesh[] = [];

    const buildMolecule = (idx: number) => {
      disposeObject3D(molGroup);
      molGroup.clear();
      atomMeshes = [];
      if (idx === 0) {
        // H2O bent 104.5°
        const rad = (52.25 * Math.PI) / 180;
        const h1: [number, number, number] = [Math.sin(rad) * 1.45, -Math.cos(rad) * 1.45, 0];
        const h2: [number, number, number] = [-Math.sin(rad) * 1.45, -Math.cos(rad) * 1.45, 0];
        atomMeshes.push(addAtom([0, 0.3, 0], 0.56, 0xe11d48, 'Oxygen (O)'));
        atomMeshes.push(addAtom([h1[0], h1[1] + 0.3, 0], 0.34, 0xf8fafc, 'Hydrogen (H)'));
        atomMeshes.push(addAtom([h2[0], h2[1] + 0.3, 0], 0.34, 0xf8fafc, 'Hydrogen (H)'));
        addBond([0, 0.3, 0], [h1[0], h1[1] + 0.3, 0]);
        addBond([0, 0.3, 0], [h2[0], h2[1] + 0.3, 0]);
      } else if (idx === 1) {
        // CO2 linear 180°
        atomMeshes.push(addAtom([0, 0, 0], 0.5, 0x334155, 'Carbon (C)'));
        atomMeshes.push(addAtom([-1.8, 0, 0], 0.48, 0xe11d48, 'Oxygen (O)'));
        atomMeshes.push(addAtom([1.8, 0, 0], 0.48, 0xe11d48, 'Oxygen (O)'));
        addBond([0, 0, 0], [-1.8, 0, 0], true);
        addBond([0, 0, 0], [1.8, 0, 0], true);
      } else if (idx === 2) {
        // CH4 tetrahedral 109.5°
        const pts: [number, number, number][] = [
          [1.1, 1.1, 1.1],
          [-1.1, -1.1, 1.1],
          [-1.1, 1.1, -1.1],
          [1.1, -1.1, -1.1],
        ];
        atomMeshes.push(addAtom([0, 0, 0], 0.52, 0x334155, 'Carbon (C)'));
        pts.forEach((p, k) => {
          atomMeshes.push(addAtom(p, 0.32, 0xf8fafc, `Hydrogen H${k + 1}`));
          addBond([0, 0, 0], p);
        });
      } else if (idx === 3) {
        // NH3 trigonal pyramidal
        atomMeshes.push(addAtom([0, 0.45, 0], 0.52, 0x2563eb, 'Nitrogen (N)'));
        for (let k = 0; k < 3; k++) {
          const ang = (k * Math.PI * 2) / 3;
          const p: [number, number, number] = [Math.cos(ang) * 1.35, -0.45, Math.sin(ang) * 1.35];
          atomMeshes.push(addAtom(p, 0.32, 0xf8fafc, `Hydrogen H${k + 1}`));
          addBond([0, 0.45, 0], p);
        }
      } else if (idx === 4) {
        // Benzene C6H6
        const cPts: [number, number, number][] = [];
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          cPts.push([Math.cos(a) * 1.45, Math.sin(a) * 1.45, 0]);
          const hPt: [number, number, number] = [Math.cos(a) * 2.35, Math.sin(a) * 2.35, 0];
          atomMeshes.push(addAtom(cPts[k], 0.38, 0x334155, `Carbon C${k + 1}`));
          atomMeshes.push(addAtom(hPt, 0.24, 0xf8fafc, `Hydrogen H${k + 1}`));
          addBond(cPts[k], hPt);
        }
        for (let k = 0; k < 6; k++) {
          addBond(cPts[k], cPts[(k + 1) % 6], k % 2 === 0);
        }
      } else {
        // NaCl ionic crystal lattice 3x3x3
        for (let x = -1; x <= 1; x++) {
          for (let y = -1; y <= 1; y++) {
            for (let z = -1; z <= 1; z++) {
              const isNa = (x + y + z + 6) % 2 === 0;
              atomMeshes.push(
                addAtom(
                  [x * 1.05, y * 1.05, z * 1.05],
                  isNa ? 0.28 : 0.4,
                  isNa ? 0x8b5cf6 : 0x22c55e,
                  isNa ? 'Sodium Ion (Na⁺)' : 'Chloride Ion (Cl⁻)',
                ),
              );
            }
          }
        }
      }
    };

    buildMolecule(Math.round(initialParams.moleculeIndex ?? 0));
    currentIdx = Math.round(initialParams.moleculeIndex ?? 0);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.0, 7.2], target: [0, 2.0, 0] },
      update: (simTime, _dt, params) => {
        const idx = Math.round(params.moleculeIndex ?? 0);
        if (idx !== currentIdx) {
          buildMolecule(idx);
          currentIdx = idx;
        }
        molGroup.rotation.y = simTime * 0.45;
        const sc = params.bondScale ?? 1.0;
        molGroup.scale.setScalar(sc);
        const therm = (params.thermalMotion ?? 0.25) * 0.08;
        atomMeshes.forEach((m, i) => {
          const bp = m.userData.basePos as THREE.Vector3;
          if (bp) {
            m.position.set(
              bp.x + Math.sin(simTime * 8 + i * 1.7) * therm,
              bp.y + Math.cos(simTime * 7.3 + i * 2.1) * therm,
              bp.z + Math.sin(simTime * 6.5 + i) * therm,
            );
          }
        });
      },
      dispose: cleanup,
    };
  }

  // ---------------- 11. CHEMISTRY: ACID-BASE TITRATION ----------------
  if (family === 'chemistry_titration_ph') {
    addLabPlatform(8, 5);
    const standMat = new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.35, metalness: 0.78 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.4, 12), standMat);
    rod.position.set(-1.5, 2.7, 0);
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 0.2), standMat);
    clamp.position.set(-0.7, 4.1, 0);
    root.add(rod, clamp);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.1,
      metalness: 0.05,
      transparent: true,
      opacity: 0.35,
    });
    const burette = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 2.8, 16), glassMat);
    burette.position.set(0, 4.1, 0);
    root.add(burette);
    tagInspectable(burette, 'burette', 'Graduated Burette', 'Base Titrant', 'Dispenses measured mL of dilute base into the flask.', clickables);

    const flaskOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 1.25, 2.0, 24), glassMat);
    flaskOuter.position.set(0, 1.05, 0);
    const liquidMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.18,
      metalness: 0.08,
      emissive: 0x0284c7,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.88,
    });
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 1.16, 0.95, 28), liquidMat);
    liquid.position.set(0, 0.52, 0);
    root.add(flaskOuter, liquid);
    tagInspectable(liquid, 'flask_liquid', 'Indicator Analyte', 'pH Solution', 'Universal indicator shifts Red (Acid) → Green (pH 7) → Violet (Base).', clickables);

    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 12), new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.15 }));
    root.add(drop);

    const col = new THREE.Color();
    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.6, 8.2], target: [0, 2.2, 0] },
      update: (simTime, _dt, params) => {
        const vb = params.baseVolumeMl ?? 18;
        const ma = params.acidMolarity ?? 0.1;
        const mb = params.baseMolarity ?? 0.1;
        const molA = ma * 0.025;
        const molB = mb * (vb / 1000);
        const totalL = (25 + vb) / 1000;
        const ph =
          Math.abs(molA - molB) < 1e-6
            ? 7
            : molA > molB
              ? Math.max(0.5, -Math.log10((molA - molB) / totalL))
              : Math.min(13.8, 14 + Math.log10((molB - molA) / totalL));

        // Hue map across 0..14 universal indicator spectrum
        const hue = THREE.MathUtils.clamp((ph / 14) * 0.78, 0, 0.78);
        col.setHSL(hue, 0.85, 0.48);
        liquidMat.color.copy(col);
        liquidMat.emissive.copy(col);
        liquid.scale.y = 0.7 + (vb / 50) * 0.55;
        liquid.position.y = 0.48 * liquid.scale.y;

        drop.visible = vb > 0.5;
        drop.position.set(0, 2.7 - ((simTime * 2.4) % 1.8), 0);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 12. CHEMISTRY: IDEAL GAS LAWS ----------------
  if (family === 'chemistry_gas_laws') {
    addLabPlatform(8, 5);
    const chamber = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 4.4, 28, 1, true),
      new THREE.MeshPhysicalMaterial({ color: 0x808080, roughness: 0.15, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
    );
    chamber.position.y = 2.2;
    root.add(chamber);

    const pistonGroup = new THREE.Group();
    const head = new THREE.Mesh(
      new THREE.CylinderGeometry(1.66, 1.66, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.75 }),
    );
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 2.2, 12),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.8 }),
    );
    stem.position.y = 1.1;
    pistonGroup.add(head, stem);
    root.add(pistonGroup);
    tagInspectable(pistonGroup, 'piston', 'Movable Piston', 'Volume Actuator', 'Compressing V raises collision rate and pressure P = nRT/V.', clickables);

    const count = 44;
    const pGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const pMat = new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x808080, emissiveIntensity: 0.45, roughness: 0.2 });
    const inst = new THREE.InstancedMesh(pGeo, pMat, count);
    root.add(inst);

    const particles = Array.from({ length: count }, (_, i) => ({
      pos: new THREE.Vector3(Math.cos(i) * 0.9, 0.5 + (i % 6) * 0.35, Math.sin(i * 1.3) * 0.9),
      vel: new THREE.Vector3(Math.cos(i * 2.1), Math.sin(i * 1.7), Math.cos(i * 3.1)).normalize(),
    }));
    const dummy = new THREE.Object3D();

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.6, 8.0], target: [0, 2.1, 0] },
      update: (_simTime, dt, params) => {
        const T = params.temperatureK ?? 300;
        const V = params.volumeL ?? 2.5;
        const pistonY = 1.0 + ((V - 1.0) / 4.0) * 3.0;
        pistonGroup.position.y = pistonY;

        const spd = Math.sqrt(T / 300) * 2.6;
        const tempCol = new THREE.Color().setHSL(THREE.MathUtils.clamp(0.62 - ((T - 150) / 500) * 0.58, 0.02, 0.62), 0.9, 0.55);
        pMat.color.copy(tempCol);
        pMat.emissive.copy(tempCol);

        for (let i = 0; i < count; i++) {
          const p = particles[i];
          p.pos.addScaledVector(p.vel, spd * Math.min(0.05, dt));
          const rad = Math.hypot(p.pos.x, p.pos.z);
          if (rad > 1.48) {
            p.vel.x = -p.vel.x;
            p.vel.z = -p.vel.z;
            p.pos.x *= 0.95;
            p.pos.z *= 0.95;
          }
          if (p.pos.y < 0.2) {
            p.pos.y = 0.2;
            p.vel.y = Math.abs(p.vel.y);
          }
          if (p.pos.y > pistonY - 0.22) {
            p.pos.y = pistonY - 0.22;
            p.vel.y = -Math.abs(p.vel.y);
          }
          dummy.position.copy(p.pos);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      },
      dispose: cleanup,
    };
  }

  // ---------------- 13. CHEMISTRY: REACTION STOICHIOMETRY ----------------
  if (family === 'chemistry_reaction_balance') {
    addLabPlatform(9, 5);
    const cluster = new THREE.Group();
    cluster.position.y = 1.8;
    root.add(cluster);

    const atoms: Array<{ mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3 }> = [];
    const specs = [
      { c: 0x808080, r: 0.42, s: [-2.4, 0, -0.4], e: [-1.4, 0, 0] },
      { c: 0x808080, r: 0.42, s: [-2.4, 0, 0.4], e: [1.4, 0, 0] },
      { c: 0xffffff, r: 0.26, s: [2.0, 0.7, -0.3], e: [-2.1, 0.55, 0] },
      { c: 0xffffff, r: 0.26, s: [2.0, 0.7, 0.3], e: [-0.7, 0.55, 0] },
      { c: 0xffffff, r: 0.26, s: [2.0, -0.7, -0.3], e: [0.7, 0.55, 0] },
      { c: 0xffffff, r: 0.26, s: [2.0, -0.7, 0.3], e: [2.1, 0.55, 0] },
    ];
    for (const sp of specs) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(sp.r, 18, 18),
        new THREE.MeshStandardMaterial({ color: sp.c, roughness: 0.25, metalness: 0.2 }),
      );
      cluster.add(m);
      atoms.push({ mesh: m, start: new THREE.Vector3(...sp.s), end: new THREE.Vector3(...sp.e) });
    }
    tagInspectable(cluster, 'reactant_cluster', 'Balanced Stoichiometry', 'Atom Conservation', '6 reactant atoms rearrange into 6 product atoms with zero mass loss.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.2, 7.6], target: [0, 1.8, 0] },
      update: (simTime, _dt, params) => {
        const prog = (params.reactionProgress ?? 45) / 100;
        const vib = ((params.temperatureK ?? 320) / 400) * 0.08;
        atoms.forEach((a, i) => {
          a.mesh.position.lerpVectors(a.start, a.end, prog);
          a.mesh.position.y += Math.sin(simTime * 5 + i) * vib;
        });
        cluster.rotation.y = Math.sin(simTime * 0.4) * 0.35;
      },
      dispose: cleanup,
    };
  }

  // ---------------- 14. BIOLOGY: 3D BEATING HUMAN HEART ----------------
  if (family === 'biology_anatomy_heart') {
    const heartGroup = new THREE.Group();
    heartGroup.position.y = 2.05;
    root.add(heartGroup);

    const muscleMat = new THREE.MeshPhysicalMaterial({
      color: 0x7b1b29,
      roughness: 0.36,
      metalness: 0.05,
      clearcoat: 0.62,
      clearcoatRoughness: 0.24,
    });
    const rightMat = new THREE.MeshPhysicalMaterial({
      color: 0x5d1d2f,
      roughness: 0.42,
      metalness: 0.06,
      clearcoat: 0.55,
      clearcoatRoughness: 0.26,
    });
    const arteryMat = new THREE.MeshPhysicalMaterial({
      color: 0xb92b3a,
      roughness: 0.32,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    });
    const veinMat = new THREE.MeshPhysicalMaterial({
      color: 0x2f5f94,
      roughness: 0.38,
      metalness: 0.06,
      clearcoat: 0.48,
      clearcoatRoughness: 0.26,
    });
    const fatMat = new THREE.MeshStandardMaterial({ color: 0xd1a75d, roughness: 0.68, metalness: 0.02 });
    const coronaryMat = new THREE.MeshStandardMaterial({ color: 0xe03a4c, roughness: 0.3, metalness: 0.08 });

    // Organic surface displacement helper for realistic myocardial contours
    const sculptChamber = (geo: THREE.BufferGeometry, freq: number, amp: number, seed: number) => {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const n = Math.sin(x * freq + seed) * Math.cos(y * freq - seed * 0.6) * Math.sin(z * freq + seed * 0.3);
        const n2 = Math.cos(x * freq * 2.1 - seed) * Math.sin(y * freq * 1.9 + z * freq * 2.2);
        const s = 1 + (n * 0.65 + n2 * 0.35) * amp;
        pos.setXYZ(i, x * s, y * s, z * s);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };

    const lvGeo = new THREE.SphereGeometry(0.92, 36, 30);
    lvGeo.scale(0.84, 1.32, 0.8);
    sculptChamber(lvGeo, 3.1, 0.055, 1.2);
    const leftVent = new THREE.Mesh(lvGeo, muscleMat);
    leftVent.position.set(0.36, -0.28, -0.04);
    leftVent.rotation.z = 0.22;
    tagInspectable(leftVent, 'left_ventricle', 'Left Ventricle', 'Systemic Chamber', 'Thick myocardium pumping oxygenated blood into the aorta.', clickables);

    const rvGeo = new THREE.SphereGeometry(0.8, 32, 28);
    rvGeo.scale(0.84, 1.18, 0.76);
    sculptChamber(rvGeo, 3.4, 0.052, 4.1);
    const rightVent = new THREE.Mesh(rvGeo, rightMat);
    rightVent.position.set(-0.36, -0.18, 0.2);
    rightVent.rotation.z = -0.18;
    tagInspectable(rightVent, 'right_ventricle', 'Right Ventricle', 'Pulmonary Chamber', 'Pumps deoxygenated blood to the lungs.', clickables);

    const laGeo = new THREE.SphereGeometry(0.5, 26, 22);
    sculptChamber(laGeo, 4.2, 0.06, 2.3);
    const leftAtrium = new THREE.Mesh(laGeo, muscleMat);
    leftAtrium.position.set(0.54, 0.68, -0.22);
    const laAur = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.44, 14), muscleMat);
    laAur.position.set(0.24, -0.12, 0.34);
    laAur.rotation.set(0.7, 0, -0.85);
    leftAtrium.add(laAur);
    tagInspectable(leftAtrium, 'left_atrium', 'Left Atrium', 'Pulmonary Return', 'Receives oxygenated blood from the four pulmonary veins.', clickables);

    const raGeo = new THREE.SphereGeometry(0.54, 26, 22);
    sculptChamber(raGeo, 4.0, 0.06, 6.8);
    const rightAtrium = new THREE.Mesh(raGeo, rightMat);
    rightAtrium.position.set(-0.62, 0.62, 0.06);
    const raAur = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.46, 14), rightMat);
    raAur.position.set(0.16, -0.06, 0.38);
    raAur.rotation.set(0.65, 0, 0.9);
    rightAtrium.add(raAur);
    tagInspectable(rightAtrium, 'right_atrium', 'Right Atrium', 'Venous Receiver', 'Collects deoxygenated blood from superior & inferior vena cava.', clickables);

    const aortaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.14, 0.62, 0.04),
      new THREE.Vector3(0.16, 1.48, 0.04),
      new THREE.Vector3(-0.08, 1.72, -0.16),
      new THREE.Vector3(-0.3, 1.25, -0.52),
      new THREE.Vector3(-0.28, -0.65, -0.58),
    ]);
    const aorta = new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 44, 0.22, 18, false), arteryMat);
    tagInspectable(aorta, 'aorta', 'Aortic Arch', 'Primary Systemic Artery', 'Distributes oxygen-rich arterial blood throughout the body.', clickables);

    // 3 superior aortic branches with flared ostia
    for (const [bx, bz, r, tilt] of [[0.08, -0.02, 0.08, -0.08], [-0.06, -0.14, 0.065, 0.02], [-0.2, -0.26, 0.06, 0.14]] as const) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 1.15, 0.56, 14), arteryMat);
      br.position.set(bx, 1.9, bz);
      br.rotation.z = tilt;
      aorta.add(br);
    }

    const venaCava = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 1.42, 18), veinMat);
    venaCava.position.set(-0.78, 1.32, -0.08);
    const ivc = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.17, 0.72, 16), veinMat);
    ivc.position.set(-0.72, -0.52, -0.26);
    tagInspectable(venaCava, 'vena_cava', 'Superior Vena Cava', 'Venous Return', 'Brings deoxygenated blood from upper body into right atrium.', clickables);

    const pulmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.24, 0.42, 0.44),
      new THREE.Vector3(-0.02, 1.04, 0.42),
      new THREE.Vector3(0.12, 1.18, 0.14),
    ]);
    const pulmArtery = new THREE.Mesh(new THREE.TubeGeometry(pulmCurve, 26, 0.17, 16, false), veinMat);
    const pulmL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 14), veinMat);
    pulmL.position.set(0.45, 1.18, 0.14);
    pulmL.rotation.z = -Math.PI / 2 + 0.12;
    const pulmR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.68, 14), veinMat);
    pulmR.position.set(-0.22, 1.18, 0.1);
    pulmR.rotation.z = Math.PI / 2 - 0.12;
    tagInspectable(pulmArtery, 'pulmonary_trunk', 'Pulmonary Trunk', 'Pulmonary Artery', 'Carries deoxygenated blood from right ventricle to both lungs.', clickables);

    const ladCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.12, 0.56, 0.4),
      new THREE.Vector3(0.06, 0.22, 0.72),
      new THREE.Vector3(0.16, -0.22, 0.68),
      new THREE.Vector3(0.32, -0.92, 0.36),
    ]);
    const diagCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.1, 0.1, 0.72),
      new THREE.Vector3(0.48, -0.18, 0.62),
      new THREE.Vector3(0.68, -0.52, 0.4),
    ]);
    const rcaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.14, 0.44, 0.52),
      new THREE.Vector3(-0.52, 0.28, 0.64),
      new THREE.Vector3(-0.74, -0.12, 0.5),
      new THREE.Vector3(-0.5, -0.62, 0.38),
    ]);
    const lad = new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 28, 0.036, 10, false), coronaryMat);
    const diag = new THREE.Mesh(new THREE.TubeGeometry(diagCurve, 18, 0.024, 8, false), coronaryMat);
    const rca = new THREE.Mesh(new THREE.TubeGeometry(rcaCurve, 22, 0.028, 8, false), coronaryMat);
    const ladFat = new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 20, 0.072, 10, false), fatMat);

    heartGroup.add(leftVent, rightVent, leftAtrium, rightAtrium, aorta, venaCava, ivc, pulmArtery, pulmL, pulmR, lad, diag, rca, ladFat);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0.35, 2.55, 6.2], target: [0, 2.05, 0] },
      update: (simTime, _dt, params) => {
        const bpm = params.heartRateBpm ?? 72;
        const exploded = (params.explodedView ?? 0) >= 0.5 ? 1 : 0;
        const beatPhase = (simTime * (bpm / 60)) % 1;
        const atrial = beatPhase >= 0.06 && beatPhase < 0.26 ? Math.sin(((beatPhase - 0.06) / 0.2) * Math.PI) : 0;
        const vent = beatPhase >= 0.24 && beatPhase < 0.52 ? Math.sin(((beatPhase - 0.24) / 0.28) * Math.PI) : 0;
        heartGroup.scale.set(1 - vent * 0.06, 1 - vent * 0.035, 1 - vent * 0.06);
        heartGroup.rotation.y = Math.sin(simTime * 0.35) * 0.38 + vent * 0.06;

        leftAtrium.scale.setScalar(1 - atrial * 0.1);
        rightAtrium.scale.setScalar(1 - atrial * 0.1);
        leftVent.position.x = 0.36 + exploded * 0.52;
        rightVent.position.x = -0.36 - exploded * 0.52;
        aorta.position.y = exploded * 0.48;
        venaCava.position.x = -0.78 - exploded * 0.48;
      },
      dispose: cleanup,
    };
  }

  // ---------------- 15. BIOLOGY: ANIMAL & PLANT CELL ----------------
  if (family === 'biology_cell') {
    const cellGroup = new THREE.Group();
    cellGroup.position.y = 1.9;
    root.add(cellGroup);

    const animalShell = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.62),
      new THREE.MeshPhysicalMaterial({ color: 0x808080, roughness: 0.25, transparent: true, opacity: 0.34, side: THREE.DoubleSide }),
    );
    animalShell.rotation.x = Math.PI;
    const plantWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.1, 2.2, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.6, transparent: true, opacity: 0.36 }),
    );
    plantWall.position.y = -0.2;

    const nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.35, metalness: 0.15 }),
    );
    nucleus.position.set(0, 0.25, 0);
    tagInspectable(nucleus, 'nucleus', 'Nucleus & Nucleolus', 'Genetic Control', 'Stores chromosomal DNA and coordinates RNA synthesis.', clickables);

    const mito1 = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, 0.52, 8, 14),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.35, emissive: 0x808080, emissiveIntensity: 0.2 }),
    );
    mito1.position.set(1.15, 0.1, 0.55);
    mito1.rotation.z = 0.7;
    tagInspectable(mito1, 'mitochondria', 'Mitochondrion', 'ATP Powerhouse', 'Performs aerobic respiration to synthesize cellular ATP.', clickables);

    const mito2 = mito1.clone();
    mito2.position.set(-1.1, 0.05, -0.5);
    mito2.rotation.z = -0.6;

    const chloroplast1 = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.24, 0.45, 8, 14),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, emissive: 0x808080, emissiveIntensity: 0.25 }),
    );
    chloroplast1.position.set(-1.15, 0.25, 0.75);
    tagInspectable(chloroplast1, 'chloroplast', 'Chloroplast', 'Photosynthesis Organelle', 'Captures solar photons to synthesize glucose and oxygen.', clickables);

    const chloroplast2 = chloroplast1.clone();
    chloroplast2.position.set(1.1, 0.28, -0.75);

    const vacuole = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 18, 18),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.18, transparent: true, opacity: 0.65 }),
    );
    vacuole.scale.set(1.25, 0.75, 1.0);
    vacuole.position.set(0.3, -0.25, -0.75);
    tagInspectable(vacuole, 'vacuole', 'Central Vacuole', 'Water & Turgor', 'Regulates osmotic pressure and nutrient storage in plant cells.', clickables);

    cellGroup.add(animalShell, plantWall, nucleus, mito1, mito2, chloroplast1, chloroplast2, vacuole);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 4.4, 6.8], target: [0, 1.8, 0] },
      update: (simTime, _dt, params) => {
        const isPlant = (params.cellType ?? 0) >= 0.5;
        const exp = (params.explodedView ?? 0) >= 0.5 ? 1 : 0;
        const rate = params.metabolismRate ?? 1.0;

        animalShell.visible = !isPlant;
        plantWall.visible = isPlant;
        chloroplast1.visible = isPlant;
        chloroplast2.visible = isPlant;
        vacuole.visible = isPlant;

        cellGroup.rotation.y = simTime * 0.28 * rate;
        nucleus.position.y = 0.25 + exp * 0.9;
        mito1.position.set(1.15 + exp * 0.7, 0.1 + Math.sin(simTime * 2 * rate) * 0.08, 0.55 + exp * 0.4);
        mito2.position.set(-1.1 - exp * 0.7, 0.05 + Math.cos(simTime * 2 * rate) * 0.08, -0.5 - exp * 0.4);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 16. BIOLOGY: DNA DOUBLE HELIX ----------------
  if (family === 'biology_dna') {
    const dnaGroup = new THREE.Group();
    dnaGroup.position.y = 2.4;
    root.add(dnaGroup);

    const bbMat1 = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.4 });
    const bbMat2 = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.4 });
    const baseColors = [0x808080, 0x808080, 0x808080, 0x808080]; // A, T, C, G

    interface RungRef {
      node1: THREE.Mesh;
      node2: THREE.Mesh;
      half1: THREE.Mesh;
      half2: THREE.Mesh;
      idx: number;
    }
    let rungs: RungRef[] = [];
    let lastBp = -1;

    const rebuildDna = (bp: number) => {
      disposeObject3D(dnaGroup);
      dnaGroup.clear();
      rungs = [];
      for (let i = 0; i < bp; i++) {
        const node1 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), bbMat1);
        const node2 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), bbMat2);
        const pairKind = i % 2; // 0 = A-T, 1 = C-G
        const half1 = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.95, 10),
          new THREE.MeshStandardMaterial({ color: baseColors[pairKind * 2], roughness: 0.35 }),
        );
        const half2 = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.95, 10),
          new THREE.MeshStandardMaterial({ color: baseColors[pairKind * 2 + 1], roughness: 0.35 }),
        );
        half1.rotation.z = Math.PI / 2;
        half2.rotation.z = Math.PI / 2;
        if (i === Math.floor(bp / 2)) {
          tagInspectable(node1, 'backbone', 'Sugar-Phosphate Backbone', 'Polynucleotide Strand', 'Covalent 5′→3′ structural rail of DNA.', clickables);
          tagInspectable(half1, 'base_pair', pairKind === 0 ? 'Adenine–Thymine (A=T)' : 'Cytosine–Guanine (C≡G)', 'Complementary Base Pair', 'Hydrogen-bonded rung encoding genetic sequence.', clickables);
        }
        dnaGroup.add(node1, node2, half1, half2);
        rungs.push({ node1, node2, half1, half2, idx: i });
      }
    };

    const initBp = Math.round(initialParams.basePairs ?? 14);
    rebuildDna(initBp);
    lastBp = initBp;

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 2.5, 7.6], target: [0, 2.4, 0] },
      update: (simTime, _dt, params) => {
        const bp = Math.round(params.basePairs ?? 14);
        if (bp !== lastBp) {
          rebuildDna(bp);
          lastBp = bp;
        }
        const unzip = params.unzipProgress ?? 0;
        const twist = params.twistSpeed ?? 0.6;
        dnaGroup.rotation.y = simTime * twist;

        for (const r of rungs) {
          const frac = r.idx / Math.max(1, bp - 1);
          const y = (frac - 0.5) * 4.4;
          const openAmt = frac < unzip ? (unzip - frac) * 2.2 : 0;
          const angle = r.idx * 0.58 * (1 - Math.min(0.85, openAmt * 0.45));
          const rad = 1.0 + openAmt * 0.9;
          const x1 = Math.cos(angle) * rad;
          const z1 = Math.sin(angle) * rad;
          const x2 = -x1;
          const z2 = -z1;

          r.node1.position.set(x1, y, z1);
          r.node2.position.set(x2, y, z2);

          r.half1.position.set(x1 * 0.52, y, z1 * 0.52);
          r.half1.rotation.set(0, -angle, Math.PI / 2);
          r.half2.position.set(x2 * 0.52, y, z2 * 0.52);
          r.half2.rotation.set(0, -angle, Math.PI / 2);
        }
      },
      dispose: cleanup,
    };
  }

  // ---------------- 17. BIOLOGY: MITOSIS ----------------
  if (family === 'biology_mitosis') {
    const g = new THREE.Group();
    g.position.y = 1.9;
    root.add(g);

    const memMat = new THREE.MeshPhysicalMaterial({ color: 0x808080, roughness: 0.25, transparent: true, opacity: 0.28 });
    const leftCell = new THREE.Mesh(new THREE.SphereGeometry(1.75, 24, 24), memMat);
    const rightCell = new THREE.Mesh(new THREE.SphereGeometry(1.75, 24, 24), memMat);
    g.add(leftCell, rightCell);

    const chromatidsLeft: THREE.Mesh[] = [];
    const chromatidsRight: THREE.Mesh[] = [];
    const cMatA = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3 });
    const cMatB = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3 });
    for (let i = 0; i < 6; i++) {
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.55, 6, 12), i % 2 === 0 ? cMatA : cMatB);
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.55, 6, 12), i % 2 === 0 ? cMatA : cMatB);
      if (i === 0) tagInspectable(a, 'chromatid', 'Sister Chromatid', 'Replicated Chromosome', 'Pulled to opposite poles during Anaphase.', clickables);
      g.add(a, b);
      chromatidsLeft.push(a);
      chromatidsRight.push(b);
    }

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 2.8, 7.6], target: [0, 1.9, 0] },
      update: (simTime, _dt, params) => {
        const p = (params.stageProgress ?? 35) / 100;
        const pairs = Math.round(params.chromosomePairs ?? 4);
        const cleave = p > 0.6 ? (p - 0.6) * 3.8 : 0;
        leftCell.position.x = -cleave;
        rightCell.position.x = cleave;
        const sep = p < 0.45 ? 0.14 : 0.14 + (p - 0.45) * 3.2;

        for (let i = 0; i < 6; i++) {
          const vis = i < pairs;
          chromatidsLeft[i].visible = vis;
          chromatidsRight[i].visible = vis;
          const yOff = ((i - (pairs - 1) / 2) * 0.65) * (p < 0.25 ? 1.3 : 1.0);
          chromatidsLeft[i].position.set(-sep, yOff, Math.sin(i + simTime) * 0.12);
          chromatidsRight[i].position.set(sep, yOff, -Math.sin(i + simTime) * 0.12);
        }
      },
      dispose: cleanup,
    };
  }

  // ---------------- 18. BIOLOGY: PHOTOSYNTHESIS ----------------
  if (family === 'biology_photosynthesis') {
    const g = new THREE.Group();
    g.position.y = 1.8;
    root.add(g);

    const outer = new THREE.Mesh(
      new THREE.SphereGeometry(2.3, 24, 18),
      new THREE.MeshPhysicalMaterial({ color: 0x808080, roughness: 0.28, transparent: true, opacity: 0.28 }),
    );
    outer.scale.set(1.4, 0.72, 0.9);
    g.add(outer);

    const thylMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.35, emissive: 0x303030, emissiveIntensity: 0.35 });
    for (let s = -1; s <= 1; s++) {
      for (let k = 0; k < 4; k++) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 18), thylMat);
        disc.position.set(s * 1.15, -0.45 + k * 0.22, 0);
        if (s === 0 && k === 2) tagInspectable(disc, 'granum', 'Thylakoid Granum', 'Chlorophyll Stack', 'Absorbs sunlight to drive ATP & O₂ production.', clickables);
        g.add(disc);
      }
    }

    const bubbles: THREE.Mesh[] = [];
    const bMat = new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x808080, emissiveIntensity: 0.55, roughness: 0.15 });
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), bMat);
      g.add(b);
      bubbles.push(b);
    }

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.2, 7.6], target: [0, 1.8, 0] },
      update: (simTime, _dt, params) => {
        const light = (params.lightIntensity ?? 75) / 100;
        const temp = params.temperatureC ?? 25;
        const tf = Math.max(0.05, Math.exp(-Math.pow((temp - 27) / 11, 2)));
        const rate = light * tf;
        thylMat.emissiveIntensity = 0.1 + light * 0.65;
        bubbles.forEach((b, i) => {
          b.visible = rate > 0.08;
          const phase = (simTime * (0.6 + rate * 2.0) + i * 0.37) % 3.2;
          b.position.set(((i % 5) - 2) * 0.65, -0.2 + phase * 1.1, Math.sin(i * 2) * 0.45);
        });
      },
      dispose: cleanup,
    };
  }

  // ---------------- 19. SIGNATURE ELECTRONICS 3D BREADBOARD + ARDUINO/ESP32 ----------------
  if (family === 'electronics_breadboard') {
    addLabPlatform(11.2, 6.2);

    // 1. Microcontroller Board (Arduino Uno / Mega / ESP32)
    const mcuGroup = new THREE.Group();
    mcuGroup.position.set(-2.9, 0.22, 0.3);
    const pcbMat = new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.42, metalness: 0.35 });
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 2.3), pcbMat);
    const usbPort = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.36, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.22, metalness: 0.9 }),
    );
    usbPort.position.set(-1.45, 0.24, -0.55);
    const mcuChip = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.14, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.55, metalness: 0.2 }),
    );
    mcuChip.position.set(0.2, 0.15, 0.2);
    const pinHeaderTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.22, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.5 }),
    );
    pinHeaderTop.position.set(0.25, 0.18, -0.95);
    const pinHeaderBot = pinHeaderTop.clone();
    pinHeaderBot.position.z = 0.95;
    const pwrLedMat = new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x808080, emissiveIntensity: 0.9 });
    const pwrLed = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), pwrLedMat);
    pwrLed.position.set(-0.7, 0.16, 0.45);
    mcuGroup.add(pcb, usbPort, mcuChip, pinHeaderTop, pinHeaderBot, pwrLed);
    root.add(mcuGroup);
    tagInspectable(mcuGroup, 'mcu_board', 'Microcontroller Board', 'Arduino Uno / Mega / ESP32', 'Executes live Arduino C++ sketch controlling digital, PWM, servo, and LCD pins.', clickables);

    // 2. Solderless 3D Breadboard
    const bbTex = makeBreadboardTexture();
    disposableTextures.push(bbTex);
    const breadboard = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.28, 2.5),
      new THREE.MeshStandardMaterial({ map: bbTex, roughness: 0.65, metalness: 0.05 }),
    );
    breadboard.position.set(1.75, 0.16, 0.35);
    root.add(breadboard);
    tagInspectable(breadboard, 'breadboard', 'Solderless Breadboard', 'Prototyping Board', 'Holds resistors, LEDs, switches, and jumper interconnections.', clickables);

    // 3. Resistor with color bands
    const resistorGroup = new THREE.Group();
    const resBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.72, 14),
      new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.55 }),
    );
    resBody.rotation.z = Math.PI / 2;
    const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.126, 0.08, 14), new THREE.MeshBasicMaterial({ color: 0x808080 }));
    band1.rotation.z = Math.PI / 2;
    band1.position.x = -0.18;
    const band2 = band1.clone();
    band2.position.x = 0;
    const band3 = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.126, 0.08, 14), new THREE.MeshBasicMaterial({ color: 0x303030 }));
    band3.rotation.z = Math.PI / 2;
    band3.position.x = 0.18;
    resistorGroup.add(resBody, band1, band2, band3);
    resistorGroup.position.set(0.35, 0.44, 0.25);
    root.add(resistorGroup);

    // 4. Three Interactive Glowing LEDs (D13 Red, D12 Green, D11 Blue PWM)
    const makeLed = (colorHex: number, x: number, name: string) => {
      const grp = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.12,
        roughness: 0.18,
      });
      const dome = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.22, 8, 14), mat);
      dome.position.y = 0.32;
      const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6), new THREE.MeshStandardMaterial({ color: 0xd0d0d0, metalness: 0.9 }));
      leg1.position.set(-0.05, 0.1, 0);
      const leg2 = leg1.clone();
      leg2.position.x = 0.05;
      grp.add(dome, leg1, leg2);
      grp.position.set(x, 0.3, -0.15);
      root.add(grp);
      tagInspectable(grp, name, name, 'Light-Emitting Diode', 'Glow intensity responds directly to digitalWrite / analogWrite and Ohm current.', clickables);
      return mat;
    };
    const redLedMat = makeLed(0x808080, 1.35, 'Red LED (Pin D13)');
    const greenLedMat = makeLed(0x808080, 2.15, 'Green LED (Pin D12)');
    const blueLedMat = makeLed(0x808080, 2.95, 'Blue PWM LED (Pin D11)');

    // 5. SG90 Servo Motor with live rotating arm horn
    const servoBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.72, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.38, metalness: 0.2 }),
    );
    servoBody.position.set(3.55, 0.65, 0.95);
    const servoHornPivot = new THREE.Group();
    servoHornPivot.position.set(3.55, 1.08, 0.95);
    const servoHorn = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.08, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
    );
    servoHorn.position.x = 0.32;
    servoHornPivot.add(servoHorn);
    root.add(servoBody, servoHornPivot);

    // 6. Live 16x2 Character LCD Screen
    const lcdTex = makeLcdCanvasTexture('SCARVEX 3D LAB', 'ARDUINO READY');
    disposableTextures.push(lcdTex);
    const lcdFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.15, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.45, metalness: 0.4 }),
    );
    const lcdFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 0.9),
      new THREE.MeshBasicMaterial({ map: lcdTex }),
    );
    lcdFace.position.z = 0.12;
    const lcdGroup = new THREE.Group();
    lcdGroup.add(lcdFrame, lcdFace);
    lcdGroup.position.set(-0.2, 1.15, -1.95);
    lcdGroup.rotation.x = -0.22;
    root.add(lcdGroup);
    tagInspectable(lcdGroup, 'lcd_screen', '16×2 Character LCD', 'Live I2C Display', 'Displays real-time messages printed by your Arduino sketch.', clickables);

    // 7. Curved Jumper Wires linking MCU to Breadboard
    const addWire = (p1: [number, number, number], p2: [number, number, number], hex: number) => {
      const mid: [number, number, number] = [(p1[0] + p2[0]) / 2, Math.max(p1[1], p2[1]) + 0.85, (p1[2] + p2[2]) / 2];
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...p1), new THREE.Vector3(...mid), new THREE.Vector3(...p2));
      const wire = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 16, 0.032, 8, false),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45 }),
      );
      root.add(wire);
    };
    addWire([-2.1, 0.45, -0.62], [1.35, 0.32, -0.15], 0x808080);
    addWire([-2.4, 0.45, -0.62], [2.15, 0.32, -0.15], 0x808080);
    addWire([-2.7, 0.45, -0.62], [2.95, 0.32, -0.15], 0x808080);
    addWire([-1.8, 0.45, 1.2], [3.55, 0.65, 0.95], 0x808080);

    let lastLcdKey = '';

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0.5, 5.4, 7.6], target: [0, 0.6, 0] },
      update: (_simTime, _dt, params, arduino) => {
        const board = arduino?.board || 'arduino_uno';
        if (board === 'esp32') {
          pcbMat.color.setHex(0x1c1c1c);
          pcb.scale.set(0.75, 1, 0.65);
        } else if (board === 'arduino_mega') {
          pcbMat.color.setHex(0x303030);
          pcb.scale.set(1.25, 1, 1.0);
        } else {
          pcbMat.color.setHex(0x303030);
          pcb.scale.set(1, 1, 1);
        }

        const redOn = Boolean(arduino?.digitalPins?.[13]);
        const greenOn = Boolean(arduino?.digitalPins?.[12]);
        const bluePwm = arduino?.pwmPins?.[11] ?? (arduino?.digitalPins?.[11] ? 255 : 0);

        redLedMat.emissiveIntensity = redOn ? 1.8 : 0.08;
        greenLedMat.emissiveIntensity = greenOn ? 1.8 : 0.08;
        blueLedMat.emissiveIntensity = 0.08 + (bluePwm / 255) * 1.8;

        const angleDeg = arduino?.servoAngle ?? 65;
        servoHornPivot.rotation.y = ((angleDeg - 90) * Math.PI) / 180;

        const l1 = arduino?.lcdLine1 || 'SCARVEX 3D LAB';
        const l2 = arduino?.lcdLine2 || `V=${(params.supplyVoltage ?? 5).toFixed(1)}V R=${Math.round(params.resistorOhms ?? 220)}Ω`;
        const key = `${l1}|${l2}`;
        if (key !== lastLcdKey) {
          updateLcdTexture(lcdTex, l1, l2);
          lastLcdKey = key;
        }
      },
      dispose: cleanup,
    };
  }

  // ---------------- 20. SIGNATURE ROBOTICS: AUTONOMOUS ROVER & SERVO ARM ----------------
  if (family === 'robotics_rover_arm') {
    addLabPlatform(12, 7);

    const roverGroup = new THREE.Group();
    roverGroup.position.set(-1.4, 0.55, 0);
    root.add(roverGroup);

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.42, 1.75),
      new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.35, metalness: 0.72 }),
    );
    const accentStripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.64, 0.1, 1.79),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.25, emissive: 0x808080, emissiveIntensity: 0.35 }),
    );
    accentStripe.position.y = 0.14;
    roverGroup.add(chassis, accentStripe);
    tagInspectable(roverGroup, 'rover_chassis', '4WD Autonomous Rover', 'Mobile Robot', 'Motorized wheels & steering controlled live by your Arduino sketch.', clickables);

    // 4 Rotating Wheels
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85, metalness: 0.1 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.75 });
    const wheels: THREE.Group[] = [];
    const wheelCoords: [number, number, number][] = [
      [-0.85, -0.18, 0.98],
      [0.85, -0.18, 0.98],
      [-0.85, -0.18, -0.98],
      [0.85, -0.18, -0.98],
    ];
    for (const [wx, wy, wz] of wheelCoords) {
      const wg = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 18), wheelMat);
      tire.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.3), rimMat);
      wg.add(tire, rim);
      wg.position.set(wx, wy, wz);
      roverGroup.add(wg);
      wheels.push(wg);
    }

    // HC-SR04 Ultrasonic Sensor Head
    const ultraGroup = new THREE.Group();
    const ultraBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.42, 0.92),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.4 }),
    );
    const eye1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.22, 16),
      new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.2, metalness: 0.9 }),
    );
    eye1.rotation.z = Math.PI / 2;
    eye1.position.set(0.12, 0, -0.22);
    const eye2 = eye1.clone();
    eye2.position.z = 0.22;
    const sonarCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.65, 2.2, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x808080, transparent: true, opacity: 0.18, side: THREE.DoubleSide }),
    );
    sonarCone.rotation.z = Math.PI / 2;
    sonarCone.position.set(1.25, 0, 0);
    ultraGroup.add(ultraBoard, eye1, eye2, sonarCone);
    ultraGroup.position.set(1.34, 0.25, 0);
    roverGroup.add(ultraGroup);
    tagInspectable(ultraGroup, 'ultrasonic_head', 'HC-SR04 Ultrasonic Array', 'Distance Rangefinder', 'Measures distance to the orange obstacle barrier in real time.', clickables);

    // Status LED on rover deck
    const statusLedMat = new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x808080, emissiveIntensity: 1.2 });
    const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), statusLedMat);
    statusLed.position.set(-0.9, 0.34, 0);
    roverGroup.add(statusLed);

    // Articulated Servo Robotic Arm on top of Rover
    const armTurret = new THREE.Group();
    armTurret.position.set(0.15, 0.25, 0);
    const armBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.26, 16),
      new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.35, metalness: 0.75 }),
    );
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.y = 0.2;
    const lowerLink = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 1.35, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.5 }),
    );
    lowerLink.position.y = 0.65;
    const claw = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.16, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.6 }),
    );
    claw.position.y = 1.38;
    shoulderPivot.add(lowerLink, claw);
    armTurret.add(armBase, shoulderPivot);
    roverGroup.add(armTurret);
    tagInspectable(armTurret, 'servo_arm', 'Articulated Servo Arm', 'Manipulator Actuator', 'Rotates smoothly to match servo.write(angle) or slider target.', clickables);

    // Movable 3D Obstacle Wall
    const obstacle = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 1.8, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.45, metalness: 0.2 }),
    );
    obstacle.position.set(2.8, 0.9, 0);
    root.add(obstacle);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [1.5, 4.4, 8.2], target: [0.2, 0.9, 0] },
      update: (simTime, dt, params, arduino) => {
        const distCm = arduino?.ultrasonicDistanceCm ?? params.obstacleCm ?? 40;
        const obstacleX = 0.5 + (distCm / 120) * 4.5;
        obstacle.position.x = obstacleX;

        const alert = distCm < 25 || Boolean(arduino?.digitalPins?.[13]);
        statusLedMat.color.setHex(alert ? 0x808080 : 0x808080);
        statusLedMat.emissive.setHex(alert ? 0x808080 : 0x808080);
        (sonarCone.material as THREE.MeshBasicMaterial).color.setHex(alert ? 0x808080 : 0x808080);

        const targetDeg = arduino?.running ? arduino.servoAngle : (params.servoAngle ?? 65);
        armTurret.rotation.y = ((targetDeg - 90) * Math.PI) / 180;
        shoulderPivot.rotation.z = -0.28 + Math.sin(simTime * 1.4) * 0.12;

        const driveSpeed = arduino?.running
          ? arduino.roverSpeed
          : alert
            ? 0
            : (params.motorPower ?? 65) / 100;
        const turn = arduino?.running ? arduino.roverTurn : alert ? 0.6 : 0;

        wheels.forEach((w) => {
          w.rotation.z -= driveSpeed * dt * 5.0;
        });
        roverGroup.rotation.y = THREE.MathUtils.lerp(roverGroup.rotation.y, turn * 0.45, 0.08);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 21. MATH: 3D SURFACE PLOTTER ----------------
  if (family === 'math_surface_3d') {
    const seg = isSoftwareGl ? 24 : 36;
    const geo = new THREE.PlaneGeometry(7.2, 7.2, seg, seg);
    geo.rotateX(-Math.PI / 2);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25, side: THREE.DoubleSide }),
    );
    mesh.position.y = 1.6;
    root.add(mesh);
    root.add(new THREE.AxesHelper(4.2));
    tagInspectable(mesh, 'surface_plot', 'Multivariable Surface z = f(x, y)', '3D Function Graph', 'Height-colored mesh updated directly from selected equation.', clickables);

    const cLow = new THREE.Color(0x808080);
    const cMid = new THREE.Color(0x808080);
    const cHi = new THREE.Color(0x808080);
    const tmp = new THREE.Color();

    return {
      root,
      clickables,
      recommendedCamera: { pos: [6.5, 5.8, 6.8], target: [0, 1.5, 0] },
      update: (simTime, _dt, params) => {
        const preset = Math.round(params.functionPreset ?? 0);
        const freq = params.frequency ?? 1.2;
        const amp = params.amplitude ?? 1.2;
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const col = geo.attributes.color as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const r = Math.hypot(x, z);
          let y = 0;
          if (preset === 0) y = (amp * Math.sin(freq * r - simTime * 1.4)) / (1 + 0.25 * r);
          else if (preset === 1) y = (amp * (x * x - z * z)) / 7;
          else if (preset === 2) y = (amp * (x * x + z * z)) / 9 - amp * 0.8;
          else y = amp * Math.cos(freq * x * 0.8) * Math.sin(freq * z * 0.8);
          pos.setY(i, y);
          const t = THREE.MathUtils.clamp((y + 1.8) / 3.6, 0, 1);
          if (t < 0.5) tmp.copy(cLow).lerp(cMid, t * 2);
          else tmp.copy(cMid).lerp(cHi, (t - 0.5) * 2);
          col.setXYZ(i, tmp.r, tmp.g, tmp.b);
        }
        pos.needsUpdate = true;
        col.needsUpdate = true;
        geo.computeVertexNormals();
      },
      dispose: cleanup,
    };
  }

  // ---------------- 22. MATH: 3D VECTORS & CROSS PRODUCT ----------------
  if (family === 'math_vectors_3d') {
    root.add(new THREE.AxesHelper(4.5));
    const vecA = createArrowGroup(0x808080, 3);
    const vecB = createArrowGroup(0x808080, 3);
    const vecC = createArrowGroup(0x808080, 3);
    root.add(vecA, vecB, vecC);
    tagInspectable(vecC, 'cross_vec', 'Cross Product A × B', 'Orthogonal Normal', 'Magnitude equals spanned parallelogram area |A||B|sin(θ).', clickables);

    const up = new THREE.Vector3(0, 1, 0);
    const orientArrow = (grp: THREE.Group, target: THREE.Vector3) => {
      const len = Math.max(0.2, target.length());
      grp.scale.set(1, len / 3, 1);
      grp.quaternion.setFromUnitVectors(up, target.clone().normalize());
    };

    return {
      root,
      clickables,
      recommendedCamera: { pos: [5.8, 5.2, 6.8], target: [0.8, 1.0, 0.8] },
      update: (_simTime, _dt, params) => {
        const a = new THREE.Vector3(params.ax ?? 3, params.ay ?? 1.5, 0.5);
        const b = new THREE.Vector3(params.bx ?? 1, 0.5, params.bz ?? 3);
        const c = new THREE.Vector3().crossVectors(a, b).multiplyScalar(0.32);
        orientArrow(vecA, a);
        orientArrow(vecB, b);
        orientArrow(vecC, c.length() > 0.1 ? c : new THREE.Vector3(0, 0.2, 0));
      },
      dispose: cleanup,
    };
  }

  // ---------------- 23. MATH: GEOMETRY SOLIDS ----------------
  if (family === 'math_geometry_solids') {
    addLabPlatform(8, 6);
    const holder = new THREE.Group();
    holder.position.y = 2.1;
    root.add(holder);

    let lastType = -1;
    let solidMesh: THREE.Mesh | null = null;
    const rebuildSolid = (st: number) => {
      disposeObject3D(holder);
      holder.clear();
      const geos = [
        new THREE.BoxGeometry(2.0, 2.0, 2.0),
        new THREE.IcosahedronGeometry(1.45, 0),
        new THREE.TorusGeometry(1.3, 0.44, 16, 36),
        new THREE.ConeGeometry(1.3, 2.5, 24),
        new THREE.CylinderGeometry(1.15, 1.15, 2.3, 24),
      ];
      const geo = geos[Math.max(0, Math.min(geos.length - 1, st))];
      solidMesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.28, metalness: 0.45 }),
      );
      const wire = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.35 }));
      solidMesh.add(wire);
      tagInspectable(solidMesh, 'geo_solid', '3D Geometric Solid', 'Linear Transform Target', 'Apply shear matrix while observing volume invariance (det = 1).', clickables);
      holder.add(solidMesh);
    };

    rebuildSolid(Math.round(initialParams.solidType ?? 1));
    lastType = Math.round(initialParams.solidType ?? 1);
    const shearMat = new THREE.Matrix4();

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.6, 7.2], target: [0, 2.1, 0] },
      update: (simTime, _dt, params) => {
        const st = Math.round(params.solidType ?? 1);
        if (st !== lastType) {
          rebuildSolid(st);
          lastType = st;
        }
        const r = params.radius ?? 1.4;
        const sh = params.shearX ?? 0;
        holder.rotation.y = simTime * 0.45;
        if (solidMesh) {
          solidMesh.matrixAutoUpdate = false;
          shearMat.identity();
          shearMat.elements[4] = sh;
          const sc = r / 1.4;
          shearMat.scale(new THREE.Vector3(sc, sc, sc));
          solidMesh.matrix.copy(shearMat);
        }
      },
      dispose: cleanup,
    };
  }

  // ---------------- 24. MATH: CALCULUS RIEMANN VOLUME ----------------
  if (family === 'math_calculus_riemann') {
    addLabPlatform(9, 5);
    const barsGroup = new THREE.Group();
    root.add(barsGroup);
    const probeSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x808080, emissiveIntensity: 0.6 }),
    );
    const tangentRod = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.07, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x808080, emissiveIntensity: 0.45 }),
    );
    root.add(probeSphere, tangentRod);

    let lastSig = '';
    const rebuildBars = (n: number, k: number) => {
      disposeObject3D(barsGroup);
      barsGroup.clear();
      const fn = (x: number) => Math.max(0.2, 2.8 - 0.25 * k * x * x + 0.4 * Math.sin(x));
      const dx = 5.0 / n;
      for (let i = 0; i < n; i++) {
        const x = -2.5 + (i + 0.5) * dx;
        const h = fn(x);
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(dx * 0.88, h, 1.2),
          new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, transparent: true, opacity: 0.78 }),
        );
        bar.position.set(x * 1.4, h / 2, 0);
        if (i === Math.floor(n / 2)) tagInspectable(bar, 'riemann_bars', 'Riemann Column', 'Integral Slice', 'Sum of prism volumes converges to ∫ f(x) dx as n grows.', clickables);
        barsGroup.add(bar);
      }
    };

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.8, 8.2], target: [0, 1.5, 0] },
      update: (_simTime, _dt, params) => {
        const n = Math.round(params.partitions ?? 8);
        const k = params.curvature ?? 1.0;
        const x0 = params.probeX ?? 1.0;
        const sig = `${n}|${k.toFixed(2)}`;
        if (sig !== lastSig) {
          rebuildBars(n, k);
          lastSig = sig;
        }
        const y0 = Math.max(0.2, 2.8 - 0.25 * k * x0 * x0 + 0.4 * Math.sin(x0));
        const slope = -0.5 * k * x0 + 0.4 * Math.cos(x0);
        probeSphere.position.set(x0 * 1.4, y0, 0.72);
        tangentRod.position.set(x0 * 1.4, y0, 0.72);
        tangentRod.rotation.z = Math.atan(slope / 1.4);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 25. ASTRONOMY: SOLAR SYSTEM ----------------
  if (family === 'astronomy_solar_system') {
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0xd0d0d0, emissive: 0x808080, emissiveIntensity: 1.4, roughness: 0.3 }),
    );
    sun.position.y = 1.5;
    root.add(sun);
    tagInspectable(sun, 'sun', 'The Sun', 'G2V Yellow Dwarf', 'Central gravity well driving Keplerian planetary orbits.', clickables);

    const pDefs = [
      { id: 'mercury', name: 'Mercury', r: 0.16, dist: 1.7, speed: 2.2, color: 0x808080 },
      { id: 'venus', name: 'Venus', r: 0.22, dist: 2.35, speed: 1.55, color: 0xd0d0d0 },
      { id: 'earth', name: 'Earth', r: 0.26, dist: 3.1, speed: 1.15, color: 0x808080 },
      { id: 'mars', name: 'Mars', r: 0.2, dist: 3.9, speed: 0.85, color: 0x808080 },
      { id: 'jupiter', name: 'Jupiter', r: 0.48, dist: 5.05, speed: 0.52, color: 0x808080 },
      { id: 'saturn', name: 'Saturn', r: 0.4, dist: 6.3, speed: 0.36, color: 0xd0d0d0, rings: true },
    ];
    const orbits: THREE.Line[] = [];
    const planets = pDefs.map((d) => {
      const grp = new THREE.Group();
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(d.r, 18, 18),
        new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.45, metalness: 0.1 }),
      );
      grp.add(mesh);
      if (d.rings) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(d.r * 1.35, d.r * 2.15, 32),
          new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
        );
        ring.rotation.x = Math.PI / 2.4;
        grp.add(ring);
      }
      tagInspectable(grp, d.id, d.name, 'Orbiting Planet', `Kepler orbital track at relative distance ${d.dist.toFixed(1)}.`, clickables);
      root.add(grp);

      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * d.dist, 1.5, Math.sin(a) * d.dist));
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x303030, transparent: true, opacity: 0.55 }),
      );
      root.add(line);
      orbits.push(line);
      return { grp, def: d };
    });

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 7.6, 11.2], target: [0, 1.5, 0] },
      update: (simTime, _dt, params) => {
        const ts = params.timeScale ?? 1.0;
        const showOrb = (params.showOrbits ?? 1) >= 0.5;
        const ecc = params.eccentricityBoost ?? 0.08;
        orbits.forEach((l) => (l.visible = showOrb));
        sun.rotation.y = simTime * 0.25;
        planets.forEach(({ grp, def }, i) => {
          const ang = simTime * def.speed * ts + i * 1.1;
          grp.position.set(
            Math.cos(ang) * def.dist * (1 + ecc * 0.4),
            1.5,
            Math.sin(ang) * def.dist * (1 - ecc * 0.35),
          );
          grp.rotation.y = simTime * 1.2;
        });
      },
      dispose: cleanup,
    };
  }

  // ---------------- 26. ASTRONOMY: BLACK HOLE ----------------
  if (family === 'astronomy_black_hole') {
    const bhGroup = new THREE.Group();
    bhGroup.position.y = 2.0;
    root.add(bhGroup);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 28, 28),
      new THREE.MeshBasicMaterial({ color: 0x000000 }),
    );
    const photonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.06, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xd0d0d0 }),
    );
    const diskMat = new THREE.MeshStandardMaterial({
      color: 0x808080,
      emissive: 0x808080,
      emissiveIntensity: 1.2,
      roughness: 0.35,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const disk = new THREE.Mesh(new THREE.RingGeometry(1.32, 3.5, 48), diskMat);
    disk.rotation.x = Math.PI / 2.35;
    bhGroup.add(core, photonRing, disk);
    tagInspectable(core, 'event_horizon', 'Event Horizon', 'Schwarzschild Boundary', 'Radius R_s = 2GM/c² scales linearly with solar masses.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.6, 8.2], target: [0, 2.0, 0] },
      update: (simTime, _dt, params) => {
        const mass = params.solarMasses ?? 12;
        const spin = params.spinRate ?? 1.4;
        const lum = params.diskLuminosity ?? 1.2;
        const sc = 0.72 + (mass / 50) * 0.85;
        bhGroup.scale.setScalar(sc);
        disk.rotation.z = simTime * spin;
        diskMat.emissiveIntensity = 0.6 + lum * 0.85;
        photonRing.rotation.y = simTime * 0.5;
      },
      dispose: cleanup,
    };
  }

  // ---------------- 27. ASTRONOMY: MOON PHASES ----------------
  if (family === 'astronomy_moon_phases') {
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.45, metalness: 0.1 }),
    );
    earth.position.y = 1.8;
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.85 }),
    );
    const sunBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 18, 18),
      new THREE.MeshBasicMaterial({ color: 0xd0d0d0 }),
    );
    sunBeacon.position.set(6.5, 1.8, 0);
    root.add(earth, moon, sunBeacon);
    tagInspectable(moon, 'moon', 'Earth’s Moon', 'Lunar Phase Body', 'Orbit angle relative to Sun produces New, Quarter, and Full Moon phases.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 5.8, 8.6], target: [0.5, 1.8, 0] },
      update: (simTime, _dt, params) => {
        const day = params.lunarDay ?? 7.4;
        const tilt = ((params.orbitalTiltDeg ?? 5.1) * Math.PI) / 180;
        const ang = (day / 29.53) * Math.PI * 2;
        earth.rotation.y = simTime * 0.5;
        moon.position.set(Math.cos(ang) * 3.1, 1.8 + Math.sin(ang) * Math.sin(tilt) * 3.1, Math.sin(ang) * 3.1);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 28. ENGINEERING: WARREN TRUSS BRIDGE ----------------
  if (family === 'engineering_truss_bridge') {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.82, metalness: 0.08 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.82 });
    [-4.6, 4.6].forEach((px) => {
      const pier = new THREE.Group();
      pier.position.set(px, 0, 0);
      const footing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.38, 2.9), concreteMat);
      footing.position.y = 0.19;
      const column = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.72, 2.35), concreteMat);
      column.position.y = 1.18;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 2.6), concreteMat);
      cap.position.y = 2.04;
      pier.add(footing, column, cap);
      // Twin steel expansion bearing shoes
      [-0.86, 0.86].forEach((sz) => {
        const shoe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.18, 12), shoeMat);
        shoe.position.set(0, 2.2, sz);
        pier.add(shoe);
      });
      root.add(pier);
    });

    const trussGroup = new THREE.Group();
    trussGroup.position.y = 2.2;
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.34, metalness: 0.72 });
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(9.4, 0.22, 2.0),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.68, metalness: 0.22 }),
    );
    trussGroup.add(deck);

    // Side safety guardrails & transverse floor beams
    for (const zSide of [-0.96, 0.96]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.06, 0.06), shoeMat);
      rail.position.set(0, 0.42, zSide);
      trussGroup.add(rail);
    }
    for (let i = -3; i <= 3; i++) {
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.12), beamMat);
      crossBeam.position.set(i * 1.2, -0.14, 0);
      trussGroup.add(crossBeam);
      // Overhead portal cross-bracing tie
      if (Math.abs(i) <= 2) {
        const topTie = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.88), beamMat);
        topTie.position.set(i * 1.2, 1.48, 0);
        trussGroup.add(topTie);
      }
    }

    const gussetGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.18, 6);
    gussetGeo.rotateX(Math.PI / 2);
    for (const zSide of [-0.9, 0.9]) {
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.15, 0.16), beamMat);
      topChord.position.set(0, 1.48, zSide);
      trussGroup.add(topChord);
      const botChord = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.14, 0.16), beamMat);
      botChord.position.set(0, 0.12, zSide);
      trussGroup.add(botChord);
      for (let i = -3; i <= 3; i++) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.66, 0.12), beamMat);
        strut.position.set(i * 1.2, 0.76, zSide);
        strut.rotation.z = i % 2 === 0 ? 0.36 : -0.36;
        const gusTop = new THREE.Mesh(gussetGeo, shoeMat);
        gusTop.position.set(i * 1.2, 1.48, zSide);
        const gusBot = new THREE.Mesh(gussetGeo, shoeMat);
        gusBot.position.set(i * 1.2, 0.12, zSide);
        trussGroup.add(strut, gusTop, gusBot);
      }
    }

    // Calibrated steel test mass with lifting eye shackle
    const loadWeight = new THREE.Group();
    loadWeight.position.set(0, 0.56, 0);
    const weightBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.78, 1.18),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, metalness: 0.45 }),
    );
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.036, 10, 20), shoeMat);
    shackle.position.y = 0.46;
    loadWeight.add(weightBody, shackle);
    trussGroup.add(loadWeight);
    root.add(trussGroup);
    tagInspectable(trussGroup, 'truss_deck', 'Warren Truss Span', 'Load-Bearing Structure', 'Color shifts Green → Amber → Red as structural safety factor drops.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 4.4, 9.6], target: [0, 2.2, 0] },
      update: (_simTime, _dt, params) => {
        const F = params.loadKn ?? 75;
        const L = params.spanMeters ?? 20;
        const E = params.materialModulus ?? 200;
        const stress = (F * L) / 14;
        const sf = 250 / Math.max(1, stress);
        const defl = Math.min(0.65, F * L * 0.00018 * (200 / E));
        trussGroup.position.y = 2.2 - defl;
        loadWeight.scale.setScalar(0.75 + (F / 200) * 0.65);
        beamMat.color.setHex(sf < 1.5 ? 0xef4444 : sf < 2.2 ? 0xf59e0b : 0x10b981);
      },
      dispose: cleanup,
    };
  }

  // ---------------- 29. ENGINEERING: SPUR GEAR TRAIN ----------------
  if (family === 'engineering_gear_train') {
    addLabPlatform(9, 5);
    const gearHolder = new THREE.Group();
    gearHolder.position.y = 2.2;
    root.add(gearHolder);

    let g1: THREE.Group | null = null;
    let g2: THREE.Group | null = null;
    let lastKey = '';

    const rebuildGears = (n1: number, n2: number) => {
      disposeObject3D(gearHolder);
      gearHolder.clear();
      const r1 = 0.55 + (n1 / 24) * 0.75;
      const r2 = 0.55 + (n2 / 24) * 0.75;
      g1 = makeSpurGearMesh(n1, r1, 0.42, 0x808080);
      g2 = makeSpurGearMesh(n2, r2, 0.42, 0x808080);
      const dist = r1 + r2 + 0.16;
      g1.position.set(-dist / 2, 0, 0);
      g2.position.set(dist / 2, 0, 0);
      tagInspectable(g1, 'drive_gear', `Drive Pinion (${n1}T)`, 'Input Gear', 'Transfers motor rotation to driven gear at ratio N₂/N₁.', clickables);
      gearHolder.add(g1, g2);
    };

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 3.0, 7.6], target: [0, 2.2, 0] },
      update: (simTime, _dt, params) => {
        const rpm = params.driveRpm ?? 45;
        const n1 = Math.round(params.driveTeeth ?? 12);
        const n2 = Math.round(params.drivenTeeth ?? 24);
        const key = `${n1}|${n2}`;
        if (key !== lastKey) {
          rebuildGears(n1, n2);
          lastKey = key;
        }
        const omega1 = (rpm / 60) * Math.PI * 2;
        if (g1 && g2) {
          g1.rotation.z = simTime * omega1 * 0.35;
          g2.rotation.z = -simTime * omega1 * (n1 / n2) * 0.35 + Math.PI / n2;
        }
      },
      dispose: cleanup,
    };
  }

  // ---------------- 30. ENGINEERING: WIND TURBINE ----------------
  if (family === 'engineering_wind_turbine') {
    addLabPlatform(8, 6);
    const whitePaint = new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.28, metalness: 0.14, clearcoat: 0.5 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 });
    const accentRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.15 });

    // Concrete flared foundation pad with anchor bolts
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 1.02, 0.28, 24),
      new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.85, metalness: 0.05 }),
    );
    pad.position.y = 0.14;
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.12, 24), darkMetal);
    flange.position.y = 0.32;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.12, 6), darkMetal);
      bolt.position.set(Math.cos(a) * 0.45, 0.39, Math.sin(a) * 0.45);
      root.add(bolt);
    }

    // Tapered tubular steel tower + maintenance door + yaw ring + aviation band
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 4.18, 28), whitePaint);
    tower.position.y = 2.42;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 0.14), darkMetal);
    door.position.set(0, 0.72, 0.32);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.255, 0.22, 28), accentRed);
    band.position.y = 3.2;
    const yawRing = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.18, 24), darkMetal);
    yawRing.position.y = 4.44;
    root.add(pad, flange, tower, door, band, yawRing);

    // Sculpted fiberglass nacelle with rear cooling louver fins & anemometer mast
    const nacelle = new THREE.Group();
    nacelle.position.set(0, 4.62, -0.22);
    const nacBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.88, 10, 20), whitePaint);
    nacBody.rotation.x = Math.PI / 2;
    const radBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.4), darkMetal);
    radBox.position.set(0, 0.24, -0.35);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.44, 8), darkMetal);
    mast.position.set(0.12, 0.48, -0.45);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.9 }),
    );
    beacon.position.set(0.12, 0.72, -0.45);
    nacelle.add(nacBody, radBox, mast, beacon);
    root.add(nacelle);

    const hub = new THREE.Group();
    hub.position.set(0, 4.62, 0.56);
    // Lathe-turned aerodynamic spinner nose cone
    const nosePts = [
      new THREE.Vector2(0.0, 0.62),
      new THREE.Vector2(0.11, 0.52),
      new THREE.Vector2(0.22, 0.34),
      new THREE.Vector2(0.29, 0.14),
      new THREE.Vector2(0.3, 0.0),
    ];
    const noseGeo = new THREE.LatheGeometry(nosePts, 28);
    noseGeo.rotateX(Math.PI / 2);
    hub.add(new THREE.Mesh(noseGeo, accentRed));

    // Extruded tapered airfoil blade profile
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.08, 0.0);
    bladeShape.quadraticCurveTo(-0.19, 0.7, -0.1, 2.28);
    bladeShape.lineTo(0.0, 2.38);
    bladeShape.lineTo(0.05, 2.28);
    bladeShape.quadraticCurveTo(0.11, 0.7, 0.08, 0.0);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    bladeGeo.center();
    bladeGeo.translate(0, 1.15, 0);

    const blades: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI * 2) / 3;
      const rootCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.18, 16), darkMetal);
      rootCollar.position.y = 0.22;
      const blade = new THREE.Mesh(bladeGeo, whitePaint);
      blade.position.y = 0.26;
      arm.add(rootCollar, blade);
      hub.add(arm);
      blades.push(blade);
    }
    root.add(hub);
    tagInspectable(hub, 'rotor_blades', 'Aerodynamic Rotor Hub', 'Wind Harvester', 'Captures cubic wind power P = ½ρAv³Cp.', clickables);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [3.6, 4.8, 8.4], target: [0, 3.2, 0] },
      update: (simTime, _dt, params) => {
        const v = params.windSpeedMs ?? 10;
        const R = params.bladeLengthM ?? 35;
        const pitch = ((params.pitchDeg ?? 12) * Math.PI) / 180;
        hub.rotation.z = -simTime * (v * 0.42);
        const bladeSc = 0.65 + (R / 60) * 0.7;
        blades.forEach((b) => {
          b.scale.set(1, bladeSc, 1);
          b.position.y = 0.26;
          b.rotation.y = pitch;
        });
      },
      dispose: cleanup,
    };
  }

  // ---------------- 31. ENVIRONMENTAL: EARTH GEOLOGY CUTAWAY ----------------
  if (family === 'environmental_earth_layers') {
    const earthGroup = new THREE.Group();
    earthGroup.position.y = 2.1;
    root.add(earthGroup);

    const innerCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x808080, emissiveIntensity: 0.9, roughness: 0.2 }),
    );
    tagInspectable(innerCore, 'inner_core', 'Solid Inner Core', 'Iron-Nickel Core (~5500°C)', 'Solidified by >330 GPa overburden pressure.', clickables);

    const outerCore = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 22, 22, 0, Math.PI * 1.5),
      new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x808080, emissiveIntensity: 0.5, roughness: 0.35, side: THREE.DoubleSide }),
    );
    tagInspectable(outerCore, 'outer_core', 'Liquid Outer Core', 'Geodynamo Layer', 'Convecting molten iron generating Earth’s magnetic field.', clickables);

    const mantle = new THREE.Mesh(
      new THREE.SphereGeometry(1.82, 24, 24, 0, Math.PI * 1.5),
      new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.65, side: THREE.DoubleSide }),
    );
    tagInspectable(mantle, 'mantle', 'Silicate Mantle', '2,900 km Thick Layer', 'Slow thermal convection drives tectonic plate motion.', clickables);

    const crust = new THREE.Mesh(
      new THREE.SphereGeometry(2.02, 26, 26, 0, Math.PI * 1.5),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.48, side: THREE.DoubleSide }),
    );
    earthGroup.add(innerCore, outerCore, mantle, crust);

    return {
      root,
      clickables,
      recommendedCamera: { pos: [4.2, 3.6, 5.8], target: [0, 2.1, 0] },
      update: (simTime, _dt, params) => {
        const spd = params.convectionSpeed ?? 1.0;
        earthGroup.rotation.y = simTime * 0.35 * spd;
      },
      dispose: cleanup,
    };
  }

  // ---------------- 32. ENVIRONMENTAL: WATER CYCLE BASIN ----------------
  if (family === 'environmental_water_cycle') {
    addLabPlatform(10, 6);
    const ocean = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.35, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.2, metalness: 0.25 }),
    );
    ocean.position.set(-2.3, 0.16, 0);
    const mountain = new THREE.Mesh(
      new THREE.ConeGeometry(2.5, 2.8, 6),
      new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.85 }),
    );
    mountain.position.set(2.4, 1.4, 0);
    root.add(ocean, mountain);

    const trees: THREE.Mesh[] = [];
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.75 });
    for (let i = 0; i < 8; i++) {
      const tr = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.85, 8), treeMat);
      tr.position.set(0.8 + (i % 4) * 0.7, 0.5 + (i % 2) * 0.3, -1.5 + Math.floor(i / 4) * 2.8);
      root.add(tr);
      trees.push(tr);
    }

    const cloudGroup = new THREE.Group();
    const cMat = new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.85 });
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 14), cMat);
      puff.position.set(-0.6 + i * 0.48, 0, (i % 2) * 0.28);
      cloudGroup.add(puff);
    }
    cloudGroup.position.set(1.2, 4.1, 0);
    root.add(cloudGroup);
    tagInspectable(cloudGroup, 'cloud_bank', 'Condensation Cloud', 'Precipitation Source', 'Condenses rising ocean vapor into mountain rain.', clickables);

    const drops: THREE.Mesh[] = [];
    const dMat = new THREE.MeshBasicMaterial({ color: 0x808080 });
    for (let i = 0; i < 14; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), dMat);
      root.add(d);
      drops.push(d);
    }

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 4.8, 9.2], target: [0, 1.8, 0] },
      update: (simTime, _dt, params) => {
        const heat = (params.solarHeat ?? 65) / 100;
        const veg = (params.vegetationCover ?? 70) / 100;
        cloudGroup.scale.setScalar(0.65 + heat * 0.75);
        trees.forEach((tr, idx) => {
          tr.visible = idx / trees.length < veg;
        });
        drops.forEach((d, i) => {
          const isVapor = i < 7;
          const phase = (simTime * (0.9 + heat * 1.4) + i * 0.4) % 3.2;
          if (isVapor) {
            d.position.set(-2.6 + (i % 4) * 0.6, 0.4 + phase * 1.1, ((i % 3) - 1) * 0.7);
          } else {
            d.position.set(0.6 + (i % 4) * 0.55, 3.9 - phase * 1.05, ((i % 3) - 1) * 0.7);
          }
        });
      },
      dispose: cleanup,
    };
  }

  // ---------------- 33. COMPUTER SCIENCE: 3D SORTING TOWERS ----------------
  if (family === 'cs_sorting_3d') {
    addLabPlatform(10.4, 4.2);
    const barsGroup = new THREE.Group();
    root.add(barsGroup);

    let lastN = -1;
    let bars: THREE.Mesh[] = [];
    let values: number[] = [];
    let stepCursor = 0;
    let lastStepTime = 0;

    const rebuildSort = (n: number) => {
      disposeObject3D(barsGroup);
      barsGroup.clear();
      bars = [];
      values = Array.from({ length: n }, (_, i) => ((i * 7 + 3) % n) + 1);
      stepCursor = 0;
      const spacing = 8.4 / n;
      for (let i = 0; i < n; i++) {
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(spacing * 0.74, 1, 0.75),
          new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.3, metalness: 0.35 }),
        );
        b.position.x = -4.2 + (i + 0.5) * spacing;
        if (i === 0) tagInspectable(b, 'sort_bars', '3D Array Element', 'Data Bar', 'Height encodes value; amber highlights active swap comparison.', clickables);
        barsGroup.add(b);
        bars.push(b);
      }
    };

    return {
      root,
      clickables,
      recommendedCamera: { pos: [0, 4.2, 8.8], target: [0, 1.6, 0] },
      update: (simTime, _dt, params) => {
        const n = Math.round(params.arraySize ?? 12);
        const rate = params.stepRate ?? 1.5;
        if (n !== lastN) {
          rebuildSort(n);
          lastN = n;
        }
        if (simTime - lastStepTime > 0.32 / rate) {
          lastStepTime = simTime;
          const idx = stepCursor % Math.max(1, n - 1);
          if (values[idx] > values[idx + 1]) {
            [values[idx], values[idx + 1]] = [values[idx + 1], values[idx]];
          }
          stepCursor += 1;
          // Reset once fully sorted so simulation stays lively
          const sorted = values.every((v, i) => i === 0 || values[i - 1] <= v);
          if (sorted && stepCursor > n * 2) {
            values = Array.from({ length: n }, (_, i) => ((i * 7 + 5) % n) + 1);
            stepCursor = 0;
          }
        }
        const activeIdx = stepCursor % Math.max(1, n - 1);
        bars.forEach((b, i) => {
          const h = (values[i] / n) * 3.6 + 0.35;
          b.scale.y = h;
          b.position.y = h / 2;
          const mat = b.material as THREE.MeshStandardMaterial;
          if (i === activeIdx || i === activeIdx + 1) {
            mat.color.setHex(0x808080);
          } else {
            mat.color.setHex(0x808080);
          }
        });
      },
      dispose: cleanup,
    };
  }

  // ---------------- 34. COMPUTER SCIENCE: 3D PATHFINDING GRID ----------------
  addLabPlatform(8.8, 8.8);
  const gridGroup = new THREE.Group();
  root.add(gridGroup);
  const tiles: Array<{ mesh: THREE.Mesh; gx: number; gz: number }> = [];
  for (let gx = 0; gx < 8; gx++) {
    for (let gz = 0; gz < 8; gz++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.2, 0.88),
        new THREE.MeshStandardMaterial({ color: 0x303030, roughness: 0.45, metalness: 0.25 }),
      );
      m.position.set(-3.5 + gx, 0.12, -3.5 + gz);
      if (gx === 7 && gz === 7) tagInspectable(m, 'path_nodes', 'Goal Target Node', 'A* Destination', 'Algorithm computes shortest path from (0,0) to (7,7).', clickables);
      gridGroup.add(m);
      tiles.push({ mesh: m, gx, gz });
    }
  }

  return {
    root,
    clickables,
    recommendedCamera: { pos: [5.5, 7.2, 7.2], target: [0, 0.4, 0] },
    update: (simTime, _dt, params) => {
      const dens = (params.obstacleDensity ?? 22) / 100;
      const waveDist = (simTime * 3.2) % 16;
      for (const t of tiles) {
        const mat = t.mesh.material as THREE.MeshStandardMaterial;
        const isStart = t.gx === 0 && t.gz === 0;
        const isGoal = t.gx === 7 && t.gz === 7;
        const isPath = t.gx === t.gz || (t.gx === t.gz + 1 && t.gx < 7);
        const hash = ((t.gx * 31 + t.gz * 17) % 100) / 100;
        const isWall = !isStart && !isGoal && !isPath && hash < dens;

        if (isWall) {
          t.mesh.scale.y = 4.6;
          t.mesh.position.y = 0.46;
          mat.color.setHex(0x303030);
        } else if (isStart) {
          t.mesh.scale.y = 2.0;
          t.mesh.position.y = 0.2;
          mat.color.setHex(0x808080);
        } else if (isGoal) {
          t.mesh.scale.y = 2.0;
          t.mesh.position.y = 0.2;
          mat.color.setHex(0x808080);
        } else if (isPath && t.gx + t.gz <= waveDist) {
          t.mesh.scale.y = 1.6;
          t.mesh.position.y = 0.18;
          mat.color.setHex(0x808080);
        } else if (t.gx + t.gz <= waveDist) {
          t.mesh.scale.y = 1.0;
          t.mesh.position.y = 0.12;
          mat.color.setHex(0x303030);
        } else {
          t.mesh.scale.y = 1.0;
          t.mesh.position.y = 0.12;
          mat.color.setHex(0x303030);
        }
      }
    },
    dispose: cleanup,
  };
}
