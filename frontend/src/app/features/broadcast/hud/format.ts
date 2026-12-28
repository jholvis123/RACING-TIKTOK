export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function toKilometersPerHour(metersPerSecond: number): number {
  return Math.round(metersPerSecond * 3.6);
}
