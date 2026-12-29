import { InstancedMesh, Matrix4, Vector3 } from 'three';

import { createPose, Crowd } from './crowd';

describe('Crowd', () => {
  const meshes = (crowd: Crowd) => crowd.group.children as InstancedMesh[];

  it('dibuja doscientos personajes con pocas llamadas', () => {
    const crowd = new Crowd(220);
    crowd.begin();
    for (let i = 0; i < 200; i++) {
      crowd.add({ ...createPose(), look: i * 5 });
    }
    crowd.commit();
    expect(crowd.count).toBe(200);
    expect(meshes(crowd).filter((mesh) => mesh.visible).length).toBeLessThan(16);
  });

  it('no pasa de su capacidad', () => {
    const crowd = new Crowd(3);
    crowd.begin();
    Array.from({ length: 9 }, () => crowd.add(createPose()));
    expect(crowd.count).toBe(3);
  });

  it('al empezar otro fotograma no quedan restos', () => {
    const crowd = new Crowd(5);
    crowd.begin();
    crowd.add(createPose());
    crowd.commit();
    crowd.begin();
    crowd.commit();
    expect(meshes(crowd).every((mesh) => !mesh.visible)).toBe(true);
  });

  it('coloca el cuerpo donde está el personaje', () => {
    const crowd = new Crowd(2);
    const pose = createPose();
    pose.position.set(4, 0, -7);
    crowd.begin();
    crowd.add(pose);
    const matrix = new Matrix4();
    meshes(crowd)[0].getMatrixAt(0, matrix);
    const at = new Vector3().setFromMatrixPosition(matrix);
    expect([at.x, at.z]).toEqual([4, -7]);
  });
});
