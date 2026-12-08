import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function batchStaticMeshes(root: THREE.Group, materials: ReadonlySet<THREE.Material>) {
  const batches = new Map<THREE.Material, THREE.Mesh[]>();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh ||
        !object.visible || Array.isArray(object.material) || !materials.has(object.material)) return;
    const batch = batches.get(object.material) ?? [];
    batch.push(object);
    batches.set(object.material, batch);
  });
  const fromWorld = root.matrixWorld.clone().invert();
  for (const [material, meshes] of batches) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((mesh) => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geometry.applyMatrix4(fromWorld.clone().multiply(mesh.matrixWorld));
      return geometry;
    });
    const combined = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    if (!combined) continue;
    meshes.forEach((mesh) => mesh.removeFromParent());
    root.add(new THREE.Mesh(combined, material));
  }
}
