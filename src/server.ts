import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runToolSafe, listUnits } from "./registry.js";

const num = z.union([z.string(), z.number()]);
const claim = {
  claimed: num.optional().describe("An answer to audit (for example one an agent produced). The result reports whether it matches."),
};

const TRUST =
  " Every answer is computed by two independent engines; if they disagree the tool returns an error instead of a number. Returns the value, a derivation, and the rule applied.";

function reply(name: string, args: Record<string, unknown>) {
  const r = runToolSafe(name, args);
  if (!r.ok) {
    return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: r.error, code: r.code, details: r.data ?? null }) }] };
  }
  return { content: [{ type: "text" as const, text: JSON.stringify(r.result, null, 2) }] };
}

export function buildServer(): McpServer {
  const server = new McpServer({ name: "exact-mcp", version: "0.1.0" });

  server.tool(
    "convert",
    "Convert between units exactly (length, mass, volume, area, time, speed, data, energy, pressure, temperature). Use instead of estimating a conversion." + TRUST,
    {
      value: num.describe("Quantity to convert, as a number or numeric string."),
      from: z.string().describe('Source unit, e.g. "mi", "lb", "gal_us", "F", "GiB". See list_units.'),
      to: z.string().describe("Target unit (must be the same kind of quantity)."),
      decimals: z.number().int().min(0).max(30).optional().describe("Round to this many decimal places. Default: 12 significant digits."),
      ...claim,
      tolerance: num.optional(),
    },
    async (a) => reply("convert", a)
  );

  server.tool(
    "money",
    "Exact currency arithmetic with explicit rounding: line totals, tax (inclusive/exclusive), percentage changes, stacked discounts, sums, and fair splits that always add up to the total. Never uses binary floating point." + TRUST,
    {
      operation: z.enum(["line_total", "apply_percent", "tax_exclusive", "tax_inclusive", "split", "sum", "discount_stack"]),
      currency: z.string().describe("ISO 4217 code, e.g. USD, EUR, GBP, JPY (0 decimals), KWD (3 decimals)."),
      amount: num.optional(),
      quantity: num.optional(),
      unit_price: num.optional(),
      percent: num.optional().describe("Percentage, e.g. 20 for 20%. Negative = discount (apply_percent)."),
      values: z.array(num).optional().describe("sum: amounts; discount_stack: percentages in order; split: weights."),
      parts: z.number().int().optional().describe("split: number of equal parts."),
      rounding: z.enum(["half_up", "half_down", "half_even", "floor", "ceil", "down", "up"]).optional().describe("Default half_up (ties away from zero)."),
      round_each_step: z.boolean().optional().describe("discount_stack: round to minor units after every step (as many invoices do)."),
      ...claim,
      tolerance: num.optional(),
    },
    async (a) => reply("money", a)
  );

  server.tool(
    "dates",
    "Exact calendar maths: add business days (with holidays and weekend rules), count business days between dates, add months/years with month-end clamping, days between dates, weekday, and time-zone conversion with DST rules." + TRUST,
    {
      operation: z.enum(["add_business_days", "business_days_between", "add_calendar", "days_between", "weekday", "convert_timezone"]),
      start: z.string().optional().describe("YYYY-MM-DD"),
      end: z.string().optional().describe("YYYY-MM-DD"),
      date: z.string().optional().describe("YYYY-MM-DD (weekday)"),
      days: z.number().int().optional(),
      months: z.number().int().optional(),
      years: z.number().int().optional(),
      weekend: z.enum(["sat_sun", "fri_sat", "sun_only", "none"]).optional(),
      holidays: z.array(z.string()).optional().describe("YYYY-MM-DD holidays to skip. Supply the real holiday list; the tool does not guess it."),
      datetime: z.string().optional().describe("Local time in from_timezone, e.g. 2026-03-08T09:30:00 (no offset)."),
      from_timezone: z.string().optional().describe('IANA zone, e.g. "Europe/London".'),
      to_timezone: z.string().optional(),
      claimed: z.string().optional().describe("An answer to audit."),
    },
    async (a) => reply("dates", a)
  );

  server.tool(
    "finance",
    "Exact finance maths: percent change, percent of, compound interest, effective annual rate, fixed-rate loan payment and remaining balance (exact powers, no floating-point drift)." + TRUST,
    {
      operation: z.enum(["percent_change", "percent_of", "compound", "loan_payment", "effective_annual_rate", "remaining_balance"]),
      old_value: num.optional(),
      new_value: num.optional(),
      percent: num.optional(),
      base: num.optional(),
      principal: num.optional(),
      annual_rate_percent: num.optional().describe("Nominal annual rate in percent, e.g. 6 for 6%."),
      periods_per_year: z.number().int().optional(),
      years: num.optional(),
      months: z.number().int().optional().describe("Loan term in months."),
      after_payments: z.number().int().optional(),
      decimals: z.number().int().min(0).max(30).optional().describe("Default 2."),
      rounding: z.enum(["half_up", "half_down", "half_even", "floor", "ceil", "down", "up"]).optional(),
      ...claim,
      tolerance: num.optional(),
    },
    async (a) => reply("finance", a)
  );

  server.tool("list_units", "List every supported unit grouped by kind of quantity.", {}, async () => ({
    content: [{ type: "text" as const, text: JSON.stringify(listUnits(), null, 2) }],
  }));

  return server;
}
