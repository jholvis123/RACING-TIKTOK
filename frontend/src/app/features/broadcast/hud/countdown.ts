import { Component, computed, input } from '@angular/core';

/** Número grande de la cuenta atrás; se anima cada vez que cambia. */
@Component({
  selector: 'app-countdown',
  templateUrl: './countdown.html',
  styleUrl: './countdown.css',
})
export class Countdown {
  readonly remainingSeconds = input.required<number>();

  protected readonly value = computed(() => Math.max(1, Math.ceil(this.remainingSeconds())));
}
