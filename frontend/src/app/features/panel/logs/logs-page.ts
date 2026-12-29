import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { catchError, EMPTY, exhaustMap, timer } from 'rxjs';

import { PanelApi } from '../panel-api';
import { LogLine } from '../panel-models';

const REFRESH_MS = 3000;

const LEVELS: Record<string, string> = {
  INFORMATION: 'Normal',
  WARNING: 'Aviso',
  ERROR: 'Error',
  CRITICAL: 'Grave',
};

@Component({
  selector: 'app-logs-page',
  imports: [DatePipe, MatSlideToggle],
  templateUrl: './logs-page.html',
})
export class LogsPage {
  private readonly api = inject(PanelApi);
  private readonly lines = toSignal(
    timer(0, REFRESH_MS).pipe(
      exhaustMap(() => this.api.logs().pipe(catchError(() => EMPTY))),
      takeUntilDestroyed(),
    ),
    { initialValue: [] as readonly LogLine[] },
  );

  protected readonly onlyProblems = signal(false);
  protected readonly shown = computed(() =>
    this.lines()
      .filter((line) => !this.onlyProblems() || line.level !== 'INFORMATION')
      .map((line) => ({ ...line, levelName: LEVELS[line.level] ?? line.level })),
  );
}
