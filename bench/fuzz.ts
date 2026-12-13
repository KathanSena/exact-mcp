import { runToolSafe } from "../src/registry.js";
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const num = (dp: number, hi: number) => (rnd() * hi).toFixed(dp + Math.floor(rnd() * 3));
let n = 0, dis = 0, err: Record<string, number> = {};
const MODES = ["half_up", "half_down", "half_even", "floor", "ceil", "down", "up"];
function go(t: string, a: any) { n++; const r = runToolSafe(t, a); if (!r.ok) { if (r.code === "engines_disagree") { dis++; if (dis < 6) console.log("DISAGREE", t, JSON.stringify(a), JSON.stringify(r.data)); } else { err[r.error.slice(0, 60)] = (err[r.error.slice(0, 60)] ?? 0) + 1; } } }
for (let i = 0; i < 6000; i++) {
  const cur = pick(["USD", "JPY", "KWD", "EUR"]);
  const rounding = pick(MODES);
  go("money", { operation: "line_total", currency: cur, unit_price: num(2, 500), quantity: num(1, 50), rounding });
  go("money", { operation: "apply_percent", currency: cur, amount: num(2, 900), percent: (rnd() * 60 - 30).toFixed(2), rounding });
  go("money", { operation: "tax_inclusive", currency: cur, amount: num(2, 900), percent: num(1, 25), rounding });
  go("money", { operation: "tax_exclusive", currency: cur, amount: num(2, 900), percent: num(1, 25), rounding });
  go("money", { operation: "discount_stack", currency: cur, amount: num(2, 900), values: [num(1, 40), num(1, 30)], round_each_step: rnd() < .5, rounding });
  go("money", { operation: "split", currency: "USD", amount: (Math.floor(rnd() * 100000) / 100).toFixed(2), values: Array.from({ length: 2 + Math.floor(rnd() * 6) }, () => 1 + Math.floor(rnd() * 9)) });
  go("finance", { operation: "loan_payment", principal: String(1000 + Math.floor(rnd() * 900000)), annual_rate_percent: (rnd() * 15).toFixed(3), months: 6 + Math.floor(rnd() * 400), rounding });
  go("finance", { operation: "compound", principal: num(2, 100000), annual_rate_percent: (rnd() * 12).toFixed(2), periods_per_year: pick([1, 2, 4, 12, 52, 365]), years: 1 + Math.floor(rnd() * 30) });
  go("finance", { operation: "percent_change", old_value: (1 + rnd() * 999).toFixed(2), new_value: (rnd() * 2000).toFixed(2), rounding });
  const d = new Date(Date.UTC(2020 + Math.floor(rnd() * 12), Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28))).toISOString().slice(0, 10);
  go("dates", { operation: "add_business_days", start: d, days: Math.floor(rnd() * 200) - 60, holidays: [d] });
  go("dates", { operation: "add_calendar", start: d, months: Math.floor(rnd() * 60) - 30, days: Math.floor(rnd() * 20) - 10 });
  go("dates", { operation: "business_days_between", start: d, end: new Date(Date.parse(d) + Math.floor(rnd() * 400 - 100) * 86400000).toISOString().slice(0, 10), holidays: [d] });
  const dt = `${d}T${String(Math.floor(rnd() * 24)).padStart(2, "0")}:${pick(["00", "15", "30", "45"])}:00`;
  go("dates", { operation: "convert_timezone", datetime: dt, from_timezone: pick(["Europe/London", "America/New_York", "Australia/Sydney", "Asia/Kolkata"]), to_timezone: pick(["UTC", "Asia/Tokyo", "America/Los_Angeles", "Europe/Berlin"]) });
}
console.log({ calls: n, engineDisagreements: dis, otherErrors: err });
