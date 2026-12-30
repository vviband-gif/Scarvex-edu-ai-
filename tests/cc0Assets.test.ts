import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_CC0_PROXY_HOSTS,
  CC0_LIBRARY_CATEGORIES,
  KENNEY_CC0_PACKS,
  buildAiGeneratedLicense,
  buildAmbientCgLicense,
  buildBuiltinLicense,
  buildPolyHavenLicense,
  classifyAssetToCategory,
  isAllowedCc0ProxyUrl,
  isSafeCc0ExternalUrl,
  verifyAssetLicense,
} from '../src/lib/cc0License.ts';

const rootDir = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

test('CC0 3D library exposes all 12 required categories exactly', () => {
  const expected = [
    'Science & Biology',
    'Human Anatomy',
    'Physics',
    'Chemistry',
    'Engineering',
    'Robotics',
    'Space & Astronomy',
    'Architecture',
    'Mathematics',
    'Geography',
    'Educational Objects',
    'AI-Generated Models',
  ];
  assert.deepEqual([...CC0_LIBRARY_CATEGORIES], expected);
});

test('verifyAssetLicense accepts CC0 1.0 and complete CC BY 4.0 while rejecting unknown/incompatible/NC/ND assets', () => {
  const cc0 = verifyAssetLicense(buildPolyHavenLicense('ArmChair_01', ['Kirill Sannikov']));
  assert.equal(cc0.accepted, true);
  assert.equal(cc0.isCc0, true);
  assert.equal(cc0.badgeLabel, 'CC0 1.0');

  const acg = verifyAssetLicense(buildAmbientCgLicense('Rock051'));
  assert.equal(acg.accepted, true);
  assert.equal(acg.isCc0, true);

  const ccByOk = verifyAssetLicense({
    licenseId: 'CC-BY-4.0',
    licenseName: 'Creative Commons Attribution 4.0',
    licenseVersion: '4.0 International',
    creator: 'Jane Doe',
    sourceUrl: 'https://example.org/model',
    attributionRequired: true,
    attributionText: '"Cell Model" by Jane Doe, CC BY 4.0',
    commercialUse: true,
    modificationsAllowed: true,
  });
  assert.equal(ccByOk.accepted, true);
  assert.equal(ccByOk.isCc0, false);
  assert.equal(ccByOk.isOpenLicense, true);

  const ccByMissingAttr = verifyAssetLicense({
    licenseId: 'CC-BY-4.0',
    licenseName: 'CC BY 4.0',
    creator: 'Jane Doe',
    sourceUrl: 'https://example.org/model',
    attributionRequired: true,
    attributionText: '',
    commercialUse: true,
    modificationsAllowed: true,
  });
  assert.equal(ccByMissingAttr.accepted, false);

  const unknown = verifyAssetLicense({ licenseId: 'UNKNOWN', creator: 'Someone' });
  assert.equal(unknown.accepted, false);
  assert.equal(unknown.isCc0, false);

  const incompat = verifyAssetLicense({
    licenseId: 'INCOMPATIBLE',
    creator: 'Someone',
    sourceUrl: 'https://example.org/x',
  });
  assert.equal(incompat.accepted, false);

  const disguisedNc = verifyAssetLicense({
    licenseId: 'CC0-1.0',
    licenseName: 'CC BY-NC 4.0',
    creator: 'Someone',
    sourceUrl: 'https://example.org/x',
    commercialUse: true,
    modificationsAllowed: true,
  });
  assert.equal(disguisedNc.accepted, false);
});

test('Built-in and AI-generated assets are never falsely labeled as CC0 1.0', () => {
  const builtin = verifyAssetLicense(buildBuiltinLicense('phy-pendulum'));
  assert.equal(builtin.accepted, true);
  assert.equal(builtin.isCc0, false);
  assert.equal(builtin.badgeLabel, 'SCARVEX Built-in');

  const ai = verifyAssetLicense(buildAiGeneratedLicense('Custom Molecule'));
  assert.equal(ai.accepted, true);
  assert.equal(ai.isCc0, false);
  assert.match(ai.badgeLabel, /Not CC0/i);
});

test('CC0 proxy allowlist strictly permits only official HTTPS asset CDNs and blocks SSRF targets', () => {
  assert.equal(
    isAllowedCc0ProxyUrl('https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/ArmChair_01/ArmChair_01_1k.gltf'),
    true,
  );
  assert.equal(
    isAllowedCc0ProxyUrl('https://ambientcg.com/get?file=Rock051_1K-JPG.zip'),
    true,
  );
  assert.equal(
    isAllowedCc0ProxyUrl('https://cdn.polyhaven.org/asset_img/thumbs/ArmChair_01.png'),
    true,
  );
  // Blocked targets
  assert.equal(isAllowedCc0ProxyUrl('http://dl.polyhaven.org/file/test.glb'), false);
  assert.equal(isAllowedCc0ProxyUrl('http://127.0.0.1:3000/api/health'), false);
  assert.equal(isAllowedCc0ProxyUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedCc0ProxyUrl('https://evil.example.com/model.glb'), false);
  assert.equal(isAllowedCc0ProxyUrl('javascript:alert(1)'), false);
  assert.equal(isSafeCc0ExternalUrl('data:text/html,hi'), false);
  assert.ok(ALLOWED_CC0_PROXY_HOSTS.includes('dl.polyhaven.org'));
});

test('Kenney curated directory links only to official kenney.nl/assets pages with zero scraping endpoints', () => {
  assert.ok(KENNEY_CC0_PACKS.length >= 8);
  for (const pack of KENNEY_CC0_PACKS) {
    assert.ok(
      pack.officialUrl.startsWith('https://kenney.nl/assets/'),
      `Invalid Kenney URL: ${pack.officialUrl}`,
    );
    assert.equal(pack.officialUrl.includes('download-link'), false);
  }
  const serverSrc = read('serverCc0Assets.ts');
  assert.equal(serverSrc.includes('download-link'), false);
  assert.ok(serverSrc.includes('SCARVEX-EDU-AI/1.0'), 'Must send descriptive User-Agent to Poly Haven');
  assert.ok(serverSrc.includes('Powered by Poly Haven'), 'Must include Poly Haven credit');
  assert.ok(serverSrc.includes('/api/lab/cc0/polyhaven/assets'), 'Must expose unified Poly Haven catalog route');
  assert.ok(serverSrc.includes('/api/lab/cc0/polyhaven/download/:id'), 'Must expose safe Poly Haven download route');
  assert.ok(serverSrc.includes('https://polyhaven.com/support-us'), 'Must link to Poly Haven support page');
});

test('Category classifier maps scientific, anatomy, space, architecture, and AI assets accurately', () => {
  assert.equal(classifyAssetToCategory('Human Skull', ['bone']), 'Human Anatomy');
  assert.equal(classifyAssetToCategory('Mars Rover', ['robot', 'servo']), 'Robotics');
  assert.equal(classifyAssetToCategory('Observatory Telescope', ['space']), 'Space & Astronomy');
  assert.equal(classifyAssetToCategory('Erlenmeyer Flask', ['chemistry']), 'Chemistry');
  assert.equal(classifyAssetToCategory('Oak Tree', ['nature', 'plant']), 'Science & Biology');
  assert.equal(classifyAssetToCategory('Brick Wall Facade', ['architecture']), 'Architecture');
  assert.equal(classifyAssetToCategory('Alpine Cliff Terrain', ['rock', 'mountain']), 'Geography');
  assert.equal(classifyAssetToCategory('Anything', [], [], 'ai_generated'), 'AI-Generated Models');
});

test('CC0 3D viewer avoids backdrop-blur over WebGL and animated pulse dots', () => {
  const viewer = read('src/components/lab3d/Cc0ModelViewer.tsx');
  assert.equal(viewer.includes('backdrop-blur'), false);
  assert.equal(viewer.includes('backdrop-filter'), false);
  assert.equal(viewer.includes('animate-pulse'), false);
  assert.ok(viewer.includes('GLTFLoader'));
  assert.ok(viewer.includes('OBJLoader'));
  assert.ok(viewer.includes('GLTFExporter'));
  assert.ok(viewer.includes('OBJExporter'));
  assert.ok(viewer.includes('RoomEnvironment'));
});
