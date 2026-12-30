import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { EnvConfig } from './types';

export interface AtmosphereSystem {
  group: THREE.Group;
  sky: Sky;
  sunLight: THREE.DirectionalLight;
  bounceLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  ambientLight: THREE.AmbientLight;
  moonMesh: THREE.Mesh;
  stars: THREE.Points;
  clouds: THREE.Mesh;
  update: (
    timeSec: number,
    config: EnvConfig,
    scene: THREE.Scene,
    isUnderwater: boolean,
    shadowMapSize: number,
    isSoftwareGl: boolean,
  ) => { sunElevationDeg: number; isNight: boolean; sunDirection: THREE.Vector3; fogColor: THREE.Color };
  dispose: () => void;
}

const CLOUD_VERTEX_SHADER = `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uCover;
  uniform float uSunElev;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTint;
  uniform vec3 uSunDir;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.06;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vWorldDir);
    if (d.y <= 0.02) discard;

    vec2 uv = d.xz / (d.y + 0.24);
    float n1 = fbm(uv * 1.15 + vec2(uTime * 0.018, uTime * 0.008));
    float n2 = fbm(uv * 2.4 - vec2(uTime * 0.011, 0.0));
    float density = n1 * 0.68 + n2 * 0.32;

    float threshold = mix(0.84, 0.32, clamp(uCover, 0.0, 1.0));
    float alpha = smoothstep(threshold, threshold + 0.24, density);
    // Fade gracefully toward horizon to blend into volumetric fog
    alpha *= smoothstep(0.03, 0.26, d.y);

    float dayFactor = smoothstep(-0.08, 0.22, uSunElev);
    float shade = smoothstep(threshold, threshold + 0.35, n2);
    // Forward Mie silver-lining glow when looking through clouds toward the sun
    float sunAlign = max(0.0, dot(d, normalize(uSunDir)));
    float silverLining = pow(sunAlign, 6.0) * (1.0 - alpha * 0.55) * (0.45 + 0.55 * dayFactor);
    vec3 brightCloud = mix(vec3(0.16, 0.19, 0.28), mix(uSunColor, vec3(0.99, 0.99, 1.0), dayFactor * 0.5), dayFactor);
    vec3 darkCloud = mix(vec3(0.04, 0.06, 0.11), uSkyTint * 0.62, dayFactor);
    vec3 col = mix(brightCloud, darkCloud, shade * 0.52) + uSunColor * silverLining * 0.85;

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha * 0.84);
  }
`;

/**
 * Physical atmospheric Sky (Preetham scattering), procedural animated cloud dome,
 * moon disc, night starfield, dynamic sun/moon key light with soft shadows, and
 * multi-light Global Illumination bounce rig.
 */
export function createAtmosphereSystem(shadowMapSize: number, isSoftwareGl: boolean): AtmosphereSystem {
  const group = new THREE.Group();
  group.name = 'Atmosphere_System';
  group.userData = { skipExport: true, isSkyDome: true };

  // Built-in Three.js Preetham Sky shader
  const sky = new Sky();
  sky.scale.setScalar(1400);
  sky.userData = { skipExport: true, isSkyDome: true };
  group.add(sky);

  // Procedural volumetric cloud dome
  const cloudGeo = new THREE.SphereGeometry(900, 32, 18);
  const cloudMat = new THREE.ShaderMaterial({
    vertexShader: CLOUD_VERTEX_SHADER,
    fragmentShader: CLOUD_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uCover: { value: 0.45 },
      uSunElev: { value: 0.5 },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uSkyTint: { value: new THREE.Color(0x8bb6e8) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.4, 0.6) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const clouds = new THREE.Mesh(cloudGeo, cloudMat);
  clouds.name = 'Procedural_Clouds';
  clouds.userData = { skipExport: true, isSkyDome: true };
  group.add(clouds);

  // Moon disc visible during dusk/night
  const moonGeo = new THREE.SphereGeometry(18, 20, 16);
  const moonMat = new THREE.MeshBasicMaterial({
    color: 0xe6eeff,
    fog: false,
    transparent: true,
    opacity: 0,
  });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.name = 'Moon';
  moonMesh.userData = { skipExport: true, isSkyDome: true };
  group.add(moonMesh);

  // Night Starfield with subtle spectral temperature variation
  const starCount = 1600;
  const starPos = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.08);
    const r = 980;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const lum = 0.55 + Math.random() * 0.45;
    const temp = Math.random();
    if (temp < 0.22) {
      // Cool blue-white giant
      starColors[i * 3] = lum * 0.78;
      starColors[i * 3 + 1] = lum * 0.88;
      starColors[i * 3 + 2] = lum;
    } else if (temp > 0.82) {
      // Warm amber star
      starColors[i * 3] = lum;
      starColors[i * 3 + 1] = lum * 0.84;
      starColors[i * 3 + 2] = lum * 0.66;
    } else {
      starColors[i * 3] = lum;
      starColors[i * 3 + 1] = lum;
      starColors[i * 3 + 2] = lum * 0.98;
    }
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    vertexColors: true,
    size: 2.4,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.name = 'Night_Stars';
  stars.userData = { skipExport: true, isSkyDome: true };
  group.add(stars);

  // Primary Key Light (Sun / Moon) with dynamic shadows
  const sunLight = new THREE.DirectionalLight(0xfff4dd, 2.6);
  sunLight.name = 'Sun_Key_Light';
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  const d = 140;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 520;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.04;
  sunLight.shadow.radius = 2.6;
  group.add(sunLight);
  group.add(sunLight.target);

  // Secondary Indirect Global Illumination Bounce Light (ground/water bounce opposite the sun)
  const bounceLight = new THREE.DirectionalLight(0x88b4e6, 0.72);
  bounceLight.name = 'GI_Bounce_Light';
  bounceLight.castShadow = false;
  group.add(bounceLight);

  // Sky-to-Ground Hemisphere Global Illumination
  const hemiLight = new THREE.HemisphereLight(0x9bc4f0, 0x4b443b, 0.95);
  hemiLight.name = 'GI_Hemisphere';
  group.add(hemiLight);

  // Low ambient base to prevent crushed pitch-black shadows
  const ambientLight = new THREE.AmbientLight(0x3a4861, 0.22);
  ambientLight.name = 'GI_Ambient_Floor';
  group.add(ambientLight);

  // Reusable scratch objects (zero GC in animation loop)
  const _sunDir = new THREE.Vector3();
  const _sunColor = new THREE.Color();
  const _skyColor = new THREE.Color();
  const _groundBounce = new THREE.Color();
  const _fogColor = new THREE.Color();
  const _underwaterFog = new THREE.Color(0x0b3a4a);

  const update = (
    timeSec: number,
    config: EnvConfig,
    scene: THREE.Scene,
    isUnderwater: boolean,
    targetShadowSize: number,
    softwareGl: boolean,
  ) => {
    const hour = ((config.timeOfDay % 24) + 24) % 24;
    // Sunrise at 6:00, solar noon at 12:00, sunset at 18:00
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const elevSin = Math.sin(sunAngle);
    const elevRad = Math.asin(Math.max(-0.98, Math.min(0.98, elevSin)));
    const azimuthRad = (hour / 24) * Math.PI * 2 * 0.5 + 0.65;

    const phi = THREE.MathUtils.clamp(Math.PI / 2 - elevRad, 0.04, Math.PI - 0.04);
    _sunDir.setFromSphericalCoords(1, phi, azimuthRad);

    const sunElevationDeg = THREE.MathUtils.radToDeg(elevRad);
    const dayFactor = THREE.MathUtils.smoothstep(elevSin, -0.06, 0.28);
    const goldenFactor = Math.max(0, 1 - Math.abs(elevSin - 0.08) / 0.24);
    const isNight = elevSin < -0.04;

    // Update Three.js Preetham Sky shader uniforms
    const uniforms = sky.material.uniforms;
    const stormDarken =
      config.weather === 'storm' ? 0.42 : config.weather === 'rain' ? 0.64 : config.weather === 'dust_storm' ? 0.72 : 1.0;

    uniforms['turbidity'].value = Math.min(20, config.turbidity + config.cloudCover * 3.5);
    uniforms['rayleigh'].value = THREE.MathUtils.lerp(0.75, 3.6, goldenFactor * 0.72 + dayFactor * 0.28);
    uniforms['mieCoefficient'].value = 0.0042 + goldenFactor * 0.011;
    uniforms['mieDirectionalG'].value = 0.86;
    uniforms['sunPosition'].value.copy(_sunDir);

    // Sun & Moon colors
    if (isNight) {
      _sunColor.setHex(0x8fb2e8);
      sunLight.position.set(-_sunDir.x * 220, Math.max(45, -_sunDir.y * 220), -_sunDir.z * 220);
      sunLight.intensity = 0.55 * (0.65 + config.giBounceIntensity * 0.35);
    } else {
      _sunColor.setRGB(
        1.0,
        THREE.MathUtils.lerp(0.62, 0.97, dayFactor),
        THREE.MathUtils.lerp(0.38, 0.91, dayFactor),
      );
      sunLight.position.set(_sunDir.x * 240, Math.max(18, _sunDir.y * 240), _sunDir.z * 240);
      sunLight.intensity = (0.9 + dayFactor * 2.15) * stormDarken;
    }
    sunLight.color.copy(_sunColor);

    sunLight.castShadow = Boolean(config.shadowsEnabled && !softwareGl);
    if (sunLight.shadow.mapSize.x !== targetShadowSize && !softwareGl) {
      sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }

    // Moon & Starfield visibility
    const nightAlpha = THREE.MathUtils.smoothstep(-elevSin, -0.02, 0.22);
    moonMesh.position.set(-_sunDir.x * 840, -_sunDir.y * 840, -_sunDir.z * 840);
    moonMat.opacity = nightAlpha * (1 - config.cloudCover * 0.55);
    starMat.opacity = nightAlpha * (1 - config.cloudCover * 0.72);
    stars.visible = starMat.opacity > 0.02;

    // Sky/Ground GI Hemisphere + Indirect Bounce Light
    const weatherTintHex =
      config.weather === 'dust_storm'
        ? 0xc99c72
        : config.weather === 'storm'
          ? 0x4b5868
          : config.weather === 'snow'
            ? 0xc9d7e6
            : config.weather === 'foggy'
              ? 0xbcc7d4
              : 0x89bbf0;

    _skyColor
      .setHex(isNight ? 0x162238 : weatherTintHex)
      .lerp(new THREE.Color(0xf29f6d), goldenFactor * 0.42);
    _groundBounce.setHex(isNight ? 0x141820 : config.biome === 'arid_outpost' ? 0x7c5c42 : 0x3b4d38);

    const gi = config.giBounceIntensity;
    hemiLight.color.copy(_skyColor);
    hemiLight.groundColor.copy(_groundBounce);
    hemiLight.intensity = (isNight ? 0.34 : 0.72 + dayFactor * 0.42) * (0.4 + gi * 0.6) * stormDarken;

    bounceLight.position.set(-sunLight.position.x * 0.75, 55, -sunLight.position.z * 0.75);
    bounceLight.color.copy(_skyColor).lerp(_groundBounce, 0.35);
    bounceLight.intensity = (isNight ? 0.16 : 0.46) * gi;

    ambientLight.color.copy(_skyColor);
    ambientLight.intensity = (isNight ? 0.14 : 0.12) * gi + 0.08;

    // Procedural Clouds
    cloudMat.uniforms.uTime.value = timeSec;
    cloudMat.uniforms.uCover.value = config.cloudCover;
    cloudMat.uniforms.uSunElev.value = elevSin;
    cloudMat.uniforms.uSunColor.value.copy(_sunColor);
    cloudMat.uniforms.uSkyTint.value.copy(_skyColor);
    cloudMat.uniforms.uSunDir.value.copy(_sunDir);

    // Horizon-matched Volumetric Fog
    if (isUnderwater) {
      _fogColor.copy(_underwaterFog);
      scene.background = _fogColor;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(_fogColor);
        scene.fog.density = 0.032;
      } else {
        scene.fog = new THREE.FogExp2(_fogColor.getHex(), 0.032);
      }
      sky.visible = false;
      clouds.visible = false;
    } else {
      sky.visible = true;
      clouds.visible = true;
      _fogColor
        .copy(_skyColor)
        .lerp(new THREE.Color(isNight ? 0x0b1220 : 0xdde7f0), isNight ? 0.35 : 0.25);
      if (config.weather === 'dust_storm') {
        _fogColor.setHex(0xb98a5f).multiplyScalar(isNight ? 0.25 : 0.9);
      }
      if (config.slot9.enabled && config.slot9.rimScatterStrength > 0.05) {
        _fogColor.lerp(_sunColor, Math.min(0.28, config.slot9.rimScatterStrength * 0.14) * goldenFactor);
      }
      scene.background = _fogColor;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(_fogColor);
        scene.fog.density = config.fogDensity;
      } else {
        scene.fog = new THREE.FogExp2(_fogColor.getHex(), config.fogDensity);
      }
    }

    return {
      sunElevationDeg,
      isNight,
      sunDirection: _sunDir.clone(),
      fogColor: _fogColor.clone(),
    };
  };

  return {
    group,
    sky,
    sunLight,
    bounceLight,
    hemiLight,
    ambientLight,
    moonMesh,
    stars,
    clouds,
    update,
    dispose: () => {
      sky.geometry.dispose();
      (sky.material as THREE.Material).dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      moonGeo.dispose();
      moonMat.dispose();
      starGeo.dispose();
      starMat.dispose();
    },
  };
}
