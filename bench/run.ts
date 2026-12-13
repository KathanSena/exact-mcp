/**
 * Benchmark runner.
 *   npx tsx bench/run.ts tool          # Exact MCP engines called directly with the structured args
 *   npx tsx bench/run.ts naive         # naive double-precision one-liners (not an LLM)
 *   ANTHROPIC_API_KEY=... npx tsx bench/run.ts llm        [model]   # model answers alone, no tools
 *   ANTHROPIC_API_KEY=... npx tsx bench/run.ts llm_tool   [model]   # model + Exact MCP tools (end to end)
 * Writes bench/results/<mode>[-model].json
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { runToolSafe, EXAMPLES, TOOL_NAMES } from "../src/registry.js";
import { naive } from "../src/naive.js";
import { extract, isCorrect, type Q } from "./score.js";

const mode = process.argv[2] ?? "tool";
const model = process.argv[3] ?? process.env.EXACT_BENCH_MODEL ?? "claude-sonnet-5-5";
const limit = process.env.BENCH_LIMIT ? Number(process.env.BENCH_LIMIT) : Infinity;
const qs: Q[] = readFileSync(new URL("./questions.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l)).slice(0, limit);

type Row = { id: string; category: string; correct: boolean; answer: string | null; note?: string };

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

function fromToolResult(q: Q, r: ReturnType<typeof runToolSafe>): string | null {
  if (!r.ok) return null;
  const v = r.result.value;
  return v;
}

async function anthropic(body: unknown): Promise<any> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch((process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com") + "/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body),
    });
    if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
    const j = await res.json();
    if (!res.ok) throw new Error(`API ${res.status}: ${JSON.stringify(j).slice(0, 300)}`);
    return j;
  }
  throw new Error("API retries exhausted");
}

const TOOL_DEFS = TOOL_NAMES.map((name) => ({
  name,
  description:
    { convert: "Exact unit conversion. args: value, from, to, decimals?", money: "Exact currency arithmetic. args: operation (line_total|apply_percent|tax_exclusive|tax_inclusive|split|sum|discount_stack), currency, amount/unit_price/quantity/percent/values/parts, rounding?, round_each_step?", dates: "Exact calendar maths. args: operation (add_business_days|business_days_between|add_calendar|days_between|weekday|convert_timezone) plus start/end/date/days/months/years/holidays/datetime/from_timezone/to_timezone", finance: "Exact finance maths. args: operation (percent_change|percent_of|compound|loan_payment|effective_annual_rate|remaining_balance) plus principal/annual_rate_percent/periods_per_year/years/months/after_payments/old_value/new_value/percent/base/decimals?" }[name]!,
  input_schema: { type: "object", additionalProperties: true, properties: {} },
}));

async function ask(q: Q, withTools: boolean): Promise<{ answer: string | null; note?: string }> {
  const messages: any[] = [{ role: "user", content: q.question }];
  const system = withTools
    ? "Answer the question. Use the provided tools for any calculation; do not do arithmetic yourself. Reply with only the final answer."
    : "Answer the question. You have no tools. Reply with only the final answer.";
  for (let turn = 0; turn < 6; turn++) {
    const j = await anthropic({ model, max_tokens: 1024, system, messages, ...(withTools ? { tools: TOOL_DEFS } : {}) });
    const uses = (j.content as any[]).filter((c) => c.type === "tool_use");
    if (uses.length === 0 || !withTools) {
      const text = (j.content as any[]).filter((c) => c.type === "text").map((c) => c.text).join("\n");
      return { answer: extract(q.kind, text) };
    }
    messages.push({ role: "assistant", content: j.content });
    messages.push({
      role: "user",
      content: uses.map((u) => {
        const r = runToolSafe(u.name, u.input ?? {});
        return { type: "tool_result", tool_use_id: u.id, content: JSON.stringify(r.ok ? r.result : { error: r.error }) };
      }),
    });
  }
  return { answer: null, note: "no final answer" };
}

async function main() {
  let rows: Row[];
  if (mode === "tool") {
    rows = qs.map((q) => {
      const r = runToolSafe(q.tool, q.args);
      const a = fromToolResult(q, r);
      return { id: q.id, category: q.category, correct: isCorrect(q, a), answer: a, note: r.ok ? undefined : r.error };
    });
  } else if (mode === "naive") {
    rows = qs.map((q) => {
      const a = naive(q.tool, q.args);
      return { id: q.id, category: q.category, correct: a === null ? false : isCorrect(q, extract(q.kind, a)), answer: a, note: a === null ? "unsupported" : undefined };
    });
  } else if (mode === "llm" || mode === "llm_tool") {
    rows = await pool(qs, 6, async (q) => {
      try {
        const { answer, note } = await ask(q, mode === "llm_tool");
        return { id: q.id, category: q.category, correct: isCorrect(q, answer), answer, note };
      } catch (e) {
        return { id: q.id, category: q.category, correct: false, answer: null, note: String(e).slice(0, 120) };
      }
    });
  } else {
    throw new Error(`unknown mode ${mode}`);
  }
  const considered = mode === "naive" ? rows.filter((r) => r.note !== "unsupported") : rows;
  const by: Record<string, { n: number; ok: number }> = {};
  for (const r of considered) { (by[r.category] ??= { n: 0, ok: 0 }).n++; if (r.correct) by[r.category].ok++; }
  const total = considered.length, ok = considered.filter((r) => r.correct).length;
  mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
  const name = mode.startsWith("llm") ? `${mode}-${model}` : mode;
  writeFileSync(new URL(`./results/${name}.json`, import.meta.url), JSON.stringify({ mode, model: mode.startsWith("llm") ? model : null, total, correct: ok, covered: considered.length, of: rows.length, by, rows }, null, 2));
  console.log(`${name}: ${ok}/${total} correct (${((100 * ok) / total).toFixed(1)}%)` + (considered.length < rows.length ? ` [covers ${considered.length}/${rows.length} questions]` : ""));
  for (const [c, v] of Object.entries(by)) console.log(`  ${c.padEnd(8)} ${v.ok}/${v.n}`);
  const bad = considered.filter((r) => !r.correct).slice(0, 5);
  for (const b of bad) console.log("  miss:", b.id, "got", b.answer, b.note ?? "");
}
main().catch((e) => { console.error(e); process.exit(1); });
