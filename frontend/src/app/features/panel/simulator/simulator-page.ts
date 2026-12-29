import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';

import { PanelApi } from '../panel-api';
import { GiftSample, SimulatorReport, SimulatorRequest } from '../panel-models';
import { PanelState } from '../panel-state';

const OUTCOMES = {
  ACCEPTED: 'aceptados',
  DUPLICATE: 'repetidos ignorados',
  RACE_FULL: 'sin plaza',
  IGNORED: 'sin efecto en el juego',
} as const;

const CROWDS = [1, 10, 25, 50, 100, 200, 500];

/** Público ficticio por la misma entrada que usa TikTok. El servidor solo lo admite si está activado. */
@Component({
  selector: 'app-simulator-page',
  imports: [
    FormsModule,
    MatButton,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
    MatSlideToggle,
  ],
  templateUrl: './simulator-page.html',
})
export class SimulatorPage {
  private readonly api = inject(PanelApi);
  private readonly state = inject(PanelState);

  protected readonly crowds = CROWDS;
  protected readonly gifts = signal<readonly GiftSample[]>([]);
  protected readonly giftId = signal('');
  protected readonly giftCount = signal(1);
  protected readonly text = signal('');
  protected readonly isAuto = signal(false);
  protected readonly last = signal<SimulatorReport | null>(null);
  protected readonly outcomes = computed(() =>
    Object.entries(this.last()?.outcomes ?? {}).map(
      ([outcome, count]) => `${count} ${OUTCOMES[outcome as keyof typeof OUTCOMES]}`,
    ),
  );

  constructor() {
    this.api.simulator().subscribe({
      next: ({ gifts, automatic }) => {
        this.isAuto.set(automatic.includes(this.state.session()?.stage.sessionId ?? ''));
        this.gifts.set(gifts);
        this.giftId.set(gifts[0]?.id ?? '');
      },
      error: (error: Error) => this.state.tellError(error.message),
    });
  }

  protected send(request: SimulatorRequest): void {
    this.api.simulate(request).subscribe({
      next: (report) => {
        this.last.set(report);
        this.isAuto.set(report.auto);
      },
      error: (error: Error) => this.state.tellError(error.message),
    });
  }

  protected write(): void {
    this.send({ action: 'COMMENT', text: this.text().trim() });
    this.text.set('');
  }
}
