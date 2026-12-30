import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { loadSculta } from 'sculta-3d';
import {
  SCULTA_EXPORT_FORMATS,
  SCULTA_MCP_CONFIG_SNIPPET,
  SCULTA_TEMPLATES,
} from '../src/lib/scultaClient.ts';

const ROOT = process.cwd();

test('sculta-3d evaluates all starter CAD templates strictly watertight and lint-clean', async () => {
  const engine = await loadSculta();
  assert.ok(engine.spec().length > 500);

  for (const tpl of SCULTA_TEMPLATES) {
    const session = engine.createSession();
    try {
      session.setUnit(tpl.unit);
      const obs = session.eval(tpl.code, { strict: true, unit: tpl.unit });
      assert.equal(obs.ok, true, `${tpl.id} should evaluate cleanly`);
      const parts = Object.values(obs.parts);
      assert.ok(parts.length >= 1, `${tpl.id} should emit at least one part`);
      for (const p of parts) {
        assert.equal(p.watertight, true, `${tpl.id} part should be watertight`);
        assert.equal(p.non_manifold_edges, 0, `${tpl.id} should have zero non-manifold edges`);
      }
      const lint = session.lint({ profile: 'general' });
      assert.equal(lint.clean, true, `${tpl.id} lint should be clean`);
    } finally {
      session.free();
    }
  }
});

test('sculta-3d exports valid GLB, STEP, 3MF, STL, OBJ, SVG, and PNG outputs', async () => {
  const engine = await loadSculta();
  const session = engine.createSession();
  try {
    session.setUnit('mm');
    session.eval(SCULTA_TEMPLATES[0].code, { strict: true, unit: 'mm' });

    const glb = session.exportSceneBytes('glb');
    assert.ok(glb.byteLength > 1000);
    assert.equal(Buffer.from(glb.subarray(0, 4)).toString('ascii'), 'glTF');

    const step = Buffer.from(session.exportSceneBytes('step')).toString('utf8');
    assert.match(step, /ISO-10303-21/);

    const mf3 = session.exportSceneBytes('3mf');
    assert.ok(mf3.byteLength > 1000);
    assert.equal(mf3[0], 0x50); // ZIP magic 'P'
    assert.equal(mf3[1], 0x4b); // ZIP magic 'K'

    const stl = session.exportSceneBytes('stl');
    assert.ok(stl.byteLength > 200);

    const obj = Buffer.from(session.exportSceneBytes('obj')).toString('utf8');
    assert.match(obj, /^[\s\S]*\nv /);

    const svg = session.exportSceneSvg();
    assert.match(svg, /<svg[\s\S]*<\/svg>/);

    const png = session.exportViewPngBytes({ size: 256, view: 'iso', scene: true });
    assert.ok(png.byteLength > 1000);
    assert.equal(png[0], 0x89);
    assert.equal(png[1], 0x50);
  } finally {
    session.free();
  }
});

test('Sculta CAD backend routes, MCP snippet, and Lab3DWorkspaceView tab are properly wired', () => {
  assert.deepEqual(
    SCULTA_EXPORT_FORMATS.map((f) => f.id),
    ['glb', 'step', '3mf', 'stl', 'obj', 'svg', 'png'],
  );
  const parsed = JSON.parse(SCULTA_MCP_CONFIG_SNIPPET) as {
    mcpServers: { sculta: { command: string; args: string[] } };
  };
  assert.equal(parsed.mcpServers.sculta.command, 'npx');
  assert.ok(parsed.mcpServers.sculta.args.includes('sculta-3d'));
  assert.ok(parsed.mcpServers.sculta.args.includes('sculta-mcp'));

  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.match(serverSrc, /registerScultaRoutes/);

  const scultaServerSrc = fs.readFileSync(path.join(ROOT, 'serverSculta.ts'), 'utf8');
  assert.match(scultaServerSrc, /\/api\/sculta\/eval/);
  assert.match(scultaServerSrc, /\/api\/sculta\/generate/);
  assert.match(scultaServerSrc, /\/api\/sculta\/export/);

  const workspaceSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/lab3d/Lab3DWorkspaceView.tsx'),
    'utf8',
  );
  assert.match(workspaceSrc, /ScultaCadView/);
  assert.match(workspaceSrc, /sculta_cad/);

  const scultaViewSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/lab3d/ScultaCadView.tsx'),
    'utf8',
  );
  assert.match(scultaViewSrc, /\/api\/lab\/cc0\/polyhaven\/assets/);
  assert.match(scultaViewSrc, /Load in 3D/);
  assert.match(scultaViewSrc, /https:\/\/polyhaven\.com\/support-us/);
  assert.match(scultaViewSrc, /externalGltfUrl/);

  const nextGenSrc = fs.readFileSync(path.join(ROOT, 'serverNextGen.ts'), 'utf8');
  assert.match(nextGenSrc, /output_text/);
  assert.match(scultaServerSrc, /generateContent/);
  assert.match(scultaServerSrc, /gemini-3\.5-flash-lite/);

  assert.equal(SCULTA_TEMPLATES.length, 6);
  const dashSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/lab3d/Lab3DDashboardAiPanel.tsx'),
    'utf8',
  );
  assert.match(dashSrc, /askLabAssistantApi/);
  assert.match(dashSrc, /ScultaGlbViewport/);
  assert.match(workspaceSrc, /Lab3DDashboardAiPanel/);
  assert.match(workspaceSrc, /Generate 3D Model \(Sculta AI\)/);
});

