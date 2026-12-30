import * as THREE from 'three';

export interface ProceduralPbrSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export interface EnvTextureLibrary {
  terrainDetail: ProceduralPbrSet;
  asphalt: ProceduralPbrSet;
  concrete: ProceduralPbrSet;
  facade: ProceduralPbrSet;
  foliage: ProceduralPbrSet;
  particleSoft: THREE.CanvasTexture;
  rainStreak: THREE.CanvasTexture;
  mistCloud: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Generate tangent-space normal map from a grayscale height canvas using Sobel gradients. */
function buildNormalFromHeight(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAniso: number,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const [outCanvas, outCtx] = makeCanvas(w);
  const out = outCtx.createImageData(w, h);

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * w + x) * 4;
      out.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      out.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      out.data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      out.data[idx + 3] = 255;
    }
  }
  outCtx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  repeat = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAniso;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

/**
 * Zero-404 procedural PBR texture library: produces albedo (SRGB),
 * Sobel tangent-space normal, roughness, metalness, emissive windows,
 * and soft particle/mist sprites entirely on HTML5 2D Canvas.
 */
export function createEnvTextureLibrary(
  renderer: THREE.WebGLRenderer,
  size: 256 | 512,
): EnvTextureLibrary {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 1);
  const allTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };

  // 1. Terrain micro-detail (neutral multiplier so vertexColors carry biome hues)
  const [terCol, terColCtx] = makeCanvas(size);
  const [terH, terHCtx] = makeCanvas(size);
  const [terR, terRCtx] = makeCanvas(size);
  const randTer = seededRand(101);
  terColCtx.fillStyle = '#e8e8e8';
  terColCtx.fillRect(0, 0, size, size);
  terHCtx.fillStyle = '#808080';
  terHCtx.fillRect(0, 0, size, size);
  terRCtx.fillStyle = '#d4d4d4';
  terRCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 18; i++) {
    const x = randTer() * size;
    const y = randTer() * size;
    const rad = 1 + randTer() * (size * 0.032);
    const v = 195 + Math.floor(randTer() * 58);
    terColCtx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    terColCtx.beginPath();
    terColCtx.arc(x, y, rad, 0, Math.PI * 2);
    terColCtx.fill();

    const hv = 80 + Math.floor(randTer() * 110);
    terHCtx.fillStyle = `rgba(${hv},${hv},${hv},0.28)`;
    terHCtx.beginPath();
    terHCtx.arc(x, y, rad, 0, Math.PI * 2);
    terHCtx.fill();

    const rv = 175 + Math.floor(randTer() * 75);
    terRCtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
    terRCtx.fillRect(x, y, rad, rad);
  }
  const terrainDetail: ProceduralPbrSet = {
    map: track(finalizeTex(terCol, true, maxAniso, 16)),
    normalMap: track(buildNormalFromHeight(terH, 1.4, maxAniso)),
    roughnessMap: track(finalizeTex(terR, false, maxAniso, 16)),
  };
  terrainDetail.normalMap.repeat.set(16, 16);

  // 2. Asphalt Road PBR (grain + subtle dashed lane marking)
  const [aspCol, aspColCtx] = makeCanvas(size);
  const [aspH, aspHCtx] = makeCanvas(size);
  const [aspR, aspRCtx] = makeCanvas(size);
  const randAsp = seededRand(202);
  aspColCtx.fillStyle = '#2d3138';
  aspColCtx.fillRect(0, 0, size, size);
  aspHCtx.fillStyle = '#707070';
  aspHCtx.fillRect(0, 0, size, size);
  aspRCtx.fillStyle = '#cfcfcf';
  aspRCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 22; i++) {
    const x = Math.floor(randAsp() * size);
    const y = Math.floor(randAsp() * size);
    const g = 34 + Math.floor(randAsp() * 32);
    aspColCtx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    aspColCtx.fillRect(x, y, 2, 2);
    const h = 95 + Math.floor(randAsp() * 65);
    aspHCtx.fillStyle = `rgb(${h},${h},${h})`;
    aspHCtx.fillRect(x, y, 2, 2);
  }
  // Tire track gloss strips
  aspRCtx.fillStyle = 'rgba(130,130,130,0.45)';
  aspRCtx.fillRect(size * 0.22, 0, size * 0.12, size);
  aspRCtx.fillRect(size * 0.66, 0, size * 0.12, size);
  // Subtle shoulder lines
  aspColCtx.fillStyle = '#d4d4d8';
  aspColCtx.fillRect(size * 0.05, 0, size * 0.025, size);
  aspColCtx.fillRect(size * 0.925, 0, size * 0.025, size);
  // Center dashed line
  aspColCtx.fillStyle = '#eab308';
  for (let y = 0; y < size; y += size * 0.25) {
    aspColCtx.fillRect(size * 0.485, y + size * 0.04, size * 0.03, size * 0.14);
  }
  const asphalt: ProceduralPbrSet = {
    map: track(finalizeTex(aspCol, true, maxAniso, 1)),
    normalMap: track(buildNormalFromHeight(aspH, 1.8, maxAniso)),
    roughnessMap: track(finalizeTex(aspR, false, maxAniso, 1)),
  };

  // 3. Concrete / Infrastructure PBR
  const [conCol, conColCtx] = makeCanvas(size);
  const [conH, conHCtx] = makeCanvas(size);
  const [conR, conRCtx] = makeCanvas(size);
  const randCon = seededRand(303);
  conColCtx.fillStyle = '#9aa1a8';
  conColCtx.fillRect(0, 0, size, size);
  conHCtx.fillStyle = '#828282';
  conHCtx.fillRect(0, 0, size, size);
  conRCtx.fillStyle = '#c4c4c4';
  conRCtx.fillRect(0, 0, size, size);
  const step = size / 4;
  conColCtx.strokeStyle = 'rgba(40,44,52,0.28)';
  conHCtx.strokeStyle = 'rgba(30,30,30,0.6)';
  conColCtx.lineWidth = 2;
  conHCtx.lineWidth = 2;
  for (let g = 0; g <= size; g += step) {
    conColCtx.beginPath();
    conColCtx.moveTo(0, g);
    conColCtx.lineTo(size, g);
    conColCtx.stroke();
    conColCtx.beginPath();
    conColCtx.moveTo(g, 0);
    conColCtx.lineTo(g, size);
    conColCtx.stroke();
    conHCtx.beginPath();
    conHCtx.moveTo(0, g);
    conHCtx.lineTo(size, g);
    conHCtx.stroke();
  }
  for (let i = 0; i < size * 10; i++) {
    const x = randCon() * size;
    const y = randCon() * size;
    const s = 2 + randCon() * 10;
    const v = 135 + Math.floor(randCon() * 48);
    conColCtx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    conColCtx.fillRect(x, y, s, s);
    const rv = 155 + Math.floor(randCon() * 75);
    conRCtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
    conRCtx.fillRect(x, y, s, s);
  }
  const concrete: ProceduralPbrSet = {
    map: track(finalizeTex(conCol, true, maxAniso, 2)),
    normalMap: track(buildNormalFromHeight(conH, 1.5, maxAniso)),
    roughnessMap: track(finalizeTex(conR, false, maxAniso, 2)),
  };
  concrete.normalMap.repeat.set(2, 2);

  // 4. Architectural Curtain-Wall Facade PBR (glass reflectivity + emissive windows)
  const [facCol, facColCtx] = makeCanvas(size);
  const [facH, facHCtx] = makeCanvas(size);
  const [facR, facRCtx] = makeCanvas(size);
  const [facM, facMCtx] = makeCanvas(size);
  const [facE, facECtx] = makeCanvas(size);
  const randFac = seededRand(404);
  facColCtx.fillStyle = '#b4bec9';
  facColCtx.fillRect(0, 0, size, size);
  facHCtx.fillStyle = '#bcbcbc';
  facHCtx.fillRect(0, 0, size, size);
  facRCtx.fillStyle = '#b8b8b8';
  facRCtx.fillRect(0, 0, size, size);
  facMCtx.fillStyle = '#383838';
  facMCtx.fillRect(0, 0, size, size);
  facECtx.fillStyle = '#000000';
  facECtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 12;
  const cw = size / cols;
  const ch = size / rows;
  const padX = cw * 0.14;
  const padY = ch * 0.2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * cw + padX;
      const wy = r * ch + padY;
      const ww = cw - padX * 2;
      const wh = ch - padY * 2;

      const shade = 48 + Math.floor(randFac() * 44);
      facColCtx.fillStyle = `rgb(${shade},${shade + 16},${shade + 32})`;
      facColCtx.fillRect(wx, wy, ww, wh);
      // Recessed panes in height map
      facHCtx.fillStyle = '#303030';
      facHCtx.fillRect(wx, wy, ww, wh);
      // Smooth reflective glass
      facRCtx.fillStyle = '#222222';
      facRCtx.fillRect(wx, wy, ww, wh);
      // Metallic mirror reflectivity on curtain glass
      facMCtx.fillStyle = '#d4d4d4';
      facMCtx.fillRect(wx, wy, ww, wh);

      // Randomly lit interior rooms for night GI glow
      if (randFac() < 0.42) {
        const warm = randFac() < 0.72;
        facECtx.fillStyle = warm ? '#ffd89b' : '#b8dcff';
        facECtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
      }
    }
  }
  const facade: ProceduralPbrSet = {
    map: track(finalizeTex(facCol, true, maxAniso, 1)),
    normalMap: track(buildNormalFromHeight(facH, 2.1, maxAniso)),
    roughnessMap: track(finalizeTex(facR, false, maxAniso, 1)),
    metalnessMap: track(finalizeTex(facM, false, maxAniso, 1)),
    emissiveMap: track(finalizeTex(facE, true, maxAniso, 1)),
  };

  // 5. Foliage PBR
  const [folCol, folColCtx] = makeCanvas(size);
  const [folH, folHCtx] = makeCanvas(size);
  const [folR, folRCtx] = makeCanvas(size);
  const randFol = seededRand(505);
  folColCtx.fillStyle = '#5c7c48';
  folColCtx.fillRect(0, 0, size, size);
  folHCtx.fillStyle = '#808080';
  folHCtx.fillRect(0, 0, size, size);
  folRCtx.fillStyle = '#c8c8c8';
  folRCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 14; i++) {
    const x = randFol() * size;
    const y = randFol() * size;
    const rad = 2 + randFol() * (size * 0.04);
    const g = 105 + Math.floor(randFol() * 68);
    folColCtx.fillStyle = `rgba(${Math.floor(g * 0.72)},${g},${Math.floor(g * 0.56)},0.55)`;
    folColCtx.beginPath();
    folColCtx.arc(x, y, rad, 0, Math.PI * 2);
    folColCtx.fill();

    const hv = 70 + Math.floor(randFol() * 140);
    folHCtx.fillStyle = `rgba(${hv},${hv},${hv},0.45)`;
    folHCtx.beginPath();
    folHCtx.arc(x, y, rad, 0, Math.PI * 2);
    folHCtx.fill();
  }
  const foliage: ProceduralPbrSet = {
    map: track(finalizeTex(folCol, true, maxAniso, 2)),
    normalMap: track(buildNormalFromHeight(folH, 1.9, maxAniso)),
    roughnessMap: track(finalizeTex(folR, false, maxAniso, 2)),
  };

  // 6. Soft Particle Sprite
  const [pCanvas, pCtx] = makeCanvas(64);
  const pGrad = pCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pGrad.addColorStop(0, 'rgba(255,255,255,1)');
  pGrad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  pGrad.addColorStop(1, 'rgba(255,255,255,0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 64, 64);
  const particleSoft = track(new THREE.CanvasTexture(pCanvas));

  // 7. Rain Streak Sprite
  const [rCanvas, rCtx] = makeCanvas(64);
  const rGrad = rCtx.createLinearGradient(32, 4, 32, 60);
  rGrad.addColorStop(0, 'rgba(220,238,255,0)');
  rGrad.addColorStop(0.4, 'rgba(220,238,255,0.9)');
  rGrad.addColorStop(1, 'rgba(220,238,255,0.15)');
  rCtx.fillStyle = rGrad;
  rCtx.fillRect(30, 4, 4, 56);
  const rainStreak = track(new THREE.CanvasTexture(rCanvas));

  // 8. Volumetric Mist Cloud Puff
  const [mCanvas, mCtx] = makeCanvas(128);
  const mGrad = mCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  mGrad.addColorStop(0, 'rgba(255,255,255,0.55)');
  mGrad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  mGrad.addColorStop(1, 'rgba(255,255,255,0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 128, 128);
  const mistCloud = track(new THREE.CanvasTexture(mCanvas));

  return {
    terrainDetail,
    asphalt,
    concrete,
    facade,
    foliage,
    particleSoft,
    rainStreak,
    mistCloud,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
