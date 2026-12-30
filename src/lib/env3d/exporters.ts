import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';

export type EnvExportFormat = 'glb' | 'gltf' | 'fbx' | 'obj';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Flatten static meshes & InstancedMesh entries (capped sensibly so browser memory stays safe)
 * into a temporary export group carrying real world-space transforms & PBR materials.
 */
function buildExportableGroup(root: THREE.Object3D, maxInstancedPerMesh = 220): {
  group: THREE.Group;
  cleanup: () => void;
} {
  const exportGroup = new THREE.Group();
  exportGroup.name = root.name || 'SCARVEX_Environment';
  const tempMat = new THREE.Matrix4();
  const clonedGeos: THREE.BufferGeometry[] = [];
  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if (!obj.visible) return;
    if (obj.userData?.skipExport) return;

    if (obj instanceof THREE.InstancedMesh) {
      const count = Math.min(obj.count, maxInstancedPerMesh);
      const baseGeo = obj.geometry;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      for (let i = 0; i < count; i++) {
        obj.getMatrixAt(i, tempMat);
        const worldMat = new THREE.Matrix4().multiplyMatrices(obj.matrixWorld, tempMat);
        const m = new THREE.Mesh(baseGeo, mat);
        m.name = `${obj.name || 'Instance'}_${i}`;
        m.matrixAutoUpdate = false;
        m.matrix.copy(worldMat);
        m.matrix.decompose(m.position, m.quaternion, m.scale);
        m.matrixAutoUpdate = true;
        exportGroup.add(m);
      }
      return;
    }

    if (obj instanceof THREE.Mesh && !(obj instanceof THREE.InstancedMesh)) {
      // Skip giant sky domes or custom water shader planes with huge procedural vertex counts when flagged
      if (obj.userData?.isSkyDome) return;
      const m = new THREE.Mesh(
        obj.geometry,
        Array.isArray(obj.material) ? obj.material[0] : obj.material,
      );
      m.name = obj.name || 'Mesh';
      obj.matrixWorld.decompose(m.position, m.quaternion, m.scale);
      exportGroup.add(m);
    }
  });

  return {
    group: exportGroup,
    cleanup: () => {
      clonedGeos.forEach((g) => g.dispose());
    },
  };
}

/**
 * Pure TypeScript ASCII FBX 7.4 exporter compatible with Blender, Unity, and Unreal Engine.
 * Exports real mesh vertices, polygon indices, normals, UVs, transforms, and Phong/PBR colors.
 */
export function serializeGroupToFbxAscii(root: THREE.Object3D, maxMeshes = 260): string {
  root.updateMatrixWorld(true);
  const geometries: string[] = [];
  const models: string[] = [];
  const materials: string[] = [];
  const connections: string[] = [];

  let nextId = 1000000;
  let meshCount = 0;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const matWorld = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();
  const instMat = new THREE.Matrix4();

  const emitMesh = (
    name: string,
    geo: THREE.BufferGeometry,
    worldMatrix: THREE.Matrix4,
    mat: THREE.Material | THREE.Material[],
  ) => {
    if (meshCount >= maxMeshes) return;
    const posAttr = geo.attributes.position;
    if (!posAttr || posAttr.count < 3) return;
    meshCount += 1;

    const geoId = nextId++;
    const modelId = nextId++;
    const matId = nextId++;

    const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || `Mesh_${meshCount}`;

    const verts: number[] = [];
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(worldMatrix);
      verts.push(Number(v.x.toFixed(4)), Number(v.y.toFixed(4)), Number(v.z.toFixed(4)));
    }

    const indexAttr = geo.getIndex();
    const indices: number[] = [];
    if (indexAttr) {
      for (let i = 0; i + 2 < indexAttr.count; i += 3) {
        const a = indexAttr.getX(i);
        const b = indexAttr.getX(i + 1);
        const c = indexAttr.getX(i + 2);
        indices.push(a, b, -c - 1);
      }
    } else {
      for (let i = 0; i + 2 < posAttr.count; i += 3) {
        indices.push(i, i + 1, -(i + 2) - 1);
      }
    }

    normalMat.getNormalMatrix(worldMatrix);
    const normAttr = geo.attributes.normal;
    const normals: number[] = [];
    if (normAttr) {
      for (let i = 0; i < normAttr.count; i++) {
        n.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
        normals.push(Number(n.x.toFixed(4)), Number(n.y.toFixed(4)), Number(n.z.toFixed(4)));
      }
    }

    const uvAttr = geo.attributes.uv;
    const uvs: number[] = [];
    if (uvAttr) {
      for (let i = 0; i < uvAttr.count; i++) {
        uvs.push(Number(uvAttr.getX(i).toFixed(4)), Number(uvAttr.getY(i).toFixed(4)));
      }
    }

    const primaryMat = Array.isArray(mat) ? mat[0] : mat;
    const stdColor =
      primaryMat && 'color' in primaryMat && primaryMat.color instanceof THREE.Color
        ? primaryMat.color
        : new THREE.Color(0xcccccc);

    geometries.push(
`	Geometry: ${geoId}, "Geometry::${safeName}", "Mesh" {
		Vertices: *${verts.length} {
			a: ${verts.join(',')}
		}
		PolygonVertexIndex: *${indices.length} {
			a: ${indices.join(',')}
		}
		GeometryVersion: 124
${
  normals.length === posAttr.count * 3
    ? `		LayerElementNormal: 0 {
			Version: 101
			Name: ""
			MappingInformationType: "ByVertice"
			ReferenceInformationType: "Direct"
			Normals: *${normals.length} {
				a: ${normals.join(',')}
			}
		}`
    : ''
}
${
  uvs.length === posAttr.count * 2
    ? `		LayerElementUV: 0 {
			Version: 101
			Name: "UVMap"
			MappingInformationType: "ByVertice"
			ReferenceInformationType: "Direct"
			UV: *${uvs.length} {
				a: ${uvs.join(',')}
			}
		}`
    : ''
}
	}`
    );

    models.push(
`	Model: ${modelId}, "Model::${safeName}", "Mesh" {
		Version: 232
		Properties70:  {
			P: "ScalingMax", "Vector3D", "Vector", "",0,0,0
			P: "DefaultAttributeIndex", "int", "Integer", "",0
		}
		Shading: T
		Culling: "CullingOff"
	}`
    );

    materials.push(
`	Material: ${matId}, "Material::${safeName}_Mat", "" {
		Version: 102
		ShadingModel: "phong"
		MultiLayer: 0
		Properties70:  {
			P: "DiffuseColor", "Color", "", "A",${stdColor.r.toFixed(4)},${stdColor.g.toFixed(4)},${stdColor.b.toFixed(4)}
			P: "SpecularColor", "Color", "", "A",0.3,0.3,0.3
		}
	}`
    );

    connections.push(`	C: "OO",${modelId},0`);
    connections.push(`	C: "OO",${geoId},${modelId}`);
    connections.push(`	C: "OO",${matId},${modelId}`);
  };

  root.traverse((obj) => {
    if (meshCount >= maxMeshes) return;
    if (!obj.visible || obj.userData?.skipExport || obj.userData?.isSkyDome) return;
    if (obj instanceof THREE.InstancedMesh) {
      const cap = Math.min(obj.count, 40);
      for (let i = 0; i < cap && meshCount < maxMeshes; i++) {
        obj.getMatrixAt(i, instMat);
        matWorld.multiplyMatrices(obj.matrixWorld, instMat);
        emitMesh(`${obj.name || 'Inst'}_${i}`, obj.geometry, matWorld, obj.material);
      }
      return;
    }
    if (obj instanceof THREE.Mesh) {
      emitMesh(obj.name || `Mesh_${meshCount}`, obj.geometry, obj.matrixWorld, obj.material);
    }
  });

  return `; FBX 7.4.0 project file
; Generated by SCARVEX 3D Environment Engine
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7400
	Creator: "SCARVEX Procedural 3D Environment Engine"
}
Definitions:  {
	Version: 100
	Count: ${meshCount * 3}
	ObjectType: "Geometry" {
		Count: ${meshCount}
	}
	ObjectType: "Model" {
		Count: ${meshCount}
	}
	ObjectType: "Material" {
		Count: ${meshCount}
	}
}
Objects:  {
${geometries.join('\n')}
${models.join('\n')}
${materials.join('\n')}
}
Connections:  {
${connections.join('\n')}
}
`;
}

export async function exportEnvironmentScene(
  root: THREE.Object3D,
  format: EnvExportFormat,
  baseName: string,
): Promise<{ ok: boolean; message: string }> {
  const safeBase = baseName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'scarvex_environment';

  if (format === 'fbx') {
    const fbx = serializeGroupToFbxAscii(root);
    downloadBlob(new Blob([fbx], { type: 'text/plain;charset=utf-8' }), `${safeBase}.fbx`);
    return { ok: true, message: `Exported ${safeBase}.fbx (ASCII FBX 7.4 with geometry, normals & UVs).` };
  }

  const { group, cleanup } = buildExportableGroup(root);
  try {
    if (format === 'obj') {
      const exporter = new OBJExporter();
      const objStr = exporter.parse(group);
      downloadBlob(new Blob([objStr], { type: 'text/plain;charset=utf-8' }), `${safeBase}.obj`);
      return { ok: true, message: `Exported ${safeBase}.obj.` };
    }

    const exporter = new GLTFExporter();
    return await new Promise((resolve) => {
      exporter.parse(
        group,
        (result) => {
          if (result instanceof ArrayBuffer) {
            downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), `${safeBase}.glb`);
            resolve({ ok: true, message: `Exported binary ${safeBase}.glb.` });
          } else {
            const json = JSON.stringify(result, null, 2);
            downloadBlob(new Blob([json], { type: 'model/gltf+json' }), `${safeBase}.gltf`);
            resolve({ ok: true, message: `Exported ${safeBase}.gltf.` });
          }
        },
        (err) => {
          resolve({
            ok: false,
            message: `Export failed: ${err instanceof Error ? err.message : 'unknown error'}`,
          });
        },
        { binary: format === 'glb' },
      );
    });
  } finally {
    cleanup();
  }
}
