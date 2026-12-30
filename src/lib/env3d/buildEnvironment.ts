import * as THREE from 'three';
import { createSeededRng, createTerrainSampler, isPointOnRoad, type TerrainSampler } from './noise';
import type { EnvTextureLibrary } from './pbrTextures';
import {
  ENV_PLATFORM_PROFILES,
  type EnvConfig,
} from './types';

interface VehicleTrack {
  axis: 'x' | 'z';
  laneCoord: number;
  laneOffset: number;
  pos: number;
  min: number;
  max: number;
  dir: 1 | -1;
  speed: number;
  bobPhase: number;
}

interface TerrainChunk {
  mesh: THREE.Mesh;
  centerX: number;
  centerZ: number;
  halfSize: number;
}

export interface BuiltEnvironment {
  group: THREE.Group;
  sampler: TerrainSampler;
  emitterOrigin: THREE.Vector3;
  counts: {
    buildings: number;
    trees: number;
    props: number;
    vehicles: number;
    lods: number;
    chunksTotal: number;
    instances: number;
  };
  update: (
    dt: number,
    timeSec: number,
    config: EnvConfig,
    cameraPos: THREE.Vector3,
    isNight: boolean,
  ) => { chunksLoaded: number };
  applyMaterialOverrides: (config: EnvConfig) => void;
  dispose: () => void;
}

function makeBiomeVertexColor(
  h: number,
  slope: number,
  config: EnvConfig,
  out: THREE.Color,
): THREE.Color {
  const wl = config.waterLevel;
  if (config.biome === 'arid_outpost') {
    if (h < wl + 0.5) return out.setHex(0x8e7250);
    if (slope > 0.72) return out.setHex(0x9a5d3e);
    if (h > config.terrainAmplitude * 0.65) return out.setHex(0xb8764c);
    return out.setHex(0xc99c6b);
  }
  if (config.biome === 'alpine_valley') {
    if (h < wl + 0.3) return out.setHex(0x6d706a);
    if (h > config.terrainAmplitude * 0.68) return out.setHex(0xe8eef4);
    if (slope > 0.62) return out.setHex(0x666d74);
    if (h > config.terrainAmplitude * 0.4) return out.setHex(0x526b49);
    return out.setHex(0x4a7340);
  }
  if (config.biome === 'river_canyon') {
    if (h < wl + 0.35) return out.setHex(0x7c705d);
    if (slope > 0.58) return out.setHex(0x915b43);
    if (h > config.terrainAmplitude * 0.55) return out.setHex(0x7f6c50);
    return out.setHex(0x5e7c47);
  }
  if (config.biome === 'tropical_archipelago') {
    if (h < wl - 0.8) return out.setHex(0x3a7c7a);
    if (h < wl + 1.1) return out.setHex(0xded2a4);
    if (slope > 0.65) return out.setHex(0x5c6659);
    return out.setHex(0x3b8a42);
  }
  // coastal_city
  if (h < wl - 0.4) return out.setHex(0x4f6870);
  if (h < wl + 1.0) return out.setHex(0xd4c89e);
  if (slope > 0.6) return out.setHex(0x686e75);
  return out.setHex(0x527347);
}

/**
 * Assemble the complete procedural 3D environment:
 * - Multi-chunk level-streamed heightfield terrain with slope/elevation biome shading
 * - Procedural road network + curbs + bridges
 * - Hero THREE.LOD architectural landmarks (High / Medium / Low detail tiers)
 * - Instanced multi-part buildings, trees, streetlights, boulders, utility pylons & moving vehicles
 * - Layered volumetric valley mist sheets
 */
export function buildProceduralEnvironment(
  config: EnvConfig,
  textures: EnvTextureLibrary,
): BuiltEnvironment {
  const profile = ENV_PLATFORM_PROFILES[config.platformProfile];
  const sampler = createTerrainSampler(config);
  const rng = createSeededRng(config.seed);

  const group = new THREE.Group();
  group.name = `SCARVEX_Env_${config.biome}_${config.seed}`;

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Shared editable PBR materials
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.materials.terrainTint),
      map: textures.terrainDetail.map,
      normalMap: textures.terrainDetail.normalMap,
      roughnessMap: textures.terrainDetail.roughnessMap,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.FrontSide,
    }),
  );

  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.asphalt.map,
      normalMap: textures.asphalt.normalMap,
      roughnessMap: textures.asphalt.roughnessMap,
      roughness: 0.78,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concrete.map,
      normalMap: textures.concrete.normalMap,
      roughnessMap: textures.concrete.roughnessMap,
      roughness: 0.82,
      metalness: 0.14,
    }),
  );

  const buildingFacadeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.materials.buildingTint),
      map: textures.facade.map,
      normalMap: textures.facade.normalMap,
      roughnessMap: textures.facade.roughnessMap,
      metalnessMap: textures.facade.metalnessMap,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: textures.facade.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.48,
      metalness: 0.48,
      envMapIntensity: 1.38,
    }),
  );

  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b535e,
      normalMap: textures.concrete.normalMap,
      roughness: 0.86,
      metalness: 0.18,
    }),
  );

  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x564132,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );

  const foliageMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff, // multiplied by per-instance tint
      map: textures.foliage.map,
      normalMap: textures.foliage.normalMap,
      roughnessMap: textures.foliage.roughnessMap,
      roughness: 0.85,
      metalness: 0.02,
    }),
  );

  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: config.biome === 'arid_outpost' ? 0x996446 : 0x6f747c,
      normalMap: textures.concrete.normalMap,
      roughness: 0.92,
      metalness: 0.06,
      flatShading: true,
    }),
  );

  const poleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c323b,
      roughness: 0.35,
      metalness: 0.82,
    }),
  );

  const lampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f0dd,
      emissive: new THREE.Color(0xffcf7a),
      emissiveIntensity: 0.25,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );

  const vehicleBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff, // tinted per instance
      roughness: 0.22,
      metalness: 0.76,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.45,
    }),
  );

  const vehicleGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a2736,
      roughness: 0.1,
      metalness: 0.92,
      envMapIntensity: 1.65,
    }),
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff1c4),
      emissiveIntensity: 0.2,
      roughness: 0.1,
    }),
  );

  // =========================================================================
  // 1. MULTI-CHUNK LEVEL-STREAMED TERRAIN
  // =========================================================================
  const chunks: TerrainChunk[] = [];
  const grid = config.chunkGrid;
  const chunkSize = config.worldSize / grid;
  const segs = profile.terrainSegmentsPerChunk;
  const startOffset = -config.worldSize * 0.5 + chunkSize * 0.5;
  const _col = new THREE.Color();

  for (let gx = 0; gx < grid; gx++) {
    for (let gz = 0; gz < grid; gz++) {
      const cx = startOffset + gx * chunkSize;
      const cz = startOffset + gz * chunkSize;

      const geo = trackGeo(new THREE.PlaneGeometry(chunkSize, chunkSize, segs, segs));
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + cx;
        const wz = pos.getZ(i) + cz;
        const h = sampler.heightAt(wx, wz);
        const s = sampler.slopeAt(wx, wz);
        pos.setY(i, h);
        makeBiomeVertexColor(h, s, config, _col);
        // Multi-frequency organic micro-variation + realistic wet shoreline darkening
        const nLo = Math.sin(wx * 0.11 + 0.6) * Math.cos(wz * 0.13 - 0.4) * 0.06;
        const nHi = Math.sin(wx * 0.37 - wz * 0.29) * 0.035;
        const wetFactor =
          h >= config.waterLevel - 0.5 && h <= config.waterLevel + 0.95
            ? 0.76 + 0.24 * Math.max(0, (h - (config.waterLevel - 0.5)) / 1.45)
            : 1.0;
        const jitter = (0.95 + nLo + nHi) * wetFactor;
        colors[i * 3] = Math.min(1, _col.r * jitter);
        colors[i * 3 + 1] = Math.min(1, _col.g * jitter);
        colors[i * 3 + 2] = Math.min(1, _col.b * jitter);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.name = `Terrain_Chunk_${gx}_${gz}`;
      mesh.position.set(cx, 0, cz);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      group.add(mesh);

      chunks.push({ mesh, centerX: cx, centerZ: cz, halfSize: chunkSize * 0.5 });
    }
  }

  // =========================================================================
  // 2. PROCEDURAL ROADS, CURBS & BRIDGES
  // =========================================================================
  const roadGroup = new THREE.Group();
  roadGroup.name = 'Road_Infrastructure';
  const layout = sampler.roadLayout;
  const roadSpan = layout.halfCitySpan * 2 + 10;
  const sampleSteps = 22;

  const buildRoadRibbon = (axis: 'x' | 'z', fixedCoord: number) => {
    const halfW = layout.roadWidth * 0.5;
    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= sampleSteps; i++) {
      const t = i / sampleSteps;
      const along = -roadSpan * 0.5 + t * roadSpan;
      const xC = axis === 'z' ? along : fixedCoord;
      const zC = axis === 'x' ? along : fixedCoord;
      const groundH = sampler.heightAt(xC, zC);
      const y = Math.max(groundH + 0.18, config.waterLevel + 1.35);

      if (axis === 'x') {
        vertices.push(fixedCoord - halfW, y, along);
        vertices.push(fixedCoord + halfW, y, along);
      } else {
        vertices.push(along, y, fixedCoord - halfW);
        vertices.push(along, y, fixedCoord + halfW);
      }
      uvs.push(0, t * 14, 1, t * 14);
    }
    for (let i = 0; i < sampleSteps; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }

    const rGeo = trackGeo(new THREE.BufferGeometry());
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    rGeo.setIndex(indices);
    rGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(rGeo, roadMat);
    roadMesh.name = `Road_${axis}_${Math.round(fixedCoord)}`;
    roadMesh.receiveShadow = true;
    roadGroup.add(roadMesh);

    // Bridge support piers wherever the road spans above water
    if (config.infrastructureEnabled) {
      const pierGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.85, 8, 8));
      for (let i = 1; i < sampleSteps; i += 2) {
        const t = i / sampleSteps;
        const along = -roadSpan * 0.5 + t * roadSpan;
        const xC = axis === 'z' ? along : fixedCoord;
        const zC = axis === 'x' ? along : fixedCoord;
        const gH = sampler.heightAt(xC, zC);
        const rY = Math.max(gH + 0.18, config.waterLevel + 1.35);
        if (rY - gH > 0.85) {
          const pier = new THREE.Mesh(pierGeo, concreteMat);
          pier.position.set(xC, (rY + gH) * 0.5 - 0.6, zC);
          pier.scale.y = Math.max(0.25, (rY - gH + 1.2) / 8);
          pier.castShadow = true;
          pier.receiveShadow = true;
          roadGroup.add(pier);
        }
      }
    }
  };

  if (config.cityDensity > 0.08 || config.infrastructureEnabled) {
    for (const rx of layout.xCoords) buildRoadRibbon('x', rx);
    for (const rz of layout.zCoords) buildRoadRibbon('z', rz);
  }
  group.add(roadGroup);

  // =========================================================================
  // 3. HERO THREE.LOD ARCHITECTURAL LANDMARKS (High / Medium / Low detail)
  // =========================================================================
  const lodGroup = new THREE.Group();
  lodGroup.name = 'LOD_Landmarks';
  let lodCount = 0;

  const createLandmarkLOD = (x: number, z: number, height: number, title: string) => {
    const groundY = Math.max(sampler.heightAt(x, z), config.waterLevel + 1.2);
    const lod = new THREE.LOD();
    lod.name = title;
    lod.position.set(x, groundY, z);

    // LOD 0 — High detail composite landmark tower
    const high = new THREE.Group();
    const podium = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, height * 0.2, 14)), concreteMat);
    podium.position.y = height * 0.1;
    podium.castShadow = true;
    podium.receiveShadow = true;
    const shaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, height * 0.62, 9.6)), buildingFacadeMat);
    shaft.position.y = height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 4.8, height * 0.18, 8)), concreteMat);
    crown.position.y = height * 0.9;
    crown.castShadow = true;
    const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.4, 9.5, 6)), poleMat);
    spire.position.y = height + 4.75;
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.48, 10, 8)), lampMat);
    beacon.position.y = height + 9.6;
    high.add(podium, shaft, crown, spire, beacon);

    // LOD 1 — Medium detail proxy
    const mid = new THREE.Group();
    const midBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11, height * 0.85, 11)), buildingFacadeMat);
    midBody.position.y = height * 0.425;
    const midCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.8, height * 0.22, 6)), roofMat);
    midCap.position.y = height * 0.95;
    mid.add(midBody, midCap);

    // LOD 2 — Far silhouette proxy
    const low = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11, height, 11)), concreteMat);
    low.position.y = height * 0.5;

    lod.addLevel(high, 0);
    lod.addLevel(mid, profile.lodNearDist);
    lod.addLevel(low, profile.lodMidDist);
    lodGroup.add(lod);
    lodCount += 1;
  };

  if (config.cityDensity > 0.15) {
    const landmarkSpots = [
      { x: 0, z: config.biome === 'coastal_city' ? -18 : 0, h: 48, n: 'Hero_Civic_Tower_LOD' },
      { x: -24, z: config.biome === 'coastal_city' ? -30 : -14, h: 36, n: 'Hero_West_Spire_LOD' },
      { x: 26, z: config.biome === 'coastal_city' ? -28 : 16, h: 32, n: 'Hero_East_Observatory_LOD' },
    ];
    for (const s of landmarkSpots) {
      if (!isPointOnRoad(s.x, s.z, layout, 6.0) && !sampler.isWaterAt(s.x, s.z)) {
        createLandmarkLOD(s.x, s.z, s.h * (0.65 + config.cityDensity * 0.55), s.n);
      }
    }
  }
  group.add(lodGroup);

  // =========================================================================
  // 4. INSTANCED MULTI-PART BUILDINGS
  // =========================================================================
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let buildingCount = 0;

  const targetBuildings = Math.floor(profile.maxBuildings * Math.pow(config.cityDensity, 0.85));
  const bPositions: Array<{ x: number; y: number; z: number; w: number; h: number; d: number; rotY: number }> = [];

  const cityBound = layout.halfCitySpan * 1.15;
  let attempts = 0;
  while (bPositions.length < targetBuildings && attempts < targetBuildings * 10 + 100) {
    attempts++;
    const x = (rng() - 0.5) * cityBound * 2;
    const z =
      config.biome === 'coastal_city'
        ? (rng() - 0.72) * cityBound * 1.7
        : (rng() - 0.5) * cityBound * 2;
    if (isPointOnRoad(x, z, layout, 4.4)) continue;
    const h = sampler.heightAt(x, z);
    if (h <= config.waterLevel + 1.15) continue;
    if (sampler.slopeAt(x, z) > 0.42) continue;

    // Avoid overlapping hero landmarks
    if (Math.hypot(x, z + (config.biome === 'coastal_city' ? 18 : 0)) < 14) continue;

    const distCenter = Math.hypot(x, z) / Math.max(20, cityBound);
    const heightScale = Math.max(0.28, 1.28 - distCenter * 0.85);
    const w = 3.2 + rng() * 5.2;
    const d = 3.2 + rng() * 5.2;
    const bh = (6 + rng() * 28) * heightScale;
    const rotY = Math.floor(rng() * 4) * (Math.PI / 2);
    bPositions.push({ x, y: h, z, w, h: bh, d, rotY });
  }

  buildingCount = bPositions.length;
  let emitterOrigin = new THREE.Vector3(18, sampler.heightAt(18, -12) + 4, -12);

  if (buildingCount > 0) {
    const bBodyGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    bBodyGeo.translate(0, 0.5, 0);
    const bRoofGeo = trackGeo(new THREE.BoxGeometry(1.04, 0.14, 1.04));
    const bHvacGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.24, 0.36));

    const bBodies = new THREE.InstancedMesh(bBodyGeo, buildingFacadeMat, buildingCount);
    const bRoofs = new THREE.InstancedMesh(bRoofGeo, roofMat, buildingCount);
    const bHvacs = new THREE.InstancedMesh(bHvacGeo, concreteMat, buildingCount);
    bBodies.name = 'Instanced_Buildings_Body';
    bRoofs.name = 'Instanced_Buildings_Roof';
    bHvacs.name = 'Instanced_Buildings_RooftopUnits';
    bBodies.castShadow = true;
    bBodies.receiveShadow = true;
    bRoofs.receiveShadow = true;

    for (let i = 0; i < buildingCount; i++) {
      const b = bPositions[i];
      dummy.position.set(b.x, b.y - 0.35, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bBodies.setMatrixAt(i, dummy.matrix);

      const shade = 0.78 + rng() * 0.32;
      tint.setRGB(shade, shade * (0.98 + rng() * 0.04), shade * (0.96 + rng() * 0.08));
      bBodies.setColorAt(i, tint);

      dummy.position.set(b.x, b.y - 0.35 + b.h + 0.07, b.z);
      dummy.scale.set(b.w, 1, b.d);
      dummy.updateMatrix();
      bRoofs.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.x + (rng() - 0.5) * b.w * 0.25, b.y - 0.35 + b.h + 0.55, b.z);
      dummy.scale.set(b.w * 0.48, 3.2, b.d * 0.48);
      dummy.updateMatrix();
      bHvacs.setMatrixAt(i, dummy.matrix);
    }

    bBodies.instanceMatrix.needsUpdate = true;
    bRoofs.instanceMatrix.needsUpdate = true;
    bHvacs.instanceMatrix.needsUpdate = true;
    if (bBodies.instanceColor) bBodies.instanceColor.needsUpdate = true;
    bBodies.computeBoundingSphere();
    bRoofs.computeBoundingSphere();
    bHvacs.computeBoundingSphere();

    group.add(bBodies, bRoofs, bHvacs);

    const sampleB = bPositions[Math.floor(bPositions.length / 2)];
    emitterOrigin = new THREE.Vector3(sampleB.x, sampleB.y + sampleB.h + 0.5, sampleB.z);
  }

  // =========================================================================
  // 5. INSTANCED MULTI-PART VEGETATION (Trunks + Dual Canopy Tiers)
  // =========================================================================
  const targetTrees = Math.floor(profile.maxTrees * config.treeDensity);
  const treeSpots: Array<{ x: number; y: number; z: number; s: number; rot: number; tintHex: number }> = [];
  const halfWorld = config.worldSize * 0.47;

  let tAttempts = 0;
  while (treeSpots.length < targetTrees && tAttempts < targetTrees * 8 + 120) {
    tAttempts++;
    const x = (rng() - 0.5) * halfWorld * 2;
    const z = (rng() - 0.5) * halfWorld * 2;
    if (isPointOnRoad(x, z, layout, 3.2)) continue;
    const h = sampler.heightAt(x, z);
    if (h <= config.waterLevel + 0.65) continue;
    if (sampler.slopeAt(x, z) > 0.62) continue;
    if (config.biome === 'alpine_valley' && h > config.terrainAmplitude * 0.62) continue;

    // Sparse trees inside dense city blocks
    const inCore = Math.abs(x) < layout.halfCitySpan * 0.72 && Math.abs(z) < layout.halfCitySpan * 0.72;
    if (inCore && config.cityDensity > 0.6 && rng() < 0.78) continue;

    const palette =
      config.biome === 'river_canyon'
        ? [0x9e6e34, 0xb55a2c, 0x567c3c, 0x7a8a38]
        : config.biome === 'alpine_valley'
          ? [0x2a5234, 0x35613e, 0x456e48]
          : config.biome === 'tropical_archipelago'
            ? [0x3d8b37, 0x4fa142, 0x2f7431]
            : [0x3e6b38, 0x4c7c41, 0x5b8a47];

    treeSpots.push({
      x,
      y: h,
      z,
      s: 0.78 + rng() * 0.68,
      rot: rng() * Math.PI * 2,
      tintHex: palette[Math.floor(rng() * palette.length)],
    });
  }

  const treeCount = treeSpots.length;
  if (treeCount > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.34, 2.4, 6));
    trunkGeo.translate(0, 1.2, 0);
    const canopyLowGeo = trackGeo(
      config.biome === 'alpine_valley'
        ? new THREE.ConeGeometry(1.75, 3.6, 7)
        : new THREE.IcosahedronGeometry(1.45, 0),
    );
    canopyLowGeo.translate(0, 3.2, 0);
    const canopyTopGeo = trackGeo(
      config.biome === 'alpine_valley'
        ? new THREE.ConeGeometry(1.25, 2.9, 7)
        : new THREE.IcosahedronGeometry(1.05, 0),
    );
    canopyTopGeo.translate(0, 4.7, 0);

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopiesLow = new THREE.InstancedMesh(canopyLowGeo, foliageMat, treeCount);
    const canopiesTop = new THREE.InstancedMesh(canopyTopGeo, foliageMat, treeCount);
    trunks.name = 'Instanced_Trees_Trunk';
    canopiesLow.name = 'Instanced_Trees_CanopyLower';
    canopiesTop.name = 'Instanced_Trees_CanopyUpper';
    trunks.castShadow = treeCount < 600;
    canopiesLow.castShadow = treeCount < 900;
    canopiesLow.receiveShadow = true;
    canopiesTop.receiveShadow = true;

    for (let i = 0; i < treeCount; i++) {
      const t = treeSpots[i];
      dummy.position.set(t.x, t.y - 0.15, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(t.s, t.s * (0.9 + rng() * 0.25), t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      canopiesLow.setMatrixAt(i, dummy.matrix);
      canopiesTop.setMatrixAt(i, dummy.matrix);

      tint.setHex(t.tintHex);
      canopiesLow.setColorAt(i, tint);
      tint.offsetHSL(0.01, 0.02, 0.06);
      canopiesTop.setColorAt(i, tint);
    }

    trunks.instanceMatrix.needsUpdate = true;
    canopiesLow.instanceMatrix.needsUpdate = true;
    canopiesTop.instanceMatrix.needsUpdate = true;
    if (canopiesLow.instanceColor) canopiesLow.instanceColor.needsUpdate = true;
    if (canopiesTop.instanceColor) canopiesTop.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopiesLow.computeBoundingSphere();
    canopiesTop.computeBoundingSphere();

    group.add(trunks, canopiesLow, canopiesTop);
  }

  // =========================================================================
  // 6. INSTANCED INFRASTRUCTURE (Streetlights, Boulders & Props)
  // =========================================================================
  let propCount = 0;

  if (config.infrastructureEnabled) {
    const lightSpots: Array<{ x: number; y: number; z: number; rot: number }> = [];
    const stepSpacing = 22;
    for (const rx of layout.xCoords) {
      for (let z = -layout.halfCitySpan; z <= layout.halfCitySpan; z += stepSpacing) {
        const side = Math.abs(Math.round(z / stepSpacing)) % 2 === 0 ? 1 : -1;
        const lx = rx + side * (layout.roadWidth * 0.5 + 0.85);
        const ly = Math.max(sampler.heightAt(lx, z), config.waterLevel + 1.35);
        lightSpots.push({ x: lx, y: ly, z, rot: side > 0 ? Math.PI : 0 });
      }
    }
    const maxLights = Math.min(lightSpots.length, Math.floor(profile.maxProps * 0.5));
    if (maxLights > 0) {
      const pGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.14, 5.2, 6));
      pGeo.translate(0, 2.6, 0);
      const armGeo = trackGeo(new THREE.BoxGeometry(1.4, 0.12, 0.12));
      armGeo.translate(0.7, 5.15, 0);
      const bulbGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.16, 0.24));
      bulbGeo.translate(1.25, 5.02, 0);

      const poles = new THREE.InstancedMesh(pGeo, poleMat, maxLights);
      const arms = new THREE.InstancedMesh(armGeo, poleMat, maxLights);
      const bulbs = new THREE.InstancedMesh(bulbGeo, lampMat, maxLights);
      poles.name = 'Instanced_Streetlights_Pole';
      arms.name = 'Instanced_Streetlights_Arm';
      bulbs.name = 'Instanced_Streetlights_Lamp';

      for (let i = 0; i < maxLights; i++) {
        const l = lightSpots[i];
        dummy.position.set(l.x, l.y, l.z);
        dummy.rotation.set(0, l.rot, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);
        arms.setMatrixAt(i, dummy.matrix);
        bulbs.setMatrixAt(i, dummy.matrix);
      }
      poles.instanceMatrix.needsUpdate = true;
      arms.instanceMatrix.needsUpdate = true;
      bulbs.instanceMatrix.needsUpdate = true;
      poles.computeBoundingSphere();
      arms.computeBoundingSphere();
      bulbs.computeBoundingSphere();
      group.add(poles, arms, bulbs);
      propCount += maxLights;
    }
  }

  // Instanced Rocks / Boulders across slopes & shorelines
  const rockCount = Math.max(40, Math.floor(profile.maxProps * 0.45));
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.1, 0));
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.name = 'Instanced_Rocks';
  rocks.receiveShadow = true;
  let placedRocks = 0;
  for (let i = 0; i < rockCount * 3 && placedRocks < rockCount; i++) {
    const x = (rng() - 0.5) * halfWorld * 1.9;
    const z = (rng() - 0.5) * halfWorld * 1.9;
    if (isPointOnRoad(x, z, layout, 3.0)) continue;
    const h = sampler.heightAt(x, z);
    if (h < config.waterLevel - 1.5) continue;
    const s = 0.5 + rng() * 1.65;
    dummy.position.set(x, h + s * 0.28 - 0.25, z);
    dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    dummy.scale.set(s * (0.85 + rng() * 0.5), s * (0.55 + rng() * 0.4), s * (0.85 + rng() * 0.5));
    dummy.updateMatrix();
    rocks.setMatrixAt(placedRocks, dummy.matrix);
    placedRocks++;
  }
  rocks.count = placedRocks;
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
  group.add(rocks);
  propCount += placedRocks;

  // =========================================================================
  // 7. INSTANCED ANIMATED VEHICLES
  // =========================================================================
  const vehicleTracks: VehicleTrack[] = [];
  let vBodies: THREE.InstancedMesh | null = null;
  let vCabins: THREE.InstancedMesh | null = null;
  let vLights: THREE.InstancedMesh | null = null;

  if (config.vehiclesEnabled && (config.cityDensity > 0.08 || config.infrastructureEnabled)) {
    const vCount = profile.maxVehicles;
    const carPalette = [0xe2e8f0, 0x2a3748, 0xb83834, 0x3b6fa6, 0xd4a437, 0x346b56];

    const bodyGeo = trackGeo(new THREE.BoxGeometry(1.75, 0.72, 3.9));
    bodyGeo.translate(0, 0.52, 0);
    const cabinGeo = trackGeo(new THREE.BoxGeometry(1.48, 0.58, 1.9));
    cabinGeo.translate(0, 1.12, -0.2);
    const headGeo = trackGeo(new THREE.BoxGeometry(1.38, 0.16, 0.12));
    headGeo.translate(0, 0.56, 1.96);

    vBodies = new THREE.InstancedMesh(bodyGeo, vehicleBodyMat, vCount);
    vCabins = new THREE.InstancedMesh(cabinGeo, vehicleGlassMat, vCount);
    vLights = new THREE.InstancedMesh(headGeo, headlightMat, vCount);
    vBodies.name = 'Instanced_Vehicles_Body';
    vCabins.name = 'Instanced_Vehicles_Cabin';
    vLights.name = 'Instanced_Vehicles_Headlights';
    vBodies.frustumCulled = false;
    vCabins.frustumCulled = false;
    vLights.frustumCulled = false;

    for (let i = 0; i < vCount; i++) {
      const axis: 'x' | 'z' = i % 2 === 0 ? 'x' : 'z';
      const coords = axis === 'x' ? layout.xCoords : layout.zCoords;
      const laneCoord = coords[i % coords.length];
      const dir: 1 | -1 = rng() < 0.5 ? 1 : -1;
      const laneOffset = dir * (layout.roadWidth * 0.24);
      const halfSpan = layout.halfCitySpan;

      vehicleTracks.push({
        axis,
        laneCoord,
        laneOffset,
        pos: (rng() - 0.5) * halfSpan * 2,
        min: -halfSpan,
        max: halfSpan,
        dir,
        speed: 7 + rng() * 11,
        bobPhase: rng() * Math.PI * 2,
      });

      tint.setHex(carPalette[i % carPalette.length]);
      vBodies.setColorAt(i, tint);
    }
    if (vBodies.instanceColor) vBodies.instanceColor.needsUpdate = true;
    group.add(vBodies, vCabins, vLights);
  }

  // =========================================================================
  // 8. LAYERED VOLUMETRIC HEIGHT MIST SHEETS
  // =========================================================================
  const mistGroup = new THREE.Group();
  mistGroup.name = 'Volumetric_Mist_Layers';
  mistGroup.userData = { skipExport: true };
  const mistMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdbe6f2,
      map: textures.mistCloud,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const mistGeo = trackGeo(new THREE.PlaneGeometry(config.worldSize * 0.65, config.worldSize * 0.65));
  mistGeo.rotateX(-Math.PI / 2);
  const mistSheets: Array<{ mesh: THREE.Mesh; speedX: number; speedZ: number; offsetY: number }> = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(mistGeo, mistMat);
    m.position.set(
      (rng() - 0.5) * config.worldSize * 0.35,
      config.waterLevel + 2.4 + i * 2.2,
      (rng() - 0.5) * config.worldSize * 0.35,
    );
    m.renderOrder = 4;
    mistGroup.add(m);
    mistSheets.push({
      mesh: m,
      speedX: (i % 2 === 0 ? 1 : -1) * (1.2 + i * 0.4),
      speedZ: 0.45 + i * 0.15,
      offsetY: 1.6 + i * 1.9,
    });
  }
  group.add(mistGroup);

  const applyMaterialOverrides = (next: EnvConfig) => {
    terrainMat.color.set(next.materials.terrainTint);
    terrainMat.roughness = THREE.MathUtils.clamp(0.92 * next.materials.roughnessScale, 0.2, 1.0);
    terrainMat.metalness = THREE.MathUtils.clamp(0.04 + next.materials.metalnessBoost * 0.5, 0, 0.9);
    terrainMat.normalScale.setScalar(next.materials.normalStrength);
    textures.terrainDetail.map.repeat.setScalar(16 * next.materials.textureScale);
    textures.terrainDetail.normalMap.repeat.setScalar(16 * next.materials.textureScale);

    buildingFacadeMat.color.set(next.materials.buildingTint);
    buildingFacadeMat.roughness = THREE.MathUtils.clamp(0.52 * next.materials.roughnessScale, 0.12, 1.0);
    buildingFacadeMat.metalness = THREE.MathUtils.clamp(0.42 + next.materials.metalnessBoost, 0, 1.0);
    buildingFacadeMat.normalScale.setScalar(next.materials.normalStrength);

    concreteMat.roughness = THREE.MathUtils.clamp(0.82 * next.materials.roughnessScale, 0.2, 1.0);
    concreteMat.normalScale.setScalar(next.materials.normalStrength);
    roadMat.roughness = THREE.MathUtils.clamp(0.78 * next.materials.roughnessScale, 0.15, 1.0);
    roadMat.normalScale.setScalar(next.materials.normalStrength);
  };
  applyMaterialOverrides(config);

  const update = (
    dt: number,
    timeSec: number,
    nextConfig: EnvConfig,
    cameraPos: THREE.Vector3,
    isNight: boolean,
  ) => {
    // 1. Level streaming: activate/deactivate terrain chunks based on camera distance
    let chunksLoaded = 0;
    const streamSq = Math.pow(nextConfig.streamDistance, 2);
    for (const ch of chunks) {
      const dx = ch.centerX - cameraPos.x;
      const dz = ch.centerZ - cameraPos.z;
      const edgeDistSq = Math.max(0, Math.abs(dx) - ch.halfSize) ** 2 + Math.max(0, Math.abs(dz) - ch.halfSize) ** 2;
      const visible = edgeDistSq <= streamSq;
      ch.mesh.visible = visible;
      if (visible) chunksLoaded++;
    }

    // 2. Dynamic night illumination on buildings, streetlights & vehicles
    const windowTarget = isNight ? 1.35 : nextConfig.timeOfDay > 17.2 || nextConfig.timeOfDay < 6.8 ? 0.65 : 0.04;
    buildingFacadeMat.emissiveIntensity = windowTarget;
    lampMat.emissiveIntensity = isNight ? 3.2 : 0.2;
    headlightMat.emissiveIntensity = isNight ? 3.6 : 0.18;

    // 3. Animate instanced vehicles along procedural road lanes
    if (vBodies && vCabins && vLights && vehicleTracks.length > 0) {
      const step = Math.min(0.05, Math.max(0, dt));
      for (let i = 0; i < vehicleTracks.length; i++) {
        const vt = vehicleTracks[i];
        vt.pos += vt.dir * vt.speed * step;
        if (vt.pos > vt.max) vt.pos = vt.min;
        if (vt.pos < vt.min) vt.pos = vt.max;

        const x = vt.axis === 'x' ? vt.laneCoord + vt.laneOffset : vt.pos;
        const z = vt.axis === 'z' ? vt.laneCoord + vt.laneOffset : vt.pos;
        const y = Math.max(sampler.heightAt(x, z) + 0.18, nextConfig.waterLevel + 1.35);
        const yaw =
          vt.axis === 'x' ? (vt.dir > 0 ? 0 : Math.PI) : vt.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;

        dummy.position.set(x, y + Math.sin(timeSec * 8 + vt.bobPhase) * 0.015, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        vBodies.setMatrixAt(i, dummy.matrix);
        vCabins.setMatrixAt(i, dummy.matrix);
        vLights.setMatrixAt(i, dummy.matrix);
      }
      vBodies.instanceMatrix.needsUpdate = true;
      vCabins.instanceMatrix.needsUpdate = true;
      vLights.instanceMatrix.needsUpdate = true;
    }

    // 4. Drifting volumetric height-mist layers
    mistMat.opacity = Math.min(0.38, nextConfig.fogDensity * 42 + (nextConfig.mistHeight / 24) * 0.12);
    mistGroup.visible = nextConfig.mistHeight > 0.5;
    for (const ms of mistSheets) {
      ms.mesh.position.y = nextConfig.waterLevel + ms.offsetY + Math.min(10, nextConfig.mistHeight * 0.35);
      ms.mesh.position.x = Math.sin(timeSec * 0.04 * ms.speedX) * 45;
      ms.mesh.position.z = Math.cos(timeSec * 0.03 * ms.speedZ) * 45;
    }

    return { chunksLoaded };
  };

  return {
    group,
    sampler,
    emitterOrigin,
    counts: {
      buildings: buildingCount,
      trees: treeCount,
      props: propCount,
      vehicles: vehicleTracks.length,
      lods: lodCount,
      chunksTotal: chunks.length,
      instances: buildingCount * 3 + treeCount * 3 + propCount + vehicleTracks.length * 3,
    },
    update,
    applyMaterialOverrides,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}
