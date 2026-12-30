import type express from 'express';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { loadSculta, type ScultaEngine } from 'sculta-3d';
import { parseAiJsonSafe } from './serverAiHelper.ts';
import { sanitizeErrorForClient } from './serverSecurity.ts';
import { trackApiRequest, trackRateLimitBlock } from './serverAdmin.ts';

const execFileAsync = promisify(execFile);

const NEON_MODEL = 'gemini-4-neon';
const NEON_FALLBACK_CHAIN = [NEON_MODEL, 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;

let cachedAi: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

let cachedSculta: Promise<ScultaEngine> | null = null;
function getSculta(): Promise<ScultaEngine> {
  if (!cachedSculta) cachedSculta = loadSculta();
  return cachedSculta;
}

let cachedBlenderAvailable: boolean | null = null;
async function checkBlenderBinary(): Promise<boolean> {
  if (cachedBlenderAvailable !== null) return cachedBlenderAvailable;
  try {
    await execFileAsync('blender', ['--version'], { timeout: 2000 });
    cachedBlenderAvailable = true;
  } catch {
    cachedBlenderAvailable = false;
  }
  return cachedBlenderAvailable;
}

const rateBuckets = new Map<string, number[]>();
function checkRate(req: express.Request, maxPerMin = 30): boolean {
  const ip = (req.ip || req.socket.remoteAddress || 'anon').slice(0, 64);
  const now = Date.now();
  const prev = (rateBuckets.get(ip) || []).filter((t) => now - t < 60_000);
  if (prev.length >= maxPerMin) {
    rateBuckets.set(ip, prev);
    trackRateLimitBlock('model_library');
    return false;
  }
  prev.push(now);
  rateBuckets.set(ip, prev);
  if (rateBuckets.size > 4000) {
    for (const [k, v] of rateBuckets) {
      if (v.length === 0 || now - v[v.length - 1] > 120_000) rateBuckets.delete(k);
    }
  }
  return true;
}

const cooldowns = new Map<string, number>();
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runNeonOrchestratedText(opts: {
  prompt: string;
  systemInstruction: string;
  thinkingLevel?: 'low' | 'medium' | 'high' | 'xhigh';
  maxOutputTokens?: number;
  preferPaidNeonFirst?: boolean;
}): Promise<{ text: string; model: string }> {
  const ai = getAiClient();
  if (!ai) {
    throw new Error('Server AI orchestration unavailable.');
  }

  const now = Date.now();
  // Try gemini-4-neon first when not in cooldown; otherwise go straight to fast failover
  const neonHot = (cooldowns.get(NEON_MODEL) || 0) <= now;
  const order =
    opts.preferPaidNeonFirst !== false && neonHot
      ? NEON_FALLBACK_CHAIN
      : (['gemini-3.5-flash-lite', 'gemini-4-hydrogen', NEON_MODEL] as const);

  const mapThinking = (lvl?: string): ThinkingLevel => {
    if (lvl === 'low') return ThinkingLevel.LOW;
    if (lvl === 'high' || lvl === 'xhigh') return ThinkingLevel.HIGH;
    return ThinkingLevel.MEDIUM;
  };

  let lastErr: unknown = null;
  for (const model of order) {
    if ((cooldowns.get(model) || 0) > Date.now() && model !== 'gemini-3.5-flash-lite') {
      continue;
    }
    try {
      const isGemini4 = model.startsWith('gemini-4-');
      const resp = await withTimeout(
        ai.models.generateContent({
          model,
          contents: opts.prompt,
          config: {
            systemInstruction: opts.systemInstruction,
            maxOutputTokens: opts.maxOutputTokens ?? 2048,
            ...(isGemini4 ? { thinkingConfig: { thinkingLevel: mapThinking(opts.thinkingLevel) } } : {}),
          },
        }),
        model === 'gemini-3.5-flash-lite' ? 12_000 : 14_000,
        model,
      );
      const text = (resp.text ?? '').trim();
      if (text) return { text, model };
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
      // Paid-only / 404 / 429 cooldown so requests remain fast and responsive
      if (
        status === 404 ||
        status === 403 ||
        status === 429 ||
        msg.includes('not found') ||
        msg.includes('quota') ||
        msg.includes('resource_exhausted') ||
        msg.includes('free tier') ||
        msg.includes('paid')
      ) {
        cooldowns.set(model, Date.now() + 10 * 60_000);
      } else if (msg.includes('timeout')) {
        cooldowns.set(model, Date.now() + 60_000);
      }
      console.info(`[ModelLibrary Orchestrator] ${model} (${status || 'fallback'}), switching...`);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Orchestration models unavailable.');
}

function buildFallbackBpyScript(modelName: string, parts: string[], slug: string): string {
  const safeParts = parts.length ? parts : ['primary_body', 'core_assembly', 'support_base'];
  const partBlocks = safeParts
    .slice(0, 10)
    .map((p, idx) => {
      const cleanName = p.replace(/[^a-zA-Z0-9_]/g, '_') || `part_${idx + 1}`;
      const z = (idx * 0.45).toFixed(2);
      const hue = ((idx * 47) % 360) / 360;
      const r = (0.35 + 0.5 * Math.abs(Math.sin(hue * 6.28))).toFixed(2);
      const g = (0.38 + 0.45 * Math.abs(Math.sin(hue * 6.28 + 2.1))).toFixed(2);
      const b = (0.45 + 0.45 * Math.abs(Math.sin(hue * 6.28 + 4.2))).toFixed(2);
      return `
# Component ${idx + 1}: ${cleanName}
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=${Math.max(0.28, 0.9 - idx * 0.08).toFixed(2)}, depth=0.38, location=(0, 0, ${z}))
obj = bpy.context.active_object
obj.name = "${cleanName}"
obj.data.materials.append(make_pbr_mat("${cleanName}_mat", (${r}, ${g}, ${b}, 1.0), metallic=${idx % 2 === 0 ? '0.85' : '0.25'}, roughness=${idx % 2 === 0 ? '0.24' : '0.42'}))
bpy.ops.object.modifier_add(type='BEVEL')
obj.modifiers["Bevel"].width = 0.025
obj.modifiers["Bevel"].segments = 3
bpy.ops.object.shade_smooth()
col.objects.link(obj)
bpy.context.scene.collection.objects.unlink(obj)`;
    })
    .join('\n');

  return `"""
SCARVEX EDU AI — Headless Blender Production Script
Model: ${modelName}
Dual-Asset Output: ./${slug}.blend + ./${slug}.glb
Run: blender --background --python ${slug}.py
"""
import bpy
import os

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

col = bpy.data.collections.new("${slug}_assembly")
scene.collection.children.link(col)

def make_pbr_mat(name, rgba, metallic=0.3, roughness=0.4):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat
${partBlocks}

# Studio 3-point lighting rig
for lname, loc, energy, size in [
    ("Key_Light", (4.5, -4.5, 5.5), 420, 3.0),
    ("Fill_Light", (-4.5, -2.5, 3.0), 160, 4.0),
    ("Rim_Light", (-2.0, 5.0, 4.5), 260, 2.5),
]:
    bpy.ops.object.light_add(type='AREA', location=loc)
    l = bpy.context.active_object
    l.name = lname
    l.data.energy = energy
    l.data.size = size

bpy.ops.object.camera_add(location=(4.2, -4.2, 3.2), rotation=(1.12, 0, 0.78))
scene.camera = bpy.context.active_object

out_dir = os.path.dirname(os.path.abspath(__file__)) or "."
blend_path = os.path.join(out_dir, "${slug}.blend")
glb_path = os.path.join(out_dir, "${slug}.glb")

bpy.ops.wm.save_as_mainfile(filepath=blend_path)
bpy.ops.export_scene.gltf(
    filepath=glb_path,
    export_format='GLB',
    export_apply=True,
    export_materials='EXPORT',
    export_yup=True,
)
print(f"Exported: {blend_path} and {glb_path}")
`;
}

const STANDALONE_WORKER_PY = `#!/usr/bin/env python3
"""
SCARVEX EDU AI — External Headless Blender Production Worker
Requirements: Blender 4.x installed on Linux/Windows/macOS VM.
Usage:
  python scarvex_blender_worker.py --script model.py --out-dir ./output
"""
import argparse
import json
import os
import subprocess
import sys

def run_job(script_path: str, out_dir: str) -> dict:
    os.makedirs(out_dir, exist_ok=True)
    cmd = ["blender", "--background", "--python", script_path]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    return {
        "ok": proc.returncode == 0,
        "returncode": proc.returncode,
        "stdout_tail": proc.stdout[-2000:],
        "stderr_tail": proc.stderr[-2000:],
    }

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--script", required=True)
    p.add_argument("--out-dir", default="./scarvex_exports")
    args = p.parse_args()
    result = run_job(args.script, args.out_dir)
    print(json.dumps(result, indent=2))
    sys.exit(0 if result["ok"] else 1)
`;

function buildHeuristicAnalysis(
  fileName: string,
  meshes: Array<{
    meshName: string;
    vertices: number;
    triangles: number;
    materialName: string;
    dimensions: [number, number, number];
  }>,
) {
  const cleanName = fileName
    .replace(/\.(glb|gltf|obj|stl|fbx)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const joined = `${cleanName} ${meshes.map((m) => m.meshName).join(' ')}`.toLowerCase();

  let discipline = 'mechanical_eng';
  let category = 'Uploaded 3D Assembly';
  let simulationArchetype = 'mechanical_rotation';
  let isRealPhysics = false;
  let envPreset: 'studio' | 'day' | 'dark' = 'studio';

  if (/heart|brain|lung|skull|bone|organ|cell|dna|anatomy|eye|tooth|kidney/.test(joined)) {
    discipline = 'biology_anatomy';
    category = 'Biological / Anatomical Model';
    simulationArchetype = 'biological_pulse';
    envPreset = 'dark';
  } else if (/engine|piston|crank|valve|cylinder|combustion/.test(joined)) {
    discipline = 'mechanical_eng';
    category = 'Reciprocating Engine / Powertrain';
    simulationArchetype = 'engine_reciprocating';
    isRealPhysics = true;
  } else if (/robot|arm|servo|gripper|drone|rover|lidar|joint/.test(joined)) {
    discipline = 'robotics_automation';
    category = 'Robotics & Mechatronics';
    simulationArchetype = 'robotics_articulation';
    isRealPhysics = true;
  } else if (/pcb|arduino|esp32|chip|cpu|sensor|circuit|board|relay/.test(joined)) {
    discipline = 'electrical_electronics';
    category = 'Electronic Hardware & PCB';
    simulationArchetype = 'electronics_signal_flow';
  } else if (/planet|earth|mars|saturn|solar|rocket|satellite|telescope|iss|orbit/.test(joined)) {
    discipline = 'astronomy_space';
    category = 'Space & Orbital System';
    simulationArchetype = 'orbital_mechanics';
    isRealPhysics = true;
    envPreset = 'dark';
  } else if (/bridge|house|building|tower|dam|arch|column|beam|stadium/.test(joined)) {
    discipline = 'civil_architecture';
    category = 'Architectural / Civil Structure';
    simulationArchetype = 'structural_load';
    envPreset = 'day';
  } else if (/molecule|atom|crystal|flask|beaker|helix|lattice/.test(joined)) {
    discipline = 'chemistry';
    category = 'Molecular / Chemical Structure';
    simulationArchetype = 'mechanical_rotation';
  }

  const totalParts = Math.min(meshes.length, 24);
  const parts = meshes.slice(0, 24).map((m, i) => {
    const label = m.meshName
      .replace(/[_.-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || `Component ${i + 1}`;
    const prettyLabel = label.charAt(0).toUpperCase() + label.slice(1);
    const dims = `${m.dimensions[0].toFixed(2)}×${m.dimensions[1].toFixed(2)}×${m.dimensions[2].toFixed(2)}`;
    const neighbors = meshes
      .filter((other) => other.meshName !== m.meshName)
      .slice(0, 2)
      .map((n) => n.meshName);
    return {
      meshName: m.meshName,
      label: prettyLabel,
      description: `Mesh sub-component containing ${m.triangles.toLocaleString()} triangles (${dims} normalized units).`,
      function: `Contributes structural form and operational function to ${cleanName || 'this 3D assembly'}.`,
      connections: neighbors,
      materialNote: m.materialName || 'Standard PBR material',
    };
  });

  return {
    identifiedName: cleanName ? cleanName.charAt(0).toUpperCase() + cleanName.slice(1) : 'Uploaded 3D Model',
    category,
    discipline,
    confidenceLabel: 'Geometric Heuristic Analysis (Instant Local)',
    purpose: `Interactive inspection and part-by-part structural study of ${cleanName || 'this uploaded 3D asset'} (${totalParts} identified mesh components).`,
    workingPrinciple: `Each separated mesh component is indexed for exploded view, cutaway inspection, isolation, and ${simulationArchetype.replace(/_/g, ' ')} visualization.`,
    simulationArchetype,
    isRealPhysics,
    physicsDisclosure: isRealPhysics
      ? 'Kinematic motion approximates real mechanical/orbital principles.'
      : 'Educational procedural animation highlighting component relationships.',
    environmentPreset: envPreset,
    parts,
    modelUsed: 'local-geometry-analyzer',
    source: 'local_heuristic' as const,
  };
}

export function registerModelLibraryRoutes(app: express.Express): void {
  // Honest runtime engine status (never pretends unavailable backends are live)
  app.get('/api/model-library/status', async (_req, res) => {
    const [blenderBin, scultaOk] = await Promise.all([
      checkBlenderBinary(),
      getSculta().then(() => true).catch(() => false),
    ]);
    const remoteBlender = Boolean((process.env.BLENDER_WORKER_URL || '').trim());
    const trellisUrl = Boolean((process.env.TRELLIS_BACKEND_URL || process.env.TRELLIS_WORKER_URL || '').trim());
    const aiKey = Boolean(getAiClient());

    res.json({
      orchestrator: {
        preferredModel: NEON_MODEL,
        activeFallbackChain: Array.from(NEON_FALLBACK_CHAIN),
        serverKeyConfigured: aiKey,
        note: aiKey
          ? 'Gemini 4 Neon orchestration configured server-side (text-only: specs, bpy scripts, QA) with automatic failover to fast available tier.'
          : 'No server AI key detected; local Sculta WASM generation & geometric inspection remain active keyless.',
      },
      scultaWasm: {
        available: scultaOk,
        version: '0.6.0',
        keylessLocal: true,
      },
      blenderWorker: {
        available: blenderBin || remoteBlender,
        mode: blenderBin ? 'local_binary' : remoteBlender ? 'remote_worker' : 'offline_script_export',
        note: blenderBin
          ? 'Headless Blender binary detected locally.'
          : remoteBlender
            ? 'Remote headless Blender worker URL configured.'
            : 'Headless Blender is not installed in this container. Downloadable bpy scripts + standalone worker script are generated for external VM execution.',
      },
      hostedImageTo3d: {
        available: trellisUrl,
        provider: 'Hosted TRELLIS.2 / External Image-to-3D Adapter',
        note: trellisUrl
          ? 'External hosted 3D adapter configured.'
          : 'Optional adapter not connected. Parametric Sculta-3D WASM and procedural bpy scripts remain available with zero API keys.',
      },
    });
  });

  // Download standalone headless Blender worker script
  app.get('/api/model-library/worker-script', (_req, res) => {
    res.setHeader('Content-Type', 'text/x-python; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="scarvex_blender_worker.py"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(STANDALONE_WORKER_PY);
  });

  // Gemini 4 Neon: Generate modeling spec JSON + executable bpy script + educational metadata
  app.post('/api/model-library/generate-bpy', async (req, res) => {
    trackApiRequest(true);
    if (!checkRate(req, 20)) {
      res.status(429).json({ error: 'Rate limit reached. Please pause a few seconds.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 140) : '';
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim().slice(0, 60) : 'engineering';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 80) : '';
    const parts: string[] = Array.isArray(req.body?.parts)
      ? req.body.parts.slice(0, 12).map((p: unknown) => String(p || '').slice(0, 60)).filter(Boolean)
      : [];
    const thinkingLevel =
      req.body?.thinkingLevel === 'low' ||
      req.body?.thinkingLevel === 'high' ||
      req.body?.thinkingLevel === 'xhigh'
        ? req.body.thinkingLevel
        : 'medium';

    if (!name) {
      res.status(400).json({ error: 'Model name is required.' });
      return;
    }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'scarvex_model';

    const sys = [
      'You are SCARVEX Blender Production Architect (Gemini 4 Neon orchestration role).',
      'Return STRICT JSON ONLY with keys: "spec" (object with summary, dimensions_m, materials[], animations[]), "bpyScript" (complete runnable headless Blender 4.x Python script that builds named parts, PBR Principled BSDF materials, 3-point lighting, camera, saves .blend AND exports .glb), "learningObjectives" (string[3]), and "qaNotes" (string[3]).',
      'Do NOT include markdown fences around the JSON.',
    ].join('\n');

    const prompt = `Model: ${name}\nDiscipline: ${subject}\nCategory: ${category}\nExpected named parts: ${parts.join(', ') || 'primary_body, inner_core, support_base'}\nSlug: ${slug}`;

    try {
      const { text, model } = await runNeonOrchestratedText({
        prompt,
        systemInstruction: sys,
        thinkingLevel,
        maxOutputTokens: 2800,
      });
      const parsed = parseAiJsonSafe<{
        spec?: Record<string, unknown>;
        bpyScript?: string;
        learningObjectives?: string[];
        qaNotes?: string[];
      }>(text, {});
      const bpyScript =
        typeof parsed.bpyScript === 'string' && parsed.bpyScript.includes('import bpy')
          ? parsed.bpyScript
          : buildFallbackBpyScript(name, parts, slug);
      res.json({
        ok: true,
        modelUsed: model,
        preferredModel: NEON_MODEL,
        spec: parsed.spec || {
          name,
          subject,
          category,
          named_parts: parts,
          dual_output: [`${slug}.blend`, `${slug}.glb`],
        },
        bpyScript,
        learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives.slice(0, 5) : [],
        qaNotes: Array.isArray(parsed.qaNotes) ? parsed.qaNotes.slice(0, 5) : [],
      });
    } catch {
      // Honest offline fallback with clean executable bpy script template
      res.json({
        ok: true,
        modelUsed: 'offline-bpy-template',
        preferredModel: NEON_MODEL,
        spec: {
          name,
          subject,
          category,
          named_parts: parts,
          dual_output: [`${slug}.blend`, `${slug}.glb`],
          note: 'Generated from deterministic Blender 4.x template while remote AI tier is unreachable.',
        },
        bpyScript: buildFallbackBpyScript(name, parts, slug),
        learningObjectives: [
          `Identify each named sub-assembly of ${name}.`,
          `Inspect scale, PBR shading, and working interactions in Blender or WebGL.`,
        ],
        qaNotes: ['Verify bevel thickness and normals inside headless Blender before publishing.'],
      });
    }
  });

  // Keyless local Sculta-3D WASM real watertight GLB generation
  app.post('/api/model-library/generate-glb-sculta', async (req, res) => {
    trackApiRequest(false);
    if (!checkRate(req, 40)) {
      res.status(429).json({ error: 'Too many local CAD builds. Pause briefly.' });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code || code.length > 20_000) {
      res.status(400).json({ error: 'Valid Sculta-Pipe script is required.' });
      return;
    }
    try {
      const engine = await getSculta();
      const session = engine.createSession();
      try {
        session.setUnit('mm');
        const observation = session.eval(code, { strict: false, unit: 'mm' });
        const lint = session.lint({ profile: 'general' });
        const glb = session.exportSceneBytes('glb');
        const glbBase64 = Buffer.from(glb).toString('base64');
        res.json({
          ok: true,
          glbBase64,
          observation,
          lint,
          byteSize: glb.byteLength,
          engine: 'sculta-3d v0.6.0 (local WASM, keyless)',
        });
      } finally {
        session.free();
      }
    } catch (err) {
      res.status(422).json({
        ok: false,
        error: sanitizeErrorForClient(err, 'Unable to generate GLB mesh from script.'),
      });
    }
  });

  // Future 3D Model Intelligence: identify uploaded GLB/GLTF/OBJ/STL/FBX & explain every part
  app.post('/api/model-library/analyze', async (req, res) => {
    trackApiRequest(true);
    if (!checkRate(req, 30)) {
      res.status(429).json({ error: 'Rate limit reached. Please pause briefly.' });
      return;
    }
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim().slice(0, 140) : 'model.glb';
    const rawMeshes = Array.isArray(req.body?.meshes) ? req.body.meshes.slice(0, 32) : [];
    const meshes = rawMeshes.map((m: Record<string, unknown>, i: number) => ({
      meshName: typeof m?.meshName === 'string' && m.meshName.trim() ? m.meshName.trim().slice(0, 80) : `part_${i + 1}`,
      vertices: Number.isFinite(Number(m?.vertices)) ? Math.max(0, Math.round(Number(m.vertices))) : 0,
      triangles: Number.isFinite(Number(m?.triangles)) ? Math.max(0, Math.round(Number(m.triangles))) : 0,
      materialName: typeof m?.materialName === 'string' ? m.materialName.trim().slice(0, 60) : 'Standard',
      dimensions: Array.isArray(m?.dimensions) && m.dimensions.length === 3
        ? ([Number(m.dimensions[0]) || 0, Number(m.dimensions[1]) || 0, Number(m.dimensions[2]) || 0] as [number, number, number])
        : ([1, 1, 1] as [number, number, number]),
    }));

    const fallback = buildHeuristicAnalysis(fileName, meshes);

    if (!getAiClient() || meshes.length === 0) {
      res.json({ ok: true, analysis: fallback });
      return;
    }

    const sys = [
      'You are SCARVEX Future 3D Model Intelligence.',
      'Given an uploaded 3D file name and extracted mesh hierarchy, identify the real-world object, discipline, working principle, best simulation archetype (one of: mechanical_rotation, engine_reciprocating, robotics_articulation, electronics_signal_flow, orbital_mechanics, harmonic_wave, biological_pulse, fluid_convection, structural_load, static_inspect), environmentPreset (studio|day|dark), and explain EVERY mesh part clearly.',
      'Return STRICT JSON ONLY with keys: identifiedName, category, discipline, confidenceLabel, purpose, workingPrinciple, simulationArchetype, isRealPhysics (boolean), physicsDisclosure, environmentPreset, parts:[{meshName,label,description,function,connections[],materialNote}].',
    ].join('\n');

    const summary = meshes
      .map(
        (m: { meshName: string; triangles: number; materialName: string; dimensions: [number, number, number] }) =>
          `- ${m.meshName}: ${m.triangles} tris, mat="${m.materialName}", dims=${m.dimensions.map((d: number) => d.toFixed(2)).join('x')}`,
      )
      .join('\n');

    try {
      const { text, model } = await runNeonOrchestratedText({
        prompt: `File: ${fileName}\nMeshes (${meshes.length}):\n${summary}`,
        systemInstruction: sys,
        thinkingLevel: 'low',
        maxOutputTokens: 2048,
      });
      const parsed = parseAiJsonSafe<Record<string, unknown>>(text, {});
      if (typeof parsed.identifiedName === 'string' && Array.isArray(parsed.parts) && parsed.parts.length > 0) {
        res.json({
          ok: true,
          analysis: {
            ...fallback,
            ...parsed,
            modelUsed: model,
            source: 'ai_orchestrated',
          },
        });
        return;
      }
      res.json({ ok: true, analysis: fallback });
    } catch {
      res.json({ ok: true, analysis: fallback });
    }
  });

  // Dynamic Catalog Expansion Engine: propose missing real educational models
  app.post('/api/model-library/expand-catalog', async (req, res) => {
    trackApiRequest(true);
    if (!checkRate(req, 15)) {
      res.status(429).json({ error: 'Rate limit reached. Please pause briefly.' });
      return;
    }
    const discipline = typeof req.body?.discipline === 'string' ? req.body.discipline.trim().slice(0, 60) : 'advanced_research';
    const focus = typeof req.body?.focus === 'string' ? req.body.focus.trim().slice(0, 200) : 'emerging curriculum technologies';
    const existingNames: string[] = Array.isArray(req.body?.existingSample)
      ? req.body.existingSample.slice(0, 40).map((s: unknown) => String(s).slice(0, 80))
      : [];

    const sys = [
      'You are SCARVEX Dynamic 3D Catalog Expansion Architect.',
      'Propose 8 distinct, real-world educational 3D models that are NOT duplicates of the sample list.',
      'Return STRICT JSON ONLY: {"suggestions":[{"name":"...","category":"...","subcategory":"...","difficulty_level":"Beginner|Intermediate|Advanced|Research","educational_purpose":"..."}]}',
    ].join('\n');

    try {
      const { text, model } = await runNeonOrchestratedText({
        prompt: `Discipline: ${discipline}\nFocus: ${focus}\nAvoid duplicates of: ${existingNames.join('; ')}`,
        systemInstruction: sys,
        thinkingLevel: 'low',
        maxOutputTokens: 1200,
      });
      const parsed = parseAiJsonSafe<{ suggestions?: Array<Record<string, unknown>> }>(text, {});
      const list = Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 10) : [];
      res.json({ ok: true, modelUsed: model, suggestions: list });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: sanitizeErrorForClient(err, 'Unable to propose expansion topics right now.'),
      });
    }
  });
}
