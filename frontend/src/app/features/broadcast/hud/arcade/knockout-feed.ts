import { Component, input } from '@angular/core';
import { LucideSwords } from '@lucide/angular';

import { KnockoutState } from '../../../../core/arcade-snapshot';

/** Quién acaba de eliminar a quién. */
@Component({
  selector: 'app-knockout-feed',
  imports: [LucideSwords],
  templateUrl: './knockout-feed.html',
  styleUrl: './knockout-feed.css',
})
export class KnockoutFeed {
  readonly knockouts = input.required<readonly KnockoutState[]>();
}
