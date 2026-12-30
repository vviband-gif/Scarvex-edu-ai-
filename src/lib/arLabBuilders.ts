import * as THREE from 'three';

export interface BuiltArModel {
  root: THREE.Group;
  partMeshes: Array<{ partId: string; object: THREE.Object3D; basePos: THREE.Vector3 }>;
  animate: (elapsedSec: number, deltaSec: number) => void;
}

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

function makeMat(color: string, opts: { roughness?: number; metalness?: number; emissive?: string; emissiveIntensity?: number; transparent?: boolean; opacity?: number } = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: opts.roughness ?? 0.42,
    metalness: opts.metalness ?? 0.18,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

function connectPoints(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 14);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

export function buildArModel(modelId: string, lowEndMode = false): BuiltArModel {
  const root = new THREE.Group();
  const partMeshes: BuiltArModel['partMeshes'] = [];
  const seg = lowEndMode ? 14 : 28;
  let animate: BuiltArModel['animate'] = (t) => {
    root.position.y = Math.sin(t * 1.4) * 0.03;
  };

  switch (modelId) {
    case 'water_molecule': {
      const o = new THREE.Mesh(new THREE.SphereGeometry(0.46, seg, seg), makeMat('#EF4444', { roughness: 0.25, metalness: 0.1 }));
      o.position.set(0, 0.12, 0);
      tagPart(o, 'oxygen', partMeshes, new THREE.Vector3(0, 0.4, 0));

      const angleRad = (104.5 * Math.PI) / 180 / 2;
      const dist = 1.05;
      const haPos = new THREE.Vector3(-Math.sin(angleRad) * dist, 0.12 - Math.cos(angleRad) * dist, 0);
      const hbPos = new THREE.Vector3(Math.sin(angleRad) * dist, 0.12 - Math.cos(angleRad) * dist, 0);

      const hMat = makeMat('#F1F5F9', { roughness: 0.3, metalness: 0.08 });
      const ha = new THREE.Mesh(new THREE.SphereGeometry(0.27, seg, seg), hMat);
      ha.position.copy(haPos);
      tagPart(ha, 'hydrogen_a', partMeshes, new THREE.Vector3(-0.6, -0.35, 0));

      const hb = new THREE.Mesh(new THREE.SphereGeometry(0.27, seg, seg), hMat);
      hb.position.copy(hbPos);
      tagPart(hb, 'hydrogen_b', partMeshes, new THREE.Vector3(0.6, -0.35, 0));

      const bondGroup = new THREE.Group();
      const bMat = makeMat('#94A3B8', { roughness: 0.35, metalness: 0.55 });
      bondGroup.add(connectPoints(o.position, haPos, 0.065, bMat));
      bondGroup.add(connectPoints(o.position, hbPos, 0.065, bMat));
      tagPart(bondGroup, 'bonds', partMeshes, new THREE.Vector3(0, -0.25, 0));

      const loneGroup = new THREE.Group();
      const lMat = makeMat('#8B5CF6', { transparent: true, opacity: 0.42, roughness: 0.2, emissive: '#7C3AED', emissiveIntensity: 0.25 });
      const lobeA = new THREE.Mesh(new THREE.SphereGeometry(0.24, seg, seg), lMat);
      lobeA.scale.set(0.75, 1.35, 0.75);
      lobeA.position.set(0, 0.65, 0.38);
      lobeA.rotation.x = 0.55;
      const lobeB = lobeA.clone();
      lobeB.position.set(0, 0.65, -0.38);
      lobeB.rotation.x = -0.55;
      loneGroup.add(lobeA, lobeB);
      tagPart(loneGroup, 'lone_pairs', partMeshes, new THREE.Vector3(0, 0.85, 0));

      root.add(o, ha, hb, bondGroup, loneGroup);
      break;
    }

    case 'carbon_atom': {
      const nucleus = new THREE.Group();
      const pMat = makeMat('#F97316', { roughness: 0.3, metalness: 0.2 });
      const nMat = makeMat('#94A3B8', { roughness: 0.5, metalness: 0.4 });
      for (let i = 0; i < 12; i++) {
        const theta = (i / 12) * Math.PI * 2;
        const y = ((i % 3) - 1) * 0.13;
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), i % 2 === 0 ? pMat : nMat);
        m.position.set(Math.cos(theta) * 0.13, y, Math.sin(theta) * 0.13);
        nucleus.add(m);
      }
      tagPart(nucleus, 'nucleus', partMeshes, new THREE.Vector3(0, 0.5, 0));

      const innerShell = new THREE.Group();
      const ringMat1 = makeMat('#60A5FA', { roughness: 0.3, metalness: 0.7 });
      innerShell.add(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.016, 10, 64), ringMat1));
      const eMat1 = makeMat('#60A5FA', { emissive: '#3B82F6', emissiveIntensity: 0.7 });
      for (let i = 0; i < 2; i++) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 14), eMat1);
        e.position.set(Math.cos(i * Math.PI) * 0.62, Math.sin(i * Math.PI) * 0.62, 0);
        innerShell.add(e);
      }
      innerShell.rotation.x = 0.6;
      tagPart(innerShell, 'inner_shell', partMeshes, new THREE.Vector3(-0.5, 0.3, 0));

      const outerShell = new THREE.Group();
      const ringMat2 = makeMat('#8B5CF6', { roughness: 0.3, metalness: 0.65 });
      outerShell.add(new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.018, 10, 72), ringMat2));
      const eMat2 = makeMat('#A78BFA', { emissive: '#8B5CF6', emissiveIntensity: 0.85 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 14), eMat2);
        e.position.set(Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0);
        outerShell.add(e);
      }
      outerShell.rotation.y = 0.8;
      outerShell.rotation.x = -0.35;
      tagPart(outerShell, 'outer_shell', partMeshes, new THREE.Vector3(0.65, -0.2, 0));

      root.add(nucleus, innerShell, outerShell);
      animate = (t) => {
        innerShell.rotation.z = t * 1.5;
        outerShell.rotation.z = -t * 0.9;
        outerShell.rotation.y = 0.8 + Math.sin(t * 0.4) * 0.25;
      };
      break;
    }

    case 'methane_tetrahedral': {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.32, seg, seg), makeMat('#334155', { roughness: 0.3, metalness: 0.65 }));
      tagPart(c, 'carbon_core', partMeshes, new THREE.Vector3(0, 0.3, 0));

      const verts = [
        new THREE.Vector3(1, 1, 1),
        new THREE.Vector3(1, -1, -1),
        new THREE.Vector3(-1, 1, -1),
        new THREE.Vector3(-1, -1, 1),
      ].map((v) => v.normalize().multiplyScalar(0.95));

      const hGroup = new THREE.Group();
      const hMat = makeMat('#F8FAFC', { roughness: 0.28, metalness: 0.12 });
      const bMat = makeMat('#94A3B8', { roughness: 0.4, metalness: 0.55 });
      verts.forEach((v) => {
        const h = new THREE.Mesh(new THREE.SphereGeometry(0.19, seg, seg), hMat);
        h.position.copy(v);
        hGroup.add(h, connectPoints(new THREE.Vector3(), v, 0.048, bMat));
      });
      tagPart(hGroup, 'hydrogens', partMeshes, new THREE.Vector3(0.55, 0.55, 0));

      const cageGroup = new THREE.Group();
      const cMat = makeMat('#087BFF', { transparent: true, opacity: 0.5 });
      for (let i = 0; i < verts.length; i++) {
        for (let j = i + 1; j < verts.length; j++) {
          cageGroup.add(connectPoints(verts[i], verts[j], 0.012, cMat));
        }
      }
      tagPart(cageGroup, 'cage', partMeshes, new THREE.Vector3(0, -0.5, 0));

      root.add(c, hGroup, cageGroup);
      animate = (t) => {
        root.rotation.y = t * 0.32;
      };
      break;
    }

    case 'human_heart': {
      const lv = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, seg, seg),
        makeMat('#7B1B29', { roughness: 0.34, metalness: 0.05 }),
      );
      lv.scale.set(0.84, 1.32, 0.8);
      lv.position.set(0.18, -0.15, -0.02);
      lv.rotation.z = 0.22;
      tagPart(lv, 'left_ventricle', partMeshes, new THREE.Vector3(0.55, -0.3, 0));

      const rv = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, seg, seg),
        makeMat('#5D1D2F', { roughness: 0.4, metalness: 0.06 }),
      );
      rv.scale.set(0.84, 1.16, 0.76);
      rv.position.set(-0.2, -0.1, 0.14);
      rv.rotation.z = -0.18;
      tagPart(rv, 'right_ventricle', partMeshes, new THREE.Vector3(-0.55, -0.2, 0.3));

      const atria = new THREE.Group();
      const la = new THREE.Mesh(new THREE.SphereGeometry(0.26, seg, seg), makeMat('#8E1F30', { roughness: 0.36 }));
      la.position.set(0.26, 0.4, -0.12);
      const ra = new THREE.Mesh(new THREE.SphereGeometry(0.27, seg, seg), makeMat('#4A233A', { roughness: 0.42 }));
      ra.position.set(-0.3, 0.36, 0.04);
      atria.add(la, ra);
      tagPart(atria, 'atria', partMeshes, new THREE.Vector3(0, 0.55, 0));

      const aortaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.32, 0.04),
        new THREE.Vector3(0.08, 0.82, 0.04),
        new THREE.Vector3(-0.06, 0.94, -0.1),
        new THREE.Vector3(-0.18, 0.65, -0.28),
      ]);
      const arch = new THREE.Mesh(
        new THREE.TubeGeometry(aortaCurve, 28, 0.11, 12, false),
        makeMat('#B92B3A', { roughness: 0.32, metalness: 0.05 }),
      );
      tagPart(arch, 'aorta', partMeshes, new THREE.Vector3(0, 0.96, -0.12));

      const svc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.095, 0.65, 14),
        makeMat('#2F5F94', { roughness: 0.38, metalness: 0.06 }),
      );
      svc.position.set(-0.4, 0.68, -0.04);

      const pulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.12, 0.22, 0.22),
        new THREE.Vector3(0, 0.54, 0.22),
        new THREE.Vector3(0.08, 0.62, 0.06),
      ]);
      const pulm = new THREE.Mesh(
        new THREE.TubeGeometry(pulmCurve, 18, 0.085, 12, false),
        makeMat('#2F5F94', { roughness: 0.38, metalness: 0.06 }),
      );

      const ladCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.28, 0.22),
        new THREE.Vector3(0.03, 0.08, 0.38),
        new THREE.Vector3(0.1, -0.16, 0.36),
        new THREE.Vector3(0.2, -0.45, 0.18),
      ]);
      const lad = new THREE.Mesh(
        new THREE.TubeGeometry(ladCurve, 20, 0.018, 8, false),
        makeMat('#E03A4C', { roughness: 0.3, metalness: 0.08 }),
      );

      root.add(lv, rv, atria, arch, svc, pulm, lad);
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
        new THREE.SphereGeometry(1.05, seg, seg, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
        makeMat('#10B981', { roughness: 0.48, metalness: 0.05, transparent: true, opacity: 0.85 }),
      );
      shell.material.side = THREE.DoubleSide;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.045, 12, 48), makeMat('#34D399', { roughness: 0.35 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.06;
      const membraneGroup = new THREE.Group();
      membraneGroup.add(shell, rim);
      tagPart(membraneGroup, 'membrane', partMeshes, new THREE.Vector3(0, -0.5, 0));

      const nucGroup = new THREE.Group();
      const nuc = new THREE.Mesh(new THREE.SphereGeometry(0.35, seg, seg), makeMat('#8B5CF6', { roughness: 0.3, emissive: '#5B21B6', emissiveIntensity: 0.25 }));
      nuc.position.set(0, 0.05, 0);
      const nucleolus = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), makeMat('#DDD6FE', { roughness: 0.25 }));
      nucleolus.position.set(0.06, 0.1, 0.06);
      nucGroup.add(nuc, nucleolus);
      tagPart(nucGroup, 'nucleus', partMeshes, new THREE.Vector3(0, 0.7, 0));

      const mitoGroup = new THREE.Group();
      const mMat = makeMat('#F59E0B', { roughness: 0.35 });
      [
        [0.58, -0.05, 0.22],
        [-0.54, -0.02, -0.35],
        [0.25, -0.1, -0.58],
      ].forEach(([x, y, z], idx) => {
        const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.24, 6, 14), mMat);
        m.position.set(x, y, z);
        m.rotation.set(0.3, idx * 1.1, Math.PI / 2);
        mitoGroup.add(m);
      });
      tagPart(mitoGroup, 'mitochondria', partMeshes, new THREE.Vector3(0.5, 0.55, 0.3));

      const golgiGroup = new THREE.Group();
      const gMat = makeMat('#087BFF', { roughness: 0.32 });
      for (let i = 0; i < 4; i++) {
        const bar = new THREE.Mesh(new THREE.TorusGeometry(0.24 - i * 0.03, 0.026, 8, 28, Math.PI * 0.9), gMat);
        bar.position.set(-0.48, 0.02 + i * 0.06, 0.38);
        bar.rotation.x = Math.PI / 2;
        golgiGroup.add(bar);
      }
      tagPart(golgiGroup, 'golgi', partMeshes, new THREE.Vector3(-0.6, 0.55, 0.4));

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
      const steps = 18;
      const height = 2.4;
      const r = 0.52;

      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const y = f * height - height / 2;
        const a = f * Math.PI * 2.8;
        const pA = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        const pB = new THREE.Vector3(Math.cos(a + Math.PI) * r, y, Math.sin(a + Math.PI) * r);
        strandPtsA.push(pA);
        strandPtsB.push(pB);

        if (i % 1 === 0 && i < steps) {
          const isAT = i % 2 === 0;
          const rung = connectPoints(
            pA,
            pB,
            0.034,
            makeMat(isAT ? '#8B5CF6' : '#14B8A6', { roughness: 0.3, emissive: isAT ? '#6D28D9' : '#0F766E', emissiveIntensity: 0.25 }),
          );
          if (isAT) atGroup.add(rung);
          else cgGroup.add(rung);
        }
      }

      const backMat = makeMat('#087BFF', { roughness: 0.28, metalness: 0.55 });
      backboneGroup.add(
        new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsA), 60, 0.055, 10, false), backMat),
        new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsB), 60, 0.055, 10, false), backMat),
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
      const fMat = makeMat('#64748B', { roughness: 0.4, metalness: 0.72 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.9), fMat);
      base.position.y = -1.0;
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 12), fMat);
      pL.position.set(-0.68, 0, 0);
      const pR = pL.clone();
      pR.position.x = 0.68;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 0.14), fMat);
      bar.position.y = 1.0;
      frame.add(base, pL, pR, bar);
      tagPart(frame, 'frame', partMeshes, new THREE.Vector3(0, -0.3, -0.5));

      const pivot = new THREE.Group();
      pivot.position.set(0, 0.96, 0);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.48, 10), makeMat('#CBD5E1', { metalness: 0.85, roughness: 0.2 }));
      rod.position.y = -0.74;
      tagPart(rod, 'rod', partMeshes, new THREE.Vector3(0, 0.2, 0.3));

      const bob = new THREE.Mesh(new THREE.SphereGeometry(0.24, seg, seg), makeMat('#F59E0B', { metalness: 0.78, roughness: 0.22 }));
      bob.position.y = -1.5;
      tagPart(bob, 'bob', partMeshes, new THREE.Vector3(0, -0.3, 0.45));
      pivot.add(rod, bob);

      root.add(frame, pivot);
      animate = (t) => {
        pivot.rotation.z = Math.sin(t * 2.1) * 0.52;
      };
      break;
    }

    case 'optical_lens': {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 0.7), makeMat('#1E293B', { roughness: 0.6, metalness: 0.4 }));
      bench.position.y = -0.68;
      const lens = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, seg, seg),
        makeMat('#38BDF8', { transparent: true, opacity: 0.52, roughness: 0.08, metalness: 0.1 }),
      );
      lens.scale.set(0.22, 1, 1);
      lens.position.set(-0.2, 0, 0);
      tagPart(lens, 'lens', partMeshes, new THREE.Vector3(0, 0.6, 0));

      const raysGroup = new THREE.Group();
      const rayMat = makeMat('#FACC15', { emissive: '#EAB308', emissiveIntensity: 0.65 });
      const focalPt = new THREE.Vector3(1.12, 0, 0);
      [-0.45, -0.22, 0, 0.22, 0.45].forEach((y) => {
        raysGroup.add(connectPoints(new THREE.Vector3(-1.4, y, 0), new THREE.Vector3(-0.2, y, 0), 0.018, rayMat));
        raysGroup.add(connectPoints(new THREE.Vector3(-0.2, y, 0), focalPt, 0.018, rayMat));
      });
      tagPart(raysGroup, 'rays', partMeshes, new THREE.Vector3(-0.35, 0.35, 0));

      const focus = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 18), makeMat('#8B5CF6', { emissive: '#8B5CF6', emissiveIntensity: 0.9 }));
      focus.position.copy(focalPt);
      tagPart(focus, 'focus', partMeshes, new THREE.Vector3(0.55, 0.3, 0));

      root.add(bench, lens, raysGroup, focus);
      break;
    }

    case 'solenoid_coil': {
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.85, 24), makeMat('#475569', { metalness: 0.78, roughness: 0.32 }));
      core.rotation.z = Math.PI / 2;
      tagPart(core, 'core', partMeshes, new THREE.Vector3(0, -0.5, 0));

      const coilPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 140; i++) {
        const f = i / 140;
        const a = f * Math.PI * 16;
        coilPts.push(new THREE.Vector3((f - 0.5) * 1.65, Math.cos(a) * 0.35, Math.sin(a) * 0.35));
      }
      const coil = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 140, 0.042, 8, false),
        makeMat('#EA580C', { metalness: 0.85, roughness: 0.22 }),
      );
      tagPart(coil, 'coil', partMeshes, new THREE.Vector3(0, 0.5, 0));

      const fieldGroup = new THREE.Group();
      const fMat = makeMat('#8B5CF6', { emissive: '#7C3AED', emissiveIntensity: 0.55, transparent: true, opacity: 0.75 });
      [0.62, 0.9].forEach((rad) => {
        const loop = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.015, 8, 56), fMat);
        loop.scale.set(1.45, 0.75, 1);
        fieldGroup.add(loop);
        const loop2 = loop.clone();
        loop2.rotation.x = Math.PI / 2;
        fieldGroup.add(loop2);
      });
      tagPart(fieldGroup, 'field_loops', partMeshes, new THREE.Vector3(0, 0.85, 0));

      root.add(core, coil, fieldGroup);
      animate = (t) => {
        fieldGroup.rotation.x = t * 0.35;
      };
      break;
    }

    case 'solar_system': {
      const sun = new THREE.Mesh(new THREE.SphereGeometry(0.36, seg, seg), makeMat('#F59E0B', { emissive: '#F59E0B', emissiveIntensity: 1.05, roughness: 0.3 }));
      tagPart(sun, 'sun', partMeshes, new THREE.Vector3(0, 0.6, 0));

      const orbitGroup = new THREE.Group();
      const oMat = makeMat('#8B5CF6', { transparent: true, opacity: 0.45 });
      [0.62, 0.92, 1.28, 1.68].forEach((rad) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.008, 6, 72), oMat);
        ring.rotation.x = Math.PI / 2;
        orbitGroup.add(ring);
      });
      tagPart(orbitGroup, 'orbits', partMeshes, new THREE.Vector3(0, -0.45, 0));

      const earthPivot = new THREE.Group();
      const earth = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 18), makeMat('#087BFF', { roughness: 0.4 }));
      earth.position.x = 0.92;
      const marsPivot = new THREE.Group();
      const mars = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 16), makeMat('#EF4444', { roughness: 0.55 }));
      mars.position.x = 1.28;
      const mercuryPivot = new THREE.Group();
      const mercury = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 14), makeMat('#94A3B8', { roughness: 0.7 }));
      mercury.position.x = 0.62;
      const innerGroup = new THREE.Group();
      earthPivot.add(earth);
      marsPivot.add(mars);
      mercuryPivot.add(mercury);
      innerGroup.add(mercuryPivot, earthPivot, marsPivot);
      tagPart(innerGroup, 'inner_planets', partMeshes, new THREE.Vector3(0.45, 0.35, 0));

      const saturnPivot = new THREE.Group();
      const saturnWrap = new THREE.Group();
      saturnWrap.position.x = 1.68;
      const satBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 20), makeMat('#EAB308', { roughness: 0.45 }));
      const satRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 4, 48), makeMat('#FDE68A', { roughness: 0.55 }));
      satRing.scale.set(1, 1, 0.14);
      satRing.rotation.x = Math.PI / 2 - 0.36;
      saturnWrap.add(satBody, satRing);
      saturnPivot.add(saturnWrap);
      tagPart(saturnPivot, 'saturn', partMeshes, new THREE.Vector3(0.65, 0.55, 0));

      root.add(sun, orbitGroup, innerGroup, saturnPivot);
      animate = (t) => {
        mercuryPivot.rotation.y = t * 1.6;
        earthPivot.rotation.y = t * 0.9;
        marsPivot.rotation.y = t * 0.62;
        saturnPivot.rotation.y = t * 0.36;
      };
      break;
    }

    case 'spiral_galaxy': {
      const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.28, seg, seg), makeMat('#FDE68A', { emissive: '#F59E0B', emissiveIntensity: 0.95 }));
      bulge.scale.set(1.2, 0.52, 1.2);
      tagPart(bulge, 'bulge', partMeshes, new THREE.Vector3(0, 0.6, 0));

      const count = lowEndMode ? 360 : 900;
      const starGeo = new THREE.SphereGeometry(0.022, 6, 6);
      const starMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
      const inst = new THREE.InstancedMesh(starGeo, starMat, count);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();

      for (let i = 0; i < count; i++) {
        const arm = i % 3;
        const dist = 0.25 + Math.pow(Math.random(), 0.78) * 1.45;
        const spin = dist * 3.1 + (arm * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.45;
        const y = (Math.random() - 0.5) * (0.18 / (dist + 0.3));
        dummy.position.set(Math.cos(spin) * dist, y, Math.sin(spin) * dist);
        const s = 0.5 + Math.random() * 1.4;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.set(dist < 0.7 ? '#FDE68A' : i % 2 === 0 ? '#A78BFA' : '#60A5FA');
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      tagPart(inst, 'arms', partMeshes, new THREE.Vector3(0, -0.3, 0));

      root.add(bulge, inst);
      animate = (t) => {
        root.rotation.y = t * 0.22;
      };
      break;
    }

    case 'eclipse_system': {
      const sun = new THREE.Mesh(new THREE.SphereGeometry(0.42, seg, seg), makeMat('#F59E0B', { emissive: '#F59E0B', emissiveIntensity: 1.0 }));
      sun.position.set(-1.15, 0, 0);
      tagPart(sun, 'sun_beacon', partMeshes, new THREE.Vector3(-0.5, 0.3, 0));

      const earth = new THREE.Mesh(new THREE.SphereGeometry(0.24, seg, seg), makeMat('#087BFF', { roughness: 0.42 }));
      earth.position.set(0.9, 0, 0);
      tagPart(earth, 'earth', partMeshes, new THREE.Vector3(0.5, 0.3, 0));

      const moonPivot = new THREE.Group();
      moonPivot.position.set(0.9, 0, 0);
      const moon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 16), makeMat('#CBD5E1', { roughness: 0.8 }));
      moon.position.set(-0.52, 0, 0);
      moonPivot.add(moon);
      tagPart(moonPivot, 'moon', partMeshes, new THREE.Vector3(0, 0.65, 0));

      root.add(sun, earth, moonPivot);
      animate = (t) => {
        moonPivot.rotation.y = t * 0.7;
        moonPivot.rotation.z = Math.sin(t * 0.35) * 0.14;
      };
      break;
    }

    case 'led_circuit_board': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 1.4), makeMat('#15803D', { roughness: 0.55, metalness: 0.1 }));
      pcb.position.y = -0.3;
      tagPart(pcb, 'pcb', partMeshes, new THREE.Vector3(0, -0.5, 0));

      const batt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.32), makeMat('#1E293B', { roughness: 0.4, metalness: 0.5 }));
      batt.position.set(-0.78, 0.04, 0);
      tagPart(batt, 'battery', partMeshes, new THREE.Vector3(-0.6, 0.45, 0));

      const res = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.55, 16), makeMat('#D97706', { roughness: 0.45 }));
      res.rotation.z = Math.PI / 2;
      res.position.set(0.08, 0.04, -0.35);
      tagPart(res, 'resistor', partMeshes, new THREE.Vector3(0, 0.55, -0.45));

      const led = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 18), makeMat('#8B5CF6', { emissive: '#8B5CF6', emissiveIntensity: 1.0, transparent: true, opacity: 0.9 }));
      dome.position.set(0.75, 0.16, 0.25);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.18, 18), makeMat('#CBD5E1', { metalness: 0.8, roughness: 0.25 }));
      base.position.set(0.75, -0.02, 0.25);
      led.add(dome, base);
      tagPart(led, 'led', partMeshes, new THREE.Vector3(0.55, 0.65, 0.2));

      const wirePath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.78, -0.18, -0.35),
          new THREE.Vector3(0.75, -0.18, -0.35),
          new THREE.Vector3(0.75, -0.18, 0.25),
          new THREE.Vector3(-0.78, -0.18, 0.25),
        ],
        true,
      );
      const trace = new THREE.Mesh(new THREE.TubeGeometry(wirePath, 60, 0.022, 8, true), makeMat('#F59E0B', { metalness: 0.85, roughness: 0.2 }));
      const electron = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), makeMat('#FFFFFF', { emissive: '#A78BFA', emissiveIntensity: 1.2 }));

      root.add(pcb, batt, res, led, trace, electron);
      animate = (t) => {
        const pt = wirePath.getPointAt((t * 0.35) % 1);
        electron.position.copy(pt);
        dome.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
      };
      break;
    }

    case 'gear_transmission': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 1.1), makeMat('#1E293B', { roughness: 0.5, metalness: 0.55 }));
      base.position.y = -0.32;
      tagPart(base, 'baseplate', partMeshes, new THREE.Vector3(0, -0.5, 0));

      const makeGear = (radius: number, teeth: number, color: string) => {
        const g = new THREE.Group();
        const mat = makeMat(color, { metalness: 0.72, roughness: 0.28 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.24, 28), mat);
        g.add(body);
        for (let i = 0; i < teeth; i++) {
          const a = (i / teeth) * Math.PI * 2;
          const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.23, 0.15), mat);
          tooth.position.set(Math.cos(a) * (radius + 0.05), 0, Math.sin(a) * (radius + 0.05));
          tooth.rotation.y = -a;
          g.add(tooth);
        }
        return g;
      };

      const driver = makeGear(0.38, 8, '#8B5CF6');
      driver.position.set(-0.56, 0, 0);
      tagPart(driver, 'driver_gear', partMeshes, new THREE.Vector3(-0.45, 0.55, 0));

      const driven = makeGear(0.66, 14, '#CBD5E1');
      driven.position.set(0.56, 0, 0);
      tagPart(driven, 'driven_gear', partMeshes, new THREE.Vector3(0.45, 0.55, 0));

      root.add(base, driver, driven);
      animate = (t) => {
        driver.rotation.y = t * 1.4;
        driven.rotation.y = -t * (1.4 * (8 / 14)) + 0.16;
      };
      break;
    }

    case 'piston_engine': {
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.56, 1.5, 24, 1, true),
        makeMat('#94A3B8', { transparent: true, opacity: 0.35, metalness: 0.7, roughness: 0.2 }),
      );
      sleeve.position.y = 0.28;
      sleeve.material.side = THREE.DoubleSide;
      tagPart(sleeve, 'cylinder', partMeshes, new THREE.Vector3(0.65, 0.35, 0));

      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 24), makeMat('#E2E8F0', { metalness: 0.78, roughness: 0.24 }));
      tagPart(piston, 'piston', partMeshes, new THREE.Vector3(0, 0.65, 0));

      const crankGroup = new THREE.Group();
      crankGroup.position.set(0, -0.78, 0);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 24), makeMat('#334155', { metalness: 0.8, roughness: 0.28 }));
      disc.rotation.x = Math.PI / 2;
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 14), makeMat('#8B5CF6', { emissive: '#7C3AED', emissiveIntensity: 0.4 }));
      pin.position.set(0.24, 0, 0.12);
      crankGroup.add(disc, pin);
      tagPart(crankGroup, 'crank', partMeshes, new THREE.Vector3(0, -0.45, 0.4));

      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.92, 0.08), makeMat('#8B5CF6', { metalness: 0.68, roughness: 0.3 }));
      root.add(sleeve, piston, crankGroup, rod);

      animate = (t) => {
        const a = t * 2.8;
        crankGroup.rotation.z = a;
        const pinX = Math.cos(a) * 0.24;
        const pinY = -0.78 + Math.sin(a) * 0.24;
        const pistonY = pinY + 0.96;
        piston.position.y = pistonY;
        rod.position.set(pinX * 0.5, (pinY + pistonY) * 0.5, 0.1);
        rod.rotation.z = Math.atan2(pinX, pistonY - pinY);
      };
      break;
    }

    case 'platonic_icosahedron': {
      const icoGeo = new THREE.IcosahedronGeometry(1.0, 0);
      const wire = new THREE.LineSegments(
        new THREE.EdgesGeometry(icoGeo),
        new THREE.LineBasicMaterial({ color: '#E2E8F0' }),
      );
      tagPart(wire, 'outer_frame', partMeshes, new THREE.Vector3(0, 0.55, 0));

      const dual = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.56, 0),
        makeMat('#8B5CF6', { roughness: 0.26, metalness: 0.42, transparent: true, opacity: 0.82 }),
      );
      tagPart(dual, 'inner_dual', partMeshes, new THREE.Vector3(0, -0.45, 0));

      root.add(wire, dual);
      animate = (t) => {
        wire.rotation.y = t * 0.35;
        wire.rotation.x = t * 0.18;
        dual.rotation.y = -t * 0.5;
      };
      break;
    }

    case 'torus_knot': {
      const knot = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.68, 0.18, lowEndMode ? 72 : 130, 18, 2, 3),
        makeMat('#8B5CF6', { roughness: 0.22, metalness: 0.58, emissive: '#5B21B6', emissiveIntensity: 0.18 }),
      );
      tagPart(knot, 'knot', partMeshes, new THREE.Vector3(0, 0.45, 0));

      const refRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.015, 8, 64), makeMat('#64748B', { metalness: 0.6 }));
      refRing.rotation.x = Math.PI / 2;
      tagPart(refRing, 'axis_ring', partMeshes, new THREE.Vector3(0, -0.45, 0));

      root.add(knot, refRing);
      animate = (t) => {
        knot.rotation.y = t * 0.42;
        knot.rotation.x = Math.sin(t * 0.3) * 0.25;
      };
      break;
    }

    case 'sine_saddle_surface':
    default: {
      const segs = lowEndMode ? 24 : 40;
      const geo = new THREE.PlaneGeometry(2.2, 2.2, segs, segs);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, Math.sin(x * 2.1) * Math.cos(z * 2.1) * 0.38);
      }
      geo.computeVertexNormals();
      const surf = new THREE.Mesh(
        geo,
        makeMat('#14B8A6', { roughness: 0.32, metalness: 0.35 }),
      );
      surf.material.side = THREE.DoubleSide;
      tagPart(surf, 'surface', partMeshes, new THREE.Vector3(0, 0.5, 0));

      const axes = new THREE.AxesHelper(1.35);
      tagPart(axes, 'axes', partMeshes, new THREE.Vector3(0, -0.35, 0));

      root.add(surf, axes);
      animate = (t) => {
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const z = p.getZ(i);
          p.setY(i, Math.sin(x * 2.1 + t * 0.9) * Math.cos(z * 2.1) * 0.36);
        }
        p.needsUpdate = true;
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
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}
