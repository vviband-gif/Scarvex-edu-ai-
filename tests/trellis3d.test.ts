import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  TRELLIS_CHECKPOINTS,
  TRELLIS_LICENSE_AUDIT,
  TRELLIS_NO_GPU_MESSAGE,
  buildTrellisStoragePaths,
  sanitizeTrellisSettings,
  validateTrellisPrompt,
} from '../src/lib/trellisCatalog.ts';
import { MicrosoftTrellisAdapter, provider3DRegistry } from '../server3dProvider.ts';

const ROOT = process.cwd();

test('exact required no-GPU status message matches spec', () => {
  assert.equal(TRELLIS_NO_GPU_MESSAGE, '3D AI Engine: Ready for Backend Connection');
});

test('verified official Microsoft TRELLIS checkpoints are registered', () => {
  const ids = TRELLIS_CHECKPOINTS.map((c) => c.id);
  assert.deepEqual(ids, [
    'TRELLIS-image-large',
    'TRELLIS-text-xlarge',
    'TRELLIS-text-large',
    'TRELLIS-text-base',
  ]);
  const imageCkpt = TRELLIS_CHECKPOINTS.find((c) => c.id === 'TRELLIS-image-large');
  assert.equal(imageCkpt?.recommended, true);
  assert.equal(imageCkpt?.minVramGb, 16);
});

test('third-party license audit documents TRELLIS MIT separately from restricted dependencies', () => {
  const components = TRELLIS_LICENSE_AUDIT.map((i) => i.component.toLowerCase()).join(' | ');
  assert.match(components, /microsoft\/trellis/);
  assert.match(components, /nvdiffrast/);
  assert.match(components, /kaolin/);
  assert.match(components, /dinov2|dinov3/);
  assert.match(components, /diffoctreerast|mipgaussian/);
  const trellisCore = TRELLIS_LICENSE_AUDIT.find((i) => i.id === 'trellis-core');
  assert.equal(trellisCore?.commercialRisk, 'low');
  const nvdiffrast = TRELLIS_LICENSE_AUDIT.find((i) => i.id === 'nvdiffrast');
  assert.equal(nvdiffrast?.commercialRisk, 'restricted');
});

test('prompt and settings validation enforces strict bounds', () => {
  assert.equal(validateTrellisPrompt('hi').ok, false);
  assert.equal(validateTrellisPrompt('x'.repeat(801)).ok, false);
  assert.equal(validateTrellisPrompt('Human heart cross section').ok, true);

  const sanitized = sanitizeTrellisSettings(
    { sparseSteps: 999, slatSteps: 1, simplifyRatio: 5, textureResolution: 4096 as 2048 },
    'text_to_3d',
  );
  assert.equal(sanitized.sparseSteps, 50);
  assert.equal(sanitized.slatSteps, 4);
  assert.equal(sanitized.simplifyRatio, 0.99);
  assert.equal(sanitized.textureResolution, 1024);
  assert.equal(sanitized.checkpoint, 'TRELLIS-text-large');
});

test('provider-independent registry and adapter report honest disconnected health with zero fake generation', async () => {
  const prevUrl = process.env.TRELLIS_BACKEND_URL;
  delete process.env.TRELLIS_BACKEND_URL;
  try {
    const adapter = new MicrosoftTrellisAdapter();
    const health = await adapter.getHealth();
    assert.equal(health.connected, false);
    assert.equal(health.generationEnabled, false);
    assert.equal(health.workerMode, 'unconfigured');
    assert.equal(health.statusMessage, '3D AI Engine: Ready for Backend Connection');

    await assert.rejects(
      () =>
        adapter.submitJob({
          ownerId: 'u_test',
          request: {
            mode: 'text_to_3d',
            prompt: 'Planetary gear',
            contextModule: 'scarvex_labs',
            settings: sanitizeTrellisSettings({}, 'text_to_3d'),
          },
        }),
      /TRELLIS_BACKEND_UNAVAILABLE/,
    );

    // Registry allows future provider registration cleanly
    assert.equal(provider3DRegistry.getActive().id, 'microsoft-trellis');
  } finally {
    if (prevUrl !== undefined) process.env.TRELLIS_BACKEND_URL = prevUrl;
  }
});

test('storage path builder isolates assets under owner UID', () => {
  const paths = buildTrellisStoragePaths('uid_123', 'proj_abc', 'glb');
  assert.equal(paths.inputImageStoragePath, 'users/uid_123/trellis/proj_abc/input.png');
  assert.equal(paths.modelStoragePath, 'users/uid_123/trellis/proj_abc/model.glb');
});

test('Python GPU worker package exists and refuses fake generation', () => {
  for (const rel of [
    'gpu-worker/server.py',
    'gpu-worker/Dockerfile',
    'gpu-worker/requirements.txt',
    'gpu-worker/.env.example',
    'gpu-worker/README.md',
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `Missing ${rel}`);
  }
  const py = fs.readFileSync(path.join(ROOT, 'gpu-worker/server.py'), 'utf8');
  assert.match(py, /torch\.cuda\.is_available\(\)/);
  assert.match(py, /HTTP_503_SERVICE_UNAVAILABLE/);
  assert.match(py, /TrellisImageTo3DPipeline/);
  assert.match(py, /TrellisTextTo3DPipeline/);
});

test('Firestore rules, blueprint, and Storage rules protect owner-scoped TRELLIS collections', () => {
  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/users\/\{userId\}\/trellis_projects\/\{projectId\}/);
  assert.match(rules, /match \/users\/\{userId\}\/trellis_jobs\/\{jobId\}/);
  assert.match(rules, /isValidTrellisProject\(incoming\(\), userId\)/);
  assert.match(rules, /isValidTrellisJob\(incoming\(\), userId\)/);

  const blueprint = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf8'));
  assert.ok(blueprint.entities.TrellisProject);
  assert.ok(blueprint.entities.TrellisJob);
  assert.ok(blueprint.firestore['/users/{userId}/trellis_projects/{projectId}']);
  assert.ok(blueprint.firestore['/users/{userId}/trellis_jobs/{jobId}']);

  const storageRules = fs.readFileSync(path.join(ROOT, 'storage.rules'), 'utf8');
  assert.match(storageRules, /match \/users\/\{userId\}\/trellis\/\{projectId\}\/\{fileName\}/);
});

test('all three requested SCARVEX modules integrate ScultaCadView as active 3D studio', () => {
  const edu = fs.readFileSync(path.join(ROOT, 'src/components/lab3d/Lab3DAiModelStudio.tsx'), 'utf8');
  const labs = fs.readFileSync(path.join(ROOT, 'src/components/v50/EngineeringV50View.tsx'), 'utf8');
  const creative = fs.readFileSync(path.join(ROOT, 'src/components/v50/CreativeV50View.tsx'), 'utf8');
  const products = fs.readFileSync(path.join(ROOT, 'src/components/v50/ProductSystemsV50View.tsx'), 'utf8');
  assert.match(edu, /<ScultaCadView heading="Sculta CAD & Poly Haven Studio — Edu AI"/);
  assert.match(labs, /<ScultaCadView heading="Sculta CAD & Poly Haven Studio — SCARVEX LABS"/);
  assert.match(creative, /<ScultaCadView heading="Sculta CAD & Poly Haven Studio — SCARVEX Build"/);
  assert.match(products, /<ScultaCadView heading="Sculta CAD & Poly Haven Studio — SCARVEX Build"/);
});

test('supports TRELLIS_BACKEND, TRELLIS_WORKER, and TRELLIS_DEFAULT_MODEL without exposing secrets', async () => {
  const saved = {
    TRELLIS_BACKEND: process.env.TRELLIS_BACKEND,
    TRELLIS_WORKER: process.env.TRELLIS_WORKER,
    TRELLIS_DEFAULT_MODEL: process.env.TRELLIS_DEFAULT_MODEL,
  };
  try {
    process.env.TRELLIS_BACKEND = 'https://gpu.example.invalid';
    process.env.TRELLIS_WORKER = 'secret-token-never-returned';
    process.env.TRELLIS_DEFAULT_MODEL = 'microsoft/TRELLIS-text-base';

    const adapter = new MicrosoftTrellisAdapter();
    assert.equal(adapter.isConfigured(), true);
    assert.equal(adapter.getEndpointHost(), 'gpu.example.invalid');
    const health = await adapter.getHealth();
    assert.equal(health.connected, false);
    assert.equal(health.generationEnabled, false);
    assert.equal(health.loadedCheckpoint, 'TRELLIS-text-base');
    assert.equal(health.envConfig?.backendUrlConfigured, true);
    assert.equal(health.envConfig?.workerSecretConfigured, true);
    assert.equal(health.envConfig?.defaultModelConfigured, true);
    assert.equal(JSON.stringify(health).includes('secret-token-never-returned'), false);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('Firebase Storage is wired securely with owner-scoped upload helper and VITE_API_BASE_URL routing', () => {
  const firebaseSrc = fs.readFileSync(path.join(ROOT, 'src/lib/firebase.ts'), 'utf8');
  assert.match(firebaseSrc, /getStorage\(app\)/);
  const storeSrc = fs.readFileSync(path.join(ROOT, 'src/lib/trellisStore.ts'), 'utf8');
  assert.match(storeSrc, /uploadTrellisModelToStorage/);
  assert.match(storeSrc, /triggerTrellisDownload/);
  assert.match(storeSrc, /getApiBaseUrl/);
  const workspaceSrc = fs.readFileSync(path.join(ROOT, 'src/components/trellis/Trellis3DWorkspace.tsx'), 'utf8');
  assert.match(workspaceSrc, /Save to Storage/);
  assert.match(workspaceSrc, /Download \{viewerObjText \? 'OBJ' : 'GLB'\}/);
});

test('lightning speed optimizations are enabled and default starter models are removed', async () => {
  const { DEFAULT_TRELLIS_SETTINGS, TRELLIS_SPEED_PRESETS } = await import('../src/lib/trellisCatalog.ts');
  const lightning = TRELLIS_SPEED_PRESETS.find((p) => p.id === 'lightning');
  assert.ok(lightning);
  assert.equal(lightning.sparseSteps, 6);
  assert.equal(lightning.slatSteps, 6);
  assert.equal(lightning.textureResolution, 512);
  assert.equal(DEFAULT_TRELLIS_SETTINGS.sparseSteps, 6);
  assert.equal(DEFAULT_TRELLIS_SETTINGS.slatSteps, 6);
  assert.equal(DEFAULT_TRELLIS_SETTINGS.textureResolution, 512);

  const serverPy = fs.readFileSync(path.join(ROOT, 'gpu-worker/server.py'), 'utf8');
  assert.match(serverPy, /inference_mode/);
  assert.match(serverPy, /autocast/);
  assert.match(serverPy, /allow_tf32/);

  const gradioPy = fs.readFileSync(path.join(ROOT, 'gpu-worker/gradio_app.py'), 'utf8');
  assert.match(gradioPy, /Lightning \(Fastest\)/);
  assert.match(gradioPy, /inference_mode/);
  assert.match(gradioPy, /render_video": False/);

  const studioSrc = fs.readFileSync(path.join(ROOT, 'src/components/lab3d/Lab3DAiModelStudio.tsx'), 'utf8');
  assert.equal(studioSrc.includes('STARTER_BLUEPRINT'), false);
  assert.match(studioSrc, /useState<'procedural' \| 'sculta'>\('sculta'\)/);

  const workspaceSrc = fs.readFileSync(path.join(ROOT, 'src/components/trellis/Trellis3DWorkspace.tsx'), 'utf8');
  assert.equal(workspaceSrc.includes('PROMPT_SUGGESTIONS'), false);
  assert.equal(workspaceSrc.includes('Default Model:'), false);
  assert.match(workspaceSrc, /TRELLIS_SPEED_PRESETS/);
});


