export function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return n.toString();
}

export function formatPercent(n: number | null): string {
  if (n === null) return '—';
  return n + '%';
}

/** "Surxondaryo viloyati" → "Surxondaryo", "Toshkent shahar" → "Toshkent sh." */
export function shortViloyat(name: string): string {
  return name.replace(' viloyati', '').replace(' shahar', ' sh.').replace(' Respublikasi', '');
}

export function shortTuman(name: string): string {
  return name.replace(/ [Tt]umani/g, '').replace(/ shahri/g, ' sh.');
}
