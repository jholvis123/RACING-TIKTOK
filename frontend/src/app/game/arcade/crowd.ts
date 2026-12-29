import {
  Color,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';

import { BODY, CHARACTER_PARTS, PartName } from './character-geometry';

const SKINS = ['#ffd9b8', '#f2bd92', '#d99a6c', '#a86a44', '#7a4a30'].map((c) => new Color(c));
const HAIRS = ['#2a1c18', '#5a3420', '#c98a3a', '#f0d27a', '#8a2f2a', '#3a3f6a', '#e87ab0'].map(
  (c) => new Color(c),
);
const PANTS = ['#2f3a56', '#4a3a30', '#3a4a3a', '#54505e'].map((c) => new Color(c));
const HAIR_STYLES: readonly PartName[] = ['shortHair', 'ponytail', 'spikes', 'cap'];
const WHITE = new Color('#ffffff');

export interface Accessory {
  readonly part: PartName;
  /** Sobre la cabeza, el cuerpo o la mano derecha. */
  readonly on: 'head' | 'body' | 'hand';
  readonly color?: Color;
}

/** Lo que distingue a un tipo de personaje. */
export interface Outfit {
  readonly accessories: readonly Accessory[];
  /** El casco tapa el pelo. */
  readonly coversHair?: boolean;
  readonly skin?: Color;
  readonly shirt?: Color;
  readonly pants?: Color;
  readonly glowingEyes?: Color;
  /** Guantes en las dos manos: los golpes se leen a distancia. */
  readonly gloves?: Color;
}

export interface CharacterPose {
  readonly position: Vector3;
  heading: number;
  scale: number;
  /** De 0 a 999: piel, pelo y pantalón. */
  look: number;
  shirt: Color;
  /** Radianes del ciclo de pasos. */
  phase: number;
  /** Amplitud del paso, de 0 (quieto) a 1. */
  stride: number;
  /** Brazos al frente: 0 abajo, 1 horizontales. */
  aim: number;
  /** Golpe con el brazo derecho, de 0 a 1. */
  strike: number;
  /** Puñetazos de cada brazo: negativo al cargar, 1 con el brazo extendido. */
  punchLeft: number;
  punchRight: number;
  /** Pierna derecha al frente, de 0 a 1. */
  kick: number;
  /** Radianes que gira el cuerpo respecto a su rumbo. */
  twist: number;
  /** Cuerpo y cabeza hacia atrás al encajar un golpe, de 0 a 1. */
  recoil: number;
  /** 1: tumbado en el suelo. */
  lying: number;
  crouch: number;
  /** Se funde a blanco un instante al recibir daño. */
  flash: number;
  outfit: Outfit;
}

export function createPose(): CharacterPose {
  return {
    position: new Vector3(),
    heading: 0,
    scale: 1,
    look: 0,
    shirt: new Color('#ffffff'),
    phase: 0,
    stride: 0,
    aim: 0,
    strike: 0,
    punchLeft: 0,
    punchRight: 0,
    kick: 0,
    twist: 0,
    recoil: 0,
    lying: 0,
    crouch: 0,
    flash: 0,
    outfit: { accessories: [] },
  };
}

/**
 * Personajes articulados: cada pieza se dibuja una sola vez para todos, así doscientos cuestan
 * poco más que uno.
 */
export class Crowd {
  readonly group = new Group();
  private readonly meshes = new Map<PartName, InstancedMesh>();
  private readonly root = new Matrix4();
  private readonly part = new Matrix4();
  private readonly joint = new Matrix4();
  private readonly turn = new Matrix4();
  private readonly tint = new Color();
  private readonly solid = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  private readonly glow = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });

  constructor(private readonly capacity: number) {
    this.group.name = 'crowd';
  }

  get count(): number {
    return this.meshes.get('torso')?.count ?? 0;
  }

  begin(): void {
    this.meshes.forEach((mesh) => (mesh.count = 0));
  }

  add(pose: CharacterPose): void {
    const { outfit, look, flash } = pose;
    const skin = outfit.skin ?? SKINS[look % SKINS.length];
    const shirt = outfit.shirt ?? pose.shirt;
    const pants = outfit.pants ?? PANTS[look % PANTS.length];
    const swing = Math.sin(pose.phase) * pose.stride;
    this.placeRoot(pose);

    this.push('torso', this.root, shirt, flash);
    this.push('belt', this.root, WHITE, flash);
    for (const side of [-1, 1]) {
      const kick = side > 0 ? pose.kick * -1.7 : pose.kick * 0.5;
      this.limb(side * BODY.hipSpread, BODY.hip, side * swing * 0.95 - pose.crouch * 0.9 + kick, 0);
      this.push('leg', this.part, pants, flash);
      this.push('shoe', this.part, WHITE, flash);
    }
    for (const side of [-1, 1]) {
      const rest = -side * swing * 0.9;
      const raised = -Math.PI / 2 + Math.sin(pose.phase * 0.5 + side) * 0.08;
      const strike = side > 0 ? Math.sin(pose.strike * Math.PI) * -2.1 : 0;
      const punch = side > 0 ? pose.punchRight : pose.punchLeft;
      const flail = pose.recoil * -1.1;
      this.limb(
        side * BODY.shoulderSpread,
        BODY.shoulder,
        rest + (raised - rest) * Math.max(pose.aim, punch) + strike + flail,
        side * (0.1 + pose.aim * -0.18 + pose.recoil * 0.7),
        // El brazo se estira al golpear y se recoge al cargar.
        punch * 0.3,
      );
      this.push('arm', this.part, shirt, flash);
      if (outfit.gloves) {
        this.push('glove', this.part, outfit.gloves, flash);
      } else {
        this.push('hand', this.part, skin, flash);
      }
      if (side > 0) {
        this.accessories(outfit, 'hand', this.part, shirt);
      }
    }
    this.accessories(outfit, 'body', this.root, shirt);

    // La cabeza acompaña el paso con un leve cabeceo.
    this.joint.makeRotationX(Math.sin(pose.phase * 2) * 0.05 * pose.stride - pose.recoil * 0.6);
    this.joint.setPosition(0, BODY.neck, 0);
    this.part.multiplyMatrices(this.root, this.joint);
    this.push('head', this.part, skin, flash);
    if (outfit.glowingEyes) {
      this.push('glowingEyes', this.part, outfit.glowingEyes, 0);
      this.push('jaw', this.part, WHITE, 0);
    } else {
      this.push('eyes', this.part, WHITE, 0);
    }
    if (!outfit.coversHair) {
      const style = HAIR_STYLES[Math.floor(look / 7) % HAIR_STYLES.length];
      const hair = style === 'cap' ? shirt : HAIRS[Math.floor(look / 31) % HAIRS.length];
      this.push(style, this.part, hair, flash);
    }
    this.accessories(outfit, 'head', this.part, shirt);
  }

  commit(): void {
    this.meshes.forEach((mesh) => {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.visible;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = mesh.visible;
      }
    });
  }

  dispose(): void {
    this.meshes.forEach((mesh) => {
      mesh.geometry.dispose();
      mesh.dispose();
    });
    this.solid.dispose();
    this.glow.dispose();
    this.group.removeFromParent();
  }

  private placeRoot(pose: CharacterPose): void {
    const lean =
      pose.stride * 0.16 + pose.crouch * 0.35 - pose.lying * (Math.PI / 2) - pose.recoil * 0.42;
    const bob = Math.abs(Math.sin(pose.phase)) * 0.07 * pose.stride - pose.crouch * 0.16;
    this.root.makeRotationY(pose.heading + pose.twist);
    this.root.multiply(this.turn.makeRotationX(lean));
    this.root.scale(SCALE.setScalar(pose.scale));
    this.root.setPosition(
      pose.position.x,
      pose.position.y + (bob + pose.lying * 0.22) * pose.scale,
      pose.position.z,
    );
  }

  private limb(x: number, y: number, swing: number, spread: number, forward = 0): void {
    this.joint.makeRotationZ(spread);
    this.joint.premultiply(this.turn.makeRotationX(swing));
    this.joint.setPosition(x, y, forward);
    this.part.multiplyMatrices(this.root, this.joint);
  }

  private accessories(
    outfit: Outfit,
    place: Accessory['on'],
    matrix: Matrix4,
    fallback: Color,
  ): void {
    for (const { part, on, color } of outfit.accessories) {
      if (on === place) {
        this.push(part, matrix, color ?? fallback, 0);
      }
    }
  }

  private push(part: PartName, matrix: Matrix4, color: Color, flash: number): void {
    const mesh = this.meshes.get(part) ?? this.create(part);
    if (mesh.count >= mesh.instanceMatrix.count) {
      return;
    }
    mesh.setMatrixAt(mesh.count, matrix);
    mesh.setColorAt(
      mesh.count,
      flash > 0 ? this.tint.copy(color).lerp(FLASH, flash * 0.75) : color,
    );
    mesh.count++;
  }

  private create(part: PartName): InstancedMesh {
    const isPair =
      part === 'leg' || part === 'arm' || part === 'shoe' || part === 'hand' || part === 'glove';
    const material: Material = part === 'glowingEyes' ? this.glow : this.solid;
    const mesh = new InstancedMesh(
      CHARACTER_PARTS[part](),
      material,
      this.capacity * (isPair ? 2 : 1),
    );
    mesh.count = 0;
    mesh.castShadow = part !== 'eyes' && part !== 'glowingEyes' && part !== 'jaw';
    mesh.frustumCulled = false; // Sus instancias se mueven por toda la escena.
    this.meshes.set(part, mesh);
    this.group.add(mesh);
    return mesh;
  }
}

const SCALE = new Vector3();
const FLASH = new Color('#ff8a7a');
