import { PerspectiveCamera, Scene, Vector3 } from 'three';

import { projectBox, selectLabels, WorldBox } from '../state/label-layout';
import { NameLabel } from '../vehicles/name-label';

const ACTOR_BOX: WorldBox = { width: 0.5, bottom: 0.4, top: 1.1 };

/** Respecto al nombre de un coche: aquí hay muchos más personajes a la vista. */
const LABEL_SIZE = 0.62;

export interface LabelledActor {
  readonly id: string;
  readonly username: string;
  readonly color: string;
  readonly position: Vector3;
  /** Metros sobre el suelo a los que va el nombre. */
  readonly height: number;
  readonly gold: boolean;
}

/** Nombres sobre los personajes: solo los que caben sin pisarse, por orden de importancia. */
export class ActorLabels {
  private readonly labels = new Map<string, { label: NameLabel; key: string }>();

  constructor(
    private readonly overlay: Scene,
    private readonly limit: number,
  ) {}

  /** `actors` llega del más al menos importante. */
  update(actors: readonly LabelledActor[], camera: PerspectiveCamera): void {
    const candidates = actors.slice(0, this.limit);
    const present = new Set(candidates.map(({ id }) => id));
    for (const [id, { label }] of this.labels) {
      if (!present.has(id)) {
        label.dispose();
        this.labels.delete(id);
      }
    }
    const placed = candidates.map((actor) => {
      const label = this.labelOf(actor);
      const distance = actor.position.distanceTo(camera.position);
      label.place(actor.position, distance, actor.height, LABEL_SIZE);
      return { actor, label };
    });
    const shown = selectLabels(
      placed.map(({ actor, label }) => ({
        car: projectBox(actor.position, ACTOR_BOX, camera),
        label: projectBox(actor.position, label.box, camera),
      })),
    );
    placed.forEach(({ label }, i) => (label.sprite.visible = shown[i]));
  }

  dispose(): void {
    this.labels.forEach(({ label }) => label.dispose());
    this.labels.clear();
  }

  private labelOf({ id, username, color, gold }: LabelledActor): NameLabel {
    const key = `${username}|${color}|${gold}`;
    const known = this.labels.get(id);
    if (known?.key === key) {
      return known.label;
    }
    known?.label.dispose();
    const label = new NameLabel(username, color, gold);
    this.labels.set(id, { label, key });
    this.overlay.add(label.sprite);
    return label;
  }
}
