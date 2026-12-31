import * as THREE from 'three';

export interface VrObjectSpec {
  id: string;
  name: string;
  detail: string;
  animate?: 'spin' | 'bob' | 'orbit' | 'pulse' | 'pendulum' | 'glide' | 'radar';
  labelOffsetY?: number;
}

export interface VrEnvironmentSpec {
  id: string;
  name: string;
  category: string;
  summary: string;
  backgroundHex: number;
  fogHex: number;
  fogNear: number;
  fogFar: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyColorHex: number;
  keyIntensity: number;
  rimColorHex: number;
  floorHex: number;
  gridMajorHex: number;
  gridMinorHex: number;
  cameraPos: [number, number, number];
  targetPos: [number, number, number];
  objects: VrObjectSpec[];
}

export interface BuiltVrObject {
  id: string;
  group: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  orbitRadius?: number;
  orbitAngle?: number;
  orbitSpeed?: number;
  orbitCenter?: THREE.Vector3;
  spinSpeed?: number;
  spinAxis?: 'x' | 'y' | 'z';
  labelOffsetY: number;
  animate?: VrObjectSpec['animate'];
  extraAnim?: (t: number) => void;
}

export interface BuiltVrScene {
  root: THREE.Group;
  objects: BuiltVrObject[];
  dispose: () => void;
}

export const VR_ENVIRONMENTS: VrEnvironmentSpec[] = [
  {
    id: 'virtual_classroom',
    name: 'Virtual Classroom',
    category: 'General',
    summary: 'Spatial lecture hall with equation display board, walnut podium, tilted Earth globe, and student desks.',
    backgroundHex: 0x161925,
    fogHex: 0x161925,
    fogNear: 12,
    fogFar: 28,
    hemiSkyHex: 0xdbeafe,
    hemiGroundHex: 0x3b2f2f,
    hemiIntensity: 1.05,
    keyColorHex: 0xfff5e4,
    keyIntensity: 2.3,
    rimColorHex: 0x93c5fd,
    floorHex: 0x242836,
    gridMajorHex: 0x4b5563,
    gridMinorHex: 0x2e3446,
    cameraPos: [0, 2.55, 6.2],
    targetPos: [0, 1.1, -0.3],
    objects: [
      { id: 'board', name: 'Holographic Lecture Board', detail: 'High-contrast spatial board showing Maxwell equations, calculus integrals, and wave diagrams.' },
      { id: 'podium', name: 'Instructor Podium', detail: 'Walnut and steel smart lectern with angled tablet deck and gooseneck microphone.' },
      { id: 'globe', name: 'Classroom Earth Globe', detail: '23.5° axially tilted globe with continents, oceans, and brushed-brass meridian arc.', animate: 'spin' },
      { id: 'desk_l', name: 'Student Desk Cluster A', detail: 'Collaborative workstation angled toward the lecture board with ergonomic seating.' },
      { id: 'desk_r', name: 'Student Desk Cluster B', detail: 'Peer discussion station with dual oak surface and tablet stand.' },
    ],
  },
  {
    id: 'science_lab',
    name: 'Virtual Science Lab',
    category: 'Science',
    summary: 'Precision optical breadboard bench, borosilicate distillation glassware, spectral prism, and copper solenoid.',
    backgroundHex: 0x101824,
    fogHex: 0x101824,
    fogNear: 11,
    fogFar: 26,
    hemiSkyHex: 0xe0f2fe,
    hemiGroundHex: 0x1e293b,
    hemiIntensity: 1.1,
    keyColorHex: 0xf8fafc,
    keyIntensity: 2.4,
    rimColorHex: 0x38bdf8,
    floorHex: 0x1c2533,
    gridMajorHex: 0x475569,
    gridMinorHex: 0x243044,
    cameraPos: [0, 2.35, 5.4],
    targetPos: [0, 1.05, 0],
    objects: [
      { id: 'bench', name: 'Optical Lab Bench', detail: 'Vibration-damped metric breadboard table with brushed steel frame and leveling feet.' },
      { id: 'flask_a', name: 'Borosilicate Flask & Stand', detail: 'Graduated Erlenmeyer reaction vessel containing reagent solution clamped to a retort stand.', animate: 'bob' },
      { id: 'prism', name: 'Optical Dispersion Prism', detail: 'Equilateral flint-glass triangular prism splitting incident white light into a visible spectrum.', animate: 'spin' },
      { id: 'coil', name: 'Copper Induction Solenoid', detail: 'Multi-turn enameled copper coil with iron core demonstrating axial magnetic flux.' },
    ],
  },
  {
    id: 'historical_agora',
    name: 'Historical Agora',
    category: 'History',
    summary: 'Sunlit classical Greek marble stoa with stepped stylobate, fluted Doric columns, carved pediment, and orator bema.',
    backgroundHex: 0x2b3e58,
    fogHex: 0x2b3e58,
    fogNear: 14,
    fogFar: 32,
    hemiSkyHex: 0xe0f2fe,
    hemiGroundHex: 0x78654e,
    hemiIntensity: 1.25,
    keyColorHex: 0xffedd5,
    keyIntensity: 2.8,
    rimColorHex: 0xfde68a,
    floorHex: 0x4b463d,
    gridMajorHex: 0x78716c,
    gridMinorHex: 0x57534e,
    cameraPos: [0.4, 2.4, 6.8],
    targetPos: [0, 1.35, -0.3],
    objects: [
      { id: 'stylobate', name: 'Stepped Stylobate Base', detail: 'Three-tiered Pentelic marble crepidoma foundation anchoring the colonnade.' },
      { id: 'col_1', name: 'West Doric Column', detail: 'Fluted tapered shaft with subtle entasis, echinus cushion, and square abacus capital.' },
      { id: 'col_2', name: 'East Doric Column', detail: 'Symmetrical fluted load-bearing column supporting the entablature architrave.' },
      { id: 'pediment', name: 'Entablature & Pediment', detail: 'Architrave lintel, triglyph frieze, overhanging cornice, and triangular gable tympanum.' },
      { id: 'rostrum', name: 'Orator Bema Rostrum', detail: 'Elevated carved marble speaking platform with bronze emblem overlooking the agora.' },
    ],
  },
  {
    id: 'space_exploration',
    name: 'Space Exploration',
    category: 'Astronomy',
    summary: 'Heliocentric observatory with granulation Sun, tilted Earth-Moon system, Saturn with rings, and asteroid belt.',
    backgroundHex: 0x090c18,
    fogHex: 0x090c18,
    fogNear: 18,
    fogFar: 42,
    hemiSkyHex: 0x93c5fd,
    hemiGroundHex: 0x1e1b4b,
    hemiIntensity: 0.75,
    keyColorHex: 0xfffbeb,
    keyIntensity: 2.6,
    rimColorHex: 0x60a5fa,
    floorHex: 0x0f1424,
    gridMajorHex: 0x334155,
    gridMinorHex: 0x1e293b,
    cameraPos: [0, 3.6, 7.6],
    targetPos: [0, 1.25, 0],
    objects: [
      { id: 'star', name: 'G-Type Main Sequence Sun', detail: 'Granulated convective photosphere driving Keplerian orbits across the solar system.', animate: 'spin' },
      { id: 'planet_1', name: 'Earth & Moon System', detail: 'Tilted ocean world with continents, polar caps, atmospheric halo, and orbiting lunar satellite.', animate: 'orbit' },
      { id: 'planet_2', name: 'Saturn & Equatorial Rings', detail: 'Banded gas giant tilted at 26.7° carrying its icy Cassini-division ring plane.', animate: 'orbit' },
      { id: 'ring', name: 'Asteroid Belt & Probe', detail: 'Instanced silicate planetoids between inner and outer orbits plus a gold-foil space probe.' },
    ],
  },
  {
    id: 'human_anatomy',
    name: 'Human Anatomy',
    category: 'Biology',
    summary: 'Thoracic anatomy cutaway showing segmented S-curve spine, trachea & bronchi, asymmetric lungs, beating heart, and aortic arch.',
    backgroundHex: 0x141622,
    fogHex: 0x141622,
    fogNear: 10,
    fogFar: 25,
    hemiSkyHex: 0xfce7f3,
    hemiGroundHex: 0x1e293b,
    hemiIntensity: 1.05,
    keyColorHex: 0xfff1f2,
    keyIntensity: 2.35,
    rimColorHex: 0x60a5fa,
    floorHex: 0x1f2230,
    gridMajorHex: 0x475569,
    gridMinorHex: 0x2b3042,
    cameraPos: [0, 2.0, 5.2],
    targetPos: [0, 1.55, 0],
    objects: [
      { id: 'spine', name: 'Vertebral Column', detail: 'Segmented S-curve spine with stacked bone vertebrae, cartilage discs, and spinous processes.' },
      { id: 'heart', name: 'Four-Chambered Heart', detail: 'Tilted muscular myocardium with coronary vessels pulsing in realistic lub-dub rhythm.', animate: 'pulse' },
      { id: 'lung_l', name: 'Left Lung (2 Lobes)', detail: 'Slightly narrower left lung featuring the cardiac notch and branching bronchus.', animate: 'bob' },
      { id: 'lung_r', name: 'Right Lung (3 Lobes)', detail: 'Broad three-lobed right lung flanking the mediastinum for gas exchange.', animate: 'bob' },
      { id: 'aorta', name: 'Aortic Arch & Trachea', detail: 'Curved systemic aortic arch with three superior branches alongside the ringed trachea.' },
    ],
  },
  {
    id: 'chemistry_chamber',
    name: 'Virtual Chemistry',
    category: 'Chemistry',
    summary: 'True VSEPR sp³ tetrahedral methane (CH₄) geometry with exact 109.5° covalent bonds and translucent hybrid orbitals.',
    backgroundHex: 0x101a22,
    fogHex: 0x101a22,
    fogNear: 11,
    fogFar: 25,
    hemiSkyHex: 0xcffafe,
    hemiGroundHex: 0x1e293b,
    hemiIntensity: 1.1,
    keyColorHex: 0xffffff,
    keyIntensity: 2.35,
    rimColorHex: 0x22d3ee,
    floorHex: 0x182530,
    gridMajorHex: 0x3b5568,
    gridMinorHex: 0x223342,
    cameraPos: [0, 2.15, 5.1],
    targetPos: [0, 1.35, 0],
    objects: [
      { id: 'carbon', name: 'Carbon Core (sp³)', detail: 'Tetravalent carbon atom anchored at the centroid of four symmetric 109.5° bonds.' },
      { id: 'ligand_1', name: 'Hydrogen Atom (Apical)', detail: 'Covalent σ-bonded hydrogen along the vertical tetrahedral axis.' },
      { id: 'ligand_2', name: 'Hydrogen Atom (Basal R)', detail: 'Equatorial hydrogen completing exact 109.5° VSEPR electron-pair repulsion spacing.' },
      { id: 'ligand_3', name: 'Hydrogen Atoms (Basal L/B)', detail: 'Paired front-left and rear hydrogen atoms connected by rigid covalent bond rods.' },
      { id: 'orbital', name: 'sp³ Hybrid Orbital Shell', detail: 'Translucent probability density lobes and delocalized bonding reference rings.', animate: 'spin' },
    ],
  },
  {
    id: 'physics_arena',
    name: 'Physics Simulations',
    category: 'Physics',
    summary: 'Grounded A-frame pendulum gantry, swinging brass bob, 3-axis gimbal gyroscope, and calibrated air-track glider.',
    backgroundHex: 0x151923,
    fogHex: 0x151923,
    fogNear: 11,
    fogFar: 26,
    hemiSkyHex: 0xe0e7ff,
    hemiGroundHex: 0x27272a,
    hemiIntensity: 1.05,
    keyColorHex: 0xfffbeb,
    keyIntensity: 2.4,
    rimColorHex: 0x818cf8,
    floorHex: 0x212633,
    gridMajorHex: 0x4b5563,
    gridMinorHex: 0x2c3342,
    cameraPos: [0.3, 2.45, 5.8],
    targetPos: [0, 1.25, 0],
    objects: [
      { id: 'frame', name: 'A-Frame Support Gantry', detail: 'Braced tubular steel gantry with triangular gussets anchored on vibration-damping feet.' },
      { id: 'bob_1', name: 'Harmonic Pendulum Bob', detail: 'Pivot-mounted brass bob suspended by a taut rod oscillating as T = 2π√(L/g).', animate: 'pendulum' },
      { id: 'gyro', name: '3-Axis Gimbal Gyroscope', detail: 'Pedestal-mounted nested brass & steel gimbal rings with high-speed spinning flywheel.', animate: 'spin' },
      { id: 'base', name: 'Air Track & Glider Cart', detail: 'Metric-ruled calibration rail with anodized blue glider executing smooth harmonic glides.', animate: 'glide' },
    ],
  },
  {
    id: 'math_studio',
    name: 'Mathematics Visualization',
    category: 'Mathematics',
    summary: 'Museum-grade dual Platonic icosahedron with vertex nodes, trefoil torus knot, and double-nappe conic section slice.',
    backgroundHex: 0x151326,
    fogHex: 0x151326,
    fogNear: 11,
    fogFar: 26,
    hemiSkyHex: 0xede9fe,
    hemiGroundHex: 0x1e1b4b,
    hemiIntensity: 1.05,
    keyColorHex: 0xfaf5ff,
    keyIntensity: 2.45,
    rimColorHex: 0xa78bfa,
    floorHex: 0x201d35,
    gridMajorHex: 0x4c4673,
    gridMinorHex: 0x2d284a,
    cameraPos: [0, 2.35, 5.8],
    targetPos: [0, 1.25, 0],
    objects: [
      { id: 'ico', name: 'Regular Icosahedron', detail: '20-face Platonic solid wrapped in a gold edge lattice and 12 golden-ratio vertex nodes.', animate: 'spin' },
      { id: 'torus_knot', name: 'Trefoil Torus Knot (2,3)', detail: 'Continuous knotted topological curve rendered in satin metallic alloy above a brass ring.', animate: 'spin' },
      { id: 'cone_sec', name: 'Conic Section Slicer', detail: 'Double-nappe cone intersected by an inclined acrylic plane tracing a glowing ellipse curve.' },
    ],
  },
  {
    id: 'engineering_workshop',
    name: 'Engineering Workshop',
    category: 'Engineering',
    summary: 'Cutaway axial turbine assembly with bolted cast bearing block, stepped alloy shaft, and 14-blade pitched impeller.',
    backgroundHex: 0x171a20,
    fogHex: 0x171a20,
    fogNear: 10,
    fogFar: 24,
    hemiSkyHex: 0xe2e8f0,
    hemiGroundHex: 0x27272a,
    hemiIntensity: 1.05,
    keyColorHex: 0xfff7ed,
    keyIntensity: 2.45,
    rimColorHex: 0x38bdf8,
    floorHex: 0x242830,
    gridMajorHex: 0x52525b,
    gridMinorHex: 0x303540,
    cameraPos: [1.6, 2.35, 5.0],
    targetPos: [0, 1.1, 0],
    objects: [
      { id: 'housing', name: 'Bolted Bearing Housing', detail: 'Finned cast-iron split pillow blocks, flange base, and 8 instanced hex anchor bolts.' },
      { id: 'shaft', name: 'Stepped Drive Shaft', detail: 'Machined chrome-alloy rotor shaft with bearing journals, collars, and coupling flange.', animate: 'spin' },
      { id: 'rotor', name: '14-Blade Axial Impeller', detail: 'Titanium central hub with 14 pitched airfoil blades and outer shroud ring.', animate: 'spin' },
    ],
  },
  {
    id: 'robotics_arena',
    name: 'Robotics Experimentation',
    category: 'Robotics',
    summary: 'Autonomous AMR rover with anodized chassis, stereo camera bar, 4 articulated treaded wheels, spinning LiDAR, and waypoint beacon.',
    backgroundHex: 0x161b22,
    fogHex: 0x161b22,
    fogNear: 11,
    fogFar: 27,
    hemiSkyHex: 0xdbeafe,
    hemiGroundHex: 0x292524,
    hemiIntensity: 1.05,
    keyColorHex: 0xffffff,
    keyIntensity: 2.4,
    rimColorHex: 0x34d399,
    floorHex: 0x232933,
    gridMajorHex: 0x4b5563,
    gridMinorHex: 0x2e3642,
    cameraPos: [2.2, 2.1, 4.9],
    targetPos: [0.3, 0.78, -0.15],
    objects: [
      { id: 'chassis', name: 'Autonomous Rover Chassis', detail: 'Anodized aluminum deck with stereo vision camera bar, status bezel, and rear heatsink.' },
      { id: 'lidar', name: '360° LiDAR Sensor Turret', detail: 'Spinning time-of-flight laser rangefinder sweeping a 360° SLAM mapping beam.', animate: 'radar' },
      { id: 'wheel_fl', name: '4-Wheel Drive Suspension', detail: 'Four articulated treaded rubber wheels with alloy hubs, struts, and wheel encoders.' },
      { id: 'target', name: 'SLAM Waypoint Beacon', detail: 'Weighted octagonal floor beacon with checkered calibration mast and emerald target glow.', animate: 'bob' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Procedural Texture Helpers (zero external 404s, SRGBColorSpace)
// ---------------------------------------------------------------------------

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function makeEarthTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#dbeafe');
      grad.addColorStop(0.12, '#1d4ed8');
      grad.addColorStop(0.5, '#0284c7');
      grad.addColorStop(0.88, '#1e40af');
      grad.addColorStop(1, '#e0f2fe');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#228b5b';
      const continents: Array<[number, number, number, number, number]> = [
        [105, 85, 58, 34, -0.2],
        [145, 165, 28, 42, 0.25],
        [270, 82, 48, 28, 0.08],
        [275, 148, 38, 46, 0.1],
        [365, 88, 68, 38, -0.1],
        [418, 178, 32, 22, 0.15],
      ];
      for (const [cx, cy, rx, ry, rot] of continents) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4d7c3f';
        ctx.beginPath();
        ctx.ellipse(rx * 0.15, -ry * 0.1, rx * 0.55, ry * 0.48, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#228b5b';
        ctx.restore();
      }
      // Subtle latitude / cloud streaks
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 80, 50 + (i % 3) * 55);
        ctx.quadraticCurveTo(i * 80 + 40, 38 + (i % 3) * 55, i * 80 + 85, 56 + (i % 3) * 55);
        ctx.stroke();
      }
    },
    maxAniso,
  );
}

function makeSunTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#fbbf24');
      grad.addColorStop(0.5, '#f97316');
      grad.addColorStop(1, '#f59e0b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        const x = (i * 73) % w;
        const y = (i * 41) % h;
        const r = 6 + (i % 14);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(254, 240, 138, 0.35)' : 'rgba(234, 88, 12, 0.32)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    maxAniso,
  );
}

function makeSaturnTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      const bands = [
        '#9c8256', '#ccb37d', '#e5d19d', '#b89b67',
        '#e8d5a8', '#c8a971', '#9c7e4e', '#d9bf88',
        '#b69660', '#8d734b',
      ];
      const bh = h / bands.length;
      bands.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.fillRect(0, i * bh, w, bh + 1);
      });
    },
    maxAniso,
  );
}

function makeSaturnRingTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    16,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0.0, 'rgba(180,160,120,0.0)');
      g.addColorStop(0.12, 'rgba(210,190,150,0.75)');
      g.addColorStop(0.38, 'rgba(235,218,180,0.92)');
      g.addColorStop(0.48, 'rgba(195,175,135,0.65)');
      g.addColorStop(0.56, 'rgba(20,18,18,0.12)'); // Cassini Division
      g.addColorStop(0.64, 'rgba(220,202,165,0.85)');
      g.addColorStop(0.88, 'rgba(190,170,130,0.55)');
      g.addColorStop(1.0, 'rgba(180,160,120,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    maxAniso,
  );
}

function makeChalkboardTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    768,
    384,
    (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0f2035');
      bg.addColorStop(1, '#111827');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      ctx.fillStyle = '#93c5fd';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('SPATIAL PHYSICS LECTURE', 44, 58);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '24px monospace';
      ctx.fillText('E = mc²      F = ma      p = mv', 44, 122);
      ctx.fillStyle = '#c4b5fd';
      ctx.fillText('∇ · E = ρ / ε₀     ∫₀^π sin(x) dx = 2', 44, 174);
      ctx.fillStyle = '#67e8f9';
      ctx.fillText('T = 2π √(L / g)    PV = nRT', 44, 226);

      // Clean harmonic wave graph
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let x = 44; x < w - 44; x += 4) {
        const y = 305 + Math.sin((x - 44) * 0.025) * 34;
        if (x === 44) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
    maxAniso,
  );
}

function makeOpticalBenchTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      for (let x = 16; x < w; x += 24) {
        for (let y = 16; y < h; y += 24) {
          ctx.beginPath();
          ctx.arc(x, y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    maxAniso,
  );
}

function makeRulerTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#111827';
      for (let i = 0; i <= 40; i++) {
        const x = (i / 40) * w;
        const tall = i % 5 === 0 ? 34 : 18;
        ctx.lineWidth = i % 5 === 0 ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, tall);
        ctx.stroke();
      }
    },
    maxAniso,
  );
}

function makeMarbleTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#ebe5d8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(138, 126, 108, 0.25)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        ctx.moveTo((i * 29) % w, 0);
        ctx.bezierCurveTo(i * 19, h * 0.35, w - i * 17, h * 0.65, (i * 41) % w, h);
        ctx.stroke();
      }
    },
    maxAniso,
  );
}

function makeStripeTexture(maxAniso: number, a = '#111827', b = '#eab308'): THREE.CanvasTexture {
  return makeCanvasTexture(
    128,
    256,
    (ctx, w, h) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? a : b;
        ctx.fillRect(0, i * (h / 8), w, h / 8);
      }
    },
    maxAniso,
  );
}

// ---------------------------------------------------------------------------
// Scene Factory Helper
// ---------------------------------------------------------------------------

export function buildVrScene(
  envId: string,
  options: { maxAnisotropy: number; isSoftwareGl: boolean },
): BuiltVrScene {
  const root = new THREE.Group();
  const objects: BuiltVrObject[] = [];
  const textures: THREE.Texture[] = [];
  const maxAniso = options.maxAnisotropy;

  const trackTex = (t: THREE.CanvasTexture) => {
    textures.push(t);
    return t;
  };

  const makeMat = (params: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial(params);

  const register = (
    spec: VrEnvironmentSpec['objects'][number],
    group: THREE.Group,
    highlightMats: THREE.MeshStandardMaterial[],
    extras: Partial<BuiltVrObject> = {},
  ) => {
    root.add(group);
    objects.push({
      id: spec.id,
      group,
      materials: highlightMats,
      basePos: group.position.clone(),
      baseRot: group.rotation.clone(),
      labelOffsetY: spec.labelOffsetY ?? 0.42,
      animate: spec.animate,
      ...extras,
    });
  };

  const env = VR_ENVIRONMENTS.find((e) => e.id === envId) || VR_ENVIRONMENTS[0];
  const byId = (id: string) => env.objects.find((o) => o.id === id) || env.objects[0];

  if (env.id === 'virtual_classroom') {
    // 1. Lecture Board
    const boardG = new THREE.Group();
    boardG.position.set(0, 1.75, -2.25);
    const frameMat = makeMat({ color: 0x334155, roughness: 0.32, metalness: 0.78 });
    const screenMat = makeMat({
      map: trackTex(makeChalkboardTexture(maxAniso)),
      roughness: 0.42,
      metalness: 0.08,
      emissive: 0x0f2544,
      emissiveIntensity: 0.45,
    });
    const boardBack = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.15, 0.12), frameMat);
    const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(4.12, 1.9), screenMat);
    boardFace.position.z = 0.068;
    const tray = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 0.24), frameMat);
    tray.position.set(0, -1.04, 0.1);
    const standL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.12), frameMat);
    standL.position.set(-1.6, -1.2, 0);
    const standR = standL.clone();
    standR.position.x = 1.6;
    boardG.add(boardBack, boardFace, tray, standL, standR);
    register(byId('board'), boardG, [frameMat, screenMat], { labelOffsetY: 0.45 });

    // 2. Instructor Podium
    const podiumG = new THREE.Group();
    podiumG.position.set(0, 0, -0.95);
    const walnut = makeMat({ color: 0x6b4423, roughness: 0.55, metalness: 0.08 });
    const steel = makeMat({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });
    const podBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.65), steel);
    podBase.position.y = 0.05;
    const podBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.88, 0.46), walnut);
    podBody.position.y = 0.54;
    const podTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.62), walnut);
    podTop.position.set(0, 1.02, 0.02);
    podTop.rotation.x = 0.22;
    const tablet = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.025, 0.26),
      makeMat({ color: 0x38bdf8, roughness: 0.2, metalness: 0.3, emissive: 0x0369a1, emissiveIntensity: 0.5 }),
    );
    tablet.position.set(0, 1.07, 0.04);
    tablet.rotation.x = 0.22;
    const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.28, 10), steel);
    micStem.position.set(0.28, 1.15, -0.1);
    podiumG.add(podBase, podBody, podTop, tablet, micStem);
    register(byId('podium'), podiumG, [walnut, steel], { labelOffsetY: 0.55 });

    // 3. Tilted Earth Globe on Brass Stand
    const globeG = new THREE.Group();
    globeG.position.set(1.8, 0, -0.9);
    const brass = makeMat({ color: 0xd4a24c, roughness: 0.22, metalness: 0.92 });
    const gBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.12, 24), walnut);
    gBase.position.y = 0.06;
    const gStem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.52, 16), brass);
    gStem.position.y = 0.36;
    const gMeridian = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.024, 12, 40, Math.PI * 1.18), brass);
    gMeridian.position.y = 1.08;
    gMeridian.rotation.z = -Math.PI * 0.58;
    const earthSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 32, 24),
      makeMat({ map: trackTex(makeEarthTexture(maxAniso)), roughness: 0.52, metalness: 0.06 }),
    );
    earthSphere.position.y = 1.08;
    earthSphere.rotation.z = 0.41; // 23.5° axial tilt
    globeG.add(gBase, gStem, gMeridian, earthSphere);
    register(byId('globe'), globeG, [brass, earthSphere.material as THREE.MeshStandardMaterial], {
      labelOffsetY: 0.55,
      extraAnim: (t) => {
        earthSphere.rotation.y = t * 0.65;
      },
    });

    // 4. Collaborative Student Desk Clusters
    const buildDesk = (x: number, id: string) => {
      const dg = new THREE.Group();
      dg.position.set(x, 0, 1.15);
      const oak = makeMat({ color: 0xc49a6c, roughness: 0.62, metalness: 0.04 });
      const legMat = makeMat({ color: 0x475569, roughness: 0.35, metalness: 0.78 });
      const seatMat = makeMat({ color: 0x3b82f6, roughness: 0.7, metalness: 0.05 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.07, 0.72), oak);
      top.position.y = 0.68;
      dg.add(top);
      for (const lx of [-0.62, 0.62]) {
        for (const lz of [-0.28, 0.28]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.66, 10), legMat);
          leg.position.set(lx, 0.33, lz);
          dg.add(leg);
        }
      }
      // Two student chairs tucked in front
      for (const cx of [-0.36, 0.36]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.38), seatMat);
        seat.position.set(cx, 0.42, 0.44);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.05), seatMat);
        back.position.set(cx, 0.61, 0.6);
        const cStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 8), legMat);
        cStem.position.set(cx, 0.2, 0.44);
        const cFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 12), legMat);
        cFoot.position.set(cx, 0.02, 0.44);
        dg.add(seat, back, cStem, cFoot);
      }
      register(byId(id), dg, [oak, seatMat], { labelOffsetY: 0.55 });
    };
    buildDesk(-1.55, 'desk_l');
    buildDesk(1.55, 'desk_r');
  } else if (env.id === 'science_lab') {
    // 1. Optical Breadboard Bench
    const benchG = new THREE.Group();
    const benchTopMat = makeMat({
      map: trackTex(makeOpticalBenchTexture(maxAniso)),
      roughness: 0.55,
      metalness: 0.45,
    });
    const frameMat = makeMat({ color: 0x64748b, roughness: 0.28, metalness: 0.85 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 1.9), benchTopMat);
    slab.position.y = 0.72;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.14, 1.6), frameMat);
    apron.position.y = 0.58;
    benchG.add(slab, apron);
    for (const lx of [-1.85, 1.85]) {
      for (const lz of [-0.7, 0.7]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.64, 16), frameMat);
        leg.position.set(lx, 0.32, lz);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.05, 16), makeMat({ color: 0x1e293b, roughness: 0.85 }));
        foot.position.set(lx, 0.025, lz);
        benchG.add(leg, foot);
      }
    }
    register(byId('bench'), benchG, [benchTopMat, frameMat], { labelOffsetY: -0.45 });

    // 2. Borosilicate Erlenmeyer Flask on Retort Stand
    const flaskG = new THREE.Group();
    flaskG.position.set(-1.35, 0.8, 0);
    const standMat = makeMat({ color: 0x475569, roughness: 0.35, metalness: 0.82 });
    const glassMat = makeMat({
      color: 0xe0f2fe,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const liqMat = makeMat({
      color: 0x06b6d4,
      roughness: 0.18,
      metalness: 0.1,
      emissive: 0x0891b2,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    const sBase = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.58), standMat);
    sBase.position.y = 0.025;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 12), standMat);
    rod.position.set(-0.24, 0.68, -0.14);
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.08), standMat);
    clamp.position.set(-0.1, 0.92, -0.05);
    const flaskProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.32, 0),
      new THREE.Vector2(0.34, 0.06),
      new THREE.Vector2(0.11, 0.65),
      new THREE.Vector2(0.11, 0.98),
      new THREE.Vector2(0.14, 1.02),
    ];
    const flaskMesh = new THREE.Mesh(new THREE.LatheGeometry(flaskProfile, 28), glassMat);
    flaskMesh.position.y = 0.05;
    flaskMesh.renderOrder = 2;
    const liqProfile = [
      new THREE.Vector2(0, 0.01),
      new THREE.Vector2(0.29, 0.01),
      new THREE.Vector2(0.3, 0.06),
      new THREE.Vector2(0.2, 0.36),
      new THREE.Vector2(0, 0.36),
    ];
    const liquid = new THREE.Mesh(new THREE.LatheGeometry(liqProfile, 28), liqMat);
    liquid.position.y = 0.05;
    const stopper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.09, 0.14, 16),
      makeMat({ color: 0xb45309, roughness: 0.9 }),
    );
    stopper.position.y = 1.08;
    flaskG.add(sBase, rod, clamp, liquid, flaskMesh, stopper);
    register(byId('flask_a'), flaskG, [liqMat, glassMat], { labelOffsetY: 0.58 });

    // 3. Optical Triangular Prism with Spectrum Rays
    const prismG = new THREE.Group();
    prismG.position.set(0, 0.8, 0);
    const brass = makeMat({ color: 0xd4a24c, roughness: 0.25, metalness: 0.9 });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.12, 28), brass);
    pedestal.position.y = 0.06;
    const tri = new THREE.Shape();
    const pr = 0.36;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + Math.PI / 2;
      if (i === 0) tri.moveTo(Math.cos(a) * pr, Math.sin(a) * pr);
      else tri.lineTo(Math.cos(a) * pr, Math.sin(a) * pr);
    }
    tri.closePath();
    const prismGeo = new THREE.ExtrudeGeometry(tri, {
      depth: 0.68,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.02,
      bevelSegments: 2,
    });
    prismGeo.center();
    const prismMat = makeMat({
      color: 0xf0f9ff,
      roughness: 0.06,
      metalness: 0.15,
      transparent: true,
      opacity: 0.72,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.18,
    });
    const prismMesh = new THREE.Mesh(prismGeo, prismMat);
    prismMesh.position.y = 0.52;
    prismMesh.rotation.x = Math.PI / 2;
    const beamIn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.9, 8),
      makeMat({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.5 }),
    );
    beamIn.position.set(-0.52, 0.52, 0);
    beamIn.rotation.z = Math.PI / 2 - 0.1;
    prismG.add(pedestal, prismMesh, beamIn);

    const specColors = [0xef4444, 0xf97316, 0xeab308, 0x22c55e, 0x3b82f6, 0x8b5cf6];
    specColors.forEach((hex, idx) => {
      const ang = (idx - 2.5) * 0.08 - 0.16;
      const ray = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.011, 0.95, 6),
        makeMat({ color: hex, emissive: hex, emissiveIntensity: 1.25 }),
      );
      ray.position.set(0.56, 0.52 + Math.sin(ang) * 0.42, 0);
      ray.rotation.z = Math.PI / 2 + ang;
      prismG.add(ray);
    });
    register(byId('prism'), prismG, [prismMat, brass], {
      labelOffsetY: 0.55,
      extraAnim: (t) => {
        prismMesh.rotation.z = Math.sin(t * 0.6) * 0.25;
      },
    });

    // 4. Copper Induction Solenoid Coil
    const coilG = new THREE.Group();
    coilG.position.set(1.38, 0.8, 0);
    const copper = makeMat({ color: 0xd97706, roughness: 0.22, metalness: 0.92 });
    const coreMat = makeMat({ color: 0x334155, roughness: 0.42, metalness: 0.8 });
    const bobbinMat = makeMat({ color: 0x1e293b, roughness: 0.72, metalness: 0.12 });
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.08, 0.68), bobbinMat);
    basePlate.position.y = 0.04;
    const bobbinL = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 24), bobbinMat);
    bobbinL.rotation.z = Math.PI / 2;
    bobbinL.position.set(-0.34, 0.44, 0);
    const bobbinR = bobbinL.clone();
    bobbinR.position.x = 0.34;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.92, 20), coreMat);
    core.rotation.z = Math.PI / 2;
    core.position.y = 0.44;
    const helixPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 120; i++) {
      const u = i / 120;
      const a = u * Math.PI * 2 * 10;
      helixPts.push(new THREE.Vector3(-0.31 + u * 0.62, 0.44 + Math.cos(a) * 0.24, Math.sin(a) * 0.24));
    }
    const coilTube = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 140, 0.022, 8, false),
      copper,
    );
    const fluxMat = makeMat({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.6,
    });
    const fluxLoop = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.012, 8, 40), fluxMat);
    fluxLoop.position.set(0, 0.44, 0);
    coilG.add(basePlate, bobbinL, bobbinR, core, coilTube, fluxLoop);
    register(byId('coil'), coilG, [copper, coreMat], {
      labelOffsetY: 0.56,
      extraAnim: (t) => {
        fluxLoop.scale.setScalar(0.95 + Math.sin(t * 3.0) * 0.08);
      },
    });
  } else if (env.id === 'historical_agora') {
    const marbleTex = trackTex(makeMarbleTexture(maxAniso));
    const marble = makeMat({ map: marbleTex, color: 0xf5efe2, roughness: 0.66, metalness: 0.04 });
    const stoneDark = makeMat({ map: marbleTex, color: 0xcfc5b4, roughness: 0.78, metalness: 0.04 });
    const bronze = makeMat({ color: 0xb45309, roughness: 0.3, metalness: 0.85 });

    // 1. Stepped Stylobate Foundation
    const styloG = new THREE.Group();
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 3.8), stoneDark);
    step1.position.y = 0.09;
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.18, 3.35), marble);
    step2.position.y = 0.27;
    const step3 = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.18, 2.9), marble);
    step3.position.y = 0.45;
    styloG.add(step1, step2, step3);
    register(byId('stylobate'), styloG, [marble, stoneDark], { labelOffsetY: -0.35 });

    // Helper for Fluted Doric Column
    const makeDoricColumn = (x: number, z: number) => {
      const cg = new THREE.Group();
      cg.position.set(x, 0.54, z);
      const profile = [
        new THREE.Vector2(0.28, 0),
        new THREE.Vector2(0.27, 0.5),
        new THREE.Vector2(0.25, 1.3),
        new THREE.Vector2(0.22, 2.05),
        new THREE.Vector2(0.29, 2.16),
        new THREE.Vector2(0.32, 2.22),
      ];
      const shaft = new THREE.Mesh(new THREE.LatheGeometry(profile, 16), marble);
      const abacus = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.68), marble);
      abacus.position.y = 2.28;
      cg.add(shaft, abacus);
      return cg;
    };

    register(byId('col_1'), makeDoricColumn(-1.6, -0.95), [marble], { labelOffsetY: 0.42 });
    register(byId('col_2'), makeDoricColumn(1.6, -0.95), [marble], { labelOffsetY: 0.42 });

    // Extra inner columns visually supporting the entablature
    const innerL = makeDoricColumn(-0.55, -0.95);
    const innerR = makeDoricColumn(0.55, -0.95);
    root.add(innerL, innerR);

    // 4. Entablature & Triangular Pediment
    const pedG = new THREE.Group();
    pedG.position.set(0, 2.88, -0.95);
    const architrave = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.28, 0.72), marble);
    architrave.position.y = 0.14;
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.26, 0.64), stoneDark);
    frieze.position.y = 0.41;
    for (let tx = -1.75; tx <= 1.75; tx += 0.58) {
      const triglyph = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.08), marble);
      triglyph.position.set(tx, 0.41, 0.34);
      pedG.add(triglyph);
    }
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-2.22, 0);
    gableShape.lineTo(2.22, 0);
    gableShape.lineTo(0, 0.88);
    gableShape.closePath();
    const gable = new THREE.Mesh(
      new THREE.ExtrudeGeometry(gableShape, { depth: 0.76, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 }),
      marble,
    );
    gable.position.set(0, 0.56, -0.38);
    pedG.add(architrave, frieze, gable);
    register(byId('pediment'), pedG, [marble, stoneDark], { labelOffsetY: 0.5 });

    // 5. Orator Bema Rostrum
    const rosG = new THREE.Group();
    rosG.position.set(0, 0.54, 0.75);
    const bema = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.42, 16), marble);
    bema.position.y = 0.21;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.72, 0.08, 16), stoneDark);
    cap.position.y = 0.46;
    const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 10, 24), bronze);
    emblem.position.set(0, 0.24, 0.74);
    rosG.add(bema, cap, emblem);
    register(byId('rostrum'), rosG, [marble, bronze], { labelOffsetY: 0.55 });
  } else if (env.id === 'space_exploration') {
    // 1. Primary Star (Sun)
    const sunG = new THREE.Group();
    sunG.position.set(0, 1.35, 0);
    const sunMat = makeMat({
      map: trackTex(makeSunTexture(maxAniso)),
      color: 0xffffff,
      emissive: 0xf97316,
      emissiveIntensity: 1.15,
      roughness: 0.55,
      metalness: 0,
    });
    const sunCore = new THREE.Mesh(new THREE.SphereGeometry(0.78, 32, 24), sunMat);
    const corona = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 18),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.22,
        side: THREE.BackSide,
      }),
    );
    sunG.add(sunCore, corona);
    register(byId('star'), sunG, [sunMat], {
      labelOffsetY: 0.55,
      extraAnim: (t) => {
        sunCore.rotation.y = t * 0.25;
      },
    });

    // Subtle orbit rings around Sun
    const orbitMat = new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const eOrbit = new THREE.Mesh(new THREE.RingGeometry(1.94, 1.98, 64), orbitMat);
    eOrbit.rotation.x = Math.PI / 2;
    eOrbit.position.y = 1.35;
    const sOrbit = new THREE.Mesh(new THREE.RingGeometry(3.26, 3.31, 64), orbitMat);
    sOrbit.rotation.x = Math.PI / 2;
    sOrbit.position.y = 1.35;
    root.add(eOrbit, sOrbit);

    // 2. Earth + Moon System
    const earthG = new THREE.Group();
    earthG.position.set(1.96, 1.35, 0);
    const earthMat = makeMat({
      map: trackTex(makeEarthTexture(maxAniso)),
      roughness: 0.48,
      metalness: 0.08,
    });
    const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 28, 22), earthMat);
    earthMesh.rotation.z = 0.41;
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(0.355, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22 }),
    );
    const moonPivot = new THREE.Group();
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 16, 12),
      makeMat({ color: 0xcbd5e1, roughness: 0.92 }),
    );
    moon.position.x = 0.58;
    moonPivot.add(moon);
    earthG.add(earthMesh, atmo, moonPivot);
    register(byId('planet_1'), earthG, [earthMat], {
      labelOffsetY: 0.65,
      orbitRadius: 1.96,
      orbitAngle: 0.2,
      orbitSpeed: 0.42,
      orbitCenter: new THREE.Vector3(0, 1.35, 0),
      extraAnim: (t) => {
        earthMesh.rotation.y = t * 1.1;
        moonPivot.rotation.y = t * 1.8;
      },
    });

    // 3. Saturn with its OWN tilted equatorial rings!
    const saturnG = new THREE.Group();
    saturnG.position.set(-3.28, 1.35, 0.5);
    const satMat = makeMat({
      map: trackTex(makeSaturnTexture(maxAniso)),
      roughness: 0.62,
      metalness: 0.04,
    });
    const satTilt = new THREE.Group();
    satTilt.rotation.z = 0.46; // 26.7° axial tilt
    const satBody = new THREE.Mesh(new THREE.SphereGeometry(0.46, 32, 24), satMat);
    const satRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 1.08, 64),
      new THREE.MeshStandardMaterial({
        map: trackTex(makeSaturnRingTexture(maxAniso)),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        roughness: 0.72,
      }),
    );
    satRing.rotation.x = Math.PI / 2;
    satTilt.add(satBody, satRing);
    saturnG.add(satTilt);
    register(byId('planet_2'), saturnG, [satMat], {
      labelOffsetY: 0.62,
      orbitRadius: 3.28,
      orbitAngle: Math.PI * 0.85,
      orbitSpeed: 0.2,
      orbitCenter: new THREE.Vector3(0, 1.35, 0),
      extraAnim: (t) => {
        satBody.rotation.y = t * 0.7;
      },
    });

    // 4. Instanced Asteroid Belt + Gold Space Probe
    const beltG = new THREE.Group();
    const rockGeo = new THREE.DodecahedronGeometry(0.045, 0);
    const rockMat = makeMat({ color: 0x94a3b8, roughness: 0.88, metalness: 0.15 });
    const count = 140;
    const beltMesh = new THREE.InstancedMesh(rockGeo, rockMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (i % 7) * 0.07;
      const r = 2.48 + ((i * 19) % 100) / 100 * 0.34;
      dummy.position.set(Math.cos(a) * r, 1.35 + ((i % 5) - 2) * 0.04, Math.sin(a) * r);
      dummy.rotation.set(i * 0.4, i * 0.7, 0);
      const s = 0.55 + ((i * 13) % 10) * 0.12;
      dummy.scale.set(s * 1.2, s * 0.8, s);
      dummy.updateMatrix();
      beltMesh.setMatrixAt(i, dummy.matrix);
    }
    beltMesh.instanceMatrix.needsUpdate = true;
    beltMesh.computeBoundingSphere();
    beltG.add(beltMesh);

    const probe = new THREE.Group();
    probe.position.set(2.6, 1.75, 0.9);
    const goldMat = makeMat({ color: 0xf59e0b, roughness: 0.25, metalness: 0.92 });
    const dish = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.09, 16, 1, true), makeMat({ color: 0xf8fafc, side: THREE.DoubleSide, roughness: 0.35 }));
    dish.rotation.x = Math.PI / 2;
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.18), goldMat);
    bus.position.z = -0.1;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.02, 0.16), makeMat({ color: 0x1d4ed8, roughness: 0.2, metalness: 0.6 }));
    panel.position.z = -0.1;
    probe.add(dish, bus, panel);
    beltG.add(probe);
    register(byId('ring'), beltG, [goldMat], {
      labelOffsetY: 0.2,
      extraAnim: (t) => {
        beltMesh.rotation.y = t * 0.06;
        probe.rotation.y = t * 0.5;
      },
    });
  } else if (env.id === 'human_anatomy') {
    const boneMat = makeMat({ color: 0xe7dfd1, roughness: 0.62, metalness: 0.05 });
    const discMat = makeMat({ color: 0x93c5fd, roughness: 0.55, metalness: 0.05 });
    const plinthMat = makeMat({ color: 0x334155, roughness: 0.32, metalness: 0.78 });

    // Grounded lab stand base
    const baseStand = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.1, 32), plinthMat);
    baseStand.position.y = 0.05;
    const supportRod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.58, 16), plinthMat);
    supportRod.position.set(0, 0.34, -0.35);
    root.add(baseStand, supportRod);

    // 1. Segmented S-Curve Spine
    const spineG = new THREE.Group();
    spineG.position.set(0, 0.6, -0.38);
    for (let i = 0; i < 15; i++) {
      const y = i * 0.145;
      const zCurve = Math.sin((i / 14) * Math.PI) * -0.1;
      const vert = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.095, 12), boneMat);
      vert.position.set(0, y, zCurve);
      const proc = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.065, 0.18), boneMat);
      proc.position.set(0, y, zCurve - 0.13);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.036, 12), discMat);
      disc.position.set(0, y + 0.066, zCurve);
      spineG.add(vert, proc, disc);
    }
    register(byId('spine'), spineG, [boneMat], { labelOffsetY: 0.52 });

    // 2. Sculpted Four-Chambered Heart (beating lub-dub!)
    const heartG = new THREE.Group();
    heartG.position.set(0.12, 1.48, 0.28);
    const myocardium = makeMat({ color: 0xb91c1c, roughness: 0.34, metalness: 0.08, emissive: 0x450a0a, emissiveIntensity: 0.25 });
    const veinMat = makeMat({ color: 0x2563eb, roughness: 0.38, metalness: 0.1 });
    const heartProfile = [
      new THREE.Vector2(0.0, -0.38),
      new THREE.Vector2(0.11, -0.28),
      new THREE.Vector2(0.24, -0.06),
      new THREE.Vector2(0.28, 0.14),
      new THREE.Vector2(0.22, 0.28),
      new THREE.Vector2(0.08, 0.31),
      new THREE.Vector2(0.0, 0.27),
    ];
    const ventricles = new THREE.Mesh(new THREE.LatheGeometry(heartProfile, 28), myocardium);
    ventricles.scale.set(1.05, 1.0, 0.88);
    ventricles.rotation.z = 0.28; // Apex tilts toward viewer's right (patient's left)
    const rAtrium = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), makeMat({ color: 0x991b1b, roughness: 0.36 }));
    rAtrium.position.set(-0.18, 0.2, -0.04);
    const lAtrium = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), myocardium);
    lAtrium.position.set(0.14, 0.24, -0.05);
    const coronary = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.02, 0.22, 0.21),
          new THREE.Vector3(0.06, 0.02, 0.26),
          new THREE.Vector3(0.14, -0.22, 0.17),
        ]),
        20,
        0.018,
        8,
        false,
      ),
      makeMat({ color: 0xef4444, roughness: 0.3 }),
    );
    const venaCava = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.38, 14), veinMat);
    venaCava.position.set(-0.2, 0.42, -0.08);
    heartG.add(ventricles, rAtrium, lAtrium, coronary, venaCava);
    register(byId('heart'), heartG, [myocardium], {
      labelOffsetY: 0.42,
      extraAnim: (t) => {
        const beatPhase = (t * 1.18) % 1;
        const lub = Math.exp(-Math.pow((beatPhase - 0.14) * 14, 2)) * 0.085;
        const dub = Math.exp(-Math.pow((beatPhase - 0.34) * 18, 2)) * 0.045;
        heartG.scale.setScalar(1 + lub + dub);
      },
    });

    // 3. Asymmetric Lungs (Left with cardiac notch, Right broader 3 lobes)
    const lungMat = makeMat({
      color: 0xea8ca0,
      roughness: 0.56,
      metalness: 0.02,
      transparent: true,
      opacity: 0.86,
    });
    const makeLung = (side: -1 | 1, id: string) => {
      const lg = new THREE.Group();
      lg.position.set(side * 0.72, 1.56, 0.02);
      const profile = [
        new THREE.Vector2(0.0, -0.62),
        new THREE.Vector2(side > 0 ? 0.34 : 0.42, -0.56),
        new THREE.Vector2(side > 0 ? 0.4 : 0.46, -0.15),
        new THREE.Vector2(side > 0 ? 0.35 : 0.39, 0.32),
        new THREE.Vector2(0.18, 0.62),
        new THREE.Vector2(0.0, 0.68),
      ];
      const lobe = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), lungMat);
      lobe.scale.set(1.0, 1.0, 0.76);
      const fissure = new THREE.Mesh(
        new THREE.TorusGeometry(side > 0 ? 0.31 : 0.35, 0.015, 6, 24),
        makeMat({ color: 0x9f1239, roughness: 0.65 }),
      );
      fissure.rotation.set(Math.PI / 2 + 0.38, side * 0.25, 0);
      fissure.scale.set(1, 0.76, 1);
      lg.add(lobe, fissure);
      register(byId(id), lg, [lungMat], {
        labelOffsetY: 0.48,
        extraAnim: (t) => {
          const breath = 1 + Math.sin(t * 1.45) * 0.038;
          lg.scale.set(breath, 1 + Math.sin(t * 1.45) * 0.022, breath);
        },
      });
    };
    makeLung(1, 'lung_l');
    makeLung(-1, 'lung_r');

    // 4. Aortic Arch + Ringed Trachea & Bronchi
    const aortaG = new THREE.Group();
    aortaG.position.set(0, 1.85, -0.02);
    const aortaMat = makeMat({ color: 0xdc2626, roughness: 0.3, metalness: 0.08 });
    const tracheaMat = makeMat({ color: 0xdbeafe, roughness: 0.52, metalness: 0.05 });
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, -0.1, 0.2),
      new THREE.Vector3(0.02, 0.28, 0.14),
      new THREE.Vector3(0.18, 0.42, -0.02),
      new THREE.Vector3(0.24, 0.22, -0.2),
      new THREE.Vector3(0.16, -0.4, -0.22),
    ]);
    aortaG.add(new THREE.Mesh(new THREE.TubeGeometry(archCurve, 32, 0.078, 12, false), aortaMat));
    for (const bx of [-0.02, 0.08, 0.17]) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.24, 10), aortaMat);
      branch.position.set(bx, 0.5, 0.05);
      aortaG.add(branch);
    }
    const trachea = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.85, 16), tracheaMat);
    trachea.position.set(0, 0.42, -0.08);
    aortaG.add(trachea);
    for (let r = 0; r < 6; r++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.015, 6, 18), discMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.16 + r * 0.1, -0.08);
      aortaG.add(ring);
    }
    // Primary bronchi splitting into lungs
    for (const side of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.58, 12), tracheaMat);
      br.position.set(side * 0.24, -0.08, -0.06);
      br.rotation.z = side * 1.05;
      aortaG.add(br);
    }
    register(byId('aorta'), aortaG, [aortaMat, tracheaMat], { labelOffsetY: 0.52 });
  } else if (env.id === 'chemistry_chamber') {
    // True sp3 tetrahedral methane CH4 (exact 109.5° bond angles!)
    const center = new THREE.Vector3(0, 1.48, 0);
    const bondLen = 1.18;
    const dirs = [
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0.9428, -0.3333, 0),
      new THREE.Vector3(-0.4714, -0.3333, 0.8165),
      new THREE.Vector3(-0.4714, -0.3333, -0.8165),
    ];

    const cMat = makeMat({ color: 0x334155, roughness: 0.22, metalness: 0.72 });
    const hMat = makeMat({ color: 0xf8fafc, roughness: 0.18, metalness: 0.15 });
    const bondMat = makeMat({ color: 0x94a3b8, roughness: 0.28, metalness: 0.82 });
    const orbitalMat = makeMat({
      color: 0x22d3ee,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });

    // Molecular stand plinth
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.1, 32), makeMat({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 }));
    stand.position.y = 0.05;
    root.add(stand);

    const makeBond = (dir: THREE.Vector3) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, bondLen, 16), bondMat);
      b.position.copy(dir).multiplyScalar(bondLen * 0.5);
      b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      return b;
    };

    const carbonG = new THREE.Group();
    carbonG.position.copy(center);
    carbonG.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), cMat));
    for (const d of dirs) carbonG.add(makeBond(d));
    register(byId('carbon'), carbonG, [cMat], { labelOffsetY: 0.46 });

    const makeHydrogen = (dir: THREE.Vector3) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 18), hMat);
      m.position.copy(dir).multiplyScalar(bondLen);
      return m;
    };

    const h1G = new THREE.Group();
    h1G.position.copy(center);
    h1G.add(makeHydrogen(dirs[0]));
    register(byId('ligand_1'), h1G, [hMat], { labelOffsetY: 0.4 });

    const h2G = new THREE.Group();
    h2G.position.copy(center);
    h2G.add(makeHydrogen(dirs[1]));
    register(byId('ligand_2'), h2G, [hMat], { labelOffsetY: 0.35 });

    const h3G = new THREE.Group();
    h3G.position.copy(center);
    h3G.add(makeHydrogen(dirs[2]), makeHydrogen(dirs[3]));
    register(byId('ligand_3'), h3G, [hMat], { labelOffsetY: 0.35 });

    // Translucent sp3 probability density lobes + electron gimbal ring
    const orbG = new THREE.Group();
    orbG.position.copy(center);
    const lobeProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.18, 0.25),
      new THREE.Vector2(0.32, 0.65),
      new THREE.Vector2(0.28, 1.05),
      new THREE.Vector2(0, 1.32),
    ];
    const lobeGeo = new THREE.LatheGeometry(lobeProfile, 20);
    for (const d of dirs) {
      const lobe = new THREE.Mesh(lobeGeo, orbitalMat);
      lobe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      orbG.add(lobe);
    }
    const gRing1 = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.016, 8, 64), makeMat({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.6 }));
    gRing1.rotation.x = Math.PI / 2;
    const gRing2 = gRing1.clone();
    gRing2.rotation.set(0.7, 0.5, 0);
    orbG.add(gRing1, gRing2);
    register(byId('orbital'), orbG, [orbitalMat], {
      labelOffsetY: 0.55,
      extraAnim: (t) => {
        gRing1.rotation.z = t * 0.4;
        gRing2.rotation.y = t * 0.5;
      },
    });
  } else if (env.id === 'physics_arena') {
    const steel = makeMat({ color: 0x64748b, roughness: 0.28, metalness: 0.85 });
    const brass = makeMat({ color: 0xd4a24c, roughness: 0.22, metalness: 0.92 });
    const dark = makeMat({ color: 0x1e293b, roughness: 0.72, metalness: 0.25 });

    // 1. Grounded A-Frame Gantry supporting the pendulum
    const frameG = new THREE.Group();
    frameG.position.set(-0.95, 0, 0);
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.18), steel);
    crossbar.position.y = 2.65;
    frameG.add(crossbar);
    for (const sx of [-0.82, 0.82]) {
      for (const sz of [-0.48, 0.48]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 2.72, 12), steel);
        leg.position.set(sx, 1.32, sz * 0.5);
        leg.rotation.x = sz > 0 ? -0.18 : 0.18;
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.05, 12), dark);
        foot.position.set(sx, 0.025, sz);
        frameG.add(leg, foot);
      }
    }
    register(byId('frame'), frameG, [steel], { labelOffsetY: 0.48 });

    // 2. Pendulum Pivot & Swinging Brass Bob (always attached!)
    const pendG = new THREE.Group();
    pendG.position.set(-0.95, 2.58, 0); // Pivot anchored directly to crossbar
    const clevis = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 16), brass);
    clevis.rotation.x = Math.PI / 2;
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.65, 8), steel);
    wire.position.y = -0.825;
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.28, 28, 22), brass);
    bob.position.y = -1.72;
    const seam = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.015, 8, 32), dark);
    seam.rotation.x = Math.PI / 2;
    seam.position.y = -1.72;
    pendG.add(clevis, wire, bob, seam);
    register(byId('bob_1'), pendG, [brass], {
      labelOffsetY: 0.15,
      extraAnim: (t) => {
        pendG.rotation.z = Math.sin(t * 2.1) * 0.48;
      },
    });

    // 3. 3-Axis Gimbal Gyroscope
    const gyroG = new THREE.Group();
    gyroG.position.set(1.25, 0, 0);
    const gBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.16, 28), dark);
    gBase.position.y = 0.08;
    const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.62, 16), steel);
    gPost.position.y = 0.45;
    const outerGimbal = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 14, 48), brass);
    outerGimbal.position.y = 1.42;
    const innerGimbal = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.036, 12, 42), steel);
    innerGimbal.position.y = 1.42;
    innerGimbal.rotation.y = Math.PI / 2;
    const flywheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.12, 32),
      makeMat({ color: 0x38bdf8, roughness: 0.25, metalness: 0.85 }),
    );
    flywheel.position.y = 1.42;
    flywheel.rotation.z = Math.PI / 2;
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.08, 12), steel);
    axle.position.y = 1.42;
    axle.rotation.z = Math.PI / 2;
    gyroG.add(gBase, gPost, outerGimbal, innerGimbal, flywheel, axle);
    register(byId('gyro'), gyroG, [brass, steel], {
      labelOffsetY: 0.52,
      extraAnim: (t) => {
        outerGimbal.rotation.y = t * 0.55;
        innerGimbal.rotation.x = Math.sin(t * 1.1) * 0.4;
        flywheel.rotation.x = t * 4.5;
      },
    });

    // 4. Calibrated Air Track & Glider Cart
    const trackG = new THREE.Group();
    trackG.position.set(0.15, 0, 1.15);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.42), steel);
    rail.position.y = 0.28;
    const ruler = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.16),
      makeMat({ map: trackTex(makeRulerTexture(maxAniso)), roughness: 0.5 }),
    );
    ruler.position.set(0, 0.28, 0.215);
    const stopL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.46), dark);
    stopL.position.set(-1.66, 0.35, 0);
    const stopR = stopL.clone();
    stopR.position.x = 1.66;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.48), dark);
    legL.position.set(-1.2, 0.1, 0);
    const legR = legL.clone();
    legR.position.x = 1.2;
    const glider = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.18, 0.48),
      makeMat({ color: 0x3b82f6, roughness: 0.28, metalness: 0.6 }),
    );
    glider.position.y = 0.45;
    trackG.add(rail, ruler, stopL, stopR, legL, legR, glider);
    register(byId('base'), trackG, [steel], {
      labelOffsetY: 0.5,
      extraAnim: (t) => {
        glider.position.x = Math.sin(t * 1.45) * 1.15;
      },
    });
  } else if (env.id === 'math_studio') {
    const stone = makeMat({ color: 0x312e81, roughness: 0.55, metalness: 0.25 });
    const gold = makeMat({ color: 0xfbbf24, roughness: 0.22, metalness: 0.92 });

    // 1. Regular Icosahedron + Gold Wireframe Edges + Vertex Nodes
    const icoG = new THREE.Group();
    const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, 0.22, 24), stone);
    ped1.position.y = 0.11;
    const icoGeo = new THREE.IcosahedronGeometry(0.76, 0);
    const icoMat = makeMat({
      color: 0x7c3aed,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.8,
    });
    const icoCore = new THREE.Group();
    icoCore.position.y = 1.48;
    const icoMesh = new THREE.Mesh(icoGeo, icoMat);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(icoGeo), new THREE.LineBasicMaterial({ color: 0xfde047 }));
    icoCore.add(icoMesh, edges);
    // Vertex node spheres (golden ratio vertices)
    const posAttr = icoGeo.attributes.position;
    const seenV = new Set<string>();
    const nodeGeo = new THREE.SphereGeometry(0.055, 12, 10);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const key = `${vx.toFixed(2)},${vy.toFixed(2)},${vz.toFixed(2)}`;
      if (seenV.has(key)) continue;
      seenV.add(key);
      const dot = new THREE.Mesh(nodeGeo, gold);
      dot.position.set(vx, vy, vz);
      icoCore.add(dot);
    }
    icoG.add(ped1, icoCore);
    register(byId('ico'), icoG, [icoMat, gold], {
      labelOffsetY: 0.54,
      extraAnim: (t) => {
        icoCore.rotation.set(t * 0.35, t * 0.55, 0);
      },
    });

    // 2. Trefoil Torus Knot (2,3)
    const knotG = new THREE.Group();
    knotG.position.set(-2.05, 0, 0.25);
    const ped2 = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 0.22, 24), stone);
    ped2.position.y = 0.11;
    const knotMat = makeMat({ color: 0x06b6d4, roughness: 0.2, metalness: 0.78 });
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.42, 0.13, 96, 18, 2, 3), knotMat);
    knot.position.y = 1.38;
    const ringBase = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.025, 10, 40), gold);
    ringBase.rotation.x = Math.PI / 2;
    ringBase.position.y = 0.24;
    knotG.add(ped2, knot, ringBase);
    register(byId('torus_knot'), knotG, [knotMat, gold], {
      labelOffsetY: 0.52,
      extraAnim: (t) => {
        knot.rotation.set(t * 0.3, t * 0.65, 0);
      },
    });

    // 3. Double-Nappe Conic Section Slicer (showing glowing ellipse!)
    const coneG = new THREE.Group();
    coneG.position.set(2.05, 0, 0.25);
    const ped3 = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 0.22, 24), stone);
    ped3.position.y = 0.11;
    const coneMat = makeMat({
      color: 0xe2e8f0,
      roughness: 0.22,
      metalness: 0.12,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const lowerCone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.05, 32, 1, true), coneMat);
    lowerCone.position.y = 0.745;
    const upperCone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.05, 32, 1, true), coneMat);
    upperCone.position.y = 1.795;
    upperCone.rotation.x = Math.PI;
    const slicePlane = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.02, 1.15),
      makeMat({ color: 0xf43f5e, transparent: true, opacity: 0.35, roughness: 0.2 }),
    );
    slicePlane.position.y = 0.88;
    slicePlane.rotation.z = 0.38;
    const ellipseRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.025, 10, 48),
      makeMat({ color: 0xfde047, emissive: 0xfacc15, emissiveIntensity: 1.0 }),
    );
    ellipseRing.position.set(0.06, 0.88, 0);
    ellipseRing.rotation.set(Math.PI / 2, 0.38, 0);
    ellipseRing.scale.set(1.22, 0.94, 1);
    coneG.add(ped3, lowerCone, upperCone, slicePlane, ellipseRing);
    register(byId('cone_sec'), coneG, [coneMat], { labelOffsetY: 0.56 });
  } else if (env.id === 'engineering_workshop') {
    const castIron = makeMat({ color: 0x334155, roughness: 0.58, metalness: 0.65 });
    const chrome = makeMat({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.94 });
    const titanium = makeMat({ color: 0x94a3b8, roughness: 0.28, metalness: 0.88 });
    const boltMat = makeMat({ color: 0xf59e0b, roughness: 0.25, metalness: 0.9 });

    // 1. Bolted Cast-Iron Bearing Housing + Instanced Hex Bolts
    const housingG = new THREE.Group();
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 1.6), castIron);
    basePlate.position.y = 0.11;
    const pillowL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.15, 0.72), castIron);
    pillowL.position.set(-0.98, 0.78, 0);
    const pillowR = pillowL.clone();
    pillowR.position.x = 0.98;
    const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.38, 24), castIron);
    capL.rotation.z = Math.PI / 2;
    capL.position.set(-0.98, 1.28, 0);
    const capR = capL.clone();
    capR.position.x = 0.98;
    const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 6), boltMat, 8);
    const bDummy = new THREE.Object3D();
    let bi = 0;
    for (const bx of [-1.18, -0.5, 0.5, 1.18]) {
      for (const bz of [-0.62, 0.62]) {
        bDummy.position.set(bx, 0.26, bz);
        bDummy.updateMatrix();
        bolts.setMatrixAt(bi++, bDummy.matrix);
      }
    }
    bolts.instanceMatrix.needsUpdate = true;
    bolts.computeBoundingSphere();
    housingG.add(basePlate, pillowL, pillowR, capL, capR, bolts);
    register(byId('housing'), housingG, [castIron, boltMat], { labelOffsetY: -0.35 });

    // 2. Stepped Chrome Alloy Drive Shaft
    const shaftG = new THREE.Group();
    shaftG.position.set(0, 1.28, 0);
    const mainShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.1, 24), chrome);
    mainShaft.rotation.z = Math.PI / 2;
    const collarL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 24), boltMat);
    collarL.rotation.z = Math.PI / 2;
    collarL.position.x = -0.6;
    const collarR = collarL.clone();
    collarR.position.x = 0.6;
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 24), titanium);
    flange.rotation.z = Math.PI / 2;
    flange.position.x = -1.52;
    shaftG.add(mainShaft, collarL, collarR, flange);
    register(byId('shaft'), shaftG, [chrome], {
      labelOffsetY: 0.45,
      extraAnim: (t) => {
        shaftG.rotation.x = t * 2.2;
      },
    });

    // 3. 14-Blade Axial Turbine Impeller
    const rotorG = new THREE.Group();
    rotorG.position.set(0, 1.28, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.42, 28), titanium);
    hub.rotation.z = Math.PI / 2;
    const bladeCount = 14;
    const bladeGeo = new THREE.BoxGeometry(0.22, 0.56, 0.045);
    const bladeMat = makeMat({ color: 0x38bdf8, roughness: 0.24, metalness: 0.85 });
    for (let i = 0; i < bladeCount; i++) {
      const a = (i / bladeCount) * Math.PI * 2;
      const bladeWrap = new THREE.Group();
      bladeWrap.rotation.x = a;
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.position.y = 0.58;
      blade.rotation.y = 0.42; // Aerodynamic pitch angle
      bladeWrap.add(blade);
      rotorG.add(bladeWrap);
    }
    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.04, 12, 48), chrome);
    shroud.rotation.y = Math.PI / 2;
    rotorG.add(hub, shroud);
    register(byId('rotor'), rotorG, [titanium, bladeMat], {
      labelOffsetY: 0.55,
      extraAnim: (t) => {
        rotorG.rotation.x = t * 2.2;
      },
    });
  } else {
    // Robotics Arena: Full 4-wheel Autonomous Rover + Spinning LiDAR + SLAM Beacon
    const alloy = makeMat({ color: 0x475569, roughness: 0.34, metalness: 0.82 });
    const deckMat = makeMat({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
    const accent = makeMat({ color: 0xf97316, roughness: 0.35, metalness: 0.3 });
    const tireMat = makeMat({ color: 0x111827, roughness: 0.88, metalness: 0.05 });

    // 1. Rover Chassis
    const chassisG = new THREE.Group();
    chassisG.position.set(-0.35, 0, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.38, 1.15), deckMat);
    body.position.y = 0.56;
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.14, 1.24), accent);
    bumper.position.y = 0.44;
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 0.96), alloy);
    topDeck.position.y = 0.78;
    const camBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.68), deckMat);
    camBar.position.set(0.86, 0.64, 0);
    const lensMat = makeMat({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.95, roughness: 0.1 });
    for (const lz of [-0.2, 0.2]) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 16), lensMat);
      lens.rotation.z = Math.PI / 2;
      lens.position.set(0.93, 0.64, lz);
      chassisG.add(lens);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.65, 8), alloy);
    mast.position.set(-0.68, 1.1, 0.32);
    chassisG.add(body, bumper, topDeck, camBar, mast);
    register(byId('chassis'), chassisG, [deckMat, accent], { labelOffsetY: 0.5 });

    // 2. Spinning 360° LiDAR Sensor Turret
    const lidarG = new THREE.Group();
    lidarG.position.set(-0.22, 0.82, 0);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.16, 20), alloy);
    ped.position.y = 0.08;
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.22, 24),
      makeMat({ color: 0x0f172a, roughness: 0.12, metalness: 0.6, emissive: 0x0284c7, emissiveIntensity: 0.35 }),
    );
    visor.position.y = 0.27;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 24), alloy);
    cap.position.y = 0.41;
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 0.27;
    const laser = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 1.85, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.24, side: THREE.DoubleSide }),
    );
    laser.rotation.z = Math.PI / 2;
    laser.position.x = 0.95;
    beamPivot.add(laser);
    lidarG.add(ped, visor, cap, beamPivot);
    register(byId('lidar'), lidarG, [alloy], {
      labelOffsetY: 0.52,
      extraAnim: (t) => {
        beamPivot.rotation.y = t * 2.8;
      },
    });

    // 3. ALL FOUR Articulated Drive Wheels touching y = 0 flush
    const wheelsG = new THREE.Group();
    wheelsG.position.set(-0.35, 0, 0);
    const wheelMeshes: THREE.Mesh[] = [];
    for (const wx of [-0.62, 0.62]) {
      for (const wz of [-0.68, 0.68]) {
        const wGroup = new THREE.Group();
        wGroup.position.set(wx, 0.3, wz);
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 24), tireMat);
        tire.rotation.x = Math.PI / 2;
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.24, 12), accent);
        rim.rotation.x = Math.PI / 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.25), alloy);
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.14), alloy);
        strut.position.set(0, 0.18, wz > 0 ? -0.14 : 0.14);
        wGroup.add(tire, rim, spoke, strut);
        wheelsG.add(wGroup);
        wheelMeshes.push(spoke);
      }
    }
    register(byId('wheel_fl'), wheelsG, [accent, tireMat], {
      labelOffsetY: -0.35,
      extraAnim: (t) => {
        wheelMeshes.forEach((s) => {
          s.rotation.z = -t * 1.4;
        });
      },
    });

    // 4. SLAM Navigation Waypoint Beacon
    const targetG = new THREE.Group();
    targetG.position.set(2.05, 0, -0.95);
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.14, 8), deckMat);
    tBase.position.y = 0.07;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.075, 1.15, 16),
      makeMat({ map: trackTex(makeStripeTexture(maxAniso)), roughness: 0.45 }),
    );
    pole.position.y = 0.7;
    const beaconMat = makeMat({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.9,
      roughness: 0.15,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), beaconMat);
    gem.position.y = 1.48;
    const groundRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.56, 32),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }),
    );
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.015;
    targetG.add(tBase, pole, gem, groundRing);
    register(byId('target'), targetG, [beaconMat], {
      labelOffsetY: 0.45,
      extraAnim: (t) => {
        gem.rotation.y = t * 1.8;
        gem.position.y = 1.48 + Math.sin(t * 2.5) * 0.08;
      },
    });
  }

  const dispose = () => {
    const geometries = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments) {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) geometries.add(mesh.geometry);
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => mats.add(m));
        } else if (mesh.material) {
          mats.add(mesh.material);
        }
      }
    });
    geometries.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return { root, objects, dispose };
}
