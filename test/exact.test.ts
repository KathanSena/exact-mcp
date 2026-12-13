import { describe, it, expect } from "vitest";
import { runTool, runToolSafe } from "../src/registry.js";
import { listUnits } from "../src/tools/units.js";
import { Q } from "../src/engines/rational.js";
import { naive } from "../src/naive.js";

const val = (t: string, a: Record<string, unknown>) => runTool(t, a).value;

describe("rational engine", () => {
  it("rounds every mode correctly at ties", () => {
    const x = Q.parse("2.5"), y = Q.parse("-2.5"), z = Q.parse("3.5");
    expect(x.roundInt("half_up")).toBe(3n);
    expect(y.roundInt("half_up")).toBe(-3n);
    expect(x.roundInt("half_down")).toBe(2n);
    expect(y.roundInt("half_down")).toBe(-2n);
    expect(x.roundInt("half_even")).toBe(2n);
    expect(z.roundInt("half_even")).toBe(4n);
    expect(Q.parse("2.1").roundInt("ceil")).toBe(3n);
    expect(Q.parse("-2.1").roundInt("floor")).toBe(-3n);
    expect(Q.parse("-2.9").roundInt("down")).toBe(-2n);
    expect(Q.parse("2.1").roundInt("up")).toBe(3n);
  });
});

describe("convert", () => {
  it("known values", () => {
    expect(val("convert", { value: 1, from: "mi", to: "km" })).toBe("1.609344");
    expect(val("convert", { value: 1, from: "in", to: "cm" })).toBe("2.54");
    expect(val("convert", { value: 1, from: "lb", to: "kg" })).toBe("0.45359237");
    expect(val("convert", { value: 100, from: "C", to: "F" })).toBe("212");
    expect(val("convert", { value: -40, from: "F", to: "C" })).toBe("-40");
    expect(val("convert", { value: 1, from: "gal_us", to: "l" })).toBe("3.785411784");
    expect(val("convert", { value: 1, from: "GiB", to: "MiB" })).toBe("1024");
    expect(val("convert", { value: 1, from: "kWh", to: "kJ" })).toBe("3600");
  });
  it("rejects incompatible kinds", () => {
    const r = runToolSafe("convert", { value: 1, from: "kg", to: "m" });
    expect(r.ok).toBe(false);
  });
  it("the two engines agree on EVERY unit pair in every dimension (catches table typos)", () => {
    let pairs = 0;
    for (const units of Object.values(listUnits())) {
      for (const a of units) for (const b of units) {
        const r = runToolSafe("convert", { value: "123.456", from: a, to: b });
        expect(r.ok, `${a}->${b}`).toBe(true);
        pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(300);
  });
  it("audits a claimed answer", () => {
    const r = runTool("convert", { value: 26.2, from: "mi", to: "km", decimals: 2, claimed: "42.16" });
    expect(r.claim?.matches).toBe(true);
    const bad = runTool("convert", { value: 26.2, from: "mi", to: "km", decimals: 2, claimed: "42.00" });
    expect(bad.claim?.matches).toBe(false);
  });
});

describe("money", () => {
  it("1.005 rounds to 1.01 where float arithmetic gives 1.00", () => {
    const a = { operation: "line_total", currency: "USD", unit_price: "1.005", quantity: 1 };
    expect(val("money", a)).toBe("1.01");
    expect(naive("money", a)).toBe("1.00");
  });
  it("supports every rounding mode and zero/three decimal currencies", () => {
    expect(val("money", { operation: "line_total", currency: "USD", unit_price: "0.125", quantity: 1, rounding: "half_even" })).toBe("0.12");
    expect(val("money", { operation: "line_total", currency: "USD", unit_price: "0.125", quantity: 1, rounding: "half_up" })).toBe("0.13");
    expect(val("money", { operation: "line_total", currency: "JPY", unit_price: "100.5", quantity: 1 })).toBe("101");
    expect(val("money", { operation: "line_total", currency: "KWD", unit_price: "1.0005", quantity: 1 })).toBe("1.001");
  });
  it("split always sums to the total", () => {
    const parts = val("money", { operation: "split", currency: "USD", amount: "100.00", parts: 3 }).split(",");
    expect(parts).toEqual(["33.34", "33.33", "33.33"]);
    const w = val("money", { operation: "split", currency: "EUR", amount: "10.00", values: [1, 1, 1, 1, 1, 1, 1] }).split(",");
    const sum = w.reduce((s, x) => s + Math.round(Number(x) * 100), 0);
    expect(sum).toBe(1000);
  });
  it("weighted split: equal fractional remainders are ties broken by position (regression from fuzzing)", () => {
    expect(val("money", { operation: "split", currency: "USD", amount: "344.60", values: [4, 1, 1] })).toBe("229.74,57.43,57.43");
    expect(val("money", { operation: "split", currency: "USD", amount: "46.76", values: [4, 1, 5, 4, 7] })).toBe("8.91,2.23,11.13,8.91,15.58");
    expect(val("money", { operation: "split", currency: "USD", amount: "874.92", values: [6, 2, 5, 2, 7, 6, 8] })).toBe("145.82,48.61,121.52,48.61,170.12,145.82,194.42");
  });
  it("tax inclusive and exclusive", () => {
    const r = runTool("money", { operation: "tax_inclusive", currency: "GBP", amount: "119.99", percent: "20" });
    expect(r.value).toBe("99.99");
    expect(r.details?.tax).toBe("20.00");
    expect(val("money", { operation: "tax_exclusive", currency: "USD", amount: "100", percent: "8.875" })).toBe("108.88");
  });
  it("discount stack multiplies, not adds", () => {
    expect(val("money", { operation: "discount_stack", currency: "EUR", amount: "80.00", values: ["20", "15"] })).toBe("54.40");
  });
  it("sum has no float drift", () => {
    expect(val("money", { operation: "sum", currency: "USD", values: Array(10).fill("0.1") })).toBe("1.00");
    expect(val("money", { operation: "sum", currency: "USD", values: ["0.1", "0.2"] })).toBe("0.30");
  });
});

describe("dates", () => {
  it("business days with holidays", () => {
    expect(val("dates", { operation: "add_business_days", start: "2026-12-21", days: 10, holidays: ["2026-12-25", "2026-12-28", "2027-01-01"] })).toBe("2027-01-07");
    expect(val("dates", { operation: "add_business_days", start: "2026-12-21", days: -3 })).toBe("2026-12-16");
    expect(val("dates", { operation: "business_days_between", start: "2026-12-01", end: "2026-12-31", holidays: ["2026-12-25"] })).toBe("21");
  });
  it("month-end clamping", () => {
    expect(val("dates", { operation: "add_calendar", start: "2027-01-31", months: 1 })).toBe("2027-02-28");
    expect(val("dates", { operation: "add_calendar", start: "2028-02-29", years: 1 })).toBe("2029-02-28");
    expect(naive("dates", { operation: "add_calendar", start: "2027-01-31", months: 1 })).toBe("2027-03-03");
  });
  it("leap years and weekdays", () => {
    expect(val("dates", { operation: "days_between", start: "2028-01-01", end: "2029-01-01" })).toBe("366");
    expect(val("dates", { operation: "weekday", date: "2026-12-13" })).toBe("Sunday");
    expect(runToolSafe("dates", { operation: "weekday", date: "2026-02-30" }).ok).toBe(false);
  });
  it("time-zone conversion respects DST", () => {
    expect(val("dates", { operation: "convert_timezone", datetime: "2026-03-29T09:30:00", from_timezone: "Europe/London", to_timezone: "Asia/Tokyo" })).toBe("2026-03-29T17:30:00+09:00");
    expect(val("dates", { operation: "convert_timezone", datetime: "2026-03-28T09:30:00", from_timezone: "Europe/London", to_timezone: "America/New_York" })).toBe("2026-03-28T05:30:00-04:00");
  });
  it("warns about nonexistent local times", () => {
    const r = runTool("dates", { operation: "convert_timezone", datetime: "2026-03-29T01:30:00", from_timezone: "Europe/London", to_timezone: "UTC" });
    expect(r.warnings.join(" ")).toMatch(/does not exist/);
  });
});

describe("finance", () => {
  it("loan payment, compound, EAR, percent change", () => {
    expect(val("finance", { operation: "loan_payment", principal: "200000", annual_rate_percent: "6", months: 360 })).toBe("1199.10");
    expect(val("finance", { operation: "compound", principal: "1000", annual_rate_percent: "5", periods_per_year: 12, years: 10 })).toBe("1647.01");
    expect(val("finance", { operation: "effective_annual_rate", annual_rate_percent: "12", periods_per_year: 12, decimals: 4 })).toBe("12.6825");
    expect(val("finance", { operation: "percent_change", old_value: "80", new_value: "100" })).toBe("25.00");
    expect(val("finance", { operation: "percent_change", old_value: "100", new_value: "80" })).toBe("-20.00");
  });
  it("zero-rate loan and balance", () => {
    expect(val("finance", { operation: "loan_payment", principal: "1200", annual_rate_percent: "0", months: 12 })).toBe("100.00");
    expect(val("finance", { operation: "remaining_balance", principal: "200000", annual_rate_percent: "6", months: 360, after_payments: 60 })).toBe("186108.71");
  });
  it("refuses undefined maths instead of guessing", () => {
    expect(runToolSafe("finance", { operation: "percent_change", old_value: "0", new_value: "5" }).ok).toBe(false);
  });
});

describe("the safety property: disagreement is refused, not averaged", () => {
  it("a typo in one unit table makes the tool refuse instead of answering", async () => {
    const { _corruptLiteralForTest } = await import("../src/tools/units.js");
    const restore = _corruptLiteralForTest("mi", "1609.334"); // a one-digit typo in the mile
    try {
      const r = runToolSafe("convert", { value: 10, from: "mi", to: "km" });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe("engines_disagree");
    } finally {
      restore();
    }
    expect(runToolSafe("convert", { value: 10, from: "mi", to: "km" }).ok).toBe(true);
  });
});
