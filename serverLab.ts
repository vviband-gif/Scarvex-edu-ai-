import type { Express, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { cleanGeminiError, generateContentResilient } from './serverAiHelper.ts';
import { registerCc0AssetRoutes } from './serverCc0Assets.ts';

const MODEL_PRIMARY = 'gemini-4-hydrogen';

let labAiClient: GoogleGenAI | null = null;

function getLabAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Server AI key is unavailable. Please configure GEMINI_API_KEY in Settings > Secrets.');
  }
  if (!labAiClient) {
    labAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return labAiClient;
}

// Per-IP sliding-window rate limiter (40 req / 60s)
const labRateMap = new Map<string, number[]>();
function checkLabRateLimit(req: Request, res: Response, maxPerMin = 40): boolean {
  const ip = String(req.ip || req.socket?.remoteAddress || 'anon').slice(0, 64);
  const now = Date.now();
  const bucket = (labRateMap.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (bucket.length >= maxPerMin) {
    res.status(429).json({ error: 'Too many 3D Lab AI requests. Please pause a few seconds and retry.' });
    return false;
  }
  bucket.push(now);
  labRateMap.set(ip, bucket);
  if (labRateMap.size > 2000) {
    for (const [k, v] of labRateMap) {
      if (v.every((t) => now - t >= 60_000)) labRateMap.delete(k);
    }
  }
  return true;
}

function safeStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeParseJson<T>(raw: string, fallback: T): T {
  const cleaned = String(raw ?? '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        return JSON.parse(cleaned.slice(first, last + 1)) as T;
      } catch {
        // ignore
      }
    }
    return fallback;
  }
}

// Strict allowlist of predefined experiments & numeric parameter bounds
// Ensures AI Experiment Generator NEVER outputs executable code or out-of-range configs.
interface ParamBound {
  min: number;
  max: number;
  def: number;
}

const EXPERIMENT_ALLOWLIST: Record<
  string,
  { title: string; subject: string; keywords: string[]; params: Record<string, ParamBound> }
> = {
  phys_projectile: {
    title: '3D Projectile Motion & Ballistics',
    subject: 'physics',
    keywords: ['projectile', 'trajectory', 'cannon', 'parabola', 'launch', 'range', 'ballistics'],
    params: {
      velocity: { min: 5, max: 40, def: 22 },
      angle: { min: 10, max: 85, def: 45 },
      gravity: { min: 1.6, max: 24.8, def: 9.81 },
      height: { min: 0, max: 15, def: 1 },
    },
  },
  phys_incline: {
    title: 'Inclined Plane, Newton Laws & Friction',
    subject: 'physics',
    keywords: ['friction', 'incline', 'newton', 'force', 'ramp', 'slope', 'mass'],
    params: {
      mass: { min: 1, max: 25, def: 5 },
      inclineAngle: { min: 5, max: 60, def: 28 },
      frictionMu: { min: 0, max: 1.0, def: 0.25 },
      gravity: { min: 1.6, max: 20, def: 9.81 },
    },
  },
  phys_pendulum: {
    title: 'Simple Pendulum & Harmonic Motion (SHM)',
    subject: 'physics',
    keywords: ['pendulum', 'harmonic', 'shm', 'oscillation', 'period', 'swing'],
    params: {
      length: { min: 0.5, max: 5, def: 2.2 },
      startAngle: { min: 5, max: 60, def: 30 },
      gravity: { min: 1.6, max: 24.8, def: 9.81 },
      damping: { min: 0, max: 0.4, def: 0.03 },
    },
  },
  phys_collision: {
    title: 'Conservation of Momentum & Elastic Collisions',
    subject: 'physics',
    keywords: ['collision', 'momentum', 'elastic', 'inelastic', 'energy', 'conservation', 'cradle'],
    params: {
      mass1: { min: 1, max: 10, def: 3 },
      vel1: { min: 1, max: 12, def: 6 },
      mass2: { min: 1, max: 10, def: 4 },
      restitution: { min: 0, max: 1, def: 1 },
    },
  },
  phys_waves: {
    title: '3D Wave Propagation, Sound & Interference',
    subject: 'physics',
    keywords: ['wave', 'sound', 'frequency', 'wavelength', 'interference', 'amplitude', 'resonance'],
    params: {
      amplitude: { min: 0.2, max: 2.0, def: 0.9 },
      frequency: { min: 0.5, max: 5.0, def: 2.0 },
      wavelength: { min: 1.0, max: 6.0, def: 3.0 },
      interference: { min: 0, max: 1, def: 1 },
    },
  },
  phys_optics: {
    title: 'Optics Bench: Convex Lens, Refraction & Ray Tracing',
    subject: 'physics',
    keywords: ['optics', 'light', 'lens', 'mirror', 'refraction', 'reflection', 'snell', 'ray'],
    params: {
      focalLength: { min: 1.0, max: 4.5, def: 2.2 },
      objectDistance: { min: 1.5, max: 7.5, def: 4.5 },
      refractiveIndex: { min: 1.0, max: 2.4, def: 1.5 },
      lensMode: { min: 0, max: 1, def: 0 },
    },
  },
  phys_em_induction: {
    title: 'Electromagnetic Induction & Magnetic Field Lines',
    subject: 'physics',
    keywords: ['magnet', 'magnetic', 'faraday', 'induction', 'coil', 'flux', 'electricity', 'emf'],
    params: {
      coilTurns: { min: 5, max: 40, def: 18 },
      magnetSpeed: { min: 0.5, max: 5.0, def: 2.2 },
      fieldStrength: { min: 0.2, max: 2.0, def: 1.0 },
    },
  },
  phys_freefall: {
    title: 'Gravity & Air Resistance Free-Fall Drop Tower',
    subject: 'physics',
    keywords: ['gravity', 'free fall', 'drop', 'air resistance', 'drag', 'terminal velocity', 'moon'],
    params: {
      dropHeight: { min: 5, max: 80, def: 35 },
      gravity: { min: 1.62, max: 24.79, def: 9.81 },
      dragCoeff: { min: 0, max: 0.6, def: 0.08 },
      mass: { min: 0.5, max: 20, def: 4 },
    },
  },
  chem_periodic_atom: {
    title: '3D Atomic Structure & Electron Shell Explorer',
    subject: 'chemistry',
    keywords: ['atom', 'periodic', 'electron', 'bohr', 'orbital', 'proton', 'element', 'nucleus'],
    params: {
      atomicNumber: { min: 1, max: 20, def: 6 },
      orbitSpeed: { min: 0.2, max: 3.0, def: 1.0 },
      showOrbitals: { min: 0, max: 1, def: 1 },
    },
  },
  chem_molecules: {
    title: '3D Molecular Geometry & VSEPR Bonding Lab',
    subject: 'chemistry',
    keywords: ['molecule', 'bond', 'water', 'h2o', 'co2', 'methane', 'ammonia', 'benzene', 'nacl', 'vsepr'],
    params: {
      moleculeIndex: { min: 0, max: 5, def: 0 },
      bondScale: { min: 0.7, max: 1.5, def: 1.0 },
      thermalMotion: { min: 0, max: 1.5, def: 0.25 },
    },
  },
  chem_titration_ph: {
    title: 'Safe Acid-Base Titration & pH Scale Lab',
    subject: 'chemistry',
    keywords: ['ph', 'acid', 'base', 'titration', 'neutralization', 'indicator', 'buffer'],
    params: {
      baseVolumeMl: { min: 0, max: 50, def: 18 },
      acidMolarity: { min: 0.05, max: 0.5, def: 0.1 },
      baseMolarity: { min: 0.05, max: 0.5, def: 0.1 },
    },
  },
  chem_gas_laws: {
    title: 'States of Matter & Ideal Gas Law (PV = nRT)',
    subject: 'chemistry',
    keywords: ['gas', 'pressure', 'temperature', 'volume', 'boyle', 'charles', 'matter', 'kinetic'],
    params: {
      temperatureK: { min: 150, max: 650, def: 300 },
      volumeL: { min: 1.0, max: 5.0, def: 2.5 },
      moles: { min: 0.5, max: 3.0, def: 1.0 },
    },
  },
  chem_reactions: {
    title: 'Safe Chemical Reaction & Stoichiometry Visualizer',
    subject: 'chemistry',
    keywords: ['reaction', 'equation', 'balance', 'stoichiometry', 'catalyst', 'synthesis', 'water'],
    params: {
      reactionPreset: { min: 0, max: 2, def: 0 },
      reactionProgress: { min: 0, max: 100, def: 45 },
      temperatureK: { min: 250, max: 550, def: 320 },
    },
  },
  bio_heart_anatomy: {
    title: '3D Human Heart & Circulatory Anatomy Explorer',
    subject: 'biology',
    keywords: ['heart', 'anatomy', 'organ', 'human', 'circulatory', 'blood', 'lungs', 'skeleton'],
    params: {
      heartRateBpm: { min: 45, max: 180, def: 72 },
      explodedView: { min: 0, max: 1, def: 0 },
      oxygenLevel: { min: 70, max: 100, def: 98 },
    },
  },
  bio_cell_3d: {
    title: '3D Eukaryotic Animal & Plant Cell Explorer',
    subject: 'biology',
    keywords: ['cell', 'organelle', 'mitochondria', 'nucleus', 'plant cell', 'animal cell', 'chloroplast'],
    params: {
      cellType: { min: 0, max: 1, def: 0 },
      explodedView: { min: 0, max: 1, def: 0 },
      metabolismRate: { min: 0.5, max: 2.5, def: 1.0 },
    },
  },
  bio_dna_helix: {
    title: '3D DNA Double Helix & Base-Pair Genetics',
    subject: 'biology',
    keywords: ['dna', 'helix', 'genetics', 'gene', 'chromosome', 'base pair', 'replication'],
    params: {
      basePairs: { min: 8, max: 20, def: 14 },
      unzipProgress: { min: 0, max: 1, def: 0 },
      twistSpeed: { min: 0, max: 2, def: 0.6 },
    },
  },
  bio_mitosis: {
    title: 'Cell Division: 3D Mitosis Stage Simulator',
    subject: 'biology',
    keywords: ['mitosis', 'meiosis', 'cell division', 'prophase', 'metaphase', 'anaphase', 'telophase'],
    params: {
      stageProgress: { min: 0, max: 100, def: 35 },
      chromosomePairs: { min: 2, max: 6, def: 4 },
    },
  },
  bio_photosynthesis: {
    title: 'Chloroplast Photosynthesis & Light Energy Lab',
    subject: 'biology',
    keywords: ['photosynthesis', 'chloroplast', 'plant', 'sunlight', 'co2', 'glucose', 'oxygen'],
    params: {
      lightIntensity: { min: 0, max: 100, def: 75 },
      co2Ppm: { min: 100, max: 1000, def: 420 },
      temperatureC: { min: 5, max: 45, def: 25 },
    },
  },
  math_surface_3d: {
    title: '3D Multivariable Surface Plotter z = f(x, y)',
    subject: 'mathematics',
    keywords: ['graph', 'surface', 'function', '3d coordinate', 'plot', 'paraboloid', 'saddle', 'wave'],
    params: {
      functionPreset: { min: 0, max: 3, def: 0 },
      frequency: { min: 0.5, max: 3.0, def: 1.2 },
      amplitude: { min: 0.3, max: 2.2, def: 1.2 },
    },
  },
  math_vectors_3d: {
    title: '3D Vectors, Dot Product & Cross Product Normal',
    subject: 'mathematics',
    keywords: ['vector', 'cross product', 'dot product', 'matrix', 'linear algebra', 'coordinate'],
    params: {
      ax: { min: -4, max: 4, def: 3 },
      ay: { min: -4, max: 4, def: 1.5 },
      bx: { min: -4, max: 4, def: 1 },
      bz: { min: -4, max: 4, def: 3 },
    },
  },
  math_geometry_solids: {
    title: '3D Geometry Solids & Matrix Transformations',
    subject: 'mathematics',
    keywords: ['geometry', 'solid', 'cube', 'icosahedron', 'torus', 'cone', 'volume', 'surface area', 'matrix'],
    params: {
      solidType: { min: 0, max: 4, def: 1 },
      radius: { min: 0.6, max: 2.4, def: 1.4 },
      shearX: { min: -0.8, max: 0.8, def: 0 },
    },
  },
  math_calculus_riemann: {
    title: '3D Calculus: Derivative Tangent & Riemann Volume',
    subject: 'mathematics',
    keywords: ['calculus', 'integral', 'derivative', 'riemann', 'tangent', 'trigonometry', 'area'],
    params: {
      partitions: { min: 4, max: 16, def: 8 },
      probeX: { min: -2.5, max: 2.5, def: 1.0 },
      curvature: { min: 0.3, max: 2.0, def: 1.0 },
    },
  },
  elec_breadboard_arduino: {
    title: 'Virtual Breadboard, Ohm Law & Arduino / ESP32 Lab',
    subject: 'electronics',
    keywords: ['breadboard', 'circuit', 'arduino', 'esp32', 'led', 'resistor', 'ohm', 'electronics', 'sensor', 'lcd'],
    params: {
      supplyVoltage: { min: 3.3, max: 9.0, def: 5.0 },
      resistorOhms: { min: 100, max: 2200, def: 220 },
      obstacleCm: { min: 5, max: 120, def: 45 },
    },
  },
  robo_autonomous_rover: {
    title: '3D Robotics Workbench: Ultrasonic Rover & Servo Arm',
    subject: 'robotics',
    keywords: ['robot', 'robotics', 'rover', 'servo', 'arm', 'ultrasonic', 'motor', 'autonomous', 'arduino'],
    params: {
      servoAngle: { min: 0, max: 180, def: 65 },
      obstacleCm: { min: 5, max: 120, def: 40 },
      motorPower: { min: 0, max: 100, def: 65 },
    },
  },
  astro_solar_system: {
    title: '3D Solar System & Keplerian Orbital Mechanics',
    subject: 'astronomy',
    keywords: ['solar system', 'planet', 'orbit', 'kepler', 'astronomy', 'earth', 'mars', 'saturn', 'satellite'],
    params: {
      timeScale: { min: 0.2, max: 4.0, def: 1.0 },
      showOrbits: { min: 0, max: 1, def: 1 },
      eccentricityBoost: { min: 0, max: 0.5, def: 0.08 },
    },
  },
  astro_black_hole: {
    title: 'Black Hole Accretion Disk & Gravitational Lensing',
    subject: 'astronomy',
    keywords: ['black hole', 'galaxy', 'star', 'gravity well', 'event horizon', 'accretion', 'space'],
    params: {
      solarMasses: { min: 3, max: 50, def: 12 },
      spinRate: { min: 0.2, max: 3.0, def: 1.4 },
      diskLuminosity: { min: 0.4, max: 2.0, def: 1.2 },
    },
  },
  astro_moon_phases: {
    title: 'Earth-Moon-Sun Phases & Eclipse Simulator',
    subject: 'astronomy',
    keywords: ['moon', 'phase', 'eclipse', 'lunar', 'solar', 'tide', 'orbit'],
    params: {
      lunarDay: { min: 0, max: 29.5, def: 7.4 },
      orbitalTiltDeg: { min: 0, max: 15, def: 5.1 },
    },
  },
  eng_truss_bridge: {
    title: 'Civil Engineering: 3D Truss Bridge Load & Stress',
    subject: 'engineering',
    keywords: ['bridge', 'truss', 'stress', 'load', 'civil', 'engineering', 'structure', 'beam'],
    params: {
      loadKn: { min: 10, max: 200, def: 75 },
      spanMeters: { min: 10, max: 40, def: 20 },
      materialModulus: { min: 70, max: 210, def: 200 },
    },
  },
  eng_gear_train: {
    title: 'Mechanical Engineering: 3D Gear Ratio & Torque Lab',
    subject: 'engineering',
    keywords: ['gear', 'torque', 'mechanical', 'rpm', 'machine', 'pulley', 'ratio'],
    params: {
      driveRpm: { min: 10, max: 120, def: 45 },
      driveTeeth: { min: 8, max: 24, def: 12 },
      drivenTeeth: { min: 12, max: 36, def: 24 },
    },
  },
  eng_wind_turbine: {
    title: 'Renewable Energy: 3D Wind Turbine Aerodynamics',
    subject: 'engineering',
    keywords: ['wind', 'turbine', 'renewable', 'energy', 'generator', 'aerodynamics', 'power'],
    params: {
      windSpeedMs: { min: 2, max: 22, def: 10 },
      bladeLengthM: { min: 15, max: 60, def: 35 },
      pitchDeg: { min: 0, max: 35, def: 12 },
    },
  },
  env_earth_layers: {
    title: 'Earth Geology Cutaway: Crust, Mantle & Core',
    subject: 'environmental',
    keywords: ['earth', 'geology', 'core', 'mantle', 'crust', 'volcano', 'tectonic', 'environment'],
    params: {
      cutawayAngle: { min: 30, max: 180, def: 90 },
      convectionSpeed: { min: 0.2, max: 2.5, def: 1.0 },
    },
  },
  env_water_cycle: {
    title: 'Climate & Hydrologic Water Cycle 3D Basin',
    subject: 'environmental',
    keywords: ['water cycle', 'climate', 'evaporation', 'rain', 'ecosystem', 'environment', 'carbon'],
    params: {
      solarHeat: { min: 10, max: 100, def: 65 },
      vegetationCover: { min: 10, max: 100, def: 70 },
    },
  },
  cs_sorting_3d: {
    title: '3D Sorting Algorithm Tower Visualizer',
    subject: 'computer_science',
    keywords: ['sort', 'algorithm', 'bubble', 'quick', 'data structure', 'computer science', 'array'],
    params: {
      arraySize: { min: 6, max: 18, def: 12 },
      algorithmType: { min: 0, max: 2, def: 0 },
      stepRate: { min: 0.5, max: 4.0, def: 1.5 },
    },
  },
  cs_pathfinding_3d: {
    title: '3D Grid Graph & Shortest Path Explorer (BFS/A*)',
    subject: 'computer_science',
    keywords: ['pathfinding', 'graph', 'a*', 'dijkstra', 'bfs', 'tree', 'network', 'computer science'],
    params: {
      obstacleDensity: { min: 10, max: 45, def: 22 },
      heuristicWeight: { min: 0, max: 2, def: 1 },
    },
  },
};

const VALID_EXPERIMENT_IDS = Object.keys(EXPERIMENT_ALLOWLIST);

function pickFallbackExperimentId(prompt: string): string {
  const lower = prompt.toLowerCase();
  let bestId = 'phys_projectile';
  let bestScore = 0;
  for (const [id, info] of Object.entries(EXPERIMENT_ALLOWLIST)) {
    let score = 0;
    for (const kw of info.keywords) {
      if (lower.includes(kw)) score += kw.length > 5 ? 3 : 2;
    }
    if (lower.includes(info.subject)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

function clampParamsForExperiment(
  experimentId: string,
  rawParams: Record<string, unknown> | undefined,
): Record<string, number> {
  const entry = EXPERIMENT_ALLOWLIST[experimentId];
  const clamped: Record<string, number> = {};
  if (!entry) return clamped;
  for (const [key, bound] of Object.entries(entry.params)) {
    const raw = rawParams ? Number(rawParams[key]) : NaN;
    if (Number.isFinite(raw)) {
      clamped[key] = Math.round(Math.min(bound.max, Math.max(bound.min, raw)) * 100) / 100;
    } else {
      clamped[key] = bound.def;
    }
  }
  return clamped;
}

async function attachOptionalAuth(req: Request): Promise<string | null> {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const user = await verifyFirebaseIdToken(token);
  return user?.uid ?? null;
}

export function registerLabRoutes(app: Express): void {
  // Register official CC0 3D asset catalog & allowlisted proxy routes
  registerCc0AssetRoutes(app);
  // 1. SCARVEX AI LAB ASSISTANT — strictly grounded in live experiment parameters & computed telemetry
  app.post('/api/lab/assistant', async (req: Request, res: Response) => {
    if (!checkLabRateLimit(req, res, 45)) return;
    try {
      await attachOptionalAuth(req);
      const experimentId = safeStr(req.body?.experimentId, 64);
      const experimentTitle = safeStr(req.body?.experimentTitle, 160) || '3D Science Experiment';
      const subject = safeStr(req.body?.subject, 48) || 'physics';
      const formula = safeStr(req.body?.formula, 300);
      const theorySummary = safeStr(req.body?.theorySummary, 1600);
      const action = safeStr(req.body?.action, 48) || 'chat';
      const question = safeStr(req.body?.question, 1500);
      const studentClass = safeStr(req.body?.studentClass, 60) || 'High School';
      const params =
        req.body?.params && typeof req.body.params === 'object' ? req.body.params : {};
      const telemetry = Array.isArray(req.body?.telemetry) ? req.body.telemetry.slice(0, 12) : [];
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
      const circuitCode = safeStr(req.body?.circuitCode, 2500);

      if (!question && action === 'chat') {
        res.status(400).json({ error: 'Ask a question or choose a lab assistant action.' });
        return;
      }

      const telemetryLines = telemetry
        .map((m: { label?: unknown; value?: unknown; unit?: unknown }) =>
          `- ${safeStr(m?.label, 60)}: ${safeStr(String(m?.value ?? ''), 60)} ${safeStr(m?.unit, 20)}`.trim(),
        )
        .join('\n');

      const actionDirectives: Record<string, string> = {
        explain: 'Explain the scientific principle behind this 3D simulation clearly using the exact current parameter values and measured readouts.',
        guide: 'Provide a concise 5-step practical laboratory procedure telling the student what parameters to vary next and what pattern to observe.',
        formula: 'Break down the governing mathematical equations step-by-step and substitute the exact current parameter values to verify the live readout.',
        hypothesis: 'Help the student formulate a clear testable hypothesis ("If we change X, then Y will...") and an experimental control plan.',
        interpret: 'Analyze the live simulation telemetry, explain any anomalies or warnings, and compare theoretical predictions with the simulated values.',
        mistakes: 'Highlight 4 common student laboratory mistakes for this exact experiment and how to avoid them.',
        viva: 'Generate 4 realistic practical exam viva questions with concise model answers grounded in this experiment.',
        quiz: 'Ask 1 sharp diagnostic concept-check question based on the student’s current settings, with 4 labeled options (A-D) and a spoiler-free hint.',
        chat: `Answer the student's question accurately using the live lab state: "${question}"`,
      };

      const directive = actionDirectives[action] || actionDirectives.chat;

      const historyText = history
        .map((h: { role?: string; content?: string }) =>
          `${h.role === 'assistant' ? 'Lab Assistant' : 'Student'}: ${safeStr(h.content, 600)}`,
        )
        .join('\n');

      const prompt = `You are SCARVEX AI LAB ASSISTANT — a rigorous, encouraging virtual science laboratory mentor for ${studentClass} students.

SAFETY & ACCURACY RULES:
1. NEVER invent simulation readings that are not present in the LIVE TELEMETRY below.
2. NEVER provide hazardous chemical synthesis, explosive/toxic recipes, or dangerous high-voltage mains wiring instructions. Keep all chemistry and electronics strictly educational and low-voltage safe.
3. Reference the student's EXACT current parameters and telemetry numbers when explaining what is happening.

CURRENT EXPERIMENT STATE:
- Experiment: ${experimentTitle} (${experimentId || subject})
- Subject: ${subject}
- Core Formula: ${formula || 'Standard physical/scientific law'}
- Theory Context: ${theorySummary || 'Interactive 3D scientific simulation'}
- Current Parameters: ${JSON.stringify(params).slice(0, 1200)}
- Live Measured Telemetry:
${telemetryLines || '- No telemetry readings supplied yet.'}
${circuitCode ? `- Active Arduino/Circuit Sketch:\n\`\`\`cpp\n${circuitCode}\n\`\`\`` : ''}

${historyText ? `RECENT CONVERSATION:\n${historyText}\n` : ''}
TASK:
${directive}
${question && action !== 'chat' ? `\nAdditional student note: ${question}` : ''}`;

      const ai = getLabAi();
      const response = await generateContentResilient(ai, {
        model: MODEL_PRIMARY,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({ error: 'AI Lab Assistant returned an empty response.' });
        return;
      }

      res.json({ reply, model: MODEL_PRIMARY });
    } catch (err) {
      console.error('[/api/lab/assistant]', err);
      res.status(503).json({
        error: cleanGeminiError(err, 'AI Lab Assistant is briefly unavailable.'),
      });
    }
  });

  // 2. AI EXPERIMENT GENERATOR — maps natural language strictly onto allowlisted 3D experiments + clamped parameters
  app.post('/api/lab/generate-experiment', async (req: Request, res: Response) => {
    if (!checkLabRateLimit(req, res, 30)) return;
    try {
      await attachOptionalAuth(req);
      const userPrompt = safeStr(req.body?.prompt, 600);
      if (!userPrompt) {
        res.status(400).json({ error: 'Describe the 3D experiment you want to launch.' });
        return;
      }

      const catalogMenu = Object.entries(EXPERIMENT_ALLOWLIST)
        .map(([id, item]) => {
          const pDesc = Object.entries(item.params)
            .map(([k, b]) => `${k}[${b.min}..${b.max}, default=${b.def}]`)
            .join(', ');
          return `- ${id} (${item.subject}): ${item.title} | params: ${pDesc}`;
        })
        .join('\n');

      const prompt = `You are SCARVEX AI Experiment Generator.
A student asked: "${userPrompt}"

Select the SINGLE BEST matching experimentId strictly from the allowlisted catalog below, and configure safe numeric initial parameters (within each parameter's [min..max] bounds) that match the student's request (for example, Mars gravity = 3.72, Moon gravity = 1.62, 60 degrees angle = 60, etc.).
SAFETY RULE: If the prompt asks for dangerous explosives, toxic chemical synthesis, or hazardous electrical setups, refuse hazardous content and instead map to a safe educational simulation explaining safety.

ALLOWLISTED 3D EXPERIMENT CATALOG:
${catalogMenu}

Return strict JSON matching the schema.`;

      const ai = getLabAi();
      const response = await generateContentResilient(ai, {
        model: MODEL_PRIMARY,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              experimentId: { type: Type.STRING },
              customTitle: { type: Type.STRING },
              explanation: { type: Type.STRING },
              learningObjective: { type: Type.STRING },
              parameterPairs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: { type: Type.STRING },
                    value: { type: Type.NUMBER },
                  },
                  required: ['key', 'value'],
                },
              },
              guidedSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
              safetyNotice: { type: Type.STRING },
            },
            required: ['experimentId', 'customTitle', 'explanation', 'learningObjective', 'parameterPairs', 'guidedSteps'],
          },
        },
      });

      const parsed = safeParseJson<{
        experimentId?: string;
        customTitle?: string;
        explanation?: string;
        learningObjective?: string;
        parameterPairs?: Array<{ key?: string; value?: number }>;
        guidedSteps?: string[];
        safetyNotice?: string;
      }>(response.text ?? '', {});

      const chosenId =
        parsed.experimentId && VALID_EXPERIMENT_IDS.includes(parsed.experimentId)
          ? parsed.experimentId
          : pickFallbackExperimentId(userPrompt);

      const rawMap: Record<string, unknown> = {};
      if (Array.isArray(parsed.parameterPairs)) {
        for (const pair of parsed.parameterPairs) {
          if (pair && typeof pair.key === 'string') {
            rawMap[pair.key] = pair.value;
          }
        }
      }
      const validatedParams = clampParamsForExperiment(chosenId, rawMap);
      const entry = EXPERIMENT_ALLOWLIST[chosenId];

      res.json({
        experimentId: chosenId,
        subject: entry.subject,
        customTitle: safeStr(parsed.customTitle, 140) || entry.title,
        explanation:
          safeStr(parsed.explanation, 500) ||
          `Configured ${entry.title} with parameters tailored to your request.`,
        learningObjective:
          safeStr(parsed.learningObjective, 300) ||
          `Investigate ${entry.title} interactively in 3D.`,
        params: validatedParams,
        guidedSteps: (Array.isArray(parsed.guidedSteps) ? parsed.guidedSteps : [])
          .map((s) => safeStr(s, 240))
          .filter(Boolean)
          .slice(0, 6),
        safetyNotice: safeStr(parsed.safetyNotice, 240) || undefined,
      });
    } catch (err) {
      console.error('[/api/lab/generate-experiment]', err);
      res.status(503).json({
        error: cleanGeminiError(err, 'Unable to generate 3D experiment right now.'),
      });
    }
  });

  // 3. AUTO-DRAFT PRACTICAL LAB REPORT — grounded strictly in real measured values
  app.post('/api/lab/report', async (req: Request, res: Response) => {
    if (!checkLabRateLimit(req, res, 25)) return;
    try {
      await attachOptionalAuth(req);
      const experimentName = safeStr(req.body?.experimentName, 160) || '3D Lab Practical';
      const subject = safeStr(req.body?.subject, 48) || 'physics';
      const objective = safeStr(req.body?.objective, 500);
      const formula = safeStr(req.body?.formula, 300);
      const params = req.body?.params && typeof req.body.params === 'object' ? req.body.params : {};
      const telemetry = Array.isArray(req.body?.telemetry) ? req.body.telemetry.slice(0, 12) : [];
      const studentNotes = safeStr(req.body?.studentNotes, 1200);

      const prompt = `Draft a crisp, publication-grade school/college practical laboratory report strictly grounded in the student's actual 3D simulation measurements.
Experiment: ${experimentName} (${subject})
Objective: ${objective}
Formula: ${formula}
Recorded Parameters: ${JSON.stringify(params).slice(0, 1000)}
Measured Simulation Telemetry: ${JSON.stringify(telemetry).slice(0, 1400)}
Student Notes: ${studentNotes || 'None'}

NEVER fabricate different measurements than those provided above. Return strict JSON.`;

      const ai = getLabAi();
      const response = await generateContentResilient(ai, {
        model: MODEL_PRIMARY,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              theory: { type: Type.STRING },
              procedure: { type: Type.ARRAY, items: { type: Type.STRING } },
              observations: { type: Type.ARRAY, items: { type: Type.STRING } },
              calculations: { type: Type.STRING },
              result: { type: Type.STRING },
              conclusion: { type: Type.STRING },
              vivaNotes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['question', 'answer'],
                },
              },
            },
            required: ['theory', 'procedure', 'observations', 'calculations', 'result', 'conclusion', 'vivaNotes'],
          },
        },
      });

      const parsed = safeParseJson<Record<string, unknown>>(response.text ?? '', {});
      res.json(parsed);
    } catch (err) {
      console.error('[/api/lab/report]', err);
      res.status(503).json({
        error: cleanGeminiError(err, 'Unable to draft practical report right now.'),
      });
    }
  });
}
