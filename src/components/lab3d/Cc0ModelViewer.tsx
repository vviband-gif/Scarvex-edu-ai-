import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import {
  Download,
  ExternalLink,
  Grid3X3,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { verifyAssetLicense } from '../../lib/cc0License';
import { extractMeshLabelAnchors, updateProjectedLabelEl } from '../../lib/lab3dLabels';
import { ViewportFullscreenHud } from './ViewportFullscreenHud';
import type {
  Cc0AssetRecord,
  Cc0ModelStats,
  RenderQualityMode,
  ViewerBackgroundMode,
} from '../../types/cc0Assets';

export interface Cc0ModelViewerProps {
  /** Metadata record for the model currently being inspected */
  asset: Cc0AssetRecord;
  /** Optional local binary buffer (.glb/.gltf) for imported files */
  localBuffer?: ArrayBuffer | null;
  /** Optional local .obj text payload for imported files */
  localObjText?: string | null;
  /** Optional file name override for local imports */
  localFileName?: string;
  /** Active rendering quality (persisted by parent for mobile/slow networks) */
  quality: RenderQualityMode;
  onQualityChange: (q: RenderQualityMode) => void;
  /** Optional close button for modal/inline inspector mode */
  onClose?: () => void;
}

const BG_STYLES: Record<
  ViewerBackgroundMode,
  { label: string; colorHex: string; gridMain: number; gridSub: number; showGrid: boolean }
> = {
  obsidian: { label: 'Obsidian', colorHex: '#0A0A0A', gridMain: 0x52525b, gridSub: 0x262626, showGrid: true },
  charcoal: { label: 'Charcoal', colorHex: '#1F1F23', gridMain: 0x71717a, gridSub: 0x36363b, showGrid: true },
  'studio-light': { label: 'Studio Light', colorHex: '#EBEBEF', gridMain: 0xa1a1aa, gridSub: 0xd4d4d8, showGrid: true },
  grid: { label: 'Clean Void', colorHex: '#0F0F12', gridMain: 0x3f3f46, gridSub: 0x1e1e22, showGrid: false },
};

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFileSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'model';
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (!m) return;
      const std = m as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.normalMap?.dispose();
      std.roughnessMap?.dispose();
      std.metalnessMap?.dispose();
      std.aoMap?.dispose();
      std.emissiveMap?.dispose();
      m.dispose();
    });
  });
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function Cc0ModelViewer({
  asset,
  localBuffer,
  localObjText,
  localFileName,
  quality,
  onQualityChange,
  onClose,
}: Cc0ModelViewerProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);

  const [bgMode, setBgMode] = useState<ViewerBackgroundMode>('obsidian');
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [partLabels, setPartLabels] = useState<Array<{ id: string; label: string }>>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<string>('Preparing 3D stage...');
  const [error, setError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [stats, setStats] = useState<Cc0ModelStats | null>(null);
  const [activeResUrl, setActiveResUrl] = useState<string | undefined>(asset.previewModelUrl);

  const labelAnchorsRef = useRef<Array<{ id: string; label: string; mesh: THREE.Object3D }>>([]);
  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const loadedGroupRef = useRef<THREE.Object3D | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  const verification = verifyAssetLicense(asset.license);

  // Sync preferred resolution URL when asset or quality changes
  useEffect(() => {
    if (localBuffer || localObjText) {
      setActiveResUrl(undefined);
      return;
    }
    if (asset.resolutions && asset.resolutions.length > 0) {
      const target =
        quality === 'high'
          ? asset.resolutions.find((r) => /2k/i.test(r.label) && r.previewUrl) ||
            asset.resolutions.find((r) => r.previewUrl)
          : asset.resolutions.find((r) => /1k/i.test(r.label) && r.previewUrl) ||
            asset.resolutions.find((r) => r.previewUrl);
      setActiveResUrl(target?.previewUrl ?? asset.previewModelUrl);
    } else {
      setActiveResUrl(asset.previewModelUrl);
    }
  }, [asset, quality, localBuffer, localObjText]);

  // Apply background mode updates without recreating WebGL context
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const cfg = BG_STYLES[bgMode];
    scene.background = new THREE.Color(cfg.colorHex);
    scene.fog = new THREE.Fog(cfg.colorHex, 14, 42);
    if (gridRef.current) {
      scene.remove(gridRef.current);
      gridRef.current.geometry.dispose();
      const gm = gridRef.current.material;
      if (Array.isArray(gm)) gm.forEach((m) => m.dispose());
      else gm.dispose();
      gridRef.current = null;
    }
    if (cfg.showGrid) {
      const nextGrid = new THREE.GridHelper(14, 28, cfg.gridMain, cfg.gridSub);
      nextGrid.position.y = -0.002;
      scene.add(nextGrid);
      gridRef.current = nextGrid;
    }
    requestRenderRef.current?.();
  }, [bgMode]);

  // Apply wireframe updates live
  useEffect(() => {
    const group = loadedGroupRef.current;
    if (!group) return;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material;
        const mats = Array.isArray(mat) ? mat : [mat];
        mats.forEach((m) => {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        });
      }
    });
    requestRenderRef.current?.();
  }, [wireframe]);

  // Repaint projected 3D labels when toggled
  useEffect(() => {
    requestRenderRef.current?.();
  }, [showLabels]);

  // Apply quality mode updates (pixel ratio, shadows, texture anisotropy)
  useEffect(() => {
    const renderer = rendererRef.current;
    const key = keyLightRef.current;
    if (!renderer) return;
    const softwareGl = detectSoftwareGl();
    const pr = softwareGl ? 1 : quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    renderer.setPixelRatio(pr);
    renderer.shadowMap.enabled = quality === 'high' && !softwareGl;
    if (key) key.castShadow = quality === 'high' && !softwareGl;

    const group = loadedGroupRef.current;
    if (group) {
      const maxAniso =
        quality === 'high' && !softwareGl ? renderer.capabilities.getMaxAnisotropy() : 1;
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = quality === 'high' && !softwareGl;
        mesh.receiveShadow = quality === 'high' && !softwareGl;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          if (std?.map) {
            std.map.anisotropy = maxAniso;
            std.map.needsUpdate = true;
          }
        });
      });
    }
    requestRenderRef.current?.();
  }, [quality]);

  // Apply auto-rotate flag
  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate && !detectSoftwareGl();
      controlsRef.current.autoRotateSpeed = 1.6;
      requestRenderRef.current?.();
    }
  }, [autoRotate]);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Main WebGL initialization & lazy asset loader
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const isSoftwareGl = detectSoftwareGl();
    setLoading(true);
    setError(null);
    setStats(null);
    setExportStatus(null);
    setLoadProgress('Initializing 3D viewer...');

    const safe = createSafeWebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    if (!safe.renderer) {
      setLoading(false);
      setError(`3D WebGL viewport unavailable (${safe.reason}).`);
      return;
    }

    const renderer = safe.renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.enabled = quality === 'high' && !isSoftwareGl;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
    );
    renderer.setSize(el.clientWidth || 640, el.clientHeight || 420);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    const bgCfg = BG_STYLES[bgMode];
    scene.background = new THREE.Color(bgCfg.colorHex);
    scene.fog = new THREE.Fog(bgCfg.colorHex, 14, 42);
    sceneRef.current = scene;

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const camera = new THREE.PerspectiveCamera(
      42,
      (el.clientWidth || 640) / Math.max(1, el.clientHeight || 420),
      0.05,
      120,
    );
    camera.position.set(3.2, 2.3, 4.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.minDistance = 0.5;
    controls.maxDistance = 30;
    controls.target.set(0, 0.9, 0);
    controls.update();
    controlsRef.current = controls;

    // 3-point balanced studio lighting rig (warm key + cool hemisphere + rim)
    const keyLight = new THREE.DirectionalLight(0xfff6e8, 2.2);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = quality === 'high' && !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const hemi = new THREE.HemisphereLight(0xdce4f0, 0x222226, 0.85);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0xe4e4e7, 0.9);
    rim.position.set(-5, 4, -5);
    scene.add(rim);

    // Subtle soft contact shadow disc grounded at Y=0
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
      grad.addColorStop(0, 'rgba(0,0,0,0.48)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const contactPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 5.2),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.7 }),
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.002;
    scene.add(contactPlane);

    if (bgCfg.showGrid) {
      const grid = new THREE.GridHelper(14, 28, bgCfg.gridMain, bgCfg.gridSub);
      grid.position.y = -0.002;
      scene.add(grid);
      gridRef.current = grid;
    }

    // Software-WebGL-safe on-demand render scheduler
    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

    const afterDraw = (cb: () => void) => {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback below
      }
      frameId = window.setTimeout(cb, 80);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const w = el.clientWidth || 640;
        const h = el.clientHeight || 420;
        const anchors = labelAnchorsRef.current;
        for (let i = 0; i < anchors.length; i++) {
          updateProjectedLabelEl(
            labelElsRef.current[anchors[i].id],
            anchors[i].mesh,
            camera,
            w,
            h,
            showLabelsRef.current,
          );
        }
        const done = () => {
          renderBusy = false;
          if (renderDirty || (controls.autoRotate && !isSoftwareGl)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };
    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);

    const normalizeAndMount = (root: THREE.Object3D, sourceLabel: string) => {
      if (disposed) return;
      if (loadedGroupRef.current) {
        scene.remove(loadedGroupRef.current);
        disposeObject3D(loadedGroupRef.current);
      }

      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 2.8 / maxDim;
      root.scale.setScalar(scale);
      root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      const maxAniso =
        quality === 'high' && !isSoftwareGl ? renderer.capabilities.getMaxAnisotropy() : 1;
      let meshes = 0;
      let triangles = 0;
      let vertices = 0;

      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        meshes += 1;
        mesh.castShadow = quality === 'high' && !isSoftwareGl;
        mesh.receiveShadow = quality === 'high' && !isSoftwareGl;
        const g = mesh.geometry;
        if (g.index) triangles += Math.round(g.index.count / 3);
        else if (g.attributes.position) triangles += Math.round(g.attributes.position.count / 3);
        if (g.attributes.position) vertices += g.attributes.position.count;

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          if (std && 'wireframe' in std) std.wireframe = wireframe;
          if (std?.map) {
            std.map.colorSpace = THREE.SRGBColorSpace;
            std.map.anisotropy = maxAniso;
            std.map.needsUpdate = true;
          }
        });
      });

      scene.add(root);
      loadedGroupRef.current = root;

      const anchors = extractMeshLabelAnchors(root, 8);
      labelAnchorsRef.current = anchors;
      setPartLabels(anchors.map(({ id, label }) => ({ id, label })));

      const fittedHeight = size.y * scale;
      controls.target.set(0, Math.max(0.4, fittedHeight * 0.45), 0);
      camera.position.set(3.2, Math.max(1.8, fittedHeight * 0.9), 4.2);
      controls.update();

      setStats({
        meshes,
        triangles,
        vertices,
        dimensionsLabel: `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`,
        sourceLabel,
      });
      setLoading(false);
      requestRender();
    };

    const loadObject = async () => {
      if (localObjText) {
        setLoadProgress('Parsing local .OBJ geometry...');
        try {
          const objLoader = new OBJLoader();
          const root = objLoader.parse(localObjText);
          // Give raw OBJ files a clean monochrome matte PBR finish if untextured
          root.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            if (!m.material || (m.material as THREE.MeshBasicMaterial).type === 'MeshBasicMaterial') {
              m.material = new THREE.MeshStandardMaterial({
                color: 0xd4d4d8,
                roughness: 0.55,
                metalness: 0.15,
              });
            }
          });
          normalizeAndMount(root, localFileName || 'Local OBJ');
        } catch (err) {
          if (!disposed) {
            setError(err instanceof Error ? `OBJ parse failed: ${err.message}` : 'Invalid .OBJ file.');
            setLoading(false);
          }
        }
        return;
      }

      if (localBuffer) {
        setLoadProgress('Parsing local .GLB / .GLTF binary...');
        const gltfLoader = new GLTFLoader();
        gltfLoader.parse(
          localBuffer,
          '',
          (gltf) => normalizeAndMount(gltf.scene || gltf.scenes[0], localFileName || 'Local GLTF'),
          (err) => {
            if (!disposed) {
              setError(
                err instanceof Error
                  ? `Could not parse 3D model: ${err.message}`
                  : 'Invalid or corrupted .glb/.gltf file.',
              );
              setLoading(false);
            }
          },
        );
        return;
      }

      if (activeResUrl) {
        setLoadProgress('Loading CC0 model on demand...');
        const gltfLoader = new GLTFLoader();
        gltfLoader.load(
          activeResUrl,
          (gltf) => normalizeAndMount(gltf.scene || gltf.scenes[0], asset.sourceCredit || asset.source),
          (evt) => {
            if (evt.total > 0) {
              setLoadProgress(`Streaming geometry (${Math.min(100, Math.round((evt.loaded / evt.total) * 100))}%)...`);
            }
          },
          () => {
            if (!disposed) {
              setError('Could not load this 3D model right now. Check your connection or try Low Quality mode.');
              setLoading(false);
            }
          },
        );
        return;
      }

      // Material / HDRI / Pack preview fallback: display a PBR material sphere so users see lighting & surface
      setLoadProgress('Preparing PBR surface preview...');
      const previewGroup = new THREE.Group();
      const sphereMat = new THREE.MeshStandardMaterial({
        color: 0xd4d4d8,
        roughness: asset.assetKind === 'hdri' ? 0.08 : 0.45,
        metalness: asset.assetKind === 'hdri' ? 0.92 : 0.25,
      });

      if (asset.thumbnailUrl && !disposed) {
        const texLoader = new THREE.TextureLoader();
        texLoader.setCrossOrigin('anonymous');
        texLoader.load(
          asset.thumbnailUrl,
          (tex) => {
            if (disposed) {
              tex.dispose();
              return;
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = quality === 'high' && !isSoftwareGl ? renderer.capabilities.getMaxAnisotropy() : 1;
            sphereMat.map = tex;
            sphereMat.color.set(0xffffff);
            sphereMat.needsUpdate = true;
            requestRender();
          },
          undefined,
          () => {
            // Keep clean monochrome PBR sphere if thumbnail blocked
          },
        );
      }

      const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.1, 48, 32), sphereMat);
      sphere.position.y = 1.15;
      previewGroup.add(sphere);
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.12, 0.14, 36),
        new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.72, metalness: 0.25 }),
      );
      plinth.position.y = 0.07;
      previewGroup.add(plinth);
      normalizeAndMount(previewGroup, `${asset.assetKind.toUpperCase()} Preview`);
    };

    void loadObject();
    requestRender();

    const detachCtx = attachWebGLContextListeners(
      renderer.domElement,
      () => {
        if (!disposed) setError('WebGL context lost in GPU process. Reopen the viewer to restore.');
      },
      () => {
        if (!disposed) setError(null);
      },
    );

    const ro = new ResizeObserver(() => {
      if (!el || disposed) return;
      const w = el.clientWidth || 640;
      const h = el.clientHeight || 420;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(el);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      detachCtx();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      if (loadedGroupRef.current) {
        disposeObject3D(loadedGroupRef.current);
        loadedGroupRef.current = null;
      }
      shadowTex.dispose();
      contactPlane.geometry.dispose();
      (contactPlane.material as THREE.Material).dispose();
      if (gridRef.current) {
        gridRef.current.geometry.dispose();
        const gm = gridRef.current.material;
        if (Array.isArray(gm)) gm.forEach((m) => m.dispose());
        else gm.dispose();
        gridRef.current = null;
      }
      env.dispose();
      disposeSafeWebGLRenderer(renderer, el);
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      requestRenderRef.current = null;
    };
  }, [activeResUrl, localBuffer, localObjText, localFileName, asset.id]);

  const handleResetCamera = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(3.2, 2.3, 4.2);
    controlsRef.current.target.set(0, 0.9, 0);
    controlsRef.current.update();
    requestRenderRef.current?.();
  };

  const handleToggleFullscreen = async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  const handleExport = (format: 'glb' | 'gltf' | 'obj') => {
    const group = loadedGroupRef.current;
    if (!group) return;
    const slug = safeFileSlug(localFileName || asset.name);
    setExportStatus(`Exporting .${format.toUpperCase()}...`);
    try {
      if (format === 'obj') {
        const exporter = new OBJExporter();
        const objText = exporter.parse(group);
        triggerBlobDownload(new Blob([objText], { type: 'text/plain;charset=utf-8' }), `${slug}.obj`);
        setExportStatus('Exported .OBJ');
        return;
      }
      const exporter = new GLTFExporter();
      exporter.parse(
        group,
        (result) => {
          if (format === 'glb' && result instanceof ArrayBuffer) {
            triggerBlobDownload(new Blob([result], { type: 'model/gltf-binary' }), `${slug}.glb`);
            setExportStatus('Exported .GLB');
          } else {
            const json = JSON.stringify(result, null, 2);
            triggerBlobDownload(new Blob([json], { type: 'model/gltf+json' }), `${slug}.gltf`);
            setExportStatus('Exported .GLTF');
          }
        },
        () => setExportStatus('Export failed for this model.'),
        { binary: format === 'glb' },
      );
    } catch {
      setExportStatus('Export failed for this model.');
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`rounded-2xl border border-[#3F3F46] bg-[#0A0A0A] overflow-hidden flex flex-col ${
        isFullscreen ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0' : ''
      }`}
    >
      {/* Top Minimal Header */}
      <div className="px-4 py-2.5 border-b border-[#27272A] bg-[#111113] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#FFFFFF] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#FFFFFF] truncate">
              {localFileName || asset.name}
            </p>
            <p className="text-[10px] font-mono text-[#A1A1AA] truncate">
              {verification.badgeLabel} · {asset.category}
              {asset.sourceCredit ? ` · ${asset.sourceCredit}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {stats && (
            <span className="text-[10px] font-mono text-[#A1A1AA] hidden md:inline mr-1">
              {stats.meshes} meshes · {stats.triangles.toLocaleString()} tris
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowHud((s) => !s)}
            className="px-2 py-1 rounded-lg border border-[#3F3F46] text-[10px] font-medium text-[#E4E4E7] hover:bg-[#1F1F23] inline-flex items-center gap-1"
            title="Toggle viewer controls"
          >
            <SlidersHorizontal className="w-3 h-3" />
            {showHud ? 'Hide Bar' : 'Controls'}
          </button>
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="p-1.5 rounded-lg border border-[#3F3F46] text-[#E4E4E7] hover:bg-[#1F1F23]"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen 3D viewer'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-[#3F3F46] text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#1F1F23]"
              title="Close viewer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Unobstructed 3D Stage */}
      <div className={`relative w-full overflow-hidden ${isFullscreen ? 'flex-1 min-h-0' : 'h-[400px] sm:h-[440px]'}`}>
        <div ref={hostRef} className="w-full h-full" />

        {/* Crisp 3D-Projected Mesh Labels (solid opaque pills over WebGL) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
          {partLabels.map((lbl) => (
            <div
              key={lbl.id}
              ref={(node) => {
                labelElsRef.current[lbl.id] = node;
              }}
              style={{ opacity: 0, left: 0, top: 0 }}
              className="pointer-events-none absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0a0a0f]/90 border border-white/20 text-[10px] font-medium text-[#FFFFFF] whitespace-nowrap shadow-md transition-opacity duration-150"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
              {lbl.label}
            </div>
          ))}
        </div>

        {loading && !error && (
          <div className="absolute inset-0 bg-[#0A0A0A]/90 flex flex-col items-center justify-center gap-2 text-center p-4">
            <Loader2 className="w-5 h-5 text-[#FFFFFF] animate-spin" />
            <p className="text-xs font-medium text-[#E4E4E7]">{loadProgress}</p>
            <p className="text-[10px] text-[#71717A]">Lazy-loading on demand to save mobile data</p>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 bg-[#0A0A0A] flex flex-col items-center justify-center gap-2 text-center p-6">
            <p className="text-xs font-semibold text-[#FFFFFF]">Viewer Notice</p>
            <p className="text-[11px] text-[#A1A1AA] max-w-md">{error}</p>
          </div>
        )}

        <ViewportFullscreenHud
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => void handleToggleFullscreen()}
          showFullscreenButton={false}
          toolsPositionClass="bottom-3 right-3"
          title="Model Adjustments & Tools"
          showLabels={showLabels}
          onToggleLabels={() => setShowLabels((v) => !v)}
          autoRotate={autoRotate}
          onToggleAutoRotate={() => setAutoRotate((r) => !r)}
          wireframe={wireframe}
          onToggleWireframe={() => setWireframe((w) => !w)}
          onResetView={handleResetCamera}
        >
          <div className="space-y-1">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">Backdrop</p>
            <div className="grid grid-cols-2 gap-1">
              {(Object.keys(BG_STYLES) as ViewerBackgroundMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBgMode(mode)}
                  className={`rounded-lg border py-1.5 text-[10px] font-medium ${
                    bgMode === mode
                      ? 'border-white/50 bg-white text-black'
                      : 'border-white/15 bg-white/5 text-zinc-200'
                  }`}
                >
                  {BG_STYLES[mode].label}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onQualityChange(quality === 'low' ? 'high' : 'low')}
            className="w-full rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-white hover:bg-white/10"
          >
            Quality: {quality === 'high' ? 'HIGH' : 'LOW'}
          </button>
        </ViewportFullscreenHud>
      </div>

      {/* Collapsible Bottom Control Dock (solid surface, zero blur filter over WebGL) */}
      {showHud && (
        <div className="px-3.5 py-2.5 border-t border-[#27272A] bg-[#111113] flex flex-wrap items-center justify-between gap-2.5">
          {/* Background + Quality + Wireframe + Rotation */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(BG_STYLES) as ViewerBackgroundMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBgMode(mode)}
                className={`px-2 py-1 rounded-md text-[10px] font-medium border transition-colors ${
                  bgMode === mode
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#18181B] text-[#D4D4D8] border-[#3F3F46] hover:border-[#71717A]'
                }`}
              >
                {BG_STYLES[mode].label}
              </button>
            ))}

            <span className="h-4 w-px bg-[#27272A] mx-0.5 hidden sm:inline-block" />

            <button
              type="button"
              onClick={() => onQualityChange(quality === 'low' ? 'high' : 'low')}
              className="px-2 py-1 rounded-md text-[10px] font-mono border border-[#3F3F46] bg-[#18181B] text-[#FFFFFF] hover:border-[#FFFFFF]"
              title="Switch rendering quality for mobile / slower connections"
            >
              Quality: {quality === 'high' ? 'HIGH' : 'LOW'}
            </button>

            <button
              type="button"
              onClick={() => setWireframe((w) => !w)}
              className={`px-2 py-1 rounded-md text-[10px] font-medium border inline-flex items-center gap-1 ${
                wireframe
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#18181B] text-[#D4D4D8] border-[#3F3F46]'
              }`}
            >
              <Grid3X3 className="w-3 h-3" />
              Wireframe
            </button>

            <button
              type="button"
              onClick={() => setAutoRotate((r) => !r)}
              className={`px-2 py-1 rounded-md text-[10px] font-medium border inline-flex items-center gap-1 ${
                autoRotate
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#18181B] text-[#D4D4D8] border-[#3F3F46]'
              }`}
            >
              <RotateCw className="w-3 h-3" />
              360° Spin
            </button>

            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              aria-pressed={showLabels}
              className={`px-2 py-1 rounded-md text-[10px] font-medium border inline-flex items-center gap-1 ${
                showLabels
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#18181B] text-[#D4D4D8] border-[#3F3F46]'
              }`}
            >
              <Tag className="w-3 h-3" />
              Labels
            </button>

            <button
              type="button"
              onClick={handleResetCamera}
              className="px-2 py-1 rounded-md text-[10px] font-medium border border-[#3F3F46] bg-[#18181B] text-[#D4D4D8] hover:border-[#71717A] inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          {/* Export / Download Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            {exportStatus && (
              <span className="text-[10px] font-mono text-[#A1A1AA] mr-1">{exportStatus}</span>
            )}
            <button
              type="button"
              disabled={loading || !!error}
              onClick={() => handleExport('glb')}
              className="px-2 py-1 rounded-md text-[10px] font-medium border border-[#3F3F46] bg-[#18181B] text-[#FFFFFF] hover:bg-[#27272A] disabled:opacity-40"
            >
              Export .GLB
            </button>
            <button
              type="button"
              disabled={loading || !!error}
              onClick={() => handleExport('gltf')}
              className="px-2 py-1 rounded-md text-[10px] font-medium border border-[#3F3F46] bg-[#18181B] text-[#FFFFFF] hover:bg-[#27272A] disabled:opacity-40"
            >
              .GLTF
            </button>
            <button
              type="button"
              disabled={loading || !!error}
              onClick={() => handleExport('obj')}
              className="px-2 py-1 rounded-md text-[10px] font-medium border border-[#3F3F46] bg-[#18181B] text-[#FFFFFF] hover:bg-[#27272A] disabled:opacity-40"
            >
              .OBJ
            </button>
            {asset.downloadPermitted && asset.downloadUrl && (
              <a
                href={asset.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] inline-flex items-center gap-1"
              >
                {asset.downloadUrl.startsWith('/api/') ? (
                  <Download className="w-3 h-3" />
                ) : (
                  <ExternalLink className="w-3 h-3" />
                )}
                Source
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
