import { Component, input } from '@angular/core';
import {
  LucideArrowLeft,
  LucideArrowRight,
  LucideChevronsUp,
  LucideCross,
  LucideEyeOff,
  LucideFootprints,
  LucideHandHelping,
  LucideHardHat,
  LucideHeartPulse,
  LucidePackageOpen,
  LucideRefreshCw,
  LucideShield,
  LucideSwords,
  LucideWrench,
  LucideZap,
} from '@lucide/angular';

import { GameCommand } from '../../../../core/arcade-snapshot';

/** Icono de cada orden del público. */
@Component({
  selector: 'app-command-icon',
  imports: [
    LucideArrowLeft,
    LucideArrowRight,
    LucideChevronsUp,
    LucideCross,
    LucideEyeOff,
    LucideFootprints,
    LucideHandHelping,
    LucideHardHat,
    LucideHeartPulse,
    LucidePackageOpen,
    LucideRefreshCw,
    LucideShield,
    LucideSwords,
    LucideWrench,
    LucideZap,
  ],
  templateUrl: './command-icon.html',
  styleUrl: './command-icon.css',
})
export class CommandIcon {
  readonly command = input.required<GameCommand>();
}
