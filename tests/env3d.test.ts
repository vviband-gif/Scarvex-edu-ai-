import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import {
  ENV_BIOME_PRESETS,
  ENV_PARTICLE_LABELS,
  ENV_PLATFORM_PROFILES,
  ENV_WEATHER_PRESETS,
  createDefaultEnvConfig,
} from '../src/lib/env3d/types.ts';
import {
  computeRoadLayout,
  createSeededRng,
  createTerrainSampler,
  isPointOnRoad,
} from '../src/lib/env3d/noise.ts';
import { serializeGroupToFbxAscii } from '../src/lib/env3d/exporters.ts';

const ROOT = process.cwd();

test('env3d presets cover all 5 biomes, 4 platform profiles, 7 weather states, and 7 particles', () => {
  assert.equal(ENV_BIOME_PRESETS.length, 5);
  assert.deepEqual(
    ENV_BIOME_PRESETS.map((b) => b.id),
    ['coastal_city', 'alpine_valley', 'river_canyon', 'arid_outpost', 'tropical_archipelago'],
  );

  assert.deepEqual(Object.keys(ENV_PLATFORM_PROFILES), [
    'android_perf',
    'android_balanced',
    'windows_high',
    'windows_ultra',
  ]);
  assert.equal(ENV_PLATFORM_PROFILES.android_perf.platform, 'Android');
  assert.equal(ENV_PLATFORM_PROFILES.windows_ultra.platform, 'Windows');
  assert.ok(
    ENV_PLATFORM_PROFILES.android_perf.maxTrees < ENV_PLATFORM_PROFILES.windows_ultra.maxTrees,
  );

  assert.deepEqual(Object.keys(ENV_WEATHER_PRESETS), [
    'clear',
    'partly_cloudy',
    'foggy',
    'rain',
    'storm',
    'snow',
    'dust_storm',
  ]);
  assert.deepEqual(Object.keys(ENV_PARTICLE_LABELS), [
    'rain',
    'snow',
    'dust',
    'smoke',
    'fire',
    'sparks',
    'leaves',
  ]);

  const cfg = createDefaultEnvConfig('alpine_valley');
  assert.equal(cfg.biome, 'alpine_valley');
  assert.equal(cfg.waterMode, 'waterfall');
  assert.equal(cfg.activeParticles.snow, true);
  assert.equal(cfg.slot9.enabled, false);
});

test('seeded PRNG and terrain sampler are deterministic across all biomes', () => {
  const r1 = createSeededRng(42);
  const r2 = createSeededRng(42);
  assert.equal(r1(), r2());
  assert.equal(r1(), r2());

  for (const preset of ENV_BIOME_PRESETS) {
    const cfg = createDefaultEnvConfig(preset.id);
    const sA = createTerrainSampler(cfg);
    const sB = createTerrainSampler(cfg);

    const h1 = sA.heightAt(12.5, -24.25);
    const h2 = sB.heightAt(12.5, -24.25);
    assert.equal(h1, h2);
    assert.ok(Number.isFinite(h1));
    assert.ok(Number.isFinite(sA.slopeAt(12.5, -24.25)));
    assert.equal(typeof sA.isWaterAt(12.5, -24.25), 'boolean');
  }
});

test('road layout detects points on and off the road grid', () => {
  const cfg = createDefaultEnvConfig('coastal_city');
  const layout = computeRoadLayout(cfg);
  assert.equal(layout.xCoords.length, cfg.roadGridCount);
  assert.equal(layout.zCoords.length, cfg.roadGridCount);

  assert.equal(isPointOnRoad(layout.xCoords[0], 0, layout), true);
  assert.equal(isPointOnRoad(layout.halfCitySpan + 50, layout.halfCitySpan + 50, layout), false);
});

test('serializeGroupToFbxAscii emits valid FBX 7.4 geometry, normals, UVs, materials, and instanced transforms', () => {
  const group = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(2, 3, 4);
  const mat = new THREE.MeshStandardMaterial({ color: 0x336699 });
  const hero = new THREE.Mesh(boxGeo, mat);
  hero.name = 'HeroTower';
  hero.position.set(10, 5, -3);
  group.add(hero);

  const inst = new THREE.InstancedMesh(boxGeo, mat, 2);
  inst.name = 'BuildingInst';
  const m0 = new THREE.Matrix4().makeTranslation(0, 0, 0);
  const m1 = new THREE.Matrix4().makeTranslation(15, 0, 8);
  inst.setMatrixAt(0, m0);
  inst.setMatrixAt(1, m1);
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);

  const skySkip = new THREE.Mesh(boxGeo, mat);
  skySkip.name = 'SkyDome';
  skySkip.userData.isSkyDome = true;
  group.add(skySkip);

  const fbx = serializeGroupToFbxAscii(group);
  assert.match(fbx, /^; FBX 7\.4\.0 project file/);
  assert.match(fbx, /FBXVersion: 7400/);
  assert.match(fbx, /Vertices: \*/);
  assert.match(fbx, /PolygonVertexIndex: \*/);
  assert.match(fbx, /LayerElementNormal: 0/);
  assert.match(fbx, /LayerElementUV: 0/);
  assert.match(fbx, /Material: /);
  assert.match(fbx, /Connections:/);
  assert.match(fbx, /HeroTower/);
  assert.match(fbx, /BuildingInst_0/);
  assert.match(fbx, /BuildingInst_1/);
  assert.doesNotMatch(fbx, /SkyDome/);

  boxGeo.dispose();
  mat.dispose();
});

test('Environment Engine is wired into Lab3DWorkspaceView and backed by /api/nextgen/3d-environment', () => {
  const workspaceSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/lab3d/Lab3DWorkspaceView.tsx'),
    'utf8',
  );
  assert.match(workspaceSrc, /EnvironmentEngineView/);
  assert.match(workspaceSrc, /env_engine/);

  const viewSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/lab3d/EnvironmentEngineView.tsx'),
    'utf8',
  );
  assert.match(viewSrc, /generateAiEnvironmentPatch/);
  assert.match(viewSrc, /exportEnvironmentScene/);

  const serverSrc = fs.readFileSync(path.join(ROOT, 'serverNextGen.ts'), 'utf8');
  assert.match(serverSrc, /\/api\/nextgen\/3d-environment/);
});
