/** Parámetros de presentación del HUD. */
export const HUD = {
  leaderboardSize: 5,
  feedSize: 3,
  podiumSize: 3,
  giftBannerMs: 2600,
  /** Pausa entre anuncios; permite que el siguiente repita la animación. */
  giftGapMs: 150,
  /** Si llegan muchos regalos a la vez se anuncian los más recientes. */
  maxQueuedGifts: 4,
  lastSeconds: 10,
} as const;
