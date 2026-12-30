import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudFog,
  Cpu,
  Download,
  Droplets,
  Flame,
  Loader2,
  Mountain,
  Palette,
  RefreshCw,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import { generateAiEnvironmentPatch } from '../../lib/nextGenClient';
import { createEnvTextureLibrary, type EnvTextureLibrary } from '../../lib/env3d/pbrTextures';
import { createAtmosphereSystem, type AtmosphereSystem } from '../../lib/env3d/atmosphere';
import { createWaterSystem, type WaterSystem } from '../../lib/env3d/waterShader';
import { createParticleSystemManager, type ParticleSystemManager } from '../../lib/env3d/particles';
import { buildProceduralEnvironment, type BuiltEnvironment } from '../../lib/env3d/buildEnvironment';
import { exportEnvironmentScene, type EnvExportFormat } from '../../lib/env3d/exporters';
import {
  ENV_BIOME_PRESETS,
  ENV_PARTICLE_LABELS,
  ENV_PLATFORM_PROFILES,
  ENV_WEATHER_PRESETS,
  createDefaultEnvConfig,
  type EnvBiomeId,
  type EnvCameraPreset,
  type EnvConfig,
  type EnvParticleType,
  type EnvPlatformProfileId,
  type EnvSceneStats,
  type EnvWaterMode,
  type EnvWeatherId,
} from '../../lib/env3d/types';

type DockTab = 'generate' | 'sky' | 'water' | 'particles' | 'materials' | 'slot9' | 'export';

const DOCK_TABS: Array<{ id: DockTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'generate', label: 'World', icon: Mountain },
  { id: 'sky', label: 'Sky & Fog', icon: Sun },
  { id: 'water', label: 'Water & GI', icon: Droplets },
  { id: 'particles', label: 'Particles', icon: Flame },
  { id: 'materials', label: 'PBR', icon: Palette },
  { id: 'slot9', label: 'Slot #9', icon: Sliders },
  { id: 'export', label: 'Export & Perf', icon: Download },
];

const ALL_PARTICLES: EnvParticleType[] = ['rain', 'snow', 'dust', 'smoke', 'fire', 'sparks', 'leaves'];

function formatClock(hourVal: number): string {
  const h = ((hourVal % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function EnvironmentEngineView() {
  const [config, setConfig] = useState<EnvConfig>(() => createDefaultEnvConfig('coastal_city'));
  const [dockTab, setDockTab] = useState<DockTab>('generate');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [rebuildKey, setRebuildKey] = useState(0);

  // Conversational AI environment edit / image-to-environment state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiImageBase64, setAiImageBase64] = useState('');
  const [aiImageMime, setAiImageMime] = useState('image/png');
  const [aiImageName, setAiImageName] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState<EnvExportFormat | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [webglRetryNonce, setWebglRetryNonce] = useState(0);

  const [stats, setStats] = useState<EnvSceneStats>({
    triangles: 0,
    drawCalls: 0,
    instanceCount: 0,
    buildingCount: 0,
    treeCount: 0,
    propCount: 0,
    vehicleCount: 0,
    particleCount: 0,
    lodCount: 0,
    chunksLoaded: 0,
    chunksTotal: 0,
    underwater: false,
    fps: 0,
    sunElevationDeg: 24,
    isNight: false,
  });

  const mountRef = useRef<HTMLDivElement | null>(null);
  const configRef = useRef<EnvConfig>(config);
  configRef.current = config;

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const envGroupRef = useRef<THREE.Group | null>(null);
  const builtRef = useRef<BuiltEnvironment | null>(null);
  const waterRef = useRef<WaterSystem | null>(null);
  const atmoRef = useRef<AtmosphereSystem | null>(null);
  const particlesRef = useRef<ParticleSystemManager | null>(null);
  const texturesRef = useRef<EnvTextureLibrary | null>(null);
  const cameraGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Keyboard shortcut H to toggle Cinema/Zen mode (collapse bottom dock)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.key.toLowerCase() === 'h') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Build WebGL engine once on mount (stable canvas, zero teardown on React slider edits)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const safe = createSafeWebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    if (!safe.renderer) {
      setWebglError(safe.reason);
      return;
    }
    setWebglError(null);
    const renderer = safe.renderer;
    const isSoftwareGl = safe.isSoftwareGl;
    rendererRef.current = renderer;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = configRef.current.materials.exposure;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const detachCtx = attachWebGLContextListeners(
      renderer.domElement,
      () => setWebglError('WebGL context lost in GPU process.'),
      () => setWebglError(null),
    );

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x9fbcd8, configRef.current.fogDensity);
    sceneRef.current = scene;

    // Zero-dependency procedural studio environment map for crisp metallic reflections
    const roomEnv = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth || 800) / Math.max(1, container.clientHeight || 520),
      0.2,
      2000,
    );
    camera.position.set(68, 42, 92);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4;
    controls.maxDistance = 360;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.target.set(0, 6, -8);
    controls.update();
    controls.addEventListener('start', () => {
      cameraGoalRef.current = null;
    });
    controlsRef.current = controls;

    const profile = ENV_PLATFORM_PROFILES[configRef.current.platformProfile];
    const atmo = createAtmosphereSystem(profile.shadowMapSize, isSoftwareGl);
    scene.add(atmo.group);
    atmoRef.current = atmo;

    const textures = createEnvTextureLibrary(renderer, profile.textureSize);
    texturesRef.current = textures;

    // Optional cinematic bloom post-processing (GPU only; skipped on software WebGL)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      const w = Math.max(240, container.clientWidth || 800);
      const h = Math.max(240, container.clientHeight || 520);
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.42, 0.92);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    const ro = new ResizeObserver(() => {
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
    });
    ro.observe(container);

    // Continuous simulation loop with software-WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    let lastMs = performance.now();
    let elapsed = 0;
    let statTimer = 0;
    let frameCount = 0;
    let fpsValue = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastMs) / 1000);
      lastMs = now;
      elapsed += dt;
      frameCount++;
      statTimer += dt;

      const cfg = configRef.current;
      const activeProf = ENV_PLATFORM_PROFILES[cfg.platformProfile];

      // Auto dynamic day/night cycle
      if (cfg.autoCycle) {
        const nextHour = (cfg.timeOfDay + dt * cfg.cycleSpeed * 0.45) % 24;
        configRef.current = { ...cfg, timeOfDay: nextHour };
      }

      // Smooth exponential camera preset transitions
      const goal = cameraGoalRef.current;
      if (goal) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, 4.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.target.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.target.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.target.z, 4.5, dt);
        if (camera.position.distanceTo(goal.pos) < 0.6) {
          cameraGoalRef.current = null;
        }
      }

      controls.update();

      const liveCfg = configRef.current;
      const isUnderwater = camera.position.y < liveCfg.waterLevel - 0.15;

      // Pixel ratio & exposure / Slot #9 tone adjustment
      const targetPr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, activeProf.pixelRatioCap);
      if (Math.abs(renderer.getPixelRatio() - targetPr) > 0.05) {
        renderer.setPixelRatio(targetPr);
      }
      const slot9Contrast = liveCfg.slot9.enabled ? liveCfg.slot9.toneContrast : 1.0;
      renderer.toneMappingExposure = liveCfg.materials.exposure * slot9Contrast;

      // Atmosphere, Physical Sky, Fog & GI Bounce Lights
      const atmoState = atmo.update(
        elapsed,
        liveCfg,
        scene,
        isUnderwater,
        activeProf.shadowMapSize,
        isSoftwareGl,
      );

      // Environment streaming, vehicles, night emissive & volumetric mist
      let chunksLoaded = 0;
      if (builtRef.current) {
        const res = builtRef.current.update(
          dt,
          elapsed,
          liveCfg,
          camera.position,
          atmoState.isNight,
        );
        chunksLoaded = res.chunksLoaded;
      }

      // Water Shader & Waterfall
      if (waterRef.current) {
        waterRef.current.update(
          elapsed,
          liveCfg,
          atmoState.sunDirection,
          atmo.hemiLight.color,
          atmoState.fogColor,
          isUnderwater,
        );
      }

      // Particle Systems
      if (particlesRef.current) {
        particlesRef.current.update(dt, elapsed, liveCfg, camera.position);
      }

      const useBloom = Boolean(
        composer &&
          bloomPass &&
          !isSoftwareGl &&
          (liveCfg.slot9.bloomEnabled || activeProf.enableBloom),
      );
      if (useBloom && composer && bloomPass) {
        bloomPass.strength = liveCfg.slot9.bloomEnabled
          ? Math.max(0.05, Math.min(0.85, liveCfg.slot9.bloomStrength))
          : 0.22;
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (statTimer >= 0.6) {
        fpsValue = Math.round(frameCount / statTimer);
        frameCount = 0;
        statTimer = 0;
        const bCounts = builtRef.current?.counts;
        setStats({
          triangles: renderer.info.render.triangles,
          drawCalls: renderer.info.render.calls,
          instanceCount: bCounts?.instances || 0,
          buildingCount: bCounts?.buildings || 0,
          treeCount: bCounts?.trees || 0,
          propCount: bCounts?.props || 0,
          vehicleCount: bCounts?.vehicles || 0,
          particleCount: particlesRef.current?.totalActiveParticles() || 0,
          lodCount: bCounts?.lods || 0,
          chunksLoaded,
          chunksTotal: bCounts?.chunksTotal || 0,
          underwater: isUnderwater,
          fps: fpsValue,
          sunElevationDeg: Math.round(atmoState.sunElevationDeg),
          isNight: atmoState.isNight,
        });
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      detachCtx();
      controls.dispose();
      builtRef.current?.dispose();
      waterRef.current?.dispose();
      particlesRef.current?.dispose();
      atmoRef.current?.dispose();
      texturesRef.current?.dispose();
      bloomPass?.dispose();
      composer?.dispose();
      roomEnv.dispose();
      disposeSafeWebGLRenderer(renderer, container);
      rendererRef.current = null;
      sceneRef.current = null;
    };
  }, [webglRetryNonce]);

  // Rebuild procedural world whenever structural settings or rebuildKey change
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;

    const cfg = configRef.current;
    const profile = ENV_PLATFORM_PROFILES[cfg.platformProfile];

    // Dispose previous world objects cleanly
    if (builtRef.current) {
      scene.remove(builtRef.current.group);
      builtRef.current.dispose();
      builtRef.current = null;
    }
    if (waterRef.current) {
      scene.remove(waterRef.current.group);
      waterRef.current.dispose();
      waterRef.current = null;
    }
    if (particlesRef.current) {
      scene.remove(particlesRef.current.group);
      particlesRef.current.dispose();
      particlesRef.current = null;
    }

    // Regenerate texture resolution if platform profile changed
    if (texturesRef.current) {
      texturesRef.current.dispose();
    }
    const textures = createEnvTextureLibrary(renderer, profile.textureSize);
    texturesRef.current = textures;

    const built = buildProceduralEnvironment(cfg, textures);
    scene.add(built.group);
    builtRef.current = built;
    envGroupRef.current = built.group;

    const waterSegs = profile.id === 'android_perf' ? 56 : profile.id === 'android_balanced' ? 72 : 96;
    const water = createWaterSystem(cfg, built.sampler, waterSegs);
    scene.add(water.group);
    waterRef.current = water;

    const particles = createParticleSystemManager(profile.maxParticles, textures, built.emitterOrigin);
    scene.add(particles.group);
    particlesRef.current = particles;
  }, [
    config.biome,
    config.seed,
    config.worldSize,
    config.chunkGrid,
    config.terrainAmplitude,
    config.cityDensity,
    config.roadGridCount,
    config.treeDensity,
    config.infrastructureEnabled,
    config.vehiclesEnabled,
    config.platformProfile,
    config.waterMode,
    rebuildKey,
    webglRetryNonce,
  ]);

  // Apply live PBR material edits without tearing down geometry
  useEffect(() => {
    builtRef.current?.applyMaterialOverrides(config);
  }, [config.materials]);

  const setCameraPreset = useCallback((preset: EnvCameraPreset) => {
    const cfg = configRef.current;
    const sampler = builtRef.current?.sampler;
    if (preset === 'aerial') {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(78, 56, 98),
        target: new THREE.Vector3(0, 6, -6),
      };
    } else if (preset === 'street') {
      const roadX = sampler?.roadLayout.xCoords[0] ?? 0;
      const gY = sampler ? Math.max(sampler.heightAt(roadX, 24), cfg.waterLevel + 1.5) : 6;
      cameraGoalRef.current = {
        pos: new THREE.Vector3(roadX + 2.5, gY + 3.2, 26),
        target: new THREE.Vector3(roadX, gY + 6.0, -28),
      };
    } else if (preset === 'water') {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(24, cfg.waterLevel + 6.5, 68),
        target: new THREE.Vector3(0, cfg.waterLevel + 2.0, -8),
      };
    } else if (preset === 'underwater') {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(8, cfg.waterLevel - 1.8, 66),
        target: new THREE.Vector3(0, cfg.waterLevel + 0.5, 16),
      };
    } else {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(38, 32, 26),
        target: new THREE.Vector3(0, 22, cfg.biome === 'coastal_city' ? -18 : 0),
      };
    }
  }, []);

  const applyBiomePreset = (biomeId: EnvBiomeId) => {
    const preset = ENV_BIOME_PRESETS.find((p) => p.id === biomeId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      biome: biomeId,
      ...preset.overrides,
      activeParticles: preset.overrides.activeParticles
        ? { ...prev.activeParticles, ...preset.overrides.activeParticles }
        : prev.activeParticles,
    }));
    setStatusNotice(`Loaded biome preset: ${preset.label}`);
  };

  const applyWeatherPreset = (weatherId: EnvWeatherId) => {
    const wp = ENV_WEATHER_PRESETS[weatherId];
    setConfig((prev) => ({
      ...prev,
      weather: weatherId,
      fogDensity: wp.fogDensity,
      cloudCover: wp.cloudCover,
      turbidity: wp.turbidity,
      mistHeight: wp.mistHeight,
      activeParticles: {
        ...prev.activeParticles,
        ...wp.particles,
      },
    }));
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setErrorMsg('Reference image must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAiImageBase64(String(reader.result || ''));
      setAiImageMime(file.type || 'image/png');
      setAiImageName(file.name);
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const handleAiEnvironmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() && !aiImageBase64) {
      setErrorMsg('Describe a 3D environment or change (e.g., "Golden sunset over a rainy alpine valley"), or upload a diagram/image.');
      return;
    }
    setAiBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await generateAiEnvironmentPatch({
        prompt: aiPrompt.trim(),
        currentConfig: {
          biome: config.biome,
          timeOfDay: config.timeOfDay,
          weather: config.weather,
          waterMode: config.waterMode,
          cityDensity: config.cityDensity,
          treeDensity: config.treeDensity,
          fogDensity: config.fogDensity,
        },
        imageBase64: aiImageBase64 || undefined,
        imageMimeType: aiImageBase64 ? aiImageMime : undefined,
      });
      const patch = res.patch as Partial<EnvConfig>;
      setConfig((prev) => ({
        ...prev,
        ...patch,
        activeParticles: patch.activeParticles
          ? { ...prev.activeParticles, ...patch.activeParticles }
          : prev.activeParticles,
        materials: patch.materials
          ? { ...prev.materials, ...patch.materials }
          : prev.materials,
      }));
      setStatusNotice(`AI updated environment (${res.meta.model}): ${res.summary}`);
      setAiPrompt('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI environment update failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleExport = async (format: EnvExportFormat) => {
    const group = envGroupRef.current;
    if (!group) return;
    setExportBusy(format);
    setErrorMsg(null);
    try {
      const res = await exportEnvironmentScene(
        group,
        format,
        `scarvex_${config.biome}_${config.seed}`,
      );
      if (res.ok) setStatusNotice(res.message);
      else setErrorMsg(res.message);
    } finally {
      setExportBusy(null);
    }
  };

  const handleScreenshot = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `scarvex_${config.biome}_${config.seed}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setStatusNotice('Captured high-resolution PNG screenshot.');
  };

  return (
    <div className="space-y-3">
      {/* Conversational AI Environment Bar (Text Prompt or Image/Diagram) */}
      <div className="rounded-[10px] border border-[var(--border)] bg-[var(--card)] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[var(--text)]" strokeWidth={1.5} />
            <h2 className="text-sm font-semibold text-[var(--text)]">
              AI Procedural 3D Environment Engine
            </h2>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Procedural · PBR · Instancing · GI · Water · Sky · Fog · Particles · LOD
          </span>
        </div>

        <form onSubmit={handleAiEnvironmentSubmit} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder='Describe or edit the world (e.g. "Stormy night harbor with heavy rain and bright glowing towers")...'
            className="flex-1 min-w-[220px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleImagePick}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text)] hover:border-[var(--text-muted)]"
          >
            <Upload className="w-3.5 h-3.5" />
            {aiImageName ? aiImageName.slice(0, 14) : 'Image/Diagram'}
          </button>
          <button
            type="submit"
            disabled={aiBusy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] px-3.5 py-2 text-xs font-semibold hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {aiBusy ? 'Applying...' : 'Apply with AI'}
          </button>
        </form>

        {errorMsg && (
          <div className="rounded-lg border border-[#52525B] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF]">
            {errorMsg}
          </div>
        )}
        {statusNotice && (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
            {statusNotice}
          </div>
        )}
      </div>

      {/* Unobstructed 3D Viewport with Top-Left Spec Badge & Collapsible Bottom Control Dock */}
      <div className="relative w-full h-[540px] sm:h-[620px] rounded-[12px] overflow-hidden border border-[var(--border)] bg-[#0A0A0D]">
        {/* Isolated WebGL canvas mount */}
        <div ref={mountRef} className="w-full h-full" />

        {webglError && (
          <div className="absolute inset-0 z-30 p-4 bg-[#0A0A0D]">
            <WebGLFallbackView
              title="Procedural 3D Environment Engine"
              reason={webglError}
              schematic="mesh"
              metrics={[
                { label: 'Biome', value: config.biome },
                { label: 'Instances', value: String(stats.instanceCount) },
              ]}
              onRetry={() => setWebglRetryNonce((n) => n + 1)}
            />
          </div>
        )}

        {/* Top-Left Minimal Solid Spec Readout (no backdrop-blur, no pulsing dots) */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-lg border border-[#2A2A32] bg-[#0B0B0F]/90 px-3 py-1.5 text-[10px] font-mono text-[#E4E4E7] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-[#FFFFFF]">
            {ENV_BIOME_PRESETS.find((b) => b.id === config.biome)?.label}
          </span>
          <span>{formatClock(config.timeOfDay)} {stats.isNight ? 'NIGHT' : 'DAY'}</span>
          <span>INST {stats.instanceCount}</span>
          <span>TRIS {(stats.triangles / 1000).toFixed(1)}k</span>
          <span>CHUNKS {stats.chunksLoaded}/{stats.chunksTotal}</span>
          <span>LOD {stats.lodCount}</span>
          <span>{stats.fps} FPS</span>
          {stats.underwater && <span className="text-[#7dd3fc] font-semibold">UNDERWATER</span>}
        </div>

        {/* Bottom-Center Collapsible Control Dock */}
        <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 w-[min(940px,95%)] flex flex-col items-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="mb-1 inline-flex items-center gap-1 rounded-md border border-[#2A2A32] bg-[#0B0B0F]/95 px-2.5 py-1 text-[10px] font-mono text-[#E4E4E7] hover:border-[#71717A]"
          >
            {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            {dockCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}
          </button>

          {!dockCollapsed && (
            <div className="w-full rounded-xl border border-[#2A2A32] bg-[#0B0B0F]/95 p-3 space-y-2.5 text-[#E4E4E7]">
              {/* Dock Tabs */}
              <div className="flex items-center justify-between gap-2 border-b border-[#222228] pb-2 overflow-x-auto">
                <div className="flex items-center gap-1">
                  {DOCK_TABS.map((t) => {
                    const Icon = t.icon;
                    const active = dockTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDockTab(t.id)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[#FFFFFF] text-[#000000]'
                            : 'text-[#A1A1AA] hover:bg-[#18181D] hover:text-[#FFFFFF]'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {/* Quick Camera Presets */}
                <div className="flex items-center gap-1 shrink-0">
                  {(['aerial', 'street', 'water', 'underwater', 'landmark'] as EnvCameraPreset[]).map((cam) => (
                    <button
                      key={cam}
                      type="button"
                      onClick={() => setCameraPreset(cam)}
                      className="rounded border border-[#2A2A32] bg-[#141418] px-1.5 py-0.5 text-[10px] font-mono uppercase text-[#D4D4D8] hover:border-[#FFFFFF]"
                    >
                      {cam}
                    </button>
                  ))}
                </div>
              </div>

              {/* TAB: World / Procedural Modeling / Instancing */}
              {dockTab === 'generate' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ENV_BIOME_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyBiomePreset(p.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] ${
                          config.biome === p.id
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                            : 'border-[#2A2A32] bg-[#141418] text-[#D4D4D8] hover:border-[#71717A]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setConfig((prev) => ({ ...prev, seed: Math.floor(Math.random() * 99999) + 1 }));
                        setRebuildKey((k) => k + 1);
                      }}
                      className="ml-auto inline-flex items-center gap-1 rounded-md border border-[#3F3F46] bg-[#1A1A20] px-2.5 py-1 text-[11px] text-[#FFFFFF] hover:border-[#FFFFFF]"
                    >
                      <RefreshCw className="w-3 h-3" />
                      New Seed ({config.seed})
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[10px]">
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Terrain Relief</span><span>{config.terrainAmplitude}m</span></span>
                      <input type="range" min={8} max={60} value={config.terrainAmplitude} onChange={(e) => setConfig((p) => ({ ...p, terrainAmplitude: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>City Density</span><span>{Math.round(config.cityDensity * 100)}%</span></span>
                      <input type="range" min={0} max={1} step={0.05} value={config.cityDensity} onChange={(e) => setConfig((p) => ({ ...p, cityDensity: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Road Grid</span><span>{config.roadGridCount}×{config.roadGridCount}</span></span>
                      <input type="range" min={1} max={4} step={1} value={config.roadGridCount} onChange={(e) => setConfig((p) => ({ ...p, roadGridCount: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Vegetation</span><span>{Math.round(config.treeDensity * 100)}%</span></span>
                      <input type="range" min={0} max={1} step={0.05} value={config.treeDensity} onChange={(e) => setConfig((p) => ({ ...p, treeDensity: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Stream Range</span><span>{config.streamDistance}m</span></span>
                      <input type="range" min={110} max={360} step={10} value={config.streamDistance} onChange={(e) => setConfig((p) => ({ ...p, streamDistance: Number(e.target.value) }))} className="w-full" />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: Physical Sky & Volumetric Fog */}
              {dockTab === 'sky' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(Object.keys(ENV_WEATHER_PRESETS) as EnvWeatherId[]).map((wid) => (
                      <button
                        key={wid}
                        type="button"
                        onClick={() => applyWeatherPreset(wid)}
                        className={`rounded-md border px-2 py-1 text-[11px] ${
                          config.weather === wid
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                            : 'border-[#2A2A32] bg-[#141418] text-[#D4D4D8] hover:border-[#71717A]'
                        }`}
                      >
                        {ENV_WEATHER_PRESETS[wid].label}
                      </button>
                    ))}
                    <label className="ml-auto inline-flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={config.autoCycle}
                        onChange={(e) => setConfig((p) => ({ ...p, autoCycle: e.target.checked }))}
                      />
                      Auto Day/Night
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[10px]">
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Time of Day</span><span>{formatClock(config.timeOfDay)}</span></span>
                      <input type="range" min={0} max={24} step={0.1} value={config.timeOfDay} onChange={(e) => setConfig((p) => ({ ...p, timeOfDay: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Cloud Cover</span><span>{Math.round(config.cloudCover * 100)}%</span></span>
                      <input type="range" min={0} max={1} step={0.02} value={config.cloudCover} onChange={(e) => setConfig((p) => ({ ...p, cloudCover: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Turbidity</span><span>{config.turbidity.toFixed(1)}</span></span>
                      <input type="range" min={1} max={12} step={0.2} value={config.turbidity} onChange={(e) => setConfig((p) => ({ ...p, turbidity: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Fog Density</span><span>{config.fogDensity.toFixed(4)}</span></span>
                      <input type="range" min={0.0005} max={0.014} step={0.0003} value={config.fogDensity} onChange={(e) => setConfig((p) => ({ ...p, fogDensity: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Mist Height</span><span>{config.mistHeight}m</span></span>
                      <input type="range" min={0} max={24} step={0.5} value={config.mistHeight} onChange={(e) => setConfig((p) => ({ ...p, mistHeight: Number(e.target.value) }))} className="w-full" />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: Water Shader & Global Illumination */}
              {dockTab === 'water' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['ocean', 'river', 'lake', 'waterfall'] as EnvWaterMode[]).map((wm) => (
                      <button
                        key={wm}
                        type="button"
                        onClick={() => setConfig((p) => ({ ...p, waterMode: wm }))}
                        className={`rounded-md border px-2.5 py-1 text-[11px] capitalize ${
                          config.waterMode === wm
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                            : 'border-[#2A2A32] bg-[#141418] text-[#D4D4D8] hover:border-[#71717A]'
                        }`}
                      >
                        {wm}
                      </button>
                    ))}
                    <label className="ml-auto inline-flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={config.shadowsEnabled}
                        onChange={(e) => setConfig((p) => ({ ...p, shadowsEnabled: e.target.checked }))}
                      />
                      Dynamic Shadows
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[10px]">
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Water Level</span><span>{config.waterLevel.toFixed(1)}m</span></span>
                      <input type="range" min={-5} max={8} step={0.2} value={config.waterLevel} onChange={(e) => setConfig((p) => ({ ...p, waterLevel: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Wave Height</span><span>{config.waveHeight.toFixed(2)}</span></span>
                      <input type="range" min={0.1} max={2.5} step={0.05} value={config.waveHeight} onChange={(e) => setConfig((p) => ({ ...p, waveHeight: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>Transparency</span><span>{Math.round(config.waterTransparency * 100)}%</span></span>
                      <input type="range" min={0.15} max={0.95} step={0.02} value={config.waterTransparency} onChange={(e) => setConfig((p) => ({ ...p, waterTransparency: Number(e.target.value) }))} className="w-full" />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between"><span>GI Bounce</span><span>{config.giBounceIntensity.toFixed(2)}</span></span>
                      <input type="range" min={0} max={2} step={0.05} value={config.giBounceIntensity} onChange={(e) => setConfig((p) => ({ ...p, giBounceIntensity: Number(e.target.value) }))} className="w-full" />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: Particle Systems */}
              {dockTab === 'particles' && (
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ALL_PARTICLES.map((pt) => {
                      const active = config.activeParticles[pt];
                      return (
                        <button
                          key={pt}
                          type="button"
                          onClick={() =>
                            setConfig((p) => ({
                              ...p,
                              activeParticles: { ...p.activeParticles, [pt]: !p.activeParticles[pt] },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-1 text-[11px] ${
                            active
                              ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                              : 'border-[#2A2A32] bg-[#141418] text-[#D4D4D8] hover:border-[#71717A]'
                          }`}
                        >
                          {ENV_PARTICLE_LABELS[pt]}
                        </button>
                      );
                    })}
                  </div>
                  <label className="w-44 text-[10px] space-y-1">
                    <span className="flex justify-between"><span>Intensity ({stats.particleCount})</span><span>{config.particleIntensity.toFixed(1)}×</span></span>
                    <input type="range" min={0.2} max={2} step={0.1} value={config.particleIntensity} onChange={(e) => setConfig((p) => ({ ...p, particleIntensity: Number(e.target.value) }))} className="w-full" />
                  </label>
                </div>
              )}

              {/* TAB: Editable PBR Materials */}
              {dockTab === 'materials' && (
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-[10px] items-end">
                  <label className="space-y-1">
                    <span className="flex justify-between"><span>Roughness</span><span>{config.materials.roughnessScale.toFixed(2)}</span></span>
                    <input type="range" min={0.25} max={1.8} step={0.05} value={config.materials.roughnessScale} onChange={(e) => setConfig((p) => ({ ...p, materials: { ...p.materials, roughnessScale: Number(e.target.value) } }))} className="w-full" />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between"><span>Metalness</span><span>{config.materials.metalnessBoost.toFixed(2)}</span></span>
                    <input type="range" min={-0.2} max={0.6} step={0.04} value={config.materials.metalnessBoost} onChange={(e) => setConfig((p) => ({ ...p, materials: { ...p.materials, metalnessBoost: Number(e.target.value) } }))} className="w-full" />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between"><span>Normal</span><span>{config.materials.normalStrength.toFixed(1)}</span></span>
                    <input type="range" min={0} max={2.5} step={0.1} value={config.materials.normalStrength} onChange={(e) => setConfig((p) => ({ ...p, materials: { ...p.materials, normalStrength: Number(e.target.value) } }))} className="w-full" />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between"><span>Tex Scale</span><span>{config.materials.textureScale.toFixed(1)}×</span></span>
                    <input type="range" min={0.5} max={3} step={0.1} value={config.materials.textureScale} onChange={(e) => setConfig((p) => ({ ...p, materials: { ...p.materials, textureScale: Number(e.target.value) } }))} className="w-full" />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between"><span>Exposure</span><span>{config.materials.exposure.toFixed(2)}</span></span>
                    <input type="range" min={0.6} max={1.8} step={0.05} value={config.materials.exposure} onChange={(e) => setConfig((p) => ({ ...p, materials: { ...p.materials, exposure: Number(e.target.value) } }))} className="w-full" />
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="flex flex-col gap-0.5 text-[9px]">
                      <span>Buildings</span>
                      <input type="color" value={config.materials.buildingTint} onChange={(e) => setConfig((p) => ({ ...p, materials: { ...p.materials, buildingTint: e.target.value } }))} className="h-6 w-10 rounded border border-[#3F3F46] bg-transparent" />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[9px]">
                      <span>Terrain</span>
                      <input type="color" value={config.materials.terrainTint} onChange={(e) => setConfig((p) => ({ ...p, materials: { ...p.materials, terrainTint: e.target.value } }))} className="h-6 w-10 rounded border border-[#3F3F46] bg-transparent" />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: Configurable Slot #9 */}
              {dockTab === 'slot9' && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-[10px] items-center">
                  <label className="sm:col-span-2 space-y-1">
                    <span>Configurable Extension Label</span>
                    <input
                      type="text"
                      value={config.slot9.label}
                      onChange={(e) => setConfig((p) => ({ ...p, slot9: { ...p.slot9, label: e.target.value.slice(0, 60) } }))}
                      className="w-full rounded border border-[#2A2A32] bg-[#141418] px-2 py-1 text-xs text-[#FFFFFF]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between"><span>Tone Contrast</span><span>{config.slot9.toneContrast.toFixed(2)}</span></span>
                    <input type="range" min={0.8} max={1.4} step={0.02} value={config.slot9.toneContrast} onChange={(e) => setConfig((p) => ({ ...p, slot9: { ...p.slot9, toneContrast: Number(e.target.value) } }))} className="w-full" />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] pt-3">
                    <input
                      type="checkbox"
                      checked={config.slot9.enabled}
                      onChange={(e) => setConfig((p) => ({ ...p, slot9: { ...p.slot9, enabled: e.target.checked } }))}
                    />
                    Enable Slot #9 Scatter/Tone
                  </label>
                </div>
              )}

              {/* TAB: Export (GLB/GLTF/FBX/OBJ/PNG) & Platform Profiles (Android/Windows) */}
              {dockTab === 'export' && (
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-[#A1A1AA]" />
                    {(Object.keys(ENV_PLATFORM_PROFILES) as EnvPlatformProfileId[]).map((pid) => (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setConfig((p) => ({ ...p, platformProfile: pid }))}
                        className={`rounded-md border px-2 py-1 text-[10px] ${
                          config.platformProfile === pid
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                            : 'border-[#2A2A32] bg-[#141418] text-[#D4D4D8] hover:border-[#71717A]'
                        }`}
                      >
                        {ENV_PLATFORM_PROFILES[pid].label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['glb', 'gltf', 'fbx', 'obj'] as EnvExportFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        disabled={exportBusy !== null}
                        onClick={() => void handleExport(fmt)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#3F3F46] bg-[#18181D] px-2.5 py-1 text-[10px] font-mono uppercase text-[#FFFFFF] hover:border-[#FFFFFF] disabled:opacity-40"
                      >
                        {exportBusy === fmt ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                        .{fmt}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleScreenshot}
                      className="inline-flex items-center gap-1 rounded-md bg-[#FFFFFF] text-[#000000] px-2.5 py-1 text-[10px] font-semibold hover:bg-[#E4E4E7]"
                    >
                      <Camera className="w-3 h-3" />
                      PNG Shot
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Compact Grounded Tech Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
        {[
          { icon: Mountain, label: 'Procedural Modeling', value: `${stats.buildingCount} bldgs · ${stats.treeCount} trees` },
          { icon: Palette, label: 'PBR Materials', value: `${ENV_PLATFORM_PROFILES[config.platformProfile].textureSize}px normal/rough/metal` },
          { icon: Cpu, label: 'Instancing & LOD', value: `${stats.instanceCount} inst · ${stats.lodCount} LOD` },
          { icon: CloudFog, label: 'Sky · Water · Fog · FX', value: `${stats.particleCount} particles · ${stats.chunksLoaded}/${stats.chunksTotal} chunks` },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 flex items-center gap-2">
              <Icon className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-[var(--text)] truncate">{card.label}</p>
                <p className="text-[10px] font-mono text-[var(--text-muted)] truncate">{card.value}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default EnvironmentEngineView;
