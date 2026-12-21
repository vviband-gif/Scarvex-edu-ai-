import * as THREE from 'three';

export type SafeWebGLResult =
  | {
      renderer: THREE.WebGLRenderer;
      isSoftwareGl: boolean;
      reason?: undefined;
    }
  | {
      renderer: null;
      isSoftwareGl: true;
      reason: string;
    };

export function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return true;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Mesa OffScreen|Software/i.test(rendererStr);
  } catch {
    return false;
  }
}

/**
 * Safely creates a Three.js WebGLRenderer without throwing uncaught exceptions when WebGL is
 * unavailable, hardware acceleration is disabled, or browser WebGL contexts are exhausted.
 * Automatically retries with conservative context flags if initial MSAA/high-perf flags fail.
 */
export function createSafeWebGLRenderer(
  options: THREE.WebGLRendererParameters = {},
): SafeWebGLResult {
  if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
    return {
      renderer: null,
      isSoftwareGl: true,
      reason: 'WebGL is unavailable in this environment.',
    };
  }

  const attempts: THREE.WebGLRendererParameters[] = [
    {
      antialias: true,
      powerPreference: 'high-performance',
      ...options,
      failIfMajorPerformanceCaveat: false,
    },
    {
      ...options,
      antialias: false,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
    },
  ];

  let lastMessage = 'Error creating WebGL context.';

  for (const params of attempts) {
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer(params);
      const gl = renderer.getContext();
      if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
        try {
          renderer.dispose();
        } catch {
          // ignore
        }
        continue;
      }

      const isSoftwareGl = detectSoftwareWebGL(gl);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      return { renderer, isSoftwareGl };
    } catch (err) {
      lastMessage = err instanceof Error && err.message ? err.message : lastMessage;
      if (renderer) {
        try {
          renderer.dispose();
        } catch {
          // ignore
        }
      }
    }
  }

  return {
    renderer: null,
    isSoftwareGl: true,
    reason: lastMessage.includes('WebGL')
      ? lastMessage
      : `WebGL context unavailable (${lastMessage})`,
  };
}

/**
 * Safely disposes a WebGLRenderer, clears its container DOM, and releases its GPU context slot
 * so rapid tab switches across multiple 3D labs do not hit Chromium's ~16 WebGL context limit.
 */
export function disposeSafeWebGLRenderer(
  renderer: THREE.WebGLRenderer | null | undefined,
  container?: HTMLElement | null,
): void {
  if (!renderer) {
    if (container) container.replaceChildren();
    return;
  }

  try {
    renderer.setAnimationLoop?.(null);
  } catch {
    // ignore
  }

  try {
    renderer.renderLists?.dispose();
  } catch {
    // ignore
  }

  try {
    const gl = renderer.getContext();
    const loseExt = gl?.getExtension('WEBGL_lose_context');
    renderer.dispose();
    if (loseExt && typeof loseExt.loseContext === 'function') {
      loseExt.loseContext();
    }
  } catch {
    try {
      renderer.dispose();
    } catch {
      // ignore
    }
  }

  if (container) {
    try {
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      } else {
        container.replaceChildren();
      }
    } catch {
      // ignore
    }
  }
}

export function attachWebGLContextListeners(
  canvas: HTMLCanvasElement,
  onLost: () => void,
  onRestored: () => void,
): () => void {
  const handleLost = (ev: Event) => {
    ev.preventDefault();
    onLost();
  };
  const handleRestored = () => {
    onRestored();
  };
  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);
  return () => {
    canvas.removeEventListener('webglcontextlost', handleLost);
    canvas.removeEventListener('webglcontextrestored', handleRestored);
  };
}

export function createSafeRoomEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  envScene: THREE.Scene,
): { dispose: () => void } {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    return {
      dispose: () => {
        try {
          envRT.dispose();
          pmrem.dispose();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return { dispose: () => {} };
  }
}
