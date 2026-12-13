/** Build bench/RESULTS.md and bench/results.svg from bench/results/*.json */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("./results/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
type R = { mode: string; model: string | null; total: number; correct: number; covered: number; of: number; by: Record<string, { n: number; ok: number }> };
const runs = files.map((f) => ({ name: f.replace(/\.json$/, ""), ...(JSON.parse(readFileSync(new URL(f, dir), "utf8")) as R) }));
const label = (r: { name: string; mode: string; model: string | null }) =>
  r.mode === "tool" ? "Exact MCP (engines)" : r.mode === "naive" ? "Naive float one-liners" : r.mode === "llm" ? `${r.model} alone` : `${r.model} + Exact MCP`;
const order = ["tool", "llm_tool", "llm", "naive"];
runs.sort((a, b) => order.indexOf(a.mode) - order.indexOf(b.mode));
const cats = ["units", "money", "dates", "finance"];
const pct = (ok: number, n: number) => (n ? (100 * ok) / n : NaN);

let md = "# Benchmark results\n\n1,000 questions, ground truth computed independently in Python (`bench/generate.py`). Higher is better.\n\n";
md += "| Solver | Overall | " + cats.join(" | ") + " | Coverage |\n|---|---|" + cats.map(() => "---").join("|") + "|---|\n";
for (const r of runs) {
  md += `| ${label(r)} | **${pct(r.correct, r.total).toFixed(1)}%** (${r.correct}/${r.total}) | ` +
    cats.map((c) => (r.by[c] ? `${pct(r.by[c].ok, r.by[c].n).toFixed(1)}% (${r.by[c].ok}/${r.by[c].n})` : "n/a")).join(" | ") +
    ` | ${r.covered}/${r.of} |\n`;
}
md += "\nNaive float one-liners only exist for money, finance and two date operations, so coverage is partial; the percentages are over the questions they can attempt.\n";
writeFileSync(new URL("./RESULTS.md", import.meta.url), md);

// ---- SVG chart
const W = 920, rowH = 74, top = 96, left = 150;
const colors: Record<string, string> = { tool: "#3ecf8e", llm_tool: "#7aa2ff", llm: "#ff9f6b", naive: "#9aa3b2" };
const rows = [...cats, "overall"];
const H = top + rows.length * rowH + 70;
let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui,Segoe UI,Arial,sans-serif">`;
s += `<rect width="${W}" height="${H}" fill="#0f1115"/>`;
s += `<text x="32" y="44" fill="#e8ebf1" font-size="24" font-weight="700">Exact MCP benchmark: accuracy on 1,000 questions</text>`;
s += `<text x="32" y="68" fill="#9aa3b2" font-size="13">Ground truth from an independent Python implementation. Bars = % correct. Float baseline covers only the questions it can attempt (${runs.find((r) => r.mode === "naive")?.covered ?? 0} of 1,000).</text>`;
const barW = W - left - 90;
rows.forEach((row, i) => {
  const y = top + i * rowH;
  s += `<text x="32" y="${y + 24}" fill="#e8ebf1" font-size="16" font-weight="600">${row[0].toUpperCase() + row.slice(1)}</text>`;
  s += `<line x1="${left}" y1="${y - 8}" x2="${left}" y2="${y + rowH - 14}" stroke="#262b36"/>`;
  let k = 0;
  for (const r of runs) {
    const v = row === "overall" ? { ok: r.correct, n: r.total } : r.by[row];
    if (!v || !v.n) continue;
    const p = pct(v.ok, v.n);
    const by = y + k * 20;
    s += `<rect x="${left}" y="${by}" width="${barW}" height="14" rx="4" fill="#171a21"/>`;
    s += `<rect x="${left}" y="${by}" width="${(barW * p) / 100}" height="14" rx="4" fill="${colors[r.mode]}"/>`;
    s += `<text x="${left + barW + 10}" y="${by + 12}" fill="#e8ebf1" font-size="12">${p.toFixed(1)}%</text>`;
    k++;
  }
});
let lx = 32;
runs.forEach((r) => {
  s += `<rect x="${lx}" y="${H - 40}" width="14" height="14" rx="3" fill="${colors[r.mode]}"/><text x="${lx + 20}" y="${H - 28}" fill="#cfd5e1" font-size="13">${label(r)}</text>`;
  lx += 40 + label(r).length * 7.2;
});
s += `</svg>`;
writeFileSync(new URL("./results.svg", import.meta.url), s);
console.log(md);
