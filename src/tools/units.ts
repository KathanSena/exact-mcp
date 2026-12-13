import { Decimal, Q, ExactError, dec, rat, decimals, finish, checkClaim, closeNumber, qToDecimal, type ExactResult } from "../core.js";

/**
 * Two independent definitions of every unit:
 *  - PRIMARY: literal decimal factors to the SI-ish base unit of the dimension (decimal.js).
 *  - SECONDARY: derived definitions built from legal/defining relationships (e.g. 1 mi = 1760 yd,
 *    1 yd = 3 ft, 1 ft = 12 in, 1 in = 0.0254 m) in exact BigInt rationals.
 * A typo in either table makes the engines disagree and the tool refuses to answer.
 */

type Dim = "length" | "mass" | "volume" | "area" | "time" | "speed" | "data" | "energy" | "pressure" | "temperature";

interface UnitDef {
  dim: Dim;
  name: string;
  /** PRIMARY: factor to base, as a literal decimal or "a/b". */
  literal?: string;
  /** SECONDARY: factor to base, derived from other definitions. */
  derived?: (get: (u: string) => Q) => Q;
}

const q = (s: string) => Q.parse(s);
const defs: Record<string, UnitDef> = {};
function def(key: string, dim: Dim, name: string, literal: string, derived: (get: (u: string) => Q) => Q) {
  defs[key] = { dim, name, literal, derived };
}

// ---- length (base: metre)
def("m", "length", "metre", "1", () => q("1"));
def("km", "length", "kilometre", "1000", () => q("1000"));
def("cm", "length", "centimetre", "0.01", () => q("1/100"));
def("mm", "length", "millimetre", "0.001", () => q("1/1000"));
def("um", "length", "micrometre", "0.000001", () => q("1/1000000"));
def("in", "length", "inch", "0.0254", () => q("254/10000"));
def("ft", "length", "foot", "0.3048", (g) => g("in").mul(q("12")));
def("yd", "length", "yard", "0.9144", (g) => g("ft").mul(q("3")));
def("mi", "length", "mile", "1609.344", (g) => g("yd").mul(q("1760")));
def("nmi", "length", "nautical mile", "1852", () => q("1852"));
// ---- mass (base: kilogram)
def("kg", "mass", "kilogram", "1", () => q("1"));
def("g", "mass", "gram", "0.001", () => q("1/1000"));
def("mg", "mass", "milligram", "0.000001", () => q("1/1000000"));
def("t", "mass", "tonne", "1000", () => q("1000"));
def("lb", "mass", "pound", "0.45359237", () => q("45359237/100000000"));
def("oz", "mass", "ounce", "0.028349523125", (g) => g("lb").div(q("16")));
def("st", "mass", "stone", "6.35029318", (g) => g("lb").mul(q("14")));
// ---- volume (base: litre)
def("l", "volume", "litre", "1", () => q("1"));
def("ml", "volume", "millilitre", "0.001", () => q("1/1000"));
def("m3", "volume", "cubic metre", "1000", () => q("1000"));
def("gal_us", "volume", "US gallon", "3.785411784", () => q("231").mul(q("254/10000").pow(3)).mul(q("1000")));
def("qt_us", "volume", "US quart", "0.946352946", (g) => g("gal_us").div(q("4")));
def("pt_us", "volume", "US pint", "0.473176473", (g) => g("qt_us").div(q("2")));
def("cup_us", "volume", "US cup", "0.2365882365", (g) => g("pt_us").div(q("2")));
def("floz_us", "volume", "US fluid ounce", "0.0295735295625", (g) => g("gal_us").div(q("128")));
def("tbsp_us", "volume", "US tablespoon", "0.01478676478125", (g) => g("floz_us").div(q("2")));
def("tsp_us", "volume", "US teaspoon", "0.00492892159375", (g) => g("tbsp_us").div(q("3")));
def("gal_uk", "volume", "imperial gallon", "4.54609", () => q("454609/100000"));
def("floz_uk", "volume", "imperial fluid ounce", "0.0284130625", (g) => g("gal_uk").div(q("160")));
def("pt_uk", "volume", "imperial pint", "0.56826125", (g) => g("gal_uk").div(q("8")));
// ---- area (base: square metre)
def("m2", "area", "square metre", "1", () => q("1"));
def("cm2", "area", "square centimetre", "0.0001", () => q("1/10000"));
def("km2", "area", "square kilometre", "1000000", () => q("1000000"));
def("ha", "area", "hectare", "10000", () => q("10000"));
def("in2", "area", "square inch", "0.00064516", (g) => g("in").mul(g("in")));
def("ft2", "area", "square foot", "0.09290304", (g) => g("ft").mul(g("ft")));
def("yd2", "area", "square yard", "0.83612736", (g) => g("yd").mul(g("yd")));
def("acre", "area", "acre", "4046.8564224", (g) => g("ft2").mul(q("43560")));
def("mi2", "area", "square mile", "2589988.110336", (g) => g("mi").mul(g("mi")));
// ---- time (base: second)
def("s", "time", "second", "1", () => q("1"));
def("ms", "time", "millisecond", "0.001", () => q("1/1000"));
def("min", "time", "minute", "60", () => q("60"));
def("h", "time", "hour", "3600", (g) => g("min").mul(q("60")));
def("d", "time", "day", "86400", (g) => g("h").mul(q("24")));
def("wk", "time", "week", "604800", (g) => g("d").mul(q("7")));
// ---- speed (base: metre per second)
def("m/s", "speed", "metre per second", "1", () => q("1"));
def("km/h", "speed", "kilometre per hour", "1000/3600", (g) => g("km").div(g("h")));
def("mph", "speed", "mile per hour", "0.44704", (g) => g("mi").div(g("h")));
def("kn", "speed", "knot", "1852/3600", (g) => g("nmi").div(g("h")));
def("ft/s", "speed", "foot per second", "0.3048", (g) => g("ft"));
// ---- data (base: byte)
def("bit", "data", "bit", "1/8", () => q("1/8"));
def("B", "data", "byte", "1", () => q("1"));
def("KB", "data", "kilobyte (SI)", "1000", () => q("1000"));
def("MB", "data", "megabyte (SI)", "1000000", (g) => g("KB").mul(q("1000")));
def("GB", "data", "gigabyte (SI)", "1000000000", (g) => g("MB").mul(q("1000")));
def("TB", "data", "terabyte (SI)", "1000000000000", (g) => g("GB").mul(q("1000")));
def("KiB", "data", "kibibyte", "1024", () => q("2").pow(10));
def("MiB", "data", "mebibyte", "1048576", (g) => g("KiB").mul(q("1024")));
def("GiB", "data", "gibibyte", "1073741824", (g) => g("MiB").mul(q("1024")));
def("TiB", "data", "tebibyte", "1099511627776", (g) => g("GiB").mul(q("1024")));
// ---- energy (base: joule)
def("J", "energy", "joule", "1", () => q("1"));
def("kJ", "energy", "kilojoule", "1000", () => q("1000"));
def("cal", "energy", "thermochemical calorie", "4.184", () => q("4184/1000"));
def("kcal", "energy", "kilocalorie", "4184", (g) => g("cal").mul(q("1000")));
def("Wh", "energy", "watt-hour", "3600", () => q("3600"));
def("kWh", "energy", "kilowatt-hour", "3600000", (g) => g("Wh").mul(q("1000")));
// ---- pressure (base: pascal)
def("Pa", "pressure", "pascal", "1", () => q("1"));
def("kPa", "pressure", "kilopascal", "1000", () => q("1000"));
def("bar", "pressure", "bar", "100000", () => q("100000"));
def("atm", "pressure", "standard atmosphere", "101325", () => q("101325"));
def("psi", "pressure", "pound-force per square inch", "4.4482216152605/0.00064516", (g) =>
  q("44482216152605/10000000000000").div(g("in2"))
);
def("torr", "pressure", "torr", "101325/760", (g) => g("atm").div(q("760")));
// ---- temperature (affine, handled separately)
for (const [k, n] of [["C", "degree Celsius"], ["F", "degree Fahrenheit"], ["K", "kelvin"], ["R", "degree Rankine"]] as const) {
  defs[k] = { dim: "temperature", name: n };
}

const ALIASES: Record<string, string> = {
  meter: "m", meters: "m", metre: "m", metres: "m", kilometer: "km", kilometers: "km", kilometre: "km", kilometres: "km",
  centimeter: "cm", centimeters: "cm", millimeter: "mm", millimeters: "mm", inch: "in", inches: "in", '"': "in",
  foot: "ft", feet: "ft", yard: "yd", yards: "yd", mile: "mi", miles: "mi", "nautical mile": "nmi", "nautical miles": "nmi",
  kilogram: "kg", kilograms: "kg", kilo: "kg", kilos: "kg", gram: "g", grams: "g", milligram: "mg", milligrams: "mg",
  tonne: "t", tonnes: "t", pound: "lb", pounds: "lb", lbs: "lb", ounce: "oz", ounces: "oz", stone: "st",
  liter: "l", liters: "l", litre: "l", litres: "l", L: "l", milliliter: "ml", milliliters: "ml", mL: "ml",
  gallon: "gal_us", gallons: "gal_us", gal: "gal_us", quart: "qt_us", pint: "pt_us", cup: "cup_us", cups: "cup_us",
  "fl oz": "floz_us", floz: "floz_us", tbsp: "tbsp_us", tablespoon: "tbsp_us", tsp: "tsp_us", teaspoon: "tsp_us",
  "imperial gallon": "gal_uk", "uk gallon": "gal_uk", "imperial pint": "pt_uk", "uk pint": "pt_uk", "imperial fl oz": "floz_uk",
  hectare: "ha", hectares: "ha", acres: "acre", "sq ft": "ft2", "sq m": "m2", "sq mi": "mi2", "sq km": "km2",
  second: "s", seconds: "s", sec: "s", minute: "min", minutes: "min", hour: "h", hours: "h", hr: "h", day: "d", days: "d", week: "wk", weeks: "wk",
  kph: "km/h", "kmh": "km/h", kmph: "km/h", knot: "kn", knots: "kn", mps: "m/s", fps: "ft/s",
  byte: "B", bytes: "B", kilobyte: "KB", megabyte: "MB", gigabyte: "GB", terabyte: "TB", bits: "bit", kb: "KB", mb: "MB", gb: "GB", tb: "TB",
  joule: "J", joules: "J", kilojoule: "kJ", calorie: "cal", calories: "cal", kilocalorie: "kcal", kilocalories: "kcal", Calories: "kcal",
  kwh: "kWh", wh: "Wh", pascal: "Pa", kilopascal: "kPa", pa: "Pa", kpa: "kPa", atmosphere: "atm",
  celsius: "C", "°C": "C", degC: "C", fahrenheit: "F", "°F": "F", degF: "F", kelvin: "K", rankine: "R",
};

export function normalizeUnit(u: unknown): string {
  if (typeof u !== "string") throw new ExactError("unit must be a string");
  const raw = u.trim();
  if (defs[raw]) return raw;
  if (ALIASES[raw]) return ALIASES[raw];
  const low = raw.toLowerCase();
  if (ALIASES[low]) return ALIASES[low];
  const hit = Object.keys(defs).find((k) => k.toLowerCase() === low);
  if (hit) return hit;
  throw new ExactError(`unknown unit "${raw}". Known: ${Object.keys(defs).join(", ")}`);
}

export function listUnits(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [k, d] of Object.entries(defs)) (out[d.dim] ??= []).push(k);
  return out;
}

// secondary-engine factor resolution (memoised)
const derivedCache = new Map<string, Q>();
function secFactor(u: string): Q {
  const hit = derivedCache.get(u);
  if (hit) return hit;
  const d = defs[u];
  if (!d?.derived) throw new Error(`no derived definition for ${u}`);
  const v = d.derived(secFactor);
  derivedCache.set(u, v);
  return v;
}

function primFactor(u: string): Decimal {
  const lit = defs[u].literal!;
  if (lit.includes("/")) {
    const [a, b] = lit.split("/");
    return new Decimal(a).div(new Decimal(b));
  }
  return new Decimal(lit);
}

// ---- temperature (to kelvin and back), both engines
function tempToK_prim(v: Decimal, u: string): Decimal {
  switch (u) {
    case "K": return v;
    case "C": return v.plus("273.15");
    case "F": return v.minus(32).times(5).div(9).plus("273.15");
    default: return v.times(5).div(9); // R
  }
}
function tempFromK_prim(k: Decimal, u: string): Decimal {
  switch (u) {
    case "K": return k;
    case "C": return k.minus("273.15");
    case "F": return k.minus("273.15").times(9).div(5).plus(32);
    default: return k.times(9).div(5);
  }
}
function tempToK_sec(v: Q, u: string): Q {
  switch (u) {
    case "K": return v;
    case "C": return v.add(q("27315/100"));
    case "F": return v.sub(q("32")).mul(q("5/9")).add(q("27315/100"));
    default: return v.mul(q("5/9"));
  }
}
function tempFromK_sec(k: Q, u: string): Q {
  switch (u) {
    case "K": return k;
    case "C": return k.sub(q("27315/100"));
    case "F": return k.sub(q("27315/100")).mul(q("9/5")).add(q("32"));
    default: return k.mul(q("9/5"));
  }
}

export interface ConvertArgs {
  value: unknown;
  from: unknown;
  to: unknown;
  decimals?: unknown;
  significant_digits?: unknown;
  claimed?: unknown;
  tolerance?: unknown;
}

export function convert(args: ConvertArgs): ExactResult {
  const from = normalizeUnit(args.from);
  const to = normalizeUnit(args.to);
  const fd = defs[from];
  const td = defs[to];
  if (fd.dim !== td.dim) {
    throw new ExactError(`cannot convert ${fd.dim} (${from}) to ${td.dim} (${to}); these are different kinds of quantity`);
  }
  const v = dec(args.value, "value");
  const vq = rat(args.value, "value");
  const dp = args.decimals === undefined ? undefined : decimals(args.decimals, 0);
  const sig = args.significant_digits === undefined ? 12 : decimals(args.significant_digits, 12, 40);

  let prim: Decimal;
  let sec: Q;
  const steps: string[] = [];
  let rule: string;
  if (fd.dim === "temperature") {
    const kP = tempToK_prim(v, from);
    prim = tempFromK_prim(kP, to);
    sec = tempFromK_sec(tempToK_sec(vq, from), to);
    steps.push(`${args.value} ${from} -> kelvin = ${kP.toSignificantDigits(20).toString()} K`);
    steps.push(`kelvin -> ${to} = ${prim.toSignificantDigits(20).toString()} ${to}`);
    rule = "Temperature scales are affine: convert through kelvin (0 degC = 273.15 K; degF = degC x 9/5 + 32).";
  } else {
    const fP = primFactor(from);
    const tP = primFactor(to);
    prim = v.times(fP).div(tP);
    sec = vq.mul(secFactor(from)).div(secFactor(to));
    steps.push(`1 ${from} = ${fP.toSignificantDigits(20).toString()} base units (${fd.dim})`);
    steps.push(`1 ${to} = ${tP.toSignificantDigits(20).toString()} base units`);
    steps.push(`${args.value} ${from} x ${fP.toSignificantDigits(15).toString()} / ${tP.toSignificantDigits(15).toString()} = ${prim.toSignificantDigits(20).toString()} ${to}`);
    rule = `Factors follow the exact definitions (e.g. 1 in = 0.0254 m, 1 lb = 0.45359237 kg); computed in exact arithmetic, then rounded once.`;
  }
  const secD = qToDecimal(sec, 70);
  const agree = closeNumber(prim, secD, "1e-30");
  const fmt = (x: Decimal) => (dp !== undefined ? x.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toFixed(dp) : x.toSignificantDigits(sig, Decimal.ROUND_HALF_UP).toString());
  const result = finish({
    tool: "convert",
    operation: `${from} -> ${to}`,
    value: fmt(prim),
    unit: to,
    steps,
    rule,
    engines: {
      primary: "decimal literal factors",
      secondary: "derived exact rationals",
      primaryValue: prim.toSignificantDigits(30).toString(),
      secondaryValue: secD.toSignificantDigits(30).toString(),
      agree,
    },
  });
  checkClaim(result, args.claimed, args.tolerance);
  return result;
}

/** Test hook: corrupt one unit's literal factor to prove the engines disagree and the tool refuses. */
export function _corruptLiteralForTest(key: string, literal: string): () => void {
  const old = defs[key].literal;
  defs[key].literal = literal;
  return () => {
    defs[key].literal = old;
  };
}
