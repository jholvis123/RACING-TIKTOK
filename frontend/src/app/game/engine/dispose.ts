import { InstancedMesh, Material, Mesh, Object3D, Points, Sprite, Texture } from 'three';

/** Libera geometrías, materiales y texturas de un subárbol, y lo separa de su padre. */
export function disposeTree(root: Object3D): void {
  const materials = new Set<Material>();
  root.traverse((node) => {
    if (node instanceof Mesh || node instanceof Points) {
      node.geometry.dispose();
    }
    if (node instanceof InstancedMesh) {
      node.dispose();
    }
    if (node instanceof Mesh || node instanceof Points || node instanceof Sprite) {
      [node.material].flat().forEach((material: Material) => materials.add(material));
    }
  });
  materials.forEach(disposeMaterial);
  root.removeFromParent();
}

export function disposeMaterial(material: Material): void {
  for (const value of Object.values(material)) {
    if (value instanceof Texture) {
      value.dispose();
    }
  }
  material.dispose();
}
