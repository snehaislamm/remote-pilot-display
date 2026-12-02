/** Aviation convention: times in UTC, shown as HH:MM:SSZ. */
export function utc(ms: number): string {
  return new Date(ms).toISOString().slice(11, 19) + 'Z';
}

export function age(ms: number): string {
  if (!Number.isFinite(ms)) return '--';
  return ms < 10000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`;
}

export function pad3(deg: number): string {
  return String(Math.round(deg) % 360).padStart(3, '0');
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}
