import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MASTER_3D_CATALOG,
  MASTER_DISCIPLINES,
  deduplicateIncomingModels,
  localIntentRoute,
} from '../src/lib/master3dCatalog';

test('MASTER_3D_CATALOG seeds 1,000+ real, non-duplicate educational models across all 18 disciplines', () => {
  assert.ok(
    MASTER_3D_CATALOG.length >= 1000,
    `Expected >= 1000 models, got ${MASTER_3D_CATALOG.length}`,
  );
  assert.equal(MASTER_DISCIPLINES.length, 18, 'Expected exactly 18 core disciplines');

  const counts = new Map<string, number>();
  const slugs = new Set<string>();

  for (const model of MASTER_3D_CATALOG) {
    assert.ok(model.id && model.name && model.slug, 'Every model must have id, name, slug');
    assert.ok(!/placeholder/i.test(model.name), `Found placeholder model name: ${model.name}`);
    assert.ok(!slugs.has(model.slug), `Duplicate slug detected: ${model.slug}`);
    slugs.add(model.slug);

    assert.ok(model.subject, `Missing subject on ${model.id}`);
    assert.ok(model.category, `Missing category on ${model.id}`);
    assert.ok(model.subcategory, `Missing subcategory on ${model.id}`);
    assert.ok(model.academic_level, `Missing academic_level on ${model.id}`);
    assert.ok(model.difficulty_level, `Missing difficulty_level on ${model.id}`);
    assert.ok(model.curriculum_tags.length > 0, `Missing curriculum_tags on ${model.id}`);
    assert.ok(model.educational_purpose, `Missing educational_purpose on ${model.id}`);
    assert.ok(model.working_principle, `Missing working_principle on ${model.id}`);
    assert.ok(model.parts.length > 0, `Missing parts on ${model.id}`);
    assert.ok(model.quiz_questions.length > 0, `Missing quiz_questions on ${model.id}`);
    assert.ok(model.qa_checks, `Missing qa_checks on ${model.id}`);
    assert.ok(model.approximation_disclosure, `Missing approximation_disclosure on ${model.id}`);

    counts.set(model.subject, (counts.get(model.subject) || 0) + 1);
  }

  for (const disc of MASTER_DISCIPLINES) {
    const c = counts.get(disc.id) || 0;
    assert.ok(c >= 50, `Discipline ${disc.id} has only ${c} models (expected >= 50)`);
  }
});

test('deduplicateIncomingModels skips existing slugs and accepts new unique definitions', () => {
  const existing = MASTER_3D_CATALOG.slice(0, 5);
  const dupName = existing[0].name;
  const freshName = 'Cryogenic Quantum Dilution Refrigerator Test Unit';

  const result = deduplicateIncomingModels(existing, [
    { name: dupName, subject: existing[0].subject },
    { name: freshName, subject: 'advanced_research' },
    { name: freshName.toLowerCase(), subject: 'advanced_research' },
  ]);

  assert.equal(result.accepted.length, 1);
  assert.equal(result.accepted[0].name, freshName);
  assert.equal(result.skippedCount, 2);
});

test('localIntentRoute routes natural-language queries to the right discipline and action', () => {
  const heart = localIntentRoute('Show me a working 3D human heart');
  assert.equal(heart.discipline, 'biology_anatomy');
  assert.equal(heart.action, 'open');

  const engine = localIntentRoute('Explain a four-stroke engine');
  assert.equal(engine.discipline, 'mechanical_eng');
  assert.equal(engine.action, 'explain');

  const rover = localIntentRoute('Generate a Mars rover model');
  assert.equal(rover.discipline, 'astronomy_space');
  assert.equal(rover.action, 'generate');
});

test('server.ts mounts registerModelLibraryRoutes and serverModelLibrary exposes all 6 endpoints', () => {
  const serverSrc = fs.readFileSync('server.ts', 'utf8');
  assert.match(serverSrc, /registerModelLibraryRoutes\(app\)/);

  const libSrc = fs.readFileSync('serverModelLibrary.ts', 'utf8');
  for (const route of [
    '/api/model-library/status',
    '/api/model-library/worker-script',
    '/api/model-library/generate-bpy',
    '/api/model-library/generate-glb-sculta',
    '/api/model-library/analyze',
    '/api/model-library/expand-catalog',
  ]) {
    assert.ok(libSrc.includes(route), `Missing route ${route} in serverModelLibrary.ts`);
  }
});

test('SmartModelInspector wires GLTF, OBJ, STL, and FBX loaders and Lab3DModelLibraryView preserves CC0 & Built-in Labs', () => {
  const inspectorSrc = fs.readFileSync('src/components/lab3d/SmartModelInspector.tsx', 'utf8');
  for (const loader of ['GLTFLoader', 'OBJLoader', 'STLLoader', 'FBXLoader']) {
    assert.ok(inspectorSrc.includes(loader), `Missing ${loader} in SmartModelInspector.tsx`);
  }

  const librarySrc = fs.readFileSync('src/components/lab3d/Lab3DModelLibraryView.tsx', 'utf8');
  assert.ok(librarySrc.includes('Cc0AssetLibraryPanel'));
  assert.ok(librarySrc.includes('LAB_3D_MODELS'));
  assert.ok(librarySrc.includes('SmartModelInspector'));
  assert.ok(librarySrc.includes('Master3DQueueDashboard'));
});

test('All 6 demo 3D models have prebuilt valid GLB files and resilientFetch suppresses raw Failed to fetch', async () => {
  const { SCULTA_TEMPLATES } = await import('../src/lib/scultaClient');
  const { normalizeNetworkErrorMessage, isTransientNetworkError } = await import('../src/lib/resilientFetch');

  for (const tpl of SCULTA_TEMPLATES) {
    const filePath = `public/models/demo/${tpl.id}.glb`;
    assert.ok(fs.existsSync(filePath), `Missing prebuilt demo GLB: ${filePath}`);
    const buf = fs.readFileSync(filePath);
    assert.ok(buf.byteLength > 1000, `Demo GLB unexpectedly small: ${filePath}`);
    assert.equal(buf.readUInt32LE(0), 0x46546c67, `Invalid GLB magic bytes in ${filePath}`);
  }

  const rawErr = new TypeError('Failed to fetch');
  assert.equal(isTransientNetworkError(rawErr), true);
  const friendly = normalizeNetworkErrorMessage(rawErr, 'Connection interrupted. Please tap Retry.');
  assert.equal(friendly, 'Connection interrupted. Please tap Retry.');
  assert.ok(!/failed to fetch/i.test(friendly));
});
