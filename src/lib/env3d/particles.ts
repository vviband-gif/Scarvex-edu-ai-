import * as THREE from 'three';
import type { EnvTextureLibrary } from './pbrTextures';
import type { EnvConfig, EnvParticleType } from './types';

interface EmitterChannel {
  type: EnvParticleType;
  points: THREE.Points;
  positions: Float32Array;
  velocities: Float32Array;
  phases: Float32Array;
  count: number;
  origin: THREE.Vector3;
}

export interface ParticleSystemManager {
  group: THREE.Group;
  totalActiveParticles: () => number;
  update: (dt: number, timeSec: number, config: EnvConfig, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

const CHANNEL_DEFS: Array<{
  type: EnvParticleType;
  ratio: number;
  color: number;
  size: number;
  additive: boolean;
}> = [
  { type: 'rain', ratio: 0.42, color: 0xcbe4ff, size: 1.5, additive: false },
  { type: 'snow', ratio: 0.3, color: 0xf4f8ff, size: 1.25, additive: false },
  { type: 'dust', ratio: 0.22, color: 0xd9b38c, size: 1.9, additive: false },
  { type: 'smoke', ratio: 0.14, color: 0x7b828d, size: 4.8, additive: false },
  { type: 'fire', ratio: 0.12, color: 0xff7a22, size: 3.1, additive: true },
  { type: 'sparks', ratio: 0.12, color: 0xffd26a, size: 1.2, additive: true },
  { type: 'leaves', ratio: 0.18, color: 0xb87635, size: 1.65, additive: false },
];

/**
 * Multi-effect GPU-ready Points particle engine supporting rain, snow, dust,
 * smoke plumes, fire embers, ballistic sparks, and fluttering falling leaves.
 */
export function createParticleSystemManager(
  maxTotalParticles: number,
  textures: EnvTextureLibrary,
  emitterOrigin: THREE.Vector3,
): ParticleSystemManager {
  const group = new THREE.Group();
  group.name = 'Particle_Systems';
  group.userData = { skipExport: true };

  const channels: EmitterChannel[] = [];

  for (const def of CHANNEL_DEFS) {
    const count = Math.max(40, Math.round(maxTotalParticles * def.ratio));
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      phases[i] = Math.random() * Math.PI * 2;
      if (def.type === 'smoke' || def.type === 'fire' || def.type === 'sparks') {
        positions[i3] = emitterOrigin.x + (Math.random() - 0.5) * 4.5;
        positions[i3 + 1] = emitterOrigin.y + Math.random() * (def.type === 'smoke' ? 28 : 8);
        positions[i3 + 2] = emitterOrigin.z + (Math.random() - 0.5) * 4.5;
        velocities[i3] = (Math.random() - 0.5) * (def.type === 'sparks' ? 5.5 : 1.4);
        velocities[i3 + 1] =
          def.type === 'fire'
            ? 4.2 + Math.random() * 4.5
            : def.type === 'sparks'
              ? 6 + Math.random() * 6
              : 2.8 + Math.random() * 2.5;
        velocities[i3 + 2] = (Math.random() - 0.5) * (def.type === 'sparks' ? 5.5 : 1.4);
      } else {
        const span = 180;
        positions[i3] = (Math.random() - 0.5) * span;
        positions[i3 + 1] = Math.random() * 90;
        positions[i3 + 2] = (Math.random() - 0.5) * span;
        velocities[i3] = def.type === 'rain' ? -2.2 : def.type === 'dust' ? 6.5 : 1.1;
        velocities[i3 + 1] =
          def.type === 'rain' ? -(42 + Math.random() * 14) : def.type === 'snow' ? -(4.5 + Math.random() * 2.5) : def.type === 'leaves' ? -(3.2 + Math.random() * 1.8) : 0.4;
        velocities[i3 + 2] = def.type === 'rain' ? -1.4 : def.type === 'dust' ? 1.8 : 0.7;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: def.color,
      map: def.type === 'rain' ? textures.rainStreak : textures.particleSoft,
      size: def.size,
      sizeAttenuation: true,
      transparent: true,
      opacity: def.type === 'smoke' ? 0.34 : def.type === 'dust' ? 0.42 : 0.85,
      depthWrite: false,
      blending: def.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    const points = new THREE.Points(geo, mat);
    points.name = `Particles_${def.type}`;
    points.frustumCulled = false;
    points.visible = false;
    group.add(points);

    channels.push({
      type: def.type,
      points,
      positions,
      velocities,
      phases,
      count,
      origin: emitterOrigin.clone(),
    });
  }

  let activeCountCached = 0;

  const update = (dt: number, timeSec: number, config: EnvConfig, cameraPos: THREE.Vector3) => {
    const step = Math.min(0.05, Math.max(0.001, dt));
    const intensity = Math.max(0.15, Math.min(2.0, config.particleIntensity));
    let totalActive = 0;

    for (const ch of channels) {
      const enabled = Boolean(config.activeParticles[ch.type]);
      ch.points.visible = enabled;
      if (!enabled) continue;

      const drawCount = Math.max(12, Math.min(ch.count, Math.round(ch.count * (0.4 + intensity * 0.45))));
      ch.points.geometry.setDrawRange(0, drawCount);
      totalActive += drawCount;

      const pos = ch.positions;
      const vel = ch.velocities;
      const halfSpan = 90;

      for (let i = 0; i < drawCount; i++) {
        const i3 = i * 3;
        const ph = ch.phases[i];

        if (ch.type === 'rain') {
          pos[i3] += vel[i3] * step * intensity;
          pos[i3 + 1] += vel[i3 + 1] * step * intensity;
          pos[i3 + 2] += vel[i3 + 2] * step * intensity;
          if (pos[i3 + 1] < -2) {
            pos[i3] = cameraPos.x + (Math.random() - 0.5) * halfSpan * 1.6;
            pos[i3 + 1] = Math.max(55, cameraPos.y + 42) + Math.random() * 25;
            pos[i3 + 2] = cameraPos.z + (Math.random() - 0.5) * halfSpan * 1.6;
          }
        } else if (ch.type === 'snow' || ch.type === 'leaves') {
          const flutter = ch.type === 'leaves' ? 3.4 : 1.4;
          pos[i3] += (vel[i3] + Math.sin(timeSec * 1.6 + ph) * flutter) * step;
          pos[i3 + 1] += vel[i3 + 1] * step * (0.65 + intensity * 0.35);
          pos[i3 + 2] += (vel[i3 + 2] + Math.cos(timeSec * 1.3 + ph) * flutter) * step;
          if (pos[i3 + 1] < -2) {
            pos[i3] = cameraPos.x + (Math.random() - 0.5) * halfSpan * 1.8;
            pos[i3 + 1] = Math.max(48, cameraPos.y + 34) + Math.random() * 18;
            pos[i3 + 2] = cameraPos.z + (Math.random() - 0.5) * halfSpan * 1.8;
          }
        } else if (ch.type === 'dust') {
          pos[i3] += vel[i3] * step * intensity;
          pos[i3 + 1] += Math.sin(timeSec * 0.9 + ph) * 0.9 * step;
          pos[i3 + 2] += vel[i3 + 2] * step;
          if (pos[i3] - cameraPos.x > halfSpan) pos[i3] -= halfSpan * 2;
          if (pos[i3] - cameraPos.x < -halfSpan) pos[i3] += halfSpan * 2;
          if (pos[i3 + 2] - cameraPos.z > halfSpan) pos[i3 + 2] -= halfSpan * 2;
          if (pos[i3 + 2] - cameraPos.z < -halfSpan) pos[i3 + 2] += halfSpan * 2;
        } else if (ch.type === 'smoke') {
          pos[i3] += (vel[i3] + Math.sin(timeSec * 0.8 + ph) * 1.4) * step;
          pos[i3 + 1] += vel[i3 + 1] * step;
          pos[i3 + 2] += (vel[i3 + 2] + Math.cos(timeSec * 0.7 + ph) * 1.1) * step;
          if (pos[i3 + 1] - ch.origin.y > 32) {
            pos[i3] = ch.origin.x + (Math.random() - 0.5) * 3.5;
            pos[i3 + 1] = ch.origin.y + 0.5;
            pos[i3 + 2] = ch.origin.z + (Math.random() - 0.5) * 3.5;
          }
        } else if (ch.type === 'fire') {
          pos[i3] += Math.sin(timeSec * 4.5 + ph) * 2.2 * step;
          pos[i3 + 1] += vel[i3 + 1] * step * (0.7 + intensity * 0.4);
          pos[i3 + 2] += Math.cos(timeSec * 4.2 + ph) * 2.2 * step;
          if (pos[i3 + 1] - ch.origin.y > 9.5) {
            pos[i3] = ch.origin.x + (Math.random() - 0.5) * 3.2;
            pos[i3 + 1] = ch.origin.y + 0.2;
            pos[i3 + 2] = ch.origin.z + (Math.random() - 0.5) * 3.2;
          }
        } else if (ch.type === 'sparks') {
          vel[i3 + 1] -= 9.5 * step;
          pos[i3] += vel[i3] * step;
          pos[i3 + 1] += vel[i3 + 1] * step;
          pos[i3 + 2] += vel[i3 + 2] * step;
          if (pos[i3 + 1] < ch.origin.y - 1.5) {
            pos[i3] = ch.origin.x + (Math.random() - 0.5) * 2.0;
            pos[i3 + 1] = ch.origin.y + 0.8;
            pos[i3 + 2] = ch.origin.z + (Math.random() - 0.5) * 2.0;
            vel[i3] = (Math.random() - 0.5) * 7.5;
            vel[i3 + 1] = 7.0 + Math.random() * 6.5;
            vel[i3 + 2] = (Math.random() - 0.5) * 7.5;
          }
        }
      }
      ch.points.geometry.attributes.position.needsUpdate = true;
    }

    activeCountCached = totalActive;
  };

  return {
    group,
    totalActiveParticles: () => activeCountCached,
    update,
    dispose: () => {
      for (const ch of channels) {
        ch.points.geometry.dispose();
        (ch.points.material as THREE.Material).dispose();
      }
    },
  };
}
