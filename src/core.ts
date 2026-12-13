import { Decimal } from "decimal.js";
import { Q, ROUND_MODES, type RoundMode } from "./engines/rational.js";

Decimal.set({ precision: 80, toExpNeg: -1000, toExpPos: 1000 });

export { Decimal, Q, ROUND_MODES };
export type { RoundMode };

export interface EngineInfo {
  primary: string;
  secondary: string;
  primaryValue: string;
  secondaryValue: string;
  agree: boolean;
}

export interface ExactResult {
  tool: string;
  operation: string;
  /** The answer as an exact decimal string (or ISO date/time). */
  value: string;
  unit?: string;
  /** Extra named outputs, all as strings. */
  details?: Record<string, string>;
  /** Human-readable derivation, one line per step. */
  steps: string[];
  /** The rule, convention or standard that was applied. */
  rule?: string;
  warnings: string[];
  engines: EngineInfo;
  claim?: { claimed: string; matches: boolean; difference?: string };
}

export class ExactError extends Error {
  constructor(
    message: string,
    public code: "bad_input" | "engines_disagree" | "unsupported" = "bad_input",
    public data?: unknown
  ) {
    super(message);
  }
}

export function toDecimalString(v: unknown, name: string): string {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new ExactError(`${name} must be a finite number`);
    return String(v);
  }
  if (typeof v === "string" && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v)) return v.trim();
  throw new ExactError(`${name} must be a number or a numeric string, got ${JSON.stringify(v)}`);
}

export function dec(v: unknown, name: string): Decimal {
  return new Decimal(toDecimalString(v, name));
}

export function rat(v: unknown, name: string): Q {
  return Q.parse(toDecimalString(v, name));
}

export function roundMode(v: unknown, fallback: RoundMode = "half_up"): RoundMode {
  if (v === undefined || v === null) return fallback;
  if (typeof v === "string" && (ROUND_MODES as string[]).includes(v)) return v as RoundMode;
  throw new ExactError(`rounding must be one of: ${ROUND_MODES.join(", ")}`);
}

export function decimals(v: unknown, fallback: number, max = 30): number {
  if (v === undefined || v === null) return fallback;
  if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max) return v;
  throw new ExactError(`decimals must be an integer between 0 and ${max}`);
}

const DEC_MODE: Record<RoundMode, Decimal.Rounding> = {
  up: Decimal.ROUND_UP,
  down: Decimal.ROUND_DOWN,
  ceil: Decimal.ROUND_CEIL,
  floor: Decimal.ROUND_FLOOR,
  half_up: Decimal.ROUND_HALF_UP,
  half_down: Decimal.ROUND_HALF_DOWN,
  half_even: Decimal.ROUND_HALF_EVEN,
};

export function decFixed(x: Decimal, dp: number, mode: RoundMode): string {
  const s = x.toDecimalPlaces(dp, DEC_MODE[mode]).toFixed(dp);
  return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
}

/** Normalise "1.50" and "1.5" etc. so engine outputs can be compared as numbers. */
export function sameNumber(a: string, b: string): boolean {
  try {
    return new Decimal(a).equals(new Decimal(b));
  } catch {
    return a === b;
  }
}

/** Relative closeness check used where the two engines legitimately differ in the last digits. */
export function closeNumber(a: Decimal, b: Decimal, relTol = "1e-15"): boolean {
  if (a.equals(b)) return true;
  const scale = Decimal.max(a.abs(), b.abs());
  if (scale.isZero()) return true;
  return a.minus(b).abs().div(scale).lte(relTol);
}

export function qToDecimal(q: Q, sig = 60): Decimal {
  return new Decimal(q.n.toString()).div(new Decimal(q.d.toString())).toSignificantDigits(sig);
}

export function checkClaim(result: ExactResult, claimed: unknown, tolerance?: unknown): void {
  if (claimed === undefined || claimed === null) return;
  const c = String(claimed).trim();
  const tol = tolerance === undefined ? "0" : toDecimalString(tolerance, "tolerance");
  let matches = false;
  let difference: string | undefined;
  try {
    const got = new Decimal(result.value);
    const want = new Decimal(c.replace(/[,\s]/g, ""));
    const diff = want.minus(got);
    difference = diff.toString();
    matches = diff.abs().lte(new Decimal(tol));
  } catch {
    matches = c === result.value;
  }
  result.claim = { claimed: c, matches, ...(difference !== undefined ? { difference } : {}) };
}

export function finish(partial: Omit<ExactResult, "warnings" | "engines"> & { warnings?: string[]; engines: EngineInfo }): ExactResult {
  if (!partial.engines.agree) {
    throw new ExactError(
      `The two independent engines disagree (${partial.engines.primary}=${partial.engines.primaryValue} vs ${partial.engines.secondary}=${partial.engines.secondaryValue}). Refusing to return an answer.`,
      "engines_disagree",
      partial.engines
    );
  }
  return { ...partial, warnings: partial.warnings ?? [] };
}
