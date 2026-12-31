import * as THREE from 'three';

export interface Projected3DLabelItem {
  id: string;
  label: string;
  colorHex?: string;
}

const _worldPos = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();

/**
 * Formats raw mesh/node names like "left_ventricle_01" into "Left Ventricle 01".
 */
export function prettifyMeshLabel(rawName: string, fallbackIndex: number): string {
  const cleaned = (rawName || '')
    .replace(/\.[0-9]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /^mesh$/i.test(cleaned) || /^object$/i.test(cleaned) || /^geometry$/i.test(cleaned)) {
    return `Part ${fallbackIndex + 1}`;
  }
  const titled = cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
  return titled.length > 26 ? `${titled.slice(0, 24).trim()}…` : titled;
}

/**
 * Projects a Three.js object's top-center world position to viewport CSS coordinates
 * and updates a DOM element directly for smooth 60fps updates without React re-renders.
 */
export function updateProjectedLabelEl(
  el: HTMLElement | null | undefined,
  obj: THREE.Object3D,
  camera: THREE.Camera,
  width: number,
  height: number,
  visible: boolean,
  yOffsetFactor = 0.42,
): void {
  if (!el) return;
  if (!visible || !obj.visible) {
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    return;
  }

  _box.setFromObject(obj);
  if (_box.isEmpty()) {
    obj.getWorldPosition(_worldPos);
  } else {
    _box.getCenter(_worldPos);
    _box.getSize(_size);
    _worldPos.y += _size.y * yOffsetFactor;
  }

  _worldPos.project(camera);
  const inFrustum =
    _worldPos.z >= -1 &&
    _worldPos.z <= 1 &&
    _worldPos.x >= -1.08 &&
    _worldPos.x <= 1.08 &&
    _worldPos.y >= -1.08 &&
    _worldPos.y <= 1.08;

  if (!inFrustum) {
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    return;
  }

  const x = (_worldPos.x * 0.5 + 0.5) * width;
  const y = (-_worldPos.y * 0.5 + 0.5) * height;
  el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
  el.style.opacity = '1';
  el.style.pointerEvents = 'auto';
}

/**
 * Extracts up to `maxCount` distinct named mesh anchors from a loaded 3D object hierarchy.
 */
export function extractMeshLabelAnchors(
  root: THREE.Object3D,
  maxCount = 8,
): Array<{ id: string; label: string; mesh: THREE.Object3D }> {
  const anchors: Array<{ id: string; label: string; mesh: THREE.Object3D }> = [];
  const seenLabels = new Set<string>();
  let idx = 0;

  root.traverse((child) => {
    if (anchors.length >= maxCount) return;
    if (!(child as THREE.Mesh).isMesh) return;
    const rawName = child.name || child.parent?.name || '';
    const label = prettifyMeshLabel(rawName, idx);
    if (seenLabels.has(label) && anchors.length > 0) return;
    seenLabels.add(label);
    anchors.push({ id: `mesh_${idx}`, label, mesh: child });
    idx += 1;
  });

  return anchors;
}
