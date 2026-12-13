/**
 * "Naive double-precision" baseline: how this arithmetic is typically written with plain JS numbers
 * (Number, toFixed, Date). It is deliberately NOT an LLM and not a strawman: these are the
 * one-liners a developer or an agent-written script would reach for. Used by the playground to
 * show what goes wrong and by the benchmark as an honest floating-point baseline.
 */
export function naive(tool: string, a: Record<string, unknown>): string | null {
  const n = (v: unknown) => Number(v);
  const dpFor = (cur: unknown) => (["JPY", "KRW", "VND", "CLP", "ISK", "UGX", "XOF", "XAF", "RWF"].includes(String(cur).toUpperCase()) ? 0 : ["KWD", "BHD", "OMR", "JOD", "TND"].includes(String(cur).toUpperCase()) ? 3 : 2);
  try {
    if (tool === "money") {
      const dp = dpFor(a.currency);
      switch (a.operation) {
        case "line_total":
          return (n(a.unit_price) * n(a.quantity)).toFixed(dp);
        case "apply_percent":
          return (n(a.amount) * (1 + n(a.percent) / 100)).toFixed(dp);
        case "tax_exclusive":
          return (n(a.amount) + n(a.amount) * (n(a.percent) / 100)).toFixed(dp);
        case "tax_inclusive":
          return (n(a.amount) / (1 + n(a.percent) / 100)).toFixed(dp);
        case "sum":
          return (a.values as unknown[]).reduce<number>((s, v) => s + n(v), 0).toFixed(dp);
        case "discount_stack": {
          let cur = n(a.amount);
          for (const p of a.values as unknown[]) {
            cur = cur * (1 - n(p) / 100);
            if (a.round_each_step === true) cur = Number(cur.toFixed(dp));
          }
          return cur.toFixed(dp);
        }
        case "split": {
          const parts = Number(a.parts ?? (a.values as unknown[] | undefined)?.length);
          if (a.values) {
            const w = (a.values as unknown[]).map(n);
            const sw = w.reduce((s, x) => s + x, 0);
            return w.map((x) => ((n(a.amount) * x) / sw).toFixed(dp)).join(",");
          }
          return Array.from({ length: parts }, () => (n(a.amount) / parts).toFixed(dp)).join(",");
        }
      }
    }
    if (tool === "finance") {
      const dp = a.decimals === undefined ? 2 : Number(a.decimals);
      switch (a.operation) {
        case "percent_change":
          return (((n(a.new_value) - n(a.old_value)) / Math.abs(n(a.old_value))) * 100).toFixed(dp);
        case "percent_of":
          return ((n(a.percent) / 100) * n(a.base)).toFixed(dp);
        case "compound": {
          const i = n(a.annual_rate_percent) / 100 / n(a.periods_per_year);
          return (n(a.principal) * Math.pow(1 + i, n(a.periods_per_year) * n(a.years))).toFixed(dp);
        }
        case "effective_annual_rate": {
          const m = n(a.periods_per_year);
          return ((Math.pow(1 + n(a.annual_rate_percent) / 100 / m, m) - 1) * 100).toFixed(dp);
        }
        case "loan_payment": {
          const i = n(a.annual_rate_percent) / 100 / 12;
          const k = n(a.months);
          const p = n(a.principal);
          return (i === 0 ? p / k : (p * i * Math.pow(1 + i, k)) / (Math.pow(1 + i, k) - 1)).toFixed(dp);
        }
      }
    }
    if (tool === "dates") {
      if (a.operation === "add_calendar") {
        const d = new Date(String(a.start) + "T00:00:00Z");
        d.setUTCFullYear(d.getUTCFullYear() + Number(a.years ?? 0));
        d.setUTCMonth(d.getUTCMonth() + Number(a.months ?? 0)); // overflows: Jan 31 + 1 month => Mar 3
        d.setUTCDate(d.getUTCDate() + Number(a.days ?? 0));
        return d.toISOString().slice(0, 10);
      }
      if (a.operation === "days_between") {
        return String(Math.round((Date.parse(String(a.end)) - Date.parse(String(a.start))) / 86400000));
      }
    }
  } catch {
    return null;
  }
  return null;
}
