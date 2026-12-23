import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();

const read = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

test('labFacilityEnv builds realistic PBR research facility with interactive equipment and modes', () => {
  const src = read('src/components/lab3d/labFacilityEnv.ts');
  assert.ok(src.includes('export function buildLabFacilityEnv('));
  assert.ok(src.includes('CanvasTexture'), 'Uses procedural CanvasTexture PBR maps');
  assert.ok(src.includes('roughnessMap'), 'Uses procedural roughness map on tiled floor');
  assert.ok(src.includes('lab_airlock_door'), 'Includes interactive hinged cleanroom door');
  assert.ok(src.includes('bench_drawer_left'), 'Includes interactive slide-out drawer');
  assert.ok(src.includes('Microscope'), 'Includes detailed compound microscope prop');
  assert.ok(src.includes('Test Tube Rack'), 'Includes test-tube rack prop');
  assert.ok(src.includes('Bunsen'), 'Includes flask/beaker/Bunsen burner assembly');
  assert.ok(src.includes('drawMonitorFrame'), 'Includes animated diagnostic wall monitor');
  assert.ok(src.includes('applyLightingMode'), 'Supports day/night lighting modes');
  assert.ok(src.includes("sceneFamily.startsWith('astro_')"), 'Switches Space lab to observatory/starfield mode');
});

test('labAmbientAudio is 100% procedural Web Audio with zero external audio URLs', () => {
  const src = read('src/lib/labAmbientAudio.ts');
  assert.ok(src.includes('AudioContext'));
  assert.ok(src.includes('createBiquadFilter'));
  assert.ok(src.includes('playInteractionChime'));
  assert.equal(/https?:\/\/|\.(mp3|wav|ogg)\b/i.test(src), false, 'Must not rely on external audio files');
});

test('Lab3DViewport wires realistic facility, camera modes, tools, GLTF import, quality & screenshot without WebGL bloat', () => {
  const src = read('src/components/lab3d/Lab3DViewport.tsx');
  assert.ok(src.includes('buildLabFacilityEnv'));
  assert.ok(src.includes('RoomEnvironment'));
  assert.ok(src.includes('GLTFLoader'));
  assert.ok(src.includes('applyLightingMode'));
  assert.ok(src.includes("'orbit'") && src.includes("'walk'"), 'Supports third-person orbit and first-person walk modes');
  assert.ok(src.includes("'inspect'") && src.includes("'move'") && src.includes("'rotate'"), 'Supports inspect/move/rotate equipment tools');
  assert.ok(src.includes('toDataURL'), 'Supports screenshot capture');
  assert.ok(src.includes('requestFullscreen'), 'Supports fullscreen lab mode');
  assert.ok(src.includes('labAmbientAudio'), 'Integrates procedural Web Audio ambience');
  assert.equal(src.includes('backdrop-blur'), false, 'Avoid backdrop-filter over active WebGL canvas');
  assert.equal(src.includes('backdrop-filter'), false, 'Avoid backdrop-filter CSS over active WebGL canvas');
  assert.equal(src.includes('animate-pulse'), false, 'Avoid pulsating dots inside 3D viewport');
});

test('Lab3DAiAssistantPanel action IDs align with serverLab.ts including guide, formula, and quiz', () => {
  const panel = read('src/components/lab3d/Lab3DAiAssistantPanel.tsx');
  const server = read('serverLab.ts');

  for (const actionId of ['explain', 'guide', 'formula', 'hypothesis', 'interpret', 'mistakes', 'quiz', 'viva']) {
    assert.ok(panel.includes(`id: '${actionId}'`), `Missing quick action '${actionId}' in panel`);
    assert.ok(server.includes(actionId), `Missing directive '${actionId}' in serverLab.ts`);
  }
  assert.equal(panel.includes("id: 'steps'"), false, 'Legacy mismatched action id steps must be removed');
  assert.equal(panel.includes("id: 'formulas'"), false, 'Legacy mismatched action id formulas must be removed');
});

test('Lab3DWorkspaceView discloses virtual simulation status and lab safety notices', () => {
  const src = read('src/components/lab3d/Lab3DWorkspaceView.tsx');
  assert.ok(src.includes('Virtual Simulation Notice:'));
  assert.ok(src.includes('chemistry'));
  assert.ok(src.includes('electronics'));
  assert.ok(src.includes('biology'));
});

test('Global Offline Mode uses IndexedDB stores, localStorage fallback, auto-sync listener, and OfflineStatusBar', () => {
  const cache = read('src/lib/localCache.ts');
  assert.ok(cache.includes("const IDB_PDF_STORE = 'pdf_files';"));
  assert.ok(cache.includes("const IDB_CACHE_STORE = 'study_cache';"));
  assert.ok(cache.includes("const IDB_SYNC_QUEUE_STORE = 'sync_queue';"));
  assert.ok(cache.includes('enqueueOfflineSyncOp'));
  assert.ok(cache.includes('listOfflineSyncOps'));
  assert.ok(cache.includes('removeOfflineSyncOp'));

  const ctx = read('src/context/StudyContext.tsx');
  assert.ok(ctx.includes("window.addEventListener('online', handleOnline)"));
  assert.ok(ctx.includes('flushOfflineSyncQueue'));
  assert.ok(ctx.includes('writeLocalCache'));

  const bar = read('src/components/OfflineStatusBar.tsx');
  assert.ok(bar.includes('export const OfflineStatusBar'));
  assert.ok(bar.includes('pendingSyncCount'));
  assert.ok(bar.includes('syncNow'));
  assert.ok(bar.includes('toggleOfflineMode'));
  assert.equal(bar.includes('animate-pulse'), false, 'Avoid distracting pulsating dot in offline status bar');

  const app = read('src/App.tsx');
  assert.ok(app.includes("import { OfflineStatusBar } from './components/OfflineStatusBar';"));
  assert.ok(app.includes('<OfflineStatusBar />'));
});
