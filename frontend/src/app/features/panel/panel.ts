import { Component, computed, DOCUMENT, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatTabLink, MatTabNav, MatTabNavPanel } from '@angular/material/tabs';
import { Title } from '@angular/platform-browser';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AdminKey } from './admin-key';
import { PanelState } from './panel-state';

const STYLES = 'panel.css';

/** Panel de administración. Es otra página: nunca aparece en la pantalla del LIVE. */
@Component({
  selector: 'app-panel',
  imports: [
    FormsModule,
    MatButton,
    MatFormField,
    MatInput,
    MatLabel,
    MatTabLink,
    MatTabNav,
    MatTabNavPanel,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './panel.html',
})
export class Panel {
  protected readonly key = inject(AdminKey);
  protected readonly state = inject(PanelState);
  protected readonly typed = signal('');
  protected readonly isStyled = signal(false);

  protected readonly tabs = computed(() => {
    const info = this.state.info();
    return [
      { path: '/panel', name: 'Control', shown: true },
      { path: '/panel/ajustes', name: 'Ajustes', shown: true },
      { path: '/panel/historial', name: 'Historial', shown: info?.hasHistory },
      { path: '/panel/simulador', name: 'Simulador', shown: info?.canSimulate },
      { path: '/panel/registro', name: 'Registro', shown: true },
    ].filter((tab) => tab.shown);
  });

  constructor() {
    inject(Title).setTitle('Panel de juegos');
    // Material y Tailwind van en un archivo aparte: la pantalla del LIVE no los descarga.
    const document = inject(DOCUMENT);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = STYLES;
    link.onload = link.onerror = () => this.isStyled.set(true);
    document.head.append(link);
  }

  protected enter(): void {
    this.key.set(this.typed().trim());
    this.typed.set('');
  }
}
