import type { EnvConfig } from './types';

/** Fast deterministic PRNG (mulberry32) so generated worlds are 100% reproducible. */
export function createSeededRng(seed: number): () => number {
  let state = (seed | 0) ^ 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return norm > 0 ? sum / norm : 0;
}

export function ridgedFbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq, z * freq, seed + i * 131);
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += ridge * ridge * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return norm > 0 ? sum / norm : 0;
}

export interface RoadLayout {
  xCoords: number[];
  zCoords: number[];
  roadWidth: number;
  halfCitySpan: number;
}

export function computeRoadLayout(config: EnvConfig): RoadLayout {
  const count = Math.max(1, Math.min(4, Math.round(config.roadGridCount)));
  const halfCitySpan = config.worldSize * 0.34;
  const roadWidth = Math.max(6.2, Math.min(9.5, config.worldSize * 0.025));

  const coords: number[] = [];
  if (count === 1) {
    coords.push(0);
  } else {
    const spacing = (halfCitySpan * 1.65) / count;
    const start = -spacing * ((count - 1) * 0.5);
    for (let i = 0; i < count; i++) {
      coords.push(start + i * spacing);
    }
  }

  return {
    xCoords: coords,
    zCoords: coords,
    roadWidth,
    halfCitySpan,
  };
}

export function isPointOnRoad(
  x: number,
  z: number,
  layout: RoadLayout,
  margin = 0,
): boolean {
  const halfW = layout.roadWidth * 0.5 + margin;
  const span = layout.halfCitySpan + margin + 4;
  if (Math.abs(z) <= span) {
    for (const rx of layout.xCoords) {
      if (Math.abs(x - rx) <= halfW) return true;
    }
  }
  if (Math.abs(x) <= span) {
    for (const rz of layout.zCoords) {
      if (Math.abs(z - rz) <= halfW) return true;
    }
  }
  return false;
}

export interface TerrainSampler {
  heightAt: (x: number, z: number) => number;
  slopeAt: (x: number, z: number) => number;
  isWaterAt: (x: number, z: number) => boolean;
  roadLayout: RoadLayout;
}

/**
 * Shared deterministic heightfield used by terrain chunks, water shore foam,
 * roads, buildings, instanced trees, streetlights, and vehicles so every
 * asset sits grounded flush on the surface with zero floating geometry.
 */
export function createTerrainSampler(config: EnvConfig): TerrainSampler {
  const seed = config.seed | 0;
  const amp = config.terrainAmplitude;
  const worldHalf = config.worldSize * 0.5;
  const roadLayout = computeRoadLayout(config);
  const waterLevel = config.waterLevel;

  const cityPadHeight =
    config.biome === 'coastal_city'
      ? Math.max(waterLevel + 2.4, 4.2)
      : config.biome === 'arid_outpost'
        ? 4.6
        : Math.max(waterLevel + 2.0, 3.6);

  const heightAt = (x: number, z: number): number => {
    const nx = x / Math.max(80, config.worldSize * 0.42);
    const nz = z / Math.max(80, config.worldSize * 0.42);
    const distNorm = Math.hypot(x, z) / worldHalf;

    let h = 0;

    if (config.biome === 'coastal_city') {
      // Coastal bay along +Z side, rolling urban ridge on -Z side
      const coastFactor = Math.max(0, Math.min(1, (z / worldHalf + 0.12) * 1.45));
      const baseLand = (fbm2D(nx * 1.15, nz * 1.15, seed, 4) - 0.35) * amp * 0.9;
      const hills = ridgedFbm2D(nx * 0.9, nz * 0.9, seed + 55, 3) * amp * 0.45;
      h = (1 - coastFactor) * (cityPadHeight + baseLand * 0.45 + hills * 0.35) + coastFactor * (waterLevel - 6.5 + baseLand * 0.25);

      // Gentle city plateau near center so roads & towers sit cleanly
      const cityDist = Math.hypot(x / (roadLayout.halfCitySpan * 1.1), (z + 24) / (roadLayout.halfCitySpan * 1.05));
      const cityMask = Math.max(0, 1 - Math.max(0, cityDist - 0.45) / 0.65);
      h = h * (1 - cityMask * 0.85) + cityPadHeight * (cityMask * 0.85);
    } else if (config.biome === 'alpine_valley') {
      // Dramatic surrounding peaks + carved valley floor & waterfall cliff ledge at -Z
      const valleyFloor = fbm2D(nx * 1.3, nz * 1.3, seed, 4) * 5.0;
      const rimRise = Math.pow(Math.min(1.4, distNorm * 1.15), 1.9) * amp * 1.18;
      const ridges = ridgedFbm2D(nx * 1.4, nz * 1.4, seed + 17, 4) * amp * 0.65;
      h = 1.5 + valleyFloor + rimRise * (0.55 + ridges / Math.max(1, amp));

      // Carve glacial lake basin near center-front
      const lakeDist = Math.hypot(x - 10, z - 28) / (config.worldSize * 0.16);
      const lakeMask = Math.max(0, 1 - lakeDist * lakeDist);
      h -= lakeMask * 8.5;

      // Waterfall plateau drop on -Z side
      if (config.waterMode === 'waterfall' && Math.abs(x) < 38) {
        const cliff = Math.max(0, Math.min(1, (-z - 32) / 14));
        h = h * (1 - cliff * 0.5) + (waterLevel + 16.5) * cliff * 0.5;
      }
    } else if (config.biome === 'river_canyon') {
      // Winding canyon river along Z axis
      const riverCenter = Math.sin(z * 0.022 + seed * 0.1) * (config.worldSize * 0.09);
      const riverDist = Math.abs(x - riverCenter);
      const channelW = Math.max(12, config.worldSize * 0.06);
      const bankBlend = Math.max(0, Math.min(1, (riverDist - channelW * 0.65) / (channelW * 1.35)));
      const canyonWalls =
        ridgedFbm2D(nx * 1.25, nz * 1.25, seed + 88, 4) * amp * 0.95 +
        fbm2D(nx * 2.2, nz * 2.2, seed + 21, 3) * amp * 0.25;
      const riverbed = waterLevel - 4.4;
      h = riverbed * (1 - bankBlend) + (waterLevel + 4.0 + canyonWalls * 0.72) * bankBlend;

      // Terrace near x=±40 for small canyon town/roads
      const terraceDist = Math.hypot(x - 36, z) / 56;
      const terraceMask = Math.max(0, 1 - terraceDist * terraceDist);
      h = h * (1 - terraceMask * 0.55) + (waterLevel + 6.5) * terraceMask * 0.55;
    } else if (config.biome === 'arid_outpost') {
      // Stepped mesas + desert dunes
      const dune = fbm2D(nx * 1.8, nz * 1.8, seed, 4) * amp * 0.45;
      const rawMesa = fbm2D(nx * 0.95, nz * 0.95, seed + 44, 3);
      const stepped = Math.round(rawMesa * 4) / 4;
      const mesa = (stepped * 0.72 + rawMesa * 0.28) * amp * 1.15;
      h = 2.0 + dune + mesa * 0.65;

      // Flat research outpost pad at center
      const padMask = Math.max(0, 1 - Math.max(0, distNorm - 0.18) / 0.26);
      h = h * (1 - padMask * 0.9) + cityPadHeight * padMask * 0.9;
    } else {
      // tropical_archipelago: multi-island peaks rising from shallow coral lagoon
      const islandNoise = fbm2D(nx * 1.45, nz * 1.45, seed, 4);
      const peakNoise = ridgedFbm2D(nx * 1.2, nz * 1.2, seed + 91, 3);
      const mainIsland = Math.max(0, 1 - Math.hypot(x / (worldHalf * 0.42), z / (worldHalf * 0.38)));
      const subIslandA = Math.max(0, 1 - Math.hypot((x - worldHalf * 0.48) / 48, (z + worldHalf * 0.3) / 48));
      const subIslandB = Math.max(0, 1 - Math.hypot((x + worldHalf * 0.46) / 52, (z - worldHalf * 0.28) / 44));
      const islands = Math.max(mainIsland, subIslandA * 0.85, subIslandB * 0.8);
      h = waterLevel - 6.8 + islands * (amp * 0.65 + peakNoise * amp * 0.55) + (islandNoise - 0.4) * 6.5;
    }

    // Subtle global distance rise outside city for natural horizon framing except ocean biomes
    if (config.biome !== 'coastal_city' && config.biome !== 'tropical_archipelago' && distNorm > 0.82) {
      h += (distNorm - 0.82) * amp * 0.55;
    }

    return h;
  };

  const slopeAt = (x: number, z: number): number => {
    const eps = 1.5;
    const dx = (heightAt(x + eps, z) - heightAt(x - eps, z)) / (eps * 2);
    const dz = (heightAt(x, z + eps) - heightAt(x, z - eps)) / (eps * 2);
    return Math.hypot(dx, dz);
  };

  const isWaterAt = (x: number, z: number): boolean => heightAt(x, z) <= waterLevel + 0.12;

  return { heightAt, slopeAt, isWaterAt, roadLayout };
}
