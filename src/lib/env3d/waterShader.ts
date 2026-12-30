import * as THREE from 'three';
import type { TerrainSampler } from './noise';
import type { EnvConfig } from './types';

export interface WaterSystem {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  waterfallMesh: THREE.Mesh | null;
  update: (
    timeSec: number,
    config: EnvConfig,
    sunDir: THREE.Vector3,
    skyColor: THREE.Color,
    fogColor: THREE.Color,
    isUnderwater: boolean,
  ) => void;
  dispose: () => void;
}

const WATER_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uWaveHeight;
  uniform float uFlowSpeed;
  attribute float aDepth;
  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vDepth;
  varying float vCrest;

  void main() {
    vDepth = aDepth;
    vec3 p = position;

    // Multi-directional Gerstner-inspired wave field
    float w1 = sin(p.x * 0.14 + uTime * (1.2 + uFlowSpeed) + p.z * 0.05);
    float w2 = cos(p.z * 0.19 - uTime * (1.55 + uFlowSpeed * 1.4) + p.x * 0.08);
    float w3 = sin((p.x + p.z) * 0.34 + uTime * (2.2 + uFlowSpeed));
    float amp = uWaveHeight * (0.25 + clamp(aDepth / 5.0, 0.0, 1.0) * 0.75);

    float h = (w1 * 0.45 + w2 * 0.35 + w3 * 0.2) * amp * 0.55;
    p.y += h;
    vCrest = clamp((h / max(0.08, amp)) * 0.5 + 0.5, 0.0, 1.0);

    // Analytical surface slopes for crisp sunlight speculars
    float dx = (cos(p.x * 0.14 + uTime * (1.2 + uFlowSpeed) + p.z * 0.05) * 0.14 * 0.45
              - sin(p.z * 0.19 - uTime * (1.55 + uFlowSpeed * 1.4) + p.x * 0.08) * 0.08 * 0.35
              + cos((p.x + p.z) * 0.34 + uTime * (2.2 + uFlowSpeed)) * 0.34 * 0.2) * amp * 0.55;
    float dz = (cos(p.x * 0.14 + uTime * (1.2 + uFlowSpeed) + p.z * 0.05) * 0.05 * 0.45
              - sin(p.z * 0.19 - uTime * (1.55 + uFlowSpeed * 1.4) + p.x * 0.08) * 0.19 * 0.35
              + cos((p.x + p.z) * 0.34 + uTime * (2.2 + uFlowSpeed)) * 0.34 * 0.2) * amp * 0.55;

    vWaveNormal = normalize(vec3(-dx, 1.0, -dz));

    vec4 worldPos = modelMatrix * vec4(p, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const WATER_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uTransparency;
  uniform float uUnderwater;
  uniform vec3 uSunDir;
  uniform vec3 uSkyColor;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vDepth;
  varying float vCrest;

  float causticPattern(vec2 uv, float t) {
    float c1 = sin(uv.x * 1.3 + sin(uv.y * 0.9 + t));
    float c2 = cos(uv.y * 1.5 + cos(uv.x * 1.1 - t * 1.15));
    return pow(clamp(c1 * c2 * 0.5 + 0.5, 0.0, 1.0), 3.0);
  }

  void main() {
    if (vDepth < -0.22) discard;

    vec3 N = normalize(vWaveNormal);
    if (uUnderwater > 0.5) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Dual-layer counter-scrolling micro-ripple normal perturbation
    float r1 = sin(vWorldPos.x * 0.95 + uTime * 2.0 + vWorldPos.z * 0.35) * cos(vWorldPos.z * 1.15 - uTime * 1.6);
    float r2 = sin(vWorldPos.z * 2.15 + uTime * 2.4 - vWorldPos.x * 0.6) * cos(vWorldPos.x * 1.85 - uTime * 1.9);
    N = normalize(N + vec3(r1 * 0.045 + r2 * 0.025, 0.0, -r1 * 0.042 + r2 * 0.022));

    float fresnel = pow(1.0 - max(0.0, dot(N, V)), 3.6);
    fresnel = clamp(fresnel * 0.9 + 0.05, 0.0, 1.0);

    // Depth-based absorption (shallow turquoise -> deep ocean blue)
    float depthT = smoothstep(0.0, 7.8, max(0.0, vDepth));
    vec3 waterBody = mix(uShallowColor, uDeepColor, depthT);

    // Animated underwater caustics in shallow zones
    float caustic = causticPattern(vWorldPos.xz * 0.44, uTime * 1.35) * (1.0 - depthT * 0.82);
    waterBody += vec3(0.3, 0.56, 0.62) * caustic * 0.42;

    // Translucent wave-crest subsurface scattering (emerald/aqua glow backlit by sun)
    float sss = pow(clamp(dot(V, -L + N * 0.55), 0.0, 1.0), 3.0) * smoothstep(0.35, 1.0, vCrest);
    waterBody += vec3(0.08, 0.46, 0.44) * sss * 0.55;

    // Sky reflection + dual-lobe crisp solar specular glint
    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 envRefl = mix(uFogColor, uSkyColor * 1.22, skyGrad);
    vec3 H = normalize(L + V);
    float specTight = pow(max(0.0, dot(N, H)), 240.0) * 2.6;
    float specBroad = pow(max(0.0, dot(N, H)), 38.0) * 0.34;
    vec3 sunGlint = vec3(1.0, 0.95, 0.84) * (specTight + specBroad);

    vec3 color = mix(waterBody, envRefl, fresnel) + sunGlint;

    // Organic noise-broken shoreline & wave-crest foam
    float shoreBand = 1.0 - smoothstep(0.0, 1.9, max(0.0, vDepth));
    float foamNoise = 0.5 + 0.5 * sin(vWorldPos.x * 0.85 + cos(vWorldPos.z * 0.72 + uTime * 1.4));
    float shoreWave = 0.5 + 0.5 * sin(vDepth * 5.0 - uTime * 2.8 + foamNoise * 2.6);
    float foam = clamp(
      shoreBand * (0.35 + shoreWave * 0.65) * (0.65 + foamNoise * 0.35) +
      smoothstep(0.8, 1.0, vCrest) * foamNoise * 0.42,
      0.0,
      1.0
    );
    color = mix(color, vec3(0.94, 0.97, 1.0), foam * 0.76);

    // Transparency fades smoothly right at shoreline
    float alpha = mix(1.0 - uTransparency * 0.55, 0.94, depthT);
    alpha = max(alpha, fresnel * 0.88);
    alpha = max(alpha, foam * 0.85);
    alpha *= smoothstep(-0.18, 0.35, vDepth);

    // Underwater view tint
    if (uUnderwater > 0.5) {
      color = mix(color, vec3(0.16, 0.52, 0.62), 0.35) + vec3(0.15, 0.4, 0.48) * caustic * 0.5;
    }

    // Distance exponential fog integration
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

const WATERFALL_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WATERFALL_FRAGMENT = `
  uniform float uTime;
  uniform vec3 uSkyColor;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }

  void main() {
    vec2 uv = vec2(vUv.x * 5.0, vUv.y * 3.0 + uTime * 2.1);
    float s1 = noise(uv);
    float s2 = noise(uv * vec2(2.3, 1.8) + vec2(0.0, uTime * 1.2));
    float streak = s1 * 0.6 + s2 * 0.4;
    float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float splash = smoothstep(0.28, 0.0, vUv.y);
    vec3 col = mix(vec3(0.32, 0.62, 0.78) * (0.65 + uSkyColor * 0.35), vec3(0.95, 0.98, 1.0), smoothstep(0.45, 0.85, streak) + splash * 0.65);
    float alpha = (0.65 + streak * 0.32) * edgeFade;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  }
`;

export function createWaterSystem(
  config: EnvConfig,
  sampler: TerrainSampler,
  segments = 96,
): WaterSystem {
  const group = new THREE.Group();
  group.name = 'Water_System';

  const size = config.worldSize * 1.35;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  // Store real terrain water depth per vertex for shore foam, caustics & color absorption
  const posAttr = geo.attributes.position;
  const depths = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    depths[i] = config.waterLevel - sampler.heightAt(x, z);
  }
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uWaveHeight: { value: config.waveHeight },
      uFlowSpeed: { value: config.waterMode === 'river' ? 1.4 : 0.25 },
      uTransparency: { value: config.waterTransparency },
      uUnderwater: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4) },
      uSkyColor: { value: new THREE.Color(0x8bb8e8) },
      uShallowColor: { value: new THREE.Color(config.biome === 'tropical_archipelago' ? 0x26b4b0 : 0x2e8fa6) },
      uDeepColor: { value: new THREE.Color(config.biome === 'river_canyon' ? 0x164a58 : 0x0b314d) },
      uFogColor: { value: new THREE.Color(0xcbdbe8) },
      uFogDensity: { value: config.fogDensity },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const waterMesh = new THREE.Mesh(geo, mat);
  waterMesh.name = 'Water_Surface';
  waterMesh.position.y = config.waterLevel;
  waterMesh.renderOrder = 2;
  group.add(waterMesh);

  // Optional animated Waterfall cascade in alpine_valley or when waterfall mode is selected
  let waterfallMesh: THREE.Mesh | null = null;
  if (config.waterMode === 'waterfall' || config.biome === 'alpine_valley') {
    const wfGeo = new THREE.PlaneGeometry(18, 20, 8, 12);
    const wfMat = new THREE.ShaderMaterial({
      vertexShader: WATERFALL_VERTEX,
      fragmentShader: WATERFALL_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uSkyColor: { value: new THREE.Color(0xa6c8ec) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    waterfallMesh = new THREE.Mesh(wfGeo, wfMat);
    waterfallMesh.name = 'Waterfall_Cascade';
    waterfallMesh.position.set(0, config.waterLevel + 8.6, -42);
    waterfallMesh.rotation.x = -0.14;
    waterfallMesh.renderOrder = 3;
    group.add(waterfallMesh);
  }

  const update = (
    timeSec: number,
    nextConfig: EnvConfig,
    sunDir: THREE.Vector3,
    skyColor: THREE.Color,
    fogColor: THREE.Color,
    isUnderwater: boolean,
  ) => {
    waterMesh.position.y = nextConfig.waterLevel;
    mat.uniforms.uTime.value = timeSec;
    mat.uniforms.uWaveHeight.value = nextConfig.waveHeight;
    mat.uniforms.uFlowSpeed.value =
      nextConfig.waterMode === 'river' ? 1.5 : nextConfig.waterMode === 'waterfall' ? 1.1 : 0.25;
    mat.uniforms.uTransparency.value = nextConfig.waterTransparency;
    mat.uniforms.uUnderwater.value = isUnderwater ? 1.0 : 0.0;
    mat.uniforms.uSunDir.value.copy(sunDir);
    mat.uniforms.uSkyColor.value.copy(skyColor);
    mat.uniforms.uFogColor.value.copy(fogColor);
    mat.uniforms.uFogDensity.value = isUnderwater ? 0.032 : nextConfig.fogDensity;

    if (waterfallMesh) {
      waterfallMesh.visible = nextConfig.waterMode === 'waterfall' || nextConfig.biome === 'alpine_valley';
      waterfallMesh.position.y = nextConfig.waterLevel + 8.6;
      const wfMat = waterfallMesh.material as THREE.ShaderMaterial;
      wfMat.uniforms.uTime.value = timeSec;
      wfMat.uniforms.uSkyColor.value.copy(skyColor);
    }
  };

  return {
    group,
    waterMesh,
    waterfallMesh,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      if (waterfallMesh) {
        waterfallMesh.geometry.dispose();
        (waterfallMesh.material as THREE.Material).dispose();
      }
    },
  };
}
