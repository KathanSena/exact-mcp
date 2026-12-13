import { ExactError, type ExactResult } from "./core.js";
import { convert, listUnits } from "./tools/units.js";
import { money } from "./tools/money.js";
import { dates } from "./tools/dates.js";
import { finance } from "./tools/finance.js";

export type ToolName = "convert" | "money" | "dates" | "finance";

export const TOOL_NAMES: ToolName[] = ["convert", "money", "dates", "finance"];

/** Run a tool by name with a plain JSON argument object. Throws ExactError on bad input or engine disagreement. */
export function runTool(name: string, args: Record<string, unknown>): ExactResult {
  switch (name) {
    case "convert":
      return convert(args as never);
    case "money":
      return money(args as never);
    case "dates":
      return dates(args as never);
    case "finance":
      return finance(args as never);
    default:
      throw new ExactError(`unknown tool "${name}"`, "unsupported");
  }
}

export function runToolSafe(name: string, args: Record<string, unknown>): { ok: true; result: ExactResult } | { ok: false; error: string; code: string; data?: unknown } {
  try {
    return { ok: true, result: runTool(name, args) };
  } catch (e) {
    if (e instanceof ExactError) return { ok: false, error: e.message, code: e.code, data: e.data };
    return { ok: false, error: e instanceof Error ? e.message : String(e), code: "internal" };
  }
}

export { listUnits };

export const EXAMPLES: Record<ToolName, Array<{ title: string; args: Record<string, unknown> }>> = {
  convert: [
    { title: "26.2 miles in kilometres", args: { value: "26.2", from: "mi", to: "km", decimals: 4 } },
    { title: "98.6 degF in degC", args: { value: "98.6", from: "F", to: "C", decimals: 2 } },
    { title: "1 US gallon in litres", args: { value: 1, from: "gal_us", to: "l" } },
    { title: "512 GiB in GB", args: { value: 512, from: "GiB", to: "GB", decimals: 3 } },
  ],
  money: [
    { title: "1.005 x 1 rounds to 1.01 (not 1.00)", args: { operation: "line_total", currency: "USD", unit_price: "1.005", quantity: 1 } },
    { title: "Split 100.00 three ways, sum preserved", args: { operation: "split", currency: "USD", amount: "100.00", parts: 3 } },
    { title: "Extract 20% VAT from 119.99 GBP", args: { operation: "tax_inclusive", currency: "GBP", amount: "119.99", percent: "20" } },
    { title: "Stack 20% then 15% off 80.00", args: { operation: "discount_stack", currency: "EUR", amount: "80.00", values: ["20", "15"] } },
  ],
  dates: [
    { title: "10 business days after 2026-12-21 with UK holidays", args: { operation: "add_business_days", start: "2026-12-21", days: 10, holidays: ["2026-12-25", "2026-12-28", "2027-01-01"] } },
    { title: "Jan 31 + 1 month", args: { operation: "add_calendar", start: "2027-01-31", months: 1 } },
    { title: "9:30 London to Tokyo on a DST-change week", args: { operation: "convert_timezone", datetime: "2026-03-29T09:30:00", from_timezone: "Europe/London", to_timezone: "Asia/Tokyo" } },
    { title: "Days between two dates", args: { operation: "days_between", start: "2026-01-01", end: "2026-12-31" } },
  ],
  finance: [
    { title: "Monthly payment on 200,000 at 6% over 30 years", args: { operation: "loan_payment", principal: "200000", annual_rate_percent: "6", months: 360 } },
    { title: "1,000 at 5% compounded monthly for 10 years", args: { operation: "compound", principal: "1000", annual_rate_percent: "5", periods_per_year: 12, years: 10 } },
    { title: "Percent change 80 -> 100", args: { operation: "percent_change", old_value: "80", new_value: "100" } },
    { title: "Effective annual rate of 12% nominal, monthly", args: { operation: "effective_annual_rate", annual_rate_percent: "12", periods_per_year: 12, decimals: 4 } },
  ],
};
