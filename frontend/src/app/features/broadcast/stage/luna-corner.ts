import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

/** Luna acompaña la partida desde una esquina. Su página y su voz son las suyas de siempre. */
@Component({
  selector: 'app-luna-corner',
  templateUrl: './luna-corner.html',
  styleUrl: './luna-corner.css',
})
export class LunaCorner {
  /** La configura quien administra el servidor; nunca llega del público. */
  readonly url = input.required<string>();
  /** Su cuarto entero en vez de la esquina. */
  readonly inRoom = input(false);

  private readonly sanitizer = inject(DomSanitizer);
  /** Solo cambia lo que va tras `#`: así su página no se recarga y no se le corta la voz. */
  protected readonly source = computed(() =>
    /^https?:\/\//.test(this.url())
      ? this.sanitizer.bypassSecurityTrustResourceUrl(
          `${this.url()}#${this.inRoom() ? 'cuarto' : 'esquina'}`,
        )
      : null,
  );
}
