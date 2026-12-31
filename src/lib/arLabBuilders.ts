import * as THREE from 'three';

export interface BuiltArModel {
  root: THREE.Group;
  partMeshes: Array<{ partId: string; object: THREE.Object3D; basePos: THREE.Vector3 }>;
  animate: (elapsedSec: number, deltaSec: number) => void;
}

// ---------------------------------------------------------------------------
// Core helpers
// ---------------------------------------------------------------------------

function tagPart(
  obj: THREE.Object3D,
  partId: string,
  partMeshes: BuiltArModel['partMeshes'],
  explodeDir?: THREE.Vector3,
) {
  obj.userData.partId = partId;
  obj.userData.explodeDir = explodeDir || new THREE.Vector3(0, 0.35, 0);
  obj.traverse((child) => {
    child.userData.partId = partId;
  });
  partMeshes.push({
    partId,
    object: obj,
    basePos: obj.position.clone(),
  });
}

function makeMat(
  color: string,
  opts: {
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    side?: THREE.Side;
    depthWrite?: boolean;
    map?: THREE.Texture;
    bumpMap?: THREE.Texture;
    bumpScale?: number;
  } = {},
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: opts.roughness ?? 0.42,
    metalness: opts.metalness ?? 0.18,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    clearcoat: opts.clearcoat ?? 0,
    clearcoatRoughness: opts.clearcoatRoughness ?? 0.25,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
    ...(opts.map ? { map: opts.map } : {}),
    ...(opts.bumpMap ? { bumpMap: opts.bumpMap, bumpScale: opts.bumpScale ?? 0.02 } : {}),
  });
}

function connectPoints(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, radialSegs = 14): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, Math.max(0.001, len), radialSegs);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  if (len > 0.0001) {
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
  return mesh;
}

function makeCollaredBond(a: THREE.Vector3, b: THREE.Vector3, radius: number, shaftMat: THREE.Material, collarMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.001) return g;
  const n = dir.clone().normalize();
  const shaft = connectPoints(a, b, radius, shaftMat, 16);
  g.add(shaft);

  // Machined socket collars at both ends + subtle center ridge ring
  const collarGeo = new THREE.CylinderGeometry(radius * 1.48, radius * 1.32, Math.min(0.075, len * 0.14), 16);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);

  const cA = new THREE.Mesh(collarGeo, collarMat);
  cA.position.copy(a).addScaledVector(n, len * 0.34);
  cA.quaternion.copy(q);

  const cB = new THREE.Mesh(collarGeo, collarMat);
  cB.position.copy(b).addScaledVector(n, -len * 0.3);
  cB.quaternion.copy(q);
  cB.rotateX(Math.PI);

  const mid = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.24, radius * 0.24, 8, 20), collarMat);
  mid.position.copy(a).add(b).multiplyScalar(0.5);
  mid.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);

  g.add(cA, cB, mid);
  return g;
}

// ---------------------------------------------------------------------------
// Procedural geometry helpers (extruded gears, sculpted FBM, textures)
// ---------------------------------------------------------------------------

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function organicNoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const c000 = hash3(xi, yi, zi), c100 = hash3(xi + 1, yi, zi);
  const c010 = hash3(xi, yi + 1, zi), c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1), c101 = hash3(xi + 1, yi, zi + 1);
  const c011 = hash3(xi, yi + 1, zi + 1), c111 = hash3(xi + 1, yi + 1, zi + 1);
  const x00 = c000 + u * (c100 - c000);
  const x10 = c010 + u * (c110 - c010);
  const x01 = c001 + u * (c101 - c001);
  const x11 = c011 + u * (c111 - c011);
  return (x00 + v * (x10 - x00)) + w * ((x01 + v * (x11 - x01)) - (x00 + v * (x10 - x00)));
}

function displaceOrganicSphere(geo: THREE.BufferGeometry, freq: number, amp: number, seed = 0): void {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n =
      organicNoise(x * freq + seed, y * freq + seed, z * freq) * 0.65 +
      organicNoise(x * freq * 2.3 + seed, y * freq * 2.3, z * freq * 2.3 + seed) * 0.35;
    const s = 1 + (n - 0.5) * 2 * amp;
    pos.setXYZ(i, x * s, y * s, z * s);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

function makeCanvasTex(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeMyocardiumBumpTex(): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = (i / 90) * h;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(220,220,220,0.32)' : 'rgba(50,50,50,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const wy = y + Math.sin((x / w) * Math.PI * 4 + i * 0.35) * 5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  }, false);
}

function makePlanetTex(type: 'earth' | 'mars' | 'saturn' | 'moon' | 'sun' | 'mercury'): THREE.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx, w, h) => {
    if (type === 'earth') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#dbeafe');
      grad.addColorStop(0.12, '#0b4f9c');
      grad.addColorStop(0.5, '#0c63be');
      grad.addColorStop(0.88, '#0b4f9c');
      grad.addColorStop(1, '#dbeafe');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2e7d32';
      const blobs = [
        [95, 92, 48, 30], [125, 145, 32, 40], [260, 88, 70, 34],
        [278, 138, 42, 42], [380, 102, 58, 32], [435, 165, 28, 22],
      ];
      blobs.forEach(([x, y, rx, ry]) => {
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0.25, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      for (let i = 0; i < 18; i++) {
        ctx.beginPath();
        ctx.ellipse((i * 47) % w, 28 + ((i * 31) % (h - 56)), 38, 8, 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'mars') {
      ctx.fillStyle = '#b94b2d';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(92,30,15,0.34)' : 'rgba(235,140,95,0.24)';
        ctx.beginPath();
        ctx.ellipse((i * 53) % w, 26 + ((i * 29) % (h - 52)), 26 + (i % 4) * 12, 10 + (i % 3) * 6, 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, w, 14);
      ctx.fillRect(0, h - 12, w, 12);
    } else if (type === 'saturn') {
      const bands = ['#c8ab73', '#e8d4a2', '#b8965d', '#f1e3bc', '#c4a46a', '#dcc38c', '#a98a54'];
      const bh = h / 14;
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = bands[i % bands.length];
        ctx.fillRect(0, i * bh, w, bh + 1);
      }
    } else if (type === 'sun') {
      const grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
      grad.addColorStop(0, '#fff7cc');
      grad.addColorStop(0.55, '#f59e0b');
      grad.addColorStop(1, '#c2410c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,200,0.28)' : 'rgba(180,50,10,0.25)';
        ctx.beginPath();
        ctx.arc((i * 73) % w, (i * 41) % h, 4 + (i % 10), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = type === 'moon' ? '#b8bec7' : '#8e9299';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 65; i++) {
        const cx = (i * 61) % w;
        const cy = (i * 43) % h;
        const r = 4 + (i % 14);
        ctx.fillStyle = 'rgba(70,74,82,0.42)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(220,224,232,0.25)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }, true);
}

function makeSaturnRingTex(): THREE.CanvasTexture {
  return makeCanvasTex(256, 32, (ctx, w, h) => {
    for (let x = 0; x < w; x++) {
      const f = x / w;
      if (f > 0.56 && f < 0.62) {
        ctx.fillStyle = 'rgba(10,10,14,0.08)'; // Cassini Division
      } else if (f < 0.14 || f > 0.96) {
        ctx.fillStyle = 'rgba(210,190,150,0.05)';
      } else {
        const v = 0.55 + 0.35 * Math.sin(f * 85);
        const r = Math.round(215 + v * 28);
        const g = Math.round(192 + v * 22);
        const b = Math.round(145 + v * 18);
        ctx.fillStyle = `rgba(${r},${g},${b},${(0.35 + v * 0.55).toFixed(2)})`;
      }
      ctx.fillRect(x, 0, 1, h);
    }
  }, true);
}

function makePcbTex(): THREE.CanvasTexture {
  return makeCanvasTex(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#0f5f30';
    ctx.fillRect(0, 0, w, h);
    // Subtle solder mask weave
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let i = 0; i < w; i += 8) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
    }
    // Copper trace buses
    ctx.strokeStyle = '#38a169';
    ctx.lineWidth = 5;
    ctx.strokeRect(26, 26, w - 52, h - 52);
    ctx.lineWidth = 3;
    const traces: Array<Array<[number, number]>> = [
      [[80, 160], [180, 160], [210, 96], [360, 96], [410, 160]],
      [[80, 195], [160, 195], [190, 232], [380, 232], [410, 195]],
      [[150, 96], [180, 62], [310, 62], [340, 96]],
      [[240, 160], [295, 160], [320, 195], [380, 195]],
    ];
    traces.forEach((pts) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    });
    // Silkscreen text & border
    ctx.strokeStyle = 'rgba(241,245,249,0.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('SCARVEX EDU PCB REV 3.1', 28, 48);
    ctx.font = '12px monospace';
    ctx.fillText('BAT1 9V', 54, 272);
    ctx.fillText('R1 220Ω', 228, 56);
    ctx.fillText('D1 LED', 376, 272);
    ctx.fillText('U1 TIMER', 216, 206);
    // Gold via pads
    ctx.fillStyle = '#eab308';
    [[80, 160], [80, 195], [210, 96], [360, 96], [410, 160], [410, 195], [240, 160], [295, 160]].forEach(([x, y]) => {
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#eab308';
    });
  }, true);
}

function makeRulerTex(): THREE.CanvasTexture {
  return makeCanvasTex(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#cbd5e1';
    for (let x = 0; x <= w; x += 8) {
      const major = x % 64 === 0;
      const mid = x % 32 === 0;
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, major ? 34 : mid ? 22 : 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x, h - (major ? 34 : mid ? 22 : 12));
      ctx.stroke();
    }
  }, true);
}

function makeInvoluteGear(
  radius: number,
  teeth: number,
  thickness: number,
  color: string,
  hubColor = '#D97706',
): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const toothH = radius * 0.16;
  const rRoot = radius - toothH * 0.35;
  const rTip = radius + toothH * 0.72;
  const step = (Math.PI * 2) / teeth;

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

  // Center bore + 4 lightening spoke cutouts on larger gears
  const bore = new THREE.Path();
  bore.absarc(0, 0, radius * 0.17, 0, Math.PI * 2, true);
  shape.holes.push(bore);

  if (radius > 0.45) {
    const spokes = 5;
    for (let s = 0; s < spokes; s++) {
      const sa0 = (s / spokes) * Math.PI * 2 + 0.16;
      const sa1 = ((s + 1) / spokes) * Math.PI * 2 - 0.16;
      const hole = new THREE.Path();
      const ri = radius * 0.38;
      const ro = radius * 0.72;
      hole.absarc(0, 0, ro, sa0, sa1, false);
      hole.absarc(0, 0, ri, sa1, sa0, true);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);

  const gearMat = makeMat(color, { metalness: 0.82, roughness: 0.24, clearcoat: 0.25 });
  const body = new THREE.Mesh(geo, gearMat);
  g.add(body);

  // Brass keyed hub & steel shaft
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.27, radius * 0.27, thickness * 1.48, 24),
    makeMat(hubColor, { metalness: 0.88, roughness: 0.22 }),
  );
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, thickness * 2.15, 18),
    makeMat('#E2E8F0', { metalness: 0.92, roughness: 0.16 }),
  );
  g.add(hub, shaft);
  return g;
}

// ---------------------------------------------------------------------------
// Master AR Model Builder — all 18 models with rich multi-part geometry
// ---------------------------------------------------------------------------

export function buildArModel(modelId: string, lowEndMode = false): BuiltArModel {
  const root = new THREE.Group();
  const partMeshes: BuiltArModel['partMeshes'] = [];
  const seg = lowEndMode ? 18 : 34;
  let animate: BuiltArModel['animate'] = (t) => {
    root.position.y = Math.sin(t * 1.4) * 0.03;
  };

  switch (modelId) {
    case 'water_molecule': {
      const oGroup = new THREE.Group();
      oGroup.position.set(0, 0.12, 0);
      const oCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, seg, seg),
        makeMat('#DC2626', { roughness: 0.22, metalness: 0.12, clearcoat: 0.65, clearcoatRoughness: 0.14 }),
      );
      // Inner atomic nucleus glint & subtle equatorial orbital contour
      const oNucleus = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.18, 1),
        makeMat('#FCA5A5', { emissive: '#EF4444', emissiveIntensity: 0.6, roughness: 0.2 }),
      );
      const oRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.51, 0.008, 8, 48),
        makeMat('#FCA5A5', { transparent: true, opacity: 0.45, roughness: 0.2 }),
      );
      oRing.rotation.x = Math.PI / 2 - 0.35;
      oGroup.add(oCore, oNucleus, oRing);
      tagPart(oGroup, 'oxygen', partMeshes, new THREE.Vector3(0, 0.42, 0));

      const angleRad = (104.5 * Math.PI) / 180 / 2;
      const dist = 1.08;
      const haPos = new THREE.Vector3(-Math.sin(angleRad) * dist, 0.12 - Math.cos(angleRad) * dist, 0);
      const hbPos = new THREE.Vector3(Math.sin(angleRad) * dist, 0.12 - Math.cos(angleRad) * dist, 0);

      const makeH = (pos: THREE.Vector3) => {
        const g = new THREE.Group();
        g.position.copy(pos);
        const s = new THREE.Mesh(
          new THREE.SphereGeometry(0.27, seg, seg),
          makeMat('#F1F5F9', { roughness: 0.24, metalness: 0.12, clearcoat: 0.55 }),
        );
        const glowRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.32, 0.007, 8, 36),
          makeMat('#93C5FD', { transparent: true, opacity: 0.5, emissive: '#3B82F6', emissiveIntensity: 0.35 }),
        );
        glowRing.rotation.x = Math.PI / 2.2;
        g.add(s, glowRing);
        return g;
      };

      const ha = makeH(haPos);
      tagPart(ha, 'hydrogen_a', partMeshes, new THREE.Vector3(-0.62, -0.35, 0));
      const hb = makeH(hbPos);
      tagPart(hb, 'hydrogen_b', partMeshes, new THREE.Vector3(0.62, -0.35, 0));

      const bondGroup = new THREE.Group();
      const bShaftMat = makeMat('#CBD5E1', { roughness: 0.26, metalness: 0.78 });
      const bCollarMat = makeMat('#475569', { roughness: 0.3, metalness: 0.85 });
      bondGroup.add(
        makeCollaredBond(oGroup.position, haPos, 0.058, bShaftMat, bCollarMat),
        makeCollaredBond(oGroup.position, hbPos, 0.058, bShaftMat, bCollarMat),
      );
      // Bond angle protractor arc showing 104.5°
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(0.64, 0.011, 8, 32, (104.5 * Math.PI) / 180),
        makeMat('#38BDF8', { emissive: '#0284C7', emissiveIntensity: 0.55, transparent: true, opacity: 0.85 }),
      );
      arc.position.copy(oGroup.position);
      arc.rotation.z = -Math.PI / 2 - angleRad;
      bondGroup.add(arc);
      tagPart(bondGroup, 'bonds', partMeshes, new THREE.Vector3(0, -0.28, 0));

      // Sculpted sp3 teardrop lone-pair lobes via LatheGeometry
      const lobePts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.08, 0.14),
        new THREE.Vector2(0.18, 0.34),
        new THREE.Vector2(0.22, 0.5),
        new THREE.Vector2(0.15, 0.64),
        new THREE.Vector2(0.0, 0.7),
      ];
      const lobeGeo = new THREE.LatheGeometry(lobePts, seg);
      const lobeMat = makeMat('#8B5CF6', {
        transparent: true,
        opacity: 0.44,
        roughness: 0.15,
        clearcoat: 0.8,
        emissive: '#7C3AED',
        emissiveIntensity: 0.35,
        depthWrite: false,
      });
      const eDotMat = makeMat('#DDD6FE', { emissive: '#A78BFA', emissiveIntensity: 0.9 });
      const makeLobe = (rotX: number) => {
        const lg = new THREE.Group();
        const mesh = new THREE.Mesh(lobeGeo, lobeMat);
        const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), eDotMat);
        const e2 = e1.clone();
        e1.position.set(-0.07, 0.48, 0);
        e2.position.set(0.07, 0.48, 0);
        lg.add(mesh, e1, e2);
        lg.position.copy(oGroup.position);
        lg.rotation.x = rotX;
        return lg;
      };
      const loneGroup = new THREE.Group();
      loneGroup.add(makeLobe(0.68), makeLobe(-0.68));
      tagPart(loneGroup, 'lone_pairs', partMeshes, new THREE.Vector3(0, 0.88, 0));

      root.add(oGroup, ha, hb, bondGroup, loneGroup);
      animate = (t) => {
        root.position.y = Math.sin(t * 1.4) * 0.03;
        oRing.rotation.z = t * 0.8;
      };
      break;
    }

    case 'carbon_atom': {
      const nucleus = new THREE.Group();
      const pMat = makeMat('#EA580C', { roughness: 0.25, metalness: 0.28, clearcoat: 0.6, emissive: '#9A3412', emissiveIntensity: 0.2 });
      const nMat = makeMat('#94A3B8', { roughness: 0.38, metalness: 0.62 });
      const nucOffsets = [
        [0, 0, 0], [0.16, 0.05, 0], [-0.15, -0.05, 0.04], [0.02, 0.16, 0.04],
        [-0.04, -0.15, -0.05], [0.06, 0.03, 0.15], [-0.07, 0.02, -0.15],
        [0.12, -0.12, 0.08], [-0.12, 0.12, -0.08], [0.12, 0.11, -0.09],
        [-0.12, -0.11, 0.1], [0.02, -0.02, -0.02],
      ];
      nucOffsets.forEach(([x, y, z], i) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 16), i % 2 === 0 ? pMat : nMat);
        m.position.set(x, y, z);
        nucleus.add(m);
      });
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.31, 20, 20),
        makeMat('#F97316', { transparent: true, opacity: 0.14, emissive: '#EA580C', emissiveIntensity: 0.45, depthWrite: false }),
      );
      nucleus.add(halo);
      tagPart(nucleus, 'nucleus', partMeshes, new THREE.Vector3(0, 0.52, 0));

      const makeElectron = (color: string, glow: string) => {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 16), makeMat(color, { emissive: glow, emissiveIntensity: 0.9, roughness: 0.18 })));
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 12), makeMat(glow, { transparent: true, opacity: 0.25, emissive: glow, emissiveIntensity: 0.8, depthWrite: false })));
        return g;
      };

      const innerShell = new THREE.Group();
      const r1Mat = makeMat('#60A5FA', { roughness: 0.24, metalness: 0.82 });
      innerShell.add(new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.014, 12, 72), r1Mat));
      for (let i = 0; i < 2; i++) {
        const e = makeElectron('#93C5FD', '#3B82F6');
        e.position.set(Math.cos(i * Math.PI) * 0.64, Math.sin(i * Math.PI) * 0.64, 0);
        innerShell.add(e);
      }
      // Subtle tick beads along K-shell track
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.042, 0.016), r1Mat);
        tick.position.set(Math.cos(a) * 0.64, Math.sin(a) * 0.64, 0);
        tick.rotation.z = a + Math.PI / 2;
        innerShell.add(tick);
      }
      innerShell.rotation.x = 0.62;
      tagPart(innerShell, 'inner_shell', partMeshes, new THREE.Vector3(-0.55, 0.32, 0));

      const outerShell = new THREE.Group();
      const r2Mat = makeMat('#A78BFA', { roughness: 0.24, metalness: 0.78 });
      outerShell.add(new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.016, 12, 84), r2Mat));
      const r2Alt = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.008, 8, 84), makeMat('#C4B5FD', { transparent: true, opacity: 0.38 }));
      r2Alt.rotation.y = Math.PI / 2;
      outerShell.add(r2Alt);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const e = makeElectron('#DDD6FE', '#8B5CF6');
        e.position.set(Math.cos(a) * 1.12, Math.sin(a) * 1.12, 0);
        outerShell.add(e);
      }
      outerShell.rotation.y = 0.8;
      outerShell.rotation.x = -0.35;
      tagPart(outerShell, 'outer_shell', partMeshes, new THREE.Vector3(0.68, -0.22, 0));

      root.add(nucleus, innerShell, outerShell);
      animate = (t) => {
        innerShell.rotation.z = t * 1.5;
        outerShell.rotation.z = -t * 0.85;
        outerShell.rotation.y = 0.8 + Math.sin(t * 0.4) * 0.22;
      };
      break;
    }

    case 'methane_tetrahedral': {
      const cGroup = new THREE.Group();
      const c = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, seg, seg),
        makeMat('#1E293B', { roughness: 0.24, metalness: 0.72, clearcoat: 0.5 }),
      );
      const cCollarGeo = new THREE.TorusGeometry(0.33, 0.015, 8, 36);
      const cRing = new THREE.Mesh(cCollarGeo, makeMat('#64748B', { metalness: 0.88, roughness: 0.2 }));
      cRing.rotation.x = Math.PI / 2;
      cGroup.add(c, cRing);
      tagPart(cGroup, 'carbon_core', partMeshes, new THREE.Vector3(0, 0.34, 0));

      const verts = [
        new THREE.Vector3(1, 1, 1),
        new THREE.Vector3(1, -1, -1),
        new THREE.Vector3(-1, 1, -1),
        new THREE.Vector3(-1, -1, 1),
      ].map((v) => v.normalize().multiplyScalar(1.0));

      const hGroup = new THREE.Group();
      const hMat = makeMat('#F8FAFC', { roughness: 0.24, metalness: 0.14, clearcoat: 0.6 });
      const bShaftMat = makeMat('#CBD5E1', { roughness: 0.28, metalness: 0.76 });
      const bCollarMat = makeMat('#38BDF8', { roughness: 0.26, metalness: 0.78 });
      const origin = new THREE.Vector3();
      verts.forEach((v) => {
        const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, seg, seg), hMat);
        h.position.copy(v);
        const hHalo = new THREE.Mesh(
          new THREE.SphereGeometry(0.26, 16, 16),
          makeMat('#BAE6FD', { transparent: true, opacity: 0.18, depthWrite: false }),
        );
        hHalo.position.copy(v);
        hGroup.add(h, hHalo, makeCollaredBond(origin, v, 0.044, bShaftMat, bCollarMat));
      });
      tagPart(hGroup, 'hydrogens', partMeshes, new THREE.Vector3(0.55, 0.55, 0));

      const cageGroup = new THREE.Group();
      const cMat = makeMat('#087BFF', { transparent: true, opacity: 0.55, emissive: '#0284C7', emissiveIntensity: 0.35 });
      const nodeMat = makeMat('#38BDF8', { emissive: '#0EA5E9', emissiveIntensity: 0.7 });
      for (let i = 0; i < verts.length; i++) {
        const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), nodeMat);
        node.position.copy(verts[i]).multiplyScalar(1.18);
        cageGroup.add(node);
        for (let j = i + 1; j < verts.length; j++) {
          cageGroup.add(
            connectPoints(
              verts[i].clone().multiplyScalar(1.18),
              verts[j].clone().multiplyScalar(1.18),
              0.011,
              cMat,
              8,
            ),
          );
        }
      }
      tagPart(cageGroup, 'cage', partMeshes, new THREE.Vector3(0, -0.5, 0));

      root.add(cGroup, hGroup, cageGroup);
      animate = (t) => {
        root.rotation.y = t * 0.32;
      };
      break;
    }

    case 'human_heart': {
      const bump = makeMyocardiumBumpTex();
      const lvMat = makeMat('#7B1B29', { roughness: 0.32, metalness: 0.04, clearcoat: 0.68, clearcoatRoughness: 0.2, bumpMap: bump, bumpScale: 0.025 });
      const rvMat = makeMat('#5D1D2F', { roughness: 0.38, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.24, bumpMap: bump, bumpScale: 0.022 });
      const arteryMat = makeMat('#B92B3A', { roughness: 0.28, metalness: 0.05, clearcoat: 0.62, clearcoatRoughness: 0.18 });
      const veinMat = makeMat('#2F5F94', { roughness: 0.34, metalness: 0.06, clearcoat: 0.52, clearcoatRoughness: 0.24 });
      const fatMat = makeMat('#D1A75D', { roughness: 0.72, metalness: 0.02 });
      const corMat = makeMat('#E11D48', { roughness: 0.28, metalness: 0.08, clearcoat: 0.5 });

      const lvGeo = new THREE.SphereGeometry(0.46, seg, seg);
      lvGeo.scale(0.84, 1.32, 0.8);
      displaceOrganicSphere(lvGeo, 3.2, 0.055, 1.3);
      const lv = new THREE.Mesh(lvGeo, lvMat);
      lv.position.set(0.18, -0.15, -0.02);
      lv.rotation.z = 0.22;
      tagPart(lv, 'left_ventricle', partMeshes, new THREE.Vector3(0.58, -0.3, 0));

      const rvGeo = new THREE.SphereGeometry(0.41, seg, seg);
      rvGeo.scale(0.86, 1.18, 0.78);
      displaceOrganicSphere(rvGeo, 3.5, 0.055, 4.7);
      const rv = new THREE.Mesh(rvGeo, rvMat);
      rv.position.set(-0.2, -0.1, 0.14);
      rv.rotation.z = -0.18;
      tagPart(rv, 'right_ventricle', partMeshes, new THREE.Vector3(-0.58, -0.2, 0.3));

      const atria = new THREE.Group();
      const laGeo = new THREE.SphereGeometry(0.26, seg, seg);
      displaceOrganicSphere(laGeo, 4.1, 0.07, 2.2);
      const la = new THREE.Mesh(laGeo, lvMat);
      la.position.set(0.27, 0.4, -0.12);
      const raGeo = new THREE.SphereGeometry(0.27, seg, seg);
      displaceOrganicSphere(raGeo, 3.9, 0.07, 8.1);
      const ra = new THREE.Mesh(raGeo, rvMat);
      ra.position.set(-0.31, 0.36, 0.04);
      // Left & right auricular appendages
      const laAur = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 12), lvMat);
      laAur.position.set(0.38, 0.34, 0.12);
      laAur.rotation.set(0.7, 0, -0.9);
      const raAur = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 12), rvMat);
      raAur.position.set(-0.24, 0.34, 0.24);
      raAur.rotation.set(0.6, 0, 0.9);
      atria.add(la, ra, laAur, raAur);
      tagPart(atria, 'atria', partMeshes, new THREE.Vector3(0, 0.55, 0));

      const aortaGroup = new THREE.Group();
      const aortaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.32, 0.04),
        new THREE.Vector3(0.08, 0.82, 0.04),
        new THREE.Vector3(-0.06, 0.96, -0.1),
        new THREE.Vector3(-0.18, 0.65, -0.28),
        new THREE.Vector3(-0.16, -0.35, -0.34),
      ]);
      aortaGroup.add(new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 34, 0.11, 14, false), arteryMat));
      // 3 superior aortic arch branches (brachiocephalic, left carotid, left subclavian)
      [[0.05, -0.02, 0.042, -0.08], [-0.03, -0.08, 0.034, 0.02], [-0.11, -0.14, 0.032, 0.14]].forEach(([bx, bz, r, tilt]) => {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r, 0.28, 12), arteryMat);
        br.position.set(bx, 1.07, bz);
        br.rotation.z = tilt;
        aortaGroup.add(br);
      });
      tagPart(aortaGroup, 'aorta', partMeshes, new THREE.Vector3(0, 0.96, -0.12));

      // Superior + Inferior Vena Cava & Pulmonary Trunk Bifurcation
      const svc = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.65, 16), veinMat);
      svc.position.set(-0.4, 0.68, -0.04);
      const ivc = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.085, 0.36, 14), veinMat);
      ivc.position.set(-0.36, -0.28, -0.14);

      const pulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.12, 0.22, 0.22),
        new THREE.Vector3(0, 0.54, 0.22),
        new THREE.Vector3(0.08, 0.62, 0.06),
      ]);
      const pulm = new THREE.Mesh(new THREE.TubeGeometry(pulmCurve, 22, 0.085, 14, false), veinMat);
      const pulmL = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.36, 12), veinMat);
      pulmL.position.set(0.24, 0.62, 0.06);
      pulmL.rotation.z = -Math.PI / 2 + 0.12;
      const pulmR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.36, 12), veinMat);
      pulmR.position.set(-0.14, 0.62, 0.04);
      pulmR.rotation.z = Math.PI / 2 - 0.12;

      // Epicardial fat groove + branching LAD & diagonal coronary arteries
      const ladCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.28, 0.22),
        new THREE.Vector3(0.03, 0.08, 0.38),
        new THREE.Vector3(0.1, -0.16, 0.37),
        new THREE.Vector3(0.2, -0.48, 0.18),
      ]);
      const diagCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.04, 0.38),
        new THREE.Vector3(0.26, -0.1, 0.33),
        new THREE.Vector3(0.36, -0.28, 0.22),
      ]);
      const rcaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, 0.22, 0.28),
        new THREE.Vector3(-0.28, 0.14, 0.34),
        new THREE.Vector3(-0.4, -0.06, 0.28),
        new THREE.Vector3(-0.28, -0.32, 0.22),
      ]);
      const fatGroove = new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 20, 0.038, 8, false), fatMat);
      const lad = new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 24, 0.017, 8, false), corMat);
      const diag = new THREE.Mesh(new THREE.TubeGeometry(diagCurve, 14, 0.011, 8, false), corMat);
      const rca = new THREE.Mesh(new THREE.TubeGeometry(rcaCurve, 18, 0.014, 8, false), corMat);

      root.add(lv, rv, atria, aortaGroup, svc, ivc, pulm, pulmL, pulmR, fatGroove, lad, diag, rca);
      animate = (t) => {
        const phase = (t * 1.2) % 1;
        const atrial = phase >= 0.06 && phase < 0.26 ? Math.sin(((phase - 0.06) / 0.2) * Math.PI) : 0;
        const vent = phase >= 0.24 && phase < 0.52 ? Math.sin(((phase - 0.24) / 0.28) * Math.PI) : 0;
        root.scale.set(1 - vent * 0.055, 1 - vent * 0.032, 1 - vent * 0.055);
        atria.scale.setScalar(1 - atrial * 0.095);
        root.rotation.y = Math.sin(t * 0.45) * 0.32 + vent * 0.05;
      };
      break;
    }

    case 'animal_cell': {
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(1.06, seg, seg, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
        makeMat('#10B981', { roughness: 0.36, metalness: 0.06, transparent: true, opacity: 0.86, clearcoat: 0.45, side: THREE.DoubleSide }),
      );
      const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.036, 12, 56), makeMat('#34D399', { roughness: 0.3 }));
      rimOuter.rotation.x = Math.PI / 2;
      rimOuter.position.y = 0.06;
      const rimInner = new THREE.Mesh(new THREE.TorusGeometry(0.99, 0.026, 10, 56), makeMat('#047857', { roughness: 0.36 }));
      rimInner.rotation.x = Math.PI / 2;
      rimInner.position.y = 0.06;

      // Lipid bilayer hydrophilic bead heads around cutaway rim (InstancedMesh)
      const headCount = lowEndMode ? 32 : 56;
      const headInst = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.028, 8, 8),
        makeMat('#A7F3D0', { roughness: 0.28 }),
        headCount * 2,
      );
      const dummy = new THREE.Object3D();
      for (let i = 0; i < headCount; i++) {
        const a = (i / headCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * 1.06, 0.09, Math.sin(a) * 1.06);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        headInst.setMatrixAt(i * 2, dummy.matrix);
        dummy.position.set(Math.cos(a) * 0.99, 0.09, Math.sin(a) * 0.99);
        dummy.updateMatrix();
        headInst.setMatrixAt(i * 2 + 1, dummy.matrix);
      }
      headInst.instanceMatrix.needsUpdate = true;
      const membraneGroup = new THREE.Group();
      membraneGroup.add(shell, rimOuter, rimInner, headInst);
      tagPart(membraneGroup, 'membrane', partMeshes, new THREE.Vector3(0, -0.5, 0));

      // Nucleus with nuclear pores + chromatin ribbon coils + rough ER
      const nucGroup = new THREE.Group();
      const nuc = new THREE.Mesh(
        new THREE.SphereGeometry(0.35, seg, seg),
        makeMat('#7C3AED', { roughness: 0.3, emissive: '#5B21B6', emissiveIntensity: 0.28, clearcoat: 0.4 }),
      );
      nuc.position.set(0, 0.06, 0);
      const nucleolus = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 16), makeMat('#DDD6FE', { roughness: 0.25 }));
      nucleolus.position.set(0.06, 0.12, 0.06);
      const poreCount = 24;
      const pores = new THREE.InstancedMesh(new THREE.TorusGeometry(0.025, 0.008, 6, 10), makeMat('#C4B5FD', { roughness: 0.3 }), poreCount);
      for (let i = 0; i < poreCount; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / poreCount);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const px = Math.sin(phi) * Math.cos(theta) * 0.355;
        const py = Math.cos(phi) * 0.355 + 0.06;
        const pz = Math.sin(phi) * Math.sin(theta) * 0.355;
        dummy.position.set(px, py, pz);
        dummy.lookAt(px * 2, py * 2 - 0.06, pz * 2);
        dummy.updateMatrix();
        pores.setMatrixAt(i, dummy.matrix);
      }
      pores.instanceMatrix.needsUpdate = true;
      // Rough ER wrapped curved ribbons
      const erMat = makeMat('#6366F1', { roughness: 0.36 });
      for (let r = 0; r < 3; r++) {
        const er = new THREE.Mesh(
          new THREE.TorusGeometry(0.45 + r * 0.065, 0.022, 8, 30, Math.PI * 1.15),
          erMat,
        );
        er.rotation.x = Math.PI / 2;
        er.rotation.z = -0.5 + r * 0.22;
        er.position.y = 0.02 + r * 0.04;
        nucGroup.add(er);
      }
      nucGroup.add(nuc, nucleolus, pores);
      tagPart(nucGroup, 'nucleus', partMeshes, new THREE.Vector3(0, 0.72, 0));

      // Cut-open mitochondria showing folded cristae ribbons
      const mitoGroup = new THREE.Group();
      const mOuter = makeMat('#D97706', { roughness: 0.34, clearcoat: 0.45 });
      const mInner = makeMat('#FDE68A', { roughness: 0.42 });
      [
        [0.58, -0.02, 0.24],
        [-0.56, 0.02, -0.35],
        [0.24, -0.06, -0.58],
      ].forEach(([x, y, z], idx) => {
        const mg = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.24, 8, 16), mOuter);
        body.rotation.z = Math.PI / 2;
        mg.add(body);
        for (let k = -2; k <= 2; k++) {
          const fold = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.011, 6, 12, Math.PI), mInner);
          fold.position.set(k * 0.055, 0.058, 0);
          fold.rotation.y = Math.PI / 2;
          mg.add(fold);
        }
        mg.position.set(x, y, z);
        mg.rotation.set(0.2, idx * 1.1, 0);
        mitoGroup.add(mg);
      });
      tagPart(mitoGroup, 'mitochondria', partMeshes, new THREE.Vector3(0.55, 0.55, 0.3));

      // Stacked Golgi cisternae + budding secretory vesicles
      const golgiGroup = new THREE.Group();
      const gMat = makeMat('#0284C7', { roughness: 0.3, clearcoat: 0.4 });
      for (let i = 0; i < 5; i++) {
        const bar = new THREE.Mesh(new THREE.TorusGeometry(0.25 - i * 0.028, 0.024, 10, 32, Math.PI * 0.92), gMat);
        bar.position.set(-0.48, 0.0 + i * 0.055, 0.38);
        bar.rotation.x = Math.PI / 2;
        golgiGroup.add(bar);
      }
      [[ -0.26, 0.08, 0.54], [-0.72, 0.14, 0.48], [-0.45, 0.26, 0.62]].forEach(([vx, vy, vz]) => {
        const ves = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), makeMat('#38BDF8', { roughness: 0.25 }));
        ves.position.set(vx, vy, vz);
        golgiGroup.add(ves);
      });
      tagPart(golgiGroup, 'golgi', partMeshes, new THREE.Vector3(-0.62, 0.55, 0.4));

      root.add(membraneGroup, nucGroup, mitoGroup, golgiGroup);
      animate = (t) => {
        root.rotation.y = t * 0.2;
      };
      break;
    }

    case 'dna_helix': {
      const backboneGroup = new THREE.Group();
      const atGroup = new THREE.Group();
      const cgGroup = new THREE.Group();
      const strandPtsA: THREE.Vector3[] = [];
      const strandPtsB: THREE.Vector3[] = [];
      const steps = 20;
      const height = 2.5;
      const r = 0.54;

      const phosMat = makeMat('#F59E0B', { roughness: 0.24, metalness: 0.55, clearcoat: 0.5 });
      const sugarMat = makeMat('#38BDF8', { roughness: 0.3, metalness: 0.35 });
      const hBondMat = makeMat('#E2E8F0', { emissive: '#94A3B8', emissiveIntensity: 0.35 });

      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const y = f * height - height / 2;
        const a = f * Math.PI * 2.9;
        const pA = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        const pB = new THREE.Vector3(Math.cos(a + Math.PI) * r, y, Math.sin(a + Math.PI) * r);
        strandPtsA.push(pA);
        strandPtsB.push(pB);

        // Phosphate sphere & pentagonal deoxyribose sugar bead on both backbones
        [pA, pB].forEach((pt) => {
          const ph = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), phosMat);
          ph.position.copy(pt);
          const sg = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.036, 5), sugarMat);
          sg.position.copy(pt).lerp(new THREE.Vector3(0, y, 0), 0.2);
          backboneGroup.add(ph, sg);
        });

        if (i < steps) {
          const isAT = i % 2 === 0;
          const mid = pA.clone().lerp(pB, 0.5);
          const leftEnd = pA.clone().lerp(pB, 0.44);
          const rightEnd = pB.clone().lerp(pA, 0.44);
          const halfA = connectPoints(pA, leftEnd, 0.033, makeMat(isAT ? '#8B5CF6' : '#14B8A6', { roughness: 0.26, clearcoat: 0.45 }));
          const halfB = connectPoints(pB, rightEnd, 0.033, makeMat(isAT ? '#F43F5E' : '#F59E0B', { roughness: 0.26, clearcoat: 0.45 }));
          const hBonds = new THREE.Group();
          const bondCount = isAT ? 2 : 3;
          for (let b = 0; b < bondCount; b++) {
            const offsetY = (b - (bondCount - 1) / 2) * 0.022;
            const dot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), hBondMat);
            dot.position.set(mid.x, mid.y + offsetY, mid.z);
            hBonds.add(dot);
          }
          const target = isAT ? atGroup : cgGroup;
          target.add(halfA, halfB, hBonds);
        }
      }

      const backMat = makeMat('#087BFF', { roughness: 0.24, metalness: 0.62, clearcoat: 0.55 });
      backboneGroup.add(
        new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsA), 72, 0.048, 12, false), backMat),
        new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsB), 72, 0.048, 12, false), backMat),
      );

      tagPart(backboneGroup, 'backbones', partMeshes, new THREE.Vector3(0.55, 0, 0));
      tagPart(atGroup, 'at_pairs', partMeshes, new THREE.Vector3(0, 0.45, 0.35));
      tagPart(cgGroup, 'cg_pairs', partMeshes, new THREE.Vector3(0, -0.45, -0.35));

      root.add(backboneGroup, atGroup, cgGroup);
      animate = (t) => {
        root.rotation.y = t * 0.45;
      };
      break;
    }

    case 'harmonic_pendulum': {
      const frame = new THREE.Group();
      const ironMat = makeMat('#334155', { roughness: 0.44, metalness: 0.78 });
      const chromeMat = makeMat('#CBD5E1', { roughness: 0.16, metalness: 0.94 });
      const brassMat = makeMat('#D97706', { roughness: 0.22, metalness: 0.88 });

      // Stepped beveled cast-iron base + 4 rubber isolator feet + brass leveling screws
      const baseLower = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.1, 1.02), ironMat);
      baseLower.position.y = -1.04;
      const baseUpper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.82), ironMat);
      baseUpper.position.y = -0.96;
      frame.add(baseLower, baseUpper);
      [[-0.78, -0.42], [0.78, -0.42], [-0.78, 0.42], [0.78, 0.42]].forEach(([fx, fz]) => {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.06, 14), makeMat('#0F172A', { roughness: 0.85 }));
        foot.position.set(fx, -1.12, fz);
        const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 6), brassMat);
        screw.position.set(fx * 0.86, -0.9, fz * 0.82);
        frame.add(foot, screw);
      });

      // Twin chrome uprights with brass collars & top gantry
      [-0.68, 0.68].forEach((px) => {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 2.02, 18), chromeMat);
        p.position.set(px, 0.02, 0);
        const collarB = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.1, 16), brassMat);
        collarB.position.set(px, -0.88, 0);
        const collarT = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.09, 16), brassMat);
        collarT.position.set(px, 0.99, 0);
        const gusset = connectPoints(new THREE.Vector3(px, -0.58, 0), new THREE.Vector3(px * 0.62, -0.92, 0), 0.024, ironMat, 10);
        frame.add(p, collarB, collarT, gusset);
      });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 0.16), ironMat);
      bar.position.y = 1.01;
      // Brass pivot housing & degree protractor arc
      const bearing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 20), brassMat);
      bearing.rotation.x = Math.PI / 2;
      bearing.position.set(0, 0.96, 0);
      const protractor = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.014, 8, 36, Math.PI), brassMat);
      protractor.position.set(0, 0.96, -0.05);
      protractor.rotation.z = Math.PI;
      frame.add(bar, bearing, protractor);
      tagPart(frame, 'frame', partMeshes, new THREE.Vector3(0, -0.3, -0.5));

      const pivot = new THREE.Group();
      pivot.position.set(0, 0.96, 0);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.48, 12), chromeMat);
      rod.position.y = -0.74;
      const rodCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 14), brassMat);
      rodCollar.position.y = -1.24;
      tagPart(rod, 'rod', partMeshes, new THREE.Vector3(0, 0.2, 0.3));

      // Lathe-turned brass plumb bob with equatorial band & tip finial
      const bobPts = [
        new THREE.Vector2(0.0, -0.26),
        new THREE.Vector2(0.08, -0.18),
        new THREE.Vector2(0.22, -0.06),
        new THREE.Vector2(0.25, 0.0),
        new THREE.Vector2(0.22, 0.09),
        new THREE.Vector2(0.12, 0.19),
        new THREE.Vector2(0.045, 0.24),
        new THREE.Vector2(0.0, 0.25),
      ];
      const bob = new THREE.Group();
      bob.position.y = -1.48;
      bob.add(new THREE.Mesh(new THREE.LatheGeometry(bobPts, seg), makeMat('#F59E0B', { metalness: 0.88, roughness: 0.18, clearcoat: 0.45 })));
      const bobBand = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.012, 8, 36), ironMat);
      bobBand.rotation.x = Math.PI / 2;
      bob.add(bobBand);
      tagPart(bob, 'bob', partMeshes, new THREE.Vector3(0, -0.32, 0.45));
      pivot.add(rod, rodCollar, bob);

      root.add(frame, pivot);
      animate = (t) => {
        pivot.rotation.z = Math.sin(t * 2.1) * 0.52;
      };
      break;
    }

    case 'optical_lens': {
      const rulerTex = makeRulerTex();
      const benchGroup = new THREE.Group();
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 0.1, 0.62),
        makeMat('#1E293B', { roughness: 0.42, metalness: 0.68, map: rulerTex }),
      );
      rail.position.y = -0.68;
      const railSub = new THREE.Mesh(new THREE.BoxGeometry(2.94, 0.05, 0.72), makeMat('#0F172A', { roughness: 0.65, metalness: 0.5 }));
      railSub.position.y = -0.75;
      benchGroup.add(rail, railSub);

      // Machined brass optical ring holder + post + sliding carriage
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.68), makeMat('#475569', { metalness: 0.78, roughness: 0.3 }));
      carriage.position.set(-0.2, -0.61, 0);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.24, 14), makeMat('#CBD5E1', { metalness: 0.9, roughness: 0.18 }));
      post.position.set(-0.2, -0.5, 0);
      const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.042, 12, 48), makeMat('#D97706', { metalness: 0.88, roughness: 0.22 }));
      lensRing.rotation.y = Math.PI / 2;
      lensRing.position.set(-0.2, 0.06, 0);
      benchGroup.add(carriage, post, lensRing);

      // True biconvex LatheGeometry lens
      const lensPts: THREE.Vector2[] = [];
      const hSteps = 18;
      for (let i = 0; i <= hSteps; i++) {
        const y = -0.66 + (i / hSteps) * 1.32;
        const rProfile = Math.max(0.002, Math.sqrt(Math.max(0, 1 - (y / 0.66) ** 2)) * 0.66);
        lensPts.push(new THREE.Vector2(rProfile, Math.sqrt(Math.max(0, 1 - (rProfile / 0.68) ** 2)) * 0.15));
      }
      const biconvex = new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.0, -0.14),
          new THREE.Vector2(0.32, -0.12),
          new THREE.Vector2(0.56, -0.06),
          new THREE.Vector2(0.65, 0.0),
          new THREE.Vector2(0.56, 0.06),
          new THREE.Vector2(0.32, 0.12),
          new THREE.Vector2(0.0, 0.14),
        ],
        seg,
      );
      biconvex.rotateZ(Math.PI / 2);
      const lens = new THREE.Mesh(
        biconvex,
        makeMat('#38BDF8', { transparent: true, opacity: 0.48, roughness: 0.06, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.04, depthWrite: false }),
      );
      lens.position.set(-0.2, 0.06, 0);
      tagPart(lens, 'lens', partMeshes, new THREE.Vector3(0, 0.6, 0));

      const raysGroup = new THREE.Group();
      const rayMat = makeMat('#FACC15', { emissive: '#EAB308', emissiveIntensity: 0.72 });
      const focalPt = new THREE.Vector3(1.12, 0.06, 0);
      [-0.44, -0.22, 0, 0.22, 0.44].forEach((dy) => {
        const y = 0.06 + dy;
        raysGroup.add(connectPoints(new THREE.Vector3(-1.42, y, 0), new THREE.Vector3(-0.2, y, 0), 0.015, rayMat));
        raysGroup.add(connectPoints(new THREE.Vector3(-0.2, y, 0), focalPt, 0.015, rayMat));
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.09, 10), rayMat);
        arrow.position.set(-0.85, y, 0);
        arrow.rotation.z = -Math.PI / 2;
        raysGroup.add(arrow);
      });
      tagPart(raysGroup, 'rays', partMeshes, new THREE.Vector3(-0.35, 0.35, 0));

      const focusGroup = new THREE.Group();
      focusGroup.position.copy(focalPt);
      focusGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 18), makeMat('#A78BFA', { emissive: '#8B5CF6', emissiveIntensity: 1.0 })));
      const fReticle = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.01, 8, 32), makeMat('#C4B5FD', { emissive: '#8B5CF6', emissiveIntensity: 0.6 }));
      fReticle.rotation.y = Math.PI / 2;
      focusGroup.add(fReticle);
      tagPart(focusGroup, 'focus', partMeshes, new THREE.Vector3(0.55, 0.3, 0));

      root.add(benchGroup, lens, raysGroup, focusGroup);
      animate = (t) => {
        fReticle.rotation.x = t * 1.2;
      };
      break;
    }

    case 'solenoid_coil': {
      const coreGroup = new THREE.Group();
      const steelMat = makeMat('#475569', { metalness: 0.85, roughness: 0.28 });
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.02, 28), steelMat);
      core.rotation.z = Math.PI / 2;
      // Flanged phenolic bobbin end-plates + N/S pole rings
      const plateGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.075, 28);
      const plateMat = makeMat('#1E293B', { roughness: 0.55, metalness: 0.25 });
      const pL = new THREE.Mesh(plateGeo, plateMat);
      pL.rotation.z = Math.PI / 2; pL.position.x = -0.84;
      const pR = pL.clone(); pR.position.x = 0.84;
      const northRing = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.022, 10, 28), makeMat('#EF4444', { emissive: '#DC2626', emissiveIntensity: 0.5 }));
      northRing.rotation.y = Math.PI / 2; northRing.position.x = 0.96;
      const southRing = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.022, 10, 28), makeMat('#3B82F6', { emissive: '#2563EB', emissiveIntensity: 0.5 }));
      southRing.rotation.y = Math.PI / 2; southRing.position.x = -0.96;
      coreGroup.add(core, pL, pR, northRing, southRing);
      tagPart(coreGroup, 'core', partMeshes, new THREE.Vector3(0, -0.5, 0));

      // Tightly wound copper helix with binding posts
      const coilGroup = new THREE.Group();
      const copperMat = makeMat('#EA580C', { metalness: 0.9, roughness: 0.18, clearcoat: 0.35 });
      const coilPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 180; i++) {
        const f = i / 180;
        const a = f * Math.PI * 22;
        coilPts.push(new THREE.Vector3((f - 0.5) * 1.56, Math.cos(a) * 0.35, Math.sin(a) * 0.35));
      }
      coilGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 190, 0.036, 10, false), copperMat));
      // Brass terminal posts
      [-0.78, 0.78].forEach((tx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.18, 12), makeMat('#F59E0B', { metalness: 0.9, roughness: 0.2 }));
        post.position.set(tx, -0.45, 0.24);
        coilGroup.add(post);
      });
      tagPart(coilGroup, 'coil', partMeshes, new THREE.Vector3(0, 0.52, 0));

      const fieldGroup = new THREE.Group();
      const fMat = makeMat('#8B5CF6', { emissive: '#7C3AED', emissiveIntensity: 0.55, transparent: true, opacity: 0.72 });
      [0.62, 0.92].forEach((rad) => {
        const loop = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.014, 8, 64), fMat);
        loop.scale.set(1.48, 0.74, 1);
        fieldGroup.add(loop);
        const loop2 = loop.clone();
        loop2.rotation.x = Math.PI / 2;
        fieldGroup.add(loop2);
        // Flux direction arrow cones
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 10), fMat);
        cone.position.set(0, rad * 0.74, 0);
        cone.rotation.z = Math.PI / 2;
        fieldGroup.add(cone);
      });
      tagPart(fieldGroup, 'field_loops', partMeshes, new THREE.Vector3(0, 0.85, 0));

      root.add(coreGroup, coilGroup, fieldGroup);
      animate = (t) => {
        fieldGroup.rotation.x = t * 0.35;
      };
      break;
    }

    case 'solar_system': {
      const sunTex = makePlanetTex('sun');
      const earthTex = makePlanetTex('earth');
      const marsTex = makePlanetTex('mars');
      const mercTex = makePlanetTex('mercury');
      const satTex = makePlanetTex('saturn');
      const ringTex = makeSaturnRingTex();

      const sunGroup = new THREE.Group();
      sunGroup.add(
        new THREE.Mesh(new THREE.SphereGeometry(0.36, seg, seg), makeMat('#FDE68A', { map: sunTex, emissive: '#F59E0B', emissiveIntensity: 1.0, roughness: 0.3 })),
        new THREE.Mesh(new THREE.SphereGeometry(0.44, 20, 20), makeMat('#F59E0B', { transparent: true, opacity: 0.22, emissive: '#EA580C', emissiveIntensity: 0.9, depthWrite: false })),
      );
      tagPart(sunGroup, 'sun', partMeshes, new THREE.Vector3(0, 0.6, 0));

      const orbitGroup = new THREE.Group();
      const oMat = makeMat('#8B5CF6', { transparent: true, opacity: 0.42 });
      [0.62, 0.94, 1.3, 1.72].forEach((rad) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.007, 6, 80), oMat);
        ring.rotation.x = Math.PI / 2;
        orbitGroup.add(ring);
      });
      tagPart(orbitGroup, 'orbits', partMeshes, new THREE.Vector3(0, -0.45, 0));

      const mercuryPivot = new THREE.Group();
      const mercury = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 18), makeMat('#FFFFFF', { map: mercTex, roughness: 0.78 }));
      mercury.position.x = 0.62;
      mercuryPivot.add(mercury);

      const earthPivot = new THREE.Group();
      const earthWrap = new THREE.Group();
      earthWrap.position.x = 0.94;
      const earth = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 24), makeMat('#FFFFFF', { map: earthTex, roughness: 0.42, clearcoat: 0.35 }));
      const atmo = new THREE.Mesh(new THREE.SphereGeometry(0.132, 18, 18), makeMat('#60A5FA', { transparent: true, opacity: 0.2, emissive: '#3B82F6', emissiveIntensity: 0.4, depthWrite: false }));
      const moon = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 12), makeMat('#CBD5E1', { roughness: 0.85 }));
      moon.position.set(0.2, 0.02, 0);
      earthWrap.add(earth, atmo, moon);
      earthPivot.add(earthWrap);

      const marsPivot = new THREE.Group();
      const mars = new THREE.Mesh(new THREE.SphereGeometry(0.088, 22, 22), makeMat('#FFFFFF', { map: marsTex, roughness: 0.68 }));
      mars.position.x = 1.3;
      marsPivot.add(mars);

      // Instanced asteroid belt between Mars & Saturn
      const beltCount = lowEndMode ? 48 : 110;
      const belt = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.018, 0), makeMat('#94A3B8', { roughness: 0.82 }), beltCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < beltCount; i++) {
        const a = (i / beltCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
        const dist = 1.46 + (Math.random() - 0.5) * 0.14;
        dummy.position.set(Math.cos(a) * dist, (Math.random() - 0.5) * 0.06, Math.sin(a) * dist);
        dummy.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        dummy.scale.setScalar(0.6 + Math.random() * 1.1);
        dummy.updateMatrix();
        belt.setMatrixAt(i, dummy.matrix);
      }
      belt.instanceMatrix.needsUpdate = true;

      const innerGroup = new THREE.Group();
      innerGroup.add(mercuryPivot, earthPivot, marsPivot, belt);
      tagPart(innerGroup, 'inner_planets', partMeshes, new THREE.Vector3(0.45, 0.35, 0));

      const saturnPivot = new THREE.Group();
      const saturnWrap = new THREE.Group();
      saturnWrap.position.x = 1.72;
      saturnWrap.rotation.z = 0.46; // Axial tilt 26.7°
      const satBody = new THREE.Mesh(new THREE.SphereGeometry(0.19, 26, 26), makeMat('#FFFFFF', { map: satTex, roughness: 0.48 }));
      const satRing = new THREE.Mesh(
        new THREE.RingGeometry(0.24, 0.44, 64),
        makeMat('#FFFFFF', { map: ringTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, roughness: 0.65 }),
      );
      satRing.rotation.x = Math.PI / 2;
      saturnWrap.add(satBody, satRing);
      saturnPivot.add(saturnWrap);
      tagPart(saturnPivot, 'saturn', partMeshes, new THREE.Vector3(0.65, 0.55, 0));

      root.add(sunGroup, orbitGroup, innerGroup, saturnPivot);
      animate = (t) => {
        mercuryPivot.rotation.y = t * 1.6;
        earthPivot.rotation.y = t * 0.85;
        earth.rotation.y = t * 2.0;
        moon.position.set(Math.cos(t * 2.6) * 0.2, 0.02, Math.sin(t * 2.6) * 0.2);
        marsPivot.rotation.y = t * 0.58;
        saturnPivot.rotation.y = t * 0.34;
        belt.rotation.y = t * 0.14;
      };
      break;
    }

    case 'spiral_galaxy': {
      const bulgeGroup = new THREE.Group();
      const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.28, seg, seg), makeMat('#FEF08A', { emissive: '#F59E0B', emissiveIntensity: 1.0 }));
      bulge.scale.set(1.3, 0.48, 0.95);
      const barHalo = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 20, 20),
        makeMat('#F59E0B', { transparent: true, opacity: 0.2, emissive: '#D97706', emissiveIntensity: 0.7, depthWrite: false }),
      );
      barHalo.scale.set(1.3, 0.26, 1.3);
      bulgeGroup.add(bulge, barHalo);
      tagPart(bulgeGroup, 'bulge', partMeshes, new THREE.Vector3(0, 0.6, 0));

      const count = lowEndMode ? 480 : 1200;
      const starGeo = new THREE.OctahedronGeometry(0.022, 0);
      const starMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
      const inst = new THREE.InstancedMesh(starGeo, starMat, count);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();

      for (let i = 0; i < count; i++) {
        const isHalo = i > count * 0.86;
        if (isHalo) {
          const a = Math.random() * Math.PI * 2;
          const dist = 0.4 + Math.random() * 1.35;
          dummy.position.set(Math.cos(a) * dist, (Math.random() - 0.5) * 0.48, Math.sin(a) * dist);
          dummy.scale.setScalar(0.35 + Math.random() * 0.6);
          color.set('#E0E7FF');
        } else {
          const arm = i % 3;
          const dist = 0.24 + Math.pow(Math.random(), 0.74) * 1.52;
          const spin = dist * 3.25 + (arm * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.42;
          const y = (Math.random() - 0.5) * (0.19 / (dist + 0.35));
          dummy.position.set(Math.cos(spin) * dist, y, Math.sin(spin) * dist);
          dummy.scale.setScalar(0.45 + Math.random() * 1.55);
          color.set(dist < 0.65 ? '#FDE68A' : i % 3 === 0 ? '#F472B6' : i % 2 === 0 ? '#A78BFA' : '#60A5FA');
        }
        dummy.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      tagPart(inst, 'arms', partMeshes, new THREE.Vector3(0, -0.3, 0));

      root.add(bulgeGroup, inst);
      animate = (t) => {
        root.rotation.y = t * 0.22;
      };
      break;
    }

    case 'eclipse_system': {
      const sunTex = makePlanetTex('sun');
      const earthTex = makePlanetTex('earth');
      const moonTex = makePlanetTex('moon');

      const sun = new THREE.Group();
      sun.position.set(-1.18, 0, 0);
      sun.add(
        new THREE.Mesh(new THREE.SphereGeometry(0.44, seg, seg), makeMat('#FDE68A', { map: sunTex, emissive: '#F59E0B', emissiveIntensity: 1.0 })),
        new THREE.Mesh(new THREE.SphereGeometry(0.54, 22, 22), makeMat('#F59E0B', { transparent: true, opacity: 0.22, emissive: '#EA580C', emissiveIntensity: 0.9, depthWrite: false })),
      );
      tagPart(sun, 'sun_beacon', partMeshes, new THREE.Vector3(-0.5, 0.3, 0));

      const earthGroup = new THREE.Group();
      earthGroup.position.set(0.92, 0, 0);
      const earth = new THREE.Mesh(new THREE.SphereGeometry(0.25, seg, seg), makeMat('#FFFFFF', { map: earthTex, roughness: 0.4, clearcoat: 0.35 }));
      const atmo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 22, 22), makeMat('#60A5FA', { transparent: true, opacity: 0.2, depthWrite: false }));
      const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.72, 8), makeMat('#E2E8F0', { roughness: 0.3 }));
      axis.rotation.z = 0.41;
      const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.007, 6, 64), makeMat('#94A3B8', { transparent: true, opacity: 0.45 }));
      orbitRing.rotation.x = Math.PI / 2;
      earthGroup.add(earth, atmo, axis, orbitRing);
      tagPart(earthGroup, 'earth', partMeshes, new THREE.Vector3(0.5, 0.3, 0));

      const moonPivot = new THREE.Group();
      moonPivot.position.set(0.92, 0, 0);
      const moon = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 20), makeMat('#FFFFFF', { map: moonTex, roughness: 0.82 }));
      moon.position.set(-0.56, 0, 0);
      // Translucent umbra shadow cone trailing away from the Sun
      const umbra = new THREE.Mesh(
        new THREE.ConeGeometry(0.095, 0.52, 20, 1, true),
        makeMat('#0F172A', { transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }),
      );
      umbra.rotation.z = -Math.PI / 2;
      umbra.position.set(-0.3, 0, 0);
      moonPivot.add(moon, umbra);
      tagPart(moonPivot, 'moon', partMeshes, new THREE.Vector3(0, 0.65, 0));

      root.add(sun, earthGroup, moonPivot);
      animate = (t) => {
        earth.rotation.y = t * 0.4;
        moonPivot.rotation.y = t * 0.7;
        moonPivot.rotation.z = Math.sin(t * 0.35) * 0.14;
      };
      break;
    }

    case 'led_circuit_board': {
      const pcbTex = makePcbTex();
      const pcbGroup = new THREE.Group();
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 1.5), makeMat('#FFFFFF', { map: pcbTex, roughness: 0.45, metalness: 0.16 }));
      pcb.position.y = -0.3;
      // 4 brass corner standoffs
      [[-1.08, -0.63], [1.08, -0.63], [-1.08, 0.63], [1.08, 0.63]].forEach(([sx, sz]) => {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 6), makeMat('#D97706', { metalness: 0.9, roughness: 0.22 }));
        s.position.set(sx, -0.41, sz);
        pcbGroup.add(s);
      });
      // DIP-8 IC chip with metal legs
      const chip = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.28), makeMat('#111827', { roughness: 0.5, metalness: 0.2 }));
      chip.position.set(0.08, -0.19, 0.26);
      for (let k = -1.5; k <= 1.5; k += 1) {
        const legF = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.04), makeMat('#CBD5E1', { metalness: 0.9, roughness: 0.2 }));
        legF.position.set(0.08 + k * 0.1, -0.22, 0.42);
        const legB = legF.clone(); legB.position.z = 0.1;
        pcbGroup.add(legF, legB);
      }
      pcbGroup.add(pcb, chip);
      tagPart(pcbGroup, 'pcb', partMeshes, new THREE.Vector3(0, -0.5, 0));

      // 9V battery with snap terminals
      const battGroup = new THREE.Group();
      const battBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.34), makeMat('#1E293B', { roughness: 0.38, metalness: 0.45 }));
      battBody.position.set(-0.78, 0.04, 0);
      const battBand = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.16, 0.35), makeMat('#D97706', { roughness: 0.35, metalness: 0.5 }));
      battBand.position.set(-0.78, 0.24, 0);
      const termPos = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 14), makeMat('#CBD5E1', { metalness: 0.92, roughness: 0.18 }));
      termPos.position.set(-0.78, 0.37, -0.08);
      const termNeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.09, 6), makeMat('#CBD5E1', { metalness: 0.92, roughness: 0.18 }));
      termNeg.position.set(-0.78, 0.37, 0.08);
      battGroup.add(battBody, battBand, termPos, termNeg);
      tagPart(battGroup, 'battery', partMeshes, new THREE.Vector3(-0.6, 0.45, 0));

      // Axial carbon-film resistor with 4 color bands + tinned leads
      const resGroup = new THREE.Group();
      const resBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.32, 8, 18), makeMat('#E7C697', { roughness: 0.46 }));
      resBody.rotation.z = Math.PI / 2;
      resBody.position.set(0.08, 0.02, -0.35);
      ['#DC2626', '#DC2626', '#78350F', '#D97706'].forEach((col, i) => {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.036, 16), makeMat(col, { roughness: 0.4 }));
        band.rotation.z = Math.PI / 2;
        band.position.set(-0.04 + i * 0.075, 0.02, -0.35);
        resGroup.add(band);
      });
      const leadL = connectPoints(new THREE.Vector3(-0.18, 0.02, -0.35), new THREE.Vector3(-0.26, -0.24, -0.35), 0.014, makeMat('#CBD5E1', { metalness: 0.9, roughness: 0.2 }));
      const leadR = connectPoints(new THREE.Vector3(0.34, 0.02, -0.35), new THREE.Vector3(0.42, -0.24, -0.35), 0.014, makeMat('#CBD5E1', { metalness: 0.9, roughness: 0.2 }));
      resGroup.add(resBody, leadL, leadR);
      tagPart(resGroup, 'resistor', partMeshes, new THREE.Vector3(0, 0.55, -0.45));

      // Lathe domed LED with internal anvil electrode & flange rim
      const led = new THREE.Group();
      const ledPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.21, 0.0),
        new THREE.Vector2(0.21, 0.05),
        new THREE.Vector2(0.18, 0.05),
        new THREE.Vector2(0.18, 0.26),
        new THREE.Vector2(0.14, 0.36),
        new THREE.Vector2(0.07, 0.42),
        new THREE.Vector2(0.0, 0.44),
      ];
      const dome = new THREE.Mesh(
        new THREE.LatheGeometry(ledPts, seg),
        makeMat('#A78BFA', { emissive: '#7C3AED', emissiveIntensity: 0.95, transparent: true, opacity: 0.82, clearcoat: 1.0, roughness: 0.08 }),
      );
      dome.position.set(0.76, -0.06, 0.24);
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.03), makeMat('#E2E8F0', { metalness: 0.9, roughness: 0.2 }));
      anvil.position.set(0.74, 0.08, 0.24);
      const ledLegL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), makeMat('#CBD5E1', { metalness: 0.9 }));
      ledLegL.position.set(0.71, -0.17, 0.24);
      const ledLegR = ledLegL.clone(); ledLegR.position.x = 0.81;
      led.add(dome, anvil, ledLegL, ledLegR);
      tagPart(led, 'led', partMeshes, new THREE.Vector3(0.55, 0.65, 0.2));

      const wirePath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.78, -0.2, -0.35),
          new THREE.Vector3(0.76, -0.2, -0.35),
          new THREE.Vector3(0.76, -0.2, 0.24),
          new THREE.Vector3(-0.78, -0.2, 0.24),
        ],
        true,
      );
      const trace = new THREE.Mesh(new THREE.TubeGeometry(wirePath, 64, 0.022, 8, true), makeMat('#F59E0B', { metalness: 0.88, roughness: 0.2 }));
      const electron = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), makeMat('#FFFFFF', { emissive: '#C4B5FD', emissiveIntensity: 1.25 }));

      root.add(pcbGroup, battGroup, resGroup, led, trace, electron);
      animate = (t) => {
        electron.position.copy(wirePath.getPointAt((t * 0.35) % 1));
        dome.scale.setScalar(1 + Math.sin(t * 4) * 0.035);
      };
      break;
    }

    case 'gear_transmission': {
      const baseGroup = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.16, 1.2), makeMat('#1E293B', { roughness: 0.44, metalness: 0.65 }));
      base.position.y = -0.32;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.05, 1.26), makeMat('#0F172A', { roughness: 0.6, metalness: 0.5 }));
      trim.position.y = -0.41;
      baseGroup.add(base, trim);
      [[-1.12, -0.46], [1.12, -0.46], [-1.12, 0.46], [1.12, 0.46]].forEach(([bx, bz]) => {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.06, 6), makeMat('#CBD5E1', { metalness: 0.9, roughness: 0.2 }));
        bolt.position.set(bx, -0.22, bz);
        baseGroup.add(bolt);
      });
      // Bearing pillow blocks
      [-0.56, 0.56].forEach((px) => {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.22, 20), makeMat('#475569', { metalness: 0.8, roughness: 0.3 }));
        ped.position.set(px, -0.18, 0);
        baseGroup.add(ped);
      });
      tagPart(baseGroup, 'baseplate', partMeshes, new THREE.Vector3(0, -0.5, 0));

      const driver = makeInvoluteGear(0.39, 9, 0.22, '#8B5CF6', '#F59E0B');
      driver.position.set(-0.56, 0.02, 0);
      tagPart(driver, 'driver_gear', partMeshes, new THREE.Vector3(-0.48, 0.55, 0));

      const driven = makeInvoluteGear(0.66, 15, 0.22, '#CBD5E1', '#D97706');
      driven.position.set(0.56, 0.02, 0);
      tagPart(driven, 'driven_gear', partMeshes, new THREE.Vector3(0.48, 0.55, 0));

      root.add(baseGroup, driver, driven);
      animate = (t) => {
        driver.rotation.y = t * 1.4;
        driven.rotation.y = -t * (1.4 * (9 / 15)) + 0.14;
      };
      break;
    }

    case 'piston_engine': {
      // Cutaway finned aluminum cylinder sleeve + cylinder head + spark plug
      const cylGroup = new THREE.Group();
      const aluMat = makeMat('#94A3B8', { metalness: 0.78, roughness: 0.28, transparent: true, opacity: 0.38, side: THREE.DoubleSide });
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.5, 28, 1, true), aluMat);
      sleeve.position.y = 0.28;
      cylGroup.add(sleeve);
      for (let i = 0; i < 6; i++) {
        const fin = new THREE.Mesh(
          new THREE.TorusGeometry(0.63, 0.022, 8, 36, Math.PI * 1.35),
          makeMat('#64748B', { metalness: 0.82, roughness: 0.28 }),
        );
        fin.rotation.x = Math.PI / 2;
        fin.rotation.z = Math.PI * 0.82;
        fin.position.y = -0.18 + i * 0.2;
        cylGroup.add(fin);
      }
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.16, 28), makeMat('#334155', { metalness: 0.8, roughness: 0.32 }));
      head.position.y = 1.06;
      const plugCeramic = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.32, 14), makeMat('#F8FAFC', { roughness: 0.25 }));
      plugCeramic.position.y = 1.28;
      const plugNut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 6), makeMat('#CBD5E1', { metalness: 0.9, roughness: 0.2 }));
      plugNut.position.y = 1.18;
      const sparkTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), makeMat('#38BDF8', { emissive: '#38BDF8', emissiveIntensity: 1.0 }));
      sparkTip.position.y = 0.96;
      cylGroup.add(head, plugCeramic, plugNut, sparkTip);
      tagPart(cylGroup, 'cylinder', partMeshes, new THREE.Vector3(0.68, 0.35, 0));

      // Detailed piston with 3 compression ring grooves & wrist pin
      const piston = new THREE.Group();
      const pBody = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.42, 28), makeMat('#E2E8F0', { metalness: 0.86, roughness: 0.2 }));
      const pDome = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.49, 0.07, 28), makeMat('#CBD5E1', { metalness: 0.86, roughness: 0.22 }));
      pDome.position.y = 0.24;
      piston.add(pBody, pDome);
      [0.14, 0.06, -0.02].forEach((ry) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.495, 0.015, 8, 32), makeMat('#1E293B', { metalness: 0.85, roughness: 0.32 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = ry;
        piston.add(ring);
      });
      const wristPin = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.62, 16), makeMat('#64748B', { metalness: 0.92, roughness: 0.16 }));
      wristPin.rotation.x = Math.PI / 2;
      wristPin.position.y = -0.1;
      piston.add(wristPin);
      tagPart(piston, 'piston', partMeshes, new THREE.Vector3(0, 0.65, 0));

      // Counterweighted crankshaft web
      const crankGroup = new THREE.Group();
      crankGroup.position.set(0, -0.78, 0);
      const cwShape = new THREE.Shape();
      cwShape.absarc(0, 0, 0.42, Math.PI * 0.25, Math.PI * 1.75, false);
      cwShape.lineTo(0.32, -0.16);
      cwShape.absarc(0.24, 0, 0.14, -Math.PI * 0.4, Math.PI * 0.4, false);
      cwShape.closePath();
      const cwGeo = new THREE.ExtrudeGeometry(cwShape, { depth: 0.14, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 });
      cwGeo.center();
      const web = new THREE.Mesh(cwGeo, makeMat('#334155', { metalness: 0.84, roughness: 0.28 }));
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 16), makeMat('#8B5CF6', { metalness: 0.78, roughness: 0.22, emissive: '#5B21B6', emissiveIntensity: 0.3 }));
      pin.rotation.x = Math.PI / 2;
      pin.position.set(0.24, 0, 0.12);
      crankGroup.add(web, pin);
      tagPart(crankGroup, 'crank', partMeshes, new THREE.Vector3(0, -0.45, 0.4));

      // Forged I-beam connecting rod
      const rod = new THREE.Group();
      const rodMat = makeMat('#8B5CF6', { metalness: 0.74, roughness: 0.26 });
      rod.add(
        new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.94, 0.055), rodMat),
        new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.86, 0.025), makeMat('#C4B5FD', { metalness: 0.82, roughness: 0.2 })),
      );
      root.add(cylGroup, piston, crankGroup, rod);

      animate = (t) => {
        const a = t * 2.8;
        crankGroup.rotation.z = a;
        const pinX = Math.cos(a) * 0.24;
        const pinY = -0.78 + Math.sin(a) * 0.24;
        const pistonY = pinY + 0.98;
        piston.position.y = pistonY;
        rod.position.set(pinX * 0.5, (pinY + pistonY - 0.1) * 0.5, 0.1);
        rod.rotation.z = Math.atan2(pinX, pistonY - 0.1 - pinY);
        const nearTdc = Math.sin(a) > 0.92;
        sparkTip.visible = nearTdc;
      };
      break;
    }

    case 'platonic_icosahedron': {
      // Machined metallic frame struts + vertex spheres (true solid wireframe!)
      const icoGeo = new THREE.IcosahedronGeometry(1.04, 0);
      const edgesGeo = new THREE.EdgesGeometry(icoGeo);
      const edgePos = edgesGeo.attributes.position;
      const frameGroup = new THREE.Group();
      const strutMat = makeMat('#E2E8F0', { metalness: 0.9, roughness: 0.18 });
      const nodeMat = makeMat('#F59E0B', { metalness: 0.88, roughness: 0.2 });
      const seenVerts = new Map<string, THREE.Vector3>();
      for (let i = 0; i < edgePos.count; i += 2) {
        const a = new THREE.Vector3().fromBufferAttribute(edgePos, i);
        const b = new THREE.Vector3().fromBufferAttribute(edgePos, i + 1);
        frameGroup.add(connectPoints(a, b, 0.018, strutMat, 10));
        [a, b].forEach((v) => {
          const key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
          if (!seenVerts.has(key)) seenVerts.set(key, v);
        });
      }
      seenVerts.forEach((v) => {
        const node = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 14), nodeMat);
        node.position.copy(v);
        frameGroup.add(node);
      });
      edgesGeo.dispose();
      icoGeo.dispose();
      tagPart(frameGroup, 'outer_frame', partMeshes, new THREE.Vector3(0, 0.55, 0));

      const dualGroup = new THREE.Group();
      const dual = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.56, 0),
        makeMat('#8B5CF6', { roughness: 0.2, metalness: 0.45, transparent: true, opacity: 0.78, clearcoat: 0.8 }),
      );
      const dualCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), makeMat('#FDE68A', { emissive: '#F59E0B', emissiveIntensity: 0.7 }));
      dualGroup.add(dual, dualCore);
      tagPart(dualGroup, 'inner_dual', partMeshes, new THREE.Vector3(0, -0.45, 0));

      root.add(frameGroup, dualGroup);
      animate = (t) => {
        frameGroup.rotation.y = t * 0.35;
        frameGroup.rotation.x = t * 0.18;
        dualGroup.rotation.y = -t * 0.5;
      };
      break;
    }

    case 'torus_knot': {
      const knotGroup = new THREE.Group();
      const knot = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.66, 0.175, lowEndMode ? 88 : 160, 22, 2, 3),
        makeMat('#8B5CF6', { roughness: 0.18, metalness: 0.68, clearcoat: 0.85, emissive: '#4C1D95', emissiveIntensity: 0.16 }),
      );
      const rib = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.66, 0.036, lowEndMode ? 88 : 160, 10, 2, 3),
        makeMat('#F59E0B', { roughness: 0.22, metalness: 0.9 }),
      );
      rib.position.y = 0.03;
      knotGroup.add(knot, rib);
      tagPart(knotGroup, 'knot', partMeshes, new THREE.Vector3(0, 0.45, 0));

      const refGroup = new THREE.Group();
      const refMat = makeMat('#64748B', { metalness: 0.8, roughness: 0.28 });
      const refRing = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.022, 10, 72), refMat);
      refRing.rotation.x = Math.PI / 2;
      refGroup.add(refRing);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.04, 0.08), refMat);
        tick.position.set(Math.cos(a) * 1.16, 0, Math.sin(a) * 1.16);
        tick.rotation.y = -a;
        refGroup.add(tick);
      }
      tagPart(refGroup, 'axis_ring', partMeshes, new THREE.Vector3(0, -0.45, 0));

      root.add(knotGroup, refGroup);
      animate = (t) => {
        knotGroup.rotation.y = t * 0.42;
        knotGroup.rotation.x = Math.sin(t * 0.3) * 0.25;
      };
      break;
    }

    case 'sine_saddle_surface':
    default: {
      const segs = lowEndMode ? 28 : 48;
      const geo = new THREE.PlaneGeometry(2.2, 2.2, segs, segs);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colArr = new Float32Array(pos.count * 3);
      const cLow = new THREE.Color('#0F766E');
      const cMid = new THREE.Color('#6D28D9');
      const cHigh = new THREE.Color('#F59E0B');
      const tmpCol = new THREE.Color();
      const updateColors = () => {
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          const f = THREE.MathUtils.clamp((y + 0.38) / 0.76, 0, 1);
          if (f < 0.5) tmpCol.copy(cLow).lerp(cMid, f * 2);
          else tmpCol.copy(cMid).lerp(cHigh, (f - 0.5) * 2);
          colArr[i * 3] = tmpCol.r;
          colArr[i * 3 + 1] = tmpCol.g;
          colArr[i * 3 + 2] = tmpCol.b;
        }
      };
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, Math.sin(pos.getX(i) * 2.1) * Math.cos(pos.getZ(i) * 2.1) * 0.38);
      }
      updateColors();
      geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      geo.computeVertexNormals();

      const surf = new THREE.Mesh(
        geo,
        new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.26,
          metalness: 0.25,
          clearcoat: 0.5,
          side: THREE.DoubleSide,
        }),
      );
      const wire = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: '#FFFFFF', wireframe: true, transparent: true, opacity: 0.14 }),
      );
      const surfGroup = new THREE.Group();
      surfGroup.add(surf, wire);
      tagPart(surfGroup, 'surface', partMeshes, new THREE.Vector3(0, 0.5, 0));

      // Machined base bounding frame + custom arrowhead coordinate axes
      const axesGroup = new THREE.Group();
      const baseFrame = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(2.24, 0.02, 2.24)),
        new THREE.LineBasicMaterial({ color: '#64748B' }),
      );
      baseFrame.position.y = -0.45;
      axesGroup.add(baseFrame);
      const makeAxis = (dir: THREE.Vector3, color: string) => {
        const g = new THREE.Group();
        const m = makeMat(color, { emissive: color, emissiveIntensity: 0.45 });
        const tip = dir.clone().multiplyScalar(1.32);
        g.add(connectPoints(new THREE.Vector3(), tip, 0.018, m, 8));
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.14, 12), m);
        cone.position.copy(tip);
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        g.add(cone);
        return g;
      };
      axesGroup.add(
        makeAxis(new THREE.Vector3(1, 0, 0), '#EF4444'),
        makeAxis(new THREE.Vector3(0, 1, 0), '#10B981'),
        makeAxis(new THREE.Vector3(0, 0, 1), '#3B82F6'),
      );
      tagPart(axesGroup, 'axes', partMeshes, new THREE.Vector3(0, -0.35, 0));

      root.add(surfGroup, axesGroup);
      animate = (t) => {
        const p = geo.attributes.position;
        const c = geo.attributes.color;
        for (let i = 0; i < p.count; i++) {
          const y = Math.sin(p.getX(i) * 2.1 + t * 0.9) * Math.cos(p.getZ(i) * 2.1) * 0.36;
          p.setY(i, y);
          const f = THREE.MathUtils.clamp((y + 0.38) / 0.76, 0, 1);
          if (f < 0.5) tmpCol.copy(cLow).lerp(cMid, f * 2);
          else tmpCol.copy(cMid).lerp(cHigh, (f - 0.5) * 2);
          c.setXYZ(i, tmpCol.r, tmpCol.g, tmpCol.b);
        }
        p.needsUpdate = true;
        c.needsUpdate = true;
        geo.computeVertexNormals();
      };
      break;
    }
  }

  return { root, partMeshes, animate };
}

export function disposeThreeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    const disposeOne = (m: THREE.Material) => {
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) std.map.dispose();
      if (std.bumpMap) std.bumpMap.dispose();
      if (std.normalMap) std.normalMap.dispose();
      if (std.roughnessMap) std.roughnessMap.dispose();
      m.dispose();
    };
    if (Array.isArray(mat)) {
      mat.forEach(disposeOne);
    } else if (mat) {
      disposeOne(mat);
    }
  });
}
