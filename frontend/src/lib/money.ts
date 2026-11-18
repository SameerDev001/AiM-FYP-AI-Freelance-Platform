/**
 * Money formatting. All amounts the platform shows are in Pakistani rupees.
 * The pricing model works in USD; the backend converts estimates to PKR, and the
 * same rate is used here for static USD figures (e.g. the rate card in the footer).
 */
export const PKR_PER_USD = Number(import.meta.env.VITE_PKR_PER_USD) || 280

const grouped = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 })

export function usdToPkr(usd: number): number {
  return Math.round(usd * PKR_PER_USD)
}

/** "PKR 45,000" (or "45,000" with `prefix: false`). */
export function formatPkr(pkr: number, opts: { prefix?: boolean } = {}): string {
  const n = grouped.format(Math.round(pkr))
  return opts.prefix === false ? n : `PKR ${n}`
}

/** Formats an amount in the given currency; PKR uses the "PKR 45,000" style. */
export function formatMoney(amount: number, currency: string): string {
  if (currency === 'PKR') return formatPkr(amount)
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
}
