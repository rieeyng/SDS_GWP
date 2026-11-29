export function formatAed(n: number | null | undefined, opts: { decimals?: number } = {}) {
  if (n == null || Number.isNaN(n)) return "—";
  const d = opts.decimals ?? 2;
  return `AED ${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

export function formatUsd(n: number | null | undefined, opts: { decimals?: number } = {}) {
  if (n == null || Number.isNaN(n)) return "—";
  const d = opts.decimals ?? 2;
  return `USD ${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

export function aedToUsd(aed: number, usdToAed: number) {
  return Math.round((aed / usdToAed) * 100) / 100;
}

export function usdToAedAmount(usd: number, usdToAed: number) {
  return Math.round(usd * usdToAed * 100) / 100;
}
