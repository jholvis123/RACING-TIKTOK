import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';

import { COMMAND_WORDS, GAMES, nameOf } from '../game-names';
import { PanelApi } from '../panel-api';
import { GameCommand, GameKind, GameSettings, SettingsOfGame } from '../panel-models';
import { PanelState } from '../panel-state';

type NumberSetting = {
  [K in keyof GameSettings]: GameSettings[K] extends number ? K : never;
}[keyof GameSettings];

interface Field {
  readonly key: NumberSetting;
  readonly name: string;
  readonly hint: string;
  readonly only?: readonly GameKind[];
}

const ARCADE: readonly GameKind[] = ['ZOMBIES', 'ARENA'];

const MATCH: readonly Field[] = [
  { key: 'roundSeconds', name: 'Duración máxima', hint: 'segundos' },
  { key: 'countdownSeconds', name: 'Cuenta atrás', hint: 'segundos' },
  { key: 'resultsSeconds', name: 'Resultados', hint: 'segundos en pantalla' },
  { key: 'maxPlayers', name: 'Máximo de participantes', hint: 'hasta 500; en la carrera, 200' },
  { key: 'minFighters', name: 'Completar hasta', hint: 'con automáticos', only: ARCADE },
  { key: 'inactiveSeconds', name: 'Sale por inactividad', hint: 'segundos sin participar' },
  { key: 'waves', name: 'Oleadas', hint: 'por partida', only: ['ZOMBIES'] },
];

const GIFTS: readonly Field[] = [
  { key: 'maxGiftPowers', name: 'Ventajas por persona', hint: 'en cada partida' },
  { key: 'giftPowerSeconds', name: 'Duración de la ventaja', hint: 'segundos', only: ARCADE },
  { key: 'bigGiftDiamonds', name: 'Regalo grande desde', hint: 'monedas' },
  { key: 'legendaryGiftDiamonds', name: 'Regalo legendario desde', hint: 'monedas' },
];

@Component({
  selector: 'app-settings-page',
  imports: [
    FormsModule,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatSlideToggle,
  ],
  templateUrl: './settings-page.html',
})
export class SettingsPage {
  private readonly api = inject(PanelApi);
  private readonly state = inject(PanelState);
  private readonly saved = signal<SettingsOfGame | null>(null);

  protected readonly games = GAMES;
  protected readonly words = COMMAND_WORDS;
  protected readonly game = signal<GameKind>(this.state.session()?.stage.game ?? 'RACING');
  protected readonly draft = signal<GameSettings | null>(null);

  protected readonly match = computed(() => this.fieldsOf(MATCH));
  protected readonly gifts = computed(() => this.fieldsOf(GIFTS));
  /** Entrar siempre se puede: sin eso no hay juego. */
  protected readonly commands = computed(
    () => this.saved()?.commands.filter((c) => c !== 'JOIN') ?? [],
  );
  protected readonly isChanged = computed(
    () => JSON.stringify(this.draft()) !== JSON.stringify(this.saved()?.settings ?? null),
  );

  constructor() {
    this.load(this.game());
  }

  protected load(game: GameKind): void {
    this.game.set(game);
    this.api.settings(game).subscribe({
      next: (loaded) => {
        if (this.game() === game) {
          this.saved.set(loaded);
          this.draft.set(loaded.settings);
        }
      },
      error: (error: Error) => this.state.tellError(error.message),
    });
  }

  protected set(change: Partial<GameSettings>): void {
    this.draft.update((draft) => draft && { ...draft, ...change });
  }

  protected setNumber(key: NumberSetting, value: number): void {
    this.set({ [key]: value });
  }

  protected isOn(command: GameCommand): boolean {
    return !this.draft()?.disabledCommands.includes(command);
  }

  protected toggle(command: GameCommand, on: boolean): void {
    const others = this.draft()?.disabledCommands.filter((c) => c !== command) ?? [];
    this.set({ disabledCommands: on ? others : [...others, command] });
  }

  /** Vacío: la espera propia del juego. */
  protected setCooldown(command: GameCommand, seconds: number | null): void {
    const { [command]: _, ...others } = this.draft()?.cooldowns ?? {};
    this.set({ cooldowns: seconds === null ? others : { ...others, [command]: seconds } });
  }

  protected discard(): void {
    this.draft.set(this.saved()?.settings ?? null);
  }

  protected save(): void {
    const draft = this.draft();
    const game = this.game();
    if (!draft) {
      return;
    }
    if (Object.values(draft).includes(null)) {
      this.state.tellError('Falta algún número por escribir.');
      return;
    }
    this.state.run(this.api.save(game, draft), () => {
      this.saved.update((saved) => saved && { ...saved, settings: draft });
      return `Ajustes de ${nameOf(game)} guardados`;
    });
  }

  private fieldsOf(fields: readonly Field[]): readonly Field[] {
    return fields.filter((field) => !field.only || field.only.includes(this.game()));
  }
}
