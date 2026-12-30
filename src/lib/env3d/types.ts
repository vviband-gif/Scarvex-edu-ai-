export type EnvBiomeId =
  | 'coastal_city'
  | 'alpine_valley'
  | 'river_canyon'
  | 'arid_outpost'
  | 'tropical_archipelago';

export type EnvWaterMode = 'ocean' | 'river' | 'lake' | 'waterfall';

export type EnvWeatherId =
  | 'clear'
  | 'partly_cloudy'
  | 'foggy'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'dust_storm';

export type EnvParticleType =
  | 'rain'
  | 'snow'
  | 'dust'
  | 'smoke'
  | 'fire'
  | 'sparks'
  | 'leaves';

export type EnvPlatformProfileId =
  | 'android_perf'
  | 'android_balanced'
  | 'windows_high'
  | 'windows_ultra';

export type EnvCameraPreset = 'aerial' | 'street' | 'water' | 'underwater' | 'landmark';

export interface EnvMaterialOverrides {
  roughnessScale: number; // 0.25 .. 1.8
  metalnessBoost: number; // -0.2 .. 0.6
  normalStrength: number; // 0 .. 2.5
  textureScale: number; // 0.5 .. 3.0
  buildingTint: string; // hex
  terrainTint: string; // hex
  exposure: number; // 0.6 .. 1.8
}

export interface EnvSlot9Config {
  label: string;
  enabled: boolean;
  toneContrast: number; // 0.8 .. 1.4
  rimScatterStrength: number; // 0 .. 1.5
  bloomEnabled: boolean;
  bloomStrength: number; // 0 .. 1.2
}

export interface EnvConfig {
  biome: EnvBiomeId;
  seed: number;
  worldSize: number; // meters, e.g. 260 .. 600
  chunkGrid: 3 | 5;
  streamDistance: number; // meters
  terrainAmplitude: number; // meters
  cityDensity: number; // 0 .. 1
  roadGridCount: number; // 1 .. 4
  treeDensity: number; // 0 .. 1
  infrastructureEnabled: boolean;
  vehiclesEnabled: boolean;

  // Water
  waterMode: EnvWaterMode;
  waterLevel: number; // meters
  waveHeight: number; // 0.1 .. 2.5
  waterTransparency: number; // 0.15 .. 0.95

  // Sky & Day/Night
  timeOfDay: number; // 0 .. 24 hours
  autoCycle: boolean;
  cycleSpeed: number; // hours per real minute equivalent scalar
  cloudCover: number; // 0 .. 1
  turbidity: number; // 1 .. 12

  // GI & Shadows
  giBounceIntensity: number; // 0 .. 2.0
  shadowsEnabled: boolean;

  // Volumetric Fog
  weather: EnvWeatherId;
  fogDensity: number; // 0.0005 .. 0.018
  mistHeight: number; // 0 .. 24

  // Particles
  activeParticles: Record<EnvParticleType, boolean>;
  particleIntensity: number; // 0.1 .. 2.0

  // Platform / LOD
  platformProfile: EnvPlatformProfileId;

  // Editable PBR overrides
  materials: EnvMaterialOverrides;

  // Slot #9 (configurable advanced rendering feature)
  slot9: EnvSlot9Config;
}

export interface EnvPlatformProfile {
  id: EnvPlatformProfileId;
  label: string;
  platform: 'Android' | 'Windows';
  pixelRatioCap: number;
  shadowMapSize: number;
  maxBuildings: number;
  maxTrees: number;
  maxProps: number;
  maxVehicles: number;
  maxParticles: number;
  terrainSegmentsPerChunk: number;
  textureSize: 256 | 512;
  lodNearDist: number;
  lodMidDist: number;
  enableBloom: boolean;
}

export const ENV_PLATFORM_PROFILES: Record<EnvPlatformProfileId, EnvPlatformProfile> = {
  android_perf: {
    id: 'android_perf',
    label: 'Android Performance',
    platform: 'Android',
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    maxBuildings: 160,
    maxTrees: 320,
    maxProps: 240,
    maxVehicles: 18,
    maxParticles: 900,
    terrainSegmentsPerChunk: 24,
    textureSize: 256,
    lodNearDist: 45,
    lodMidDist: 95,
    enableBloom: false,
  },
  android_balanced: {
    id: 'android_balanced',
    label: 'Android Balanced',
    platform: 'Android',
    pixelRatioCap: 1.5,
    shadowMapSize: 1024,
    maxBuildings: 280,
    maxTrees: 650,
    maxProps: 420,
    maxVehicles: 32,
    maxParticles: 1600,
    terrainSegmentsPerChunk: 32,
    textureSize: 256,
    lodNearDist: 60,
    lodMidDist: 125,
    enableBloom: false,
  },
  windows_high: {
    id: 'windows_high',
    label: 'Windows High',
    platform: 'Windows',
    pixelRatioCap: 1.75,
    shadowMapSize: 2048,
    maxBuildings: 480,
    maxTrees: 1200,
    maxProps: 800,
    maxVehicles: 56,
    maxParticles: 2800,
    terrainSegmentsPerChunk: 42,
    textureSize: 512,
    lodNearDist: 75,
    lodMidDist: 160,
    enableBloom: true,
  },
  windows_ultra: {
    id: 'windows_ultra',
    label: 'Windows Ultra',
    platform: 'Windows',
    pixelRatioCap: 2.0,
    shadowMapSize: 2048,
    maxBuildings: 760,
    maxTrees: 2000,
    maxProps: 1300,
    maxVehicles: 88,
    maxParticles: 4200,
    terrainSegmentsPerChunk: 48,
    textureSize: 512,
    lodNearDist: 90,
    lodMidDist: 200,
    enableBloom: true,
  },
};

export interface EnvBiomePreset {
  id: EnvBiomeId;
  label: string;
  tagline: string;
  overrides: Partial<EnvConfig>;
}

export const ENV_BIOME_PRESETS: EnvBiomePreset[] = [
  {
    id: 'coastal_city',
    label: 'Coastal Metropolis',
    tagline: 'Harbor skyline, bridges, ocean waves, traffic & waterfront mist',
    overrides: {
      terrainAmplitude: 24,
      cityDensity: 0.85,
      roadGridCount: 3,
      treeDensity: 0.45,
      waterMode: 'ocean',
      waterLevel: 1.8,
      waveHeight: 0.85,
      timeOfDay: 16.5,
      weather: 'partly_cloudy',
      fogDensity: 0.0022,
      mistHeight: 7,
      cloudCover: 0.42,
      activeParticles: {
        rain: false,
        snow: false,
        dust: false,
        smoke: true,
        fire: false,
        sparks: false,
        leaves: false,
      },
    },
  },
  {
    id: 'alpine_valley',
    label: 'Alpine Valley',
    tagline: 'Snow-capped peaks, dense pines, glacial lake, waterfall & drifting snow',
    overrides: {
      terrainAmplitude: 46,
      cityDensity: 0.2,
      roadGridCount: 1,
      treeDensity: 0.92,
      waterMode: 'waterfall',
      waterLevel: 2.2,
      waveHeight: 0.45,
      timeOfDay: 9.2,
      weather: 'snow',
      fogDensity: 0.0036,
      mistHeight: 11,
      cloudCover: 0.62,
      activeParticles: {
        rain: false,
        snow: true,
        dust: false,
        smoke: false,
        fire: true,
        sparks: true,
        leaves: false,
      },
    },
  },
  {
    id: 'river_canyon',
    label: 'River Canyon',
    tagline: 'Winding river channel, cliff bridge, autumn grove & canyon haze',
    overrides: {
      terrainAmplitude: 38,
      cityDensity: 0.35,
      roadGridCount: 2,
      treeDensity: 0.72,
      waterMode: 'river',
      waterLevel: 1.4,
      waveHeight: 0.55,
      timeOfDay: 17.9,
      weather: 'foggy',
      fogDensity: 0.0044,
      mistHeight: 12,
      cloudCover: 0.5,
      activeParticles: {
        rain: false,
        snow: false,
        dust: true,
        smoke: false,
        fire: false,
        sparks: false,
        leaves: true,
      },
    },
  },
  {
    id: 'arid_outpost',
    label: 'Arid Research Outpost',
    tagline: 'Mesa plateau, solar/utility corridor, dust storm & warm dusk GI',
    overrides: {
      terrainAmplitude: 30,
      cityDensity: 0.55,
      roadGridCount: 2,
      treeDensity: 0.14,
      waterMode: 'lake',
      waterLevel: -3.5,
      waveHeight: 0.3,
      timeOfDay: 18.4,
      weather: 'dust_storm',
      fogDensity: 0.0052,
      mistHeight: 9,
      cloudCover: 0.25,
      activeParticles: {
        rain: false,
        snow: false,
        dust: true,
        smoke: true,
        fire: true,
        sparks: true,
        leaves: false,
      },
    },
  },
  {
    id: 'tropical_archipelago',
    label: 'Tropical Archipelago',
    tagline: 'Shallow lagoon reefs, island hills, coastal palms & summer rain',
    overrides: {
      terrainAmplitude: 28,
      cityDensity: 0.28,
      roadGridCount: 1,
      treeDensity: 0.88,
      waterMode: 'ocean',
      waterLevel: 2.6,
      waveHeight: 1.05,
      timeOfDay: 13.0,
      weather: 'rain',
      fogDensity: 0.0031,
      mistHeight: 6,
      cloudCover: 0.72,
      activeParticles: {
        rain: true,
        snow: false,
        dust: false,
        smoke: false,
        fire: false,
        sparks: false,
        leaves: true,
      },
    },
  },
];

export interface EnvWeatherPreset {
  id: EnvWeatherId;
  label: string;
  fogDensity: number;
  cloudCover: number;
  turbidity: number;
  mistHeight: number;
  particles: Partial<Record<EnvParticleType, boolean>>;
}

export const ENV_WEATHER_PRESETS: Record<EnvWeatherId, EnvWeatherPreset> = {
  clear: {
    id: 'clear',
    label: 'Clear',
    fogDensity: 0.0014,
    cloudCover: 0.18,
    turbidity: 2.8,
    mistHeight: 3,
    particles: { rain: false, snow: false, dust: false },
  },
  partly_cloudy: {
    id: 'partly_cloudy',
    label: 'Partly Cloudy',
    fogDensity: 0.0022,
    cloudCover: 0.44,
    turbidity: 3.6,
    mistHeight: 6,
    particles: { rain: false, snow: false, dust: false },
  },
  foggy: {
    id: 'foggy',
    label: 'Dense Mist',
    fogDensity: 0.0056,
    cloudCover: 0.7,
    turbidity: 6.8,
    mistHeight: 14,
    particles: { rain: false, snow: false, dust: false },
  },
  rain: {
    id: 'rain',
    label: 'Rain',
    fogDensity: 0.0042,
    cloudCover: 0.82,
    turbidity: 7.5,
    mistHeight: 9,
    particles: { rain: true, snow: false, dust: false },
  },
  storm: {
    id: 'storm',
    label: 'Storm',
    fogDensity: 0.0068,
    cloudCover: 0.96,
    turbidity: 10.5,
    mistHeight: 13,
    particles: { rain: true, snow: false, dust: false, sparks: true },
  },
  snow: {
    id: 'snow',
    label: 'Snowfall',
    fogDensity: 0.0046,
    cloudCover: 0.76,
    turbidity: 6.2,
    mistHeight: 10,
    particles: { rain: false, snow: true, dust: false },
  },
  dust_storm: {
    id: 'dust_storm',
    label: 'Dust Storm',
    fogDensity: 0.0074,
    cloudCover: 0.48,
    turbidity: 11.0,
    mistHeight: 12,
    particles: { rain: false, snow: false, dust: true },
  },
};

export const ENV_PARTICLE_LABELS: Record<EnvParticleType, string> = {
  rain: 'Rain',
  snow: 'Snow',
  dust: 'Dust',
  smoke: 'Smoke',
  fire: 'Fire',
  sparks: 'Sparks',
  leaves: 'Leaves',
};

export function createDefaultEnvConfig(biome: EnvBiomeId = 'coastal_city'): EnvConfig {
  const preset = ENV_BIOME_PRESETS.find((p) => p.id === biome) ?? ENV_BIOME_PRESETS[0];
  return {
    biome: preset.id,
    seed: 1337,
    worldSize: 320,
    chunkGrid: 3,
    streamDistance: 210,
    terrainAmplitude: preset.overrides.terrainAmplitude ?? 24,
    cityDensity: preset.overrides.cityDensity ?? 0.85,
    roadGridCount: preset.overrides.roadGridCount ?? 3,
    treeDensity: preset.overrides.treeDensity ?? 0.45,
    infrastructureEnabled: true,
    vehiclesEnabled: true,

    waterMode: preset.overrides.waterMode ?? 'ocean',
    waterLevel: preset.overrides.waterLevel ?? 1.8,
    waveHeight: preset.overrides.waveHeight ?? 0.85,
    waterTransparency: 0.72,

    timeOfDay: preset.overrides.timeOfDay ?? 16.5,
    autoCycle: false,
    cycleSpeed: 1.0,
    cloudCover: preset.overrides.cloudCover ?? 0.42,
    turbidity: 3.8,

    giBounceIntensity: 1.0,
    shadowsEnabled: true,

    weather: preset.overrides.weather ?? 'partly_cloudy',
    fogDensity: preset.overrides.fogDensity ?? 0.0022,
    mistHeight: preset.overrides.mistHeight ?? 7,

    activeParticles: preset.overrides.activeParticles ?? {
      rain: false,
      snow: false,
      dust: false,
      smoke: true,
      fire: false,
      sparks: false,
      leaves: false,
    },
    particleIntensity: 1.0,

    platformProfile: 'windows_high',

    materials: {
      roughnessScale: 1.0,
      metalnessBoost: 0.0,
      normalStrength: 1.0,
      textureScale: 1.0,
      buildingTint: '#d6dce5',
      terrainTint: '#ffffff',
      exposure: 1.05,
    },

    slot9: {
      label: 'Custom Rendering Slot #9 (Configurable)',
      enabled: false,
      toneContrast: 1.0,
      rimScatterStrength: 0.35,
      bloomEnabled: false,
      bloomStrength: 0.35,
    },
  };
}

export interface EnvSceneStats {
  triangles: number;
  drawCalls: number;
  instanceCount: number;
  buildingCount: number;
  treeCount: number;
  propCount: number;
  vehicleCount: number;
  particleCount: number;
  lodCount: number;
  chunksLoaded: number;
  chunksTotal: number;
  underwater: boolean;
  fps: number;
  sunElevationDeg: number;
  isNight: boolean;
}
