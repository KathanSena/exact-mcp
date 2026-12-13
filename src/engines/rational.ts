// Exact rational arithmetic on BigInt. This is the SECONDARY engine's number type:
// it shares no code and no number representation with the primary decimal.js engine.

export type RoundMode =
  | "half_up" // ties away from zero (common in retail and tax)
  | "half_down" // ties toward zero
  | "half_even" // banker's rounding
  | "floor"
  | "ceil"
  | "down" // truncate toward zero
  | "up"; // away from zero

export const ROUND_MODES: RoundMode[] = ["half_up", "half_down", "half_even", "floor", "ceil", "down", "up"];

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function fdiv(n: bigint, d: bigint): bigint {
  // floor division, d > 0
  const q = n / d;
  return n % d !== 0n && n < 0n ? q - 1n : q;
}

export class Q {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error("division by zero");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }
  static of(x: bigint | number): Q {
    return new Q(BigInt(x), 1n);
  }
  /** Parse a plain decimal string such as "-12.340", "1e-3" or "4/3". */
  static parse(s: string): Q {
    s = s.trim();
    if (s.includes("/")) {
      const [a, b] = s.split("/");
      return Q.parse(a).div(Q.parse(b));
    }
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
    if (!m || (m[2] === "" && (m[3] ?? "") === "")) throw new Error(`not a number: "${s}"`);
    const sign = m[1] === "-" ? -1n : 1n;
    const intPart = m[2] || "0";
    const frac = m[3] ?? "";
    const exp = m[4] ? parseInt(m[4], 10) : 0;
    let num = BigInt(intPart + frac);
    let den = 10n ** BigInt(frac.length);
    if (exp > 0) num *= 10n ** BigInt(exp);
    else if (exp < 0) den *= 10n ** BigInt(-exp);
    return new Q(sign * num, den);
  }
  add(o: Q): Q {
    return new Q(this.n * o.d + o.n * this.d, this.d * o.d);
  }
  sub(o: Q): Q {
    return new Q(this.n * o.d - o.n * this.d, this.d * o.d);
  }
  mul(o: Q): Q {
    return new Q(this.n * o.n, this.d * o.d);
  }
  div(o: Q): Q {
    return new Q(this.n * o.d, this.d * o.n);
  }
  neg(): Q {
    return new Q(-this.n, this.d);
  }
  abs(): Q {
    return this.n < 0n ? this.neg() : this;
  }
  pow(k: number): Q {
    if (!Number.isInteger(k)) throw new Error("pow requires an integer exponent");
    if (k >= 0) return new Q(this.n ** BigInt(k), this.d ** BigInt(k));
    return new Q(this.d ** BigInt(-k), this.n ** BigInt(-k));
  }
  cmp(o: Q): number {
    const l = this.n * o.d;
    const r = o.n * this.d;
    return l < r ? -1 : l > r ? 1 : 0;
  }
  isZero(): boolean {
    return this.n === 0n;
  }
  sign(): number {
    return this.n < 0n ? -1 : this.n > 0n ? 1 : 0;
  }

  /** Round to an integer using the given mode. */
  roundInt(mode: RoundMode): bigint {
    const f = fdiv(this.n, this.d);
    const rem = this.n - f * this.d; // 0 <= rem < d
    if (rem === 0n) return f;
    const pos = this.n >= 0n;
    switch (mode) {
      case "floor":
        return f;
      case "ceil":
        return f + 1n;
      case "down":
        return pos ? f : f + 1n;
      case "up":
        return pos ? f + 1n : f;
      default: {
        const twice = rem * 2n;
        if (twice < this.d) return f;
        if (twice > this.d) return f + 1n;
        if (mode === "half_up") return pos ? f + 1n : f;
        if (mode === "half_down") return pos ? f : f + 1n;
        return f % 2n === 0n ? f : f + 1n; // half_even
      }
    }
  }

  /** Round to `dp` decimal places and return the exact scaled integer (value * 10^dp). */
  scaled(dp: number, mode: RoundMode): bigint {
    return this.mul(Q.of(10n ** BigInt(dp))).roundInt(mode);
  }

  /** Format as a decimal string rounded to dp places. */
  toFixed(dp: number, mode: RoundMode = "half_up"): string {
    return formatScaled(this.scaled(dp, mode), dp);
  }
}

export function formatScaled(scaled: bigint, dp: number): string {
  const neg = scaled < 0n;
  let s = (neg ? -scaled : scaled).toString();
  if (dp > 0) {
    s = s.padStart(dp + 1, "0");
    s = s.slice(0, s.length - dp) + "." + s.slice(s.length - dp);
  }
  return (neg && /[1-9]/.test(s) ? "-" : "") + s;
}

/**
 * x^n for the secondary engine. Small exponents are exact rationals. Large exponents (e.g. daily
 * compounding over decades) would create numbers with millions of digits, so they use BigInt
 * fixed-point arithmetic with 250 decimal digits and square-and-multiply; the accumulated error is
 * below n * 10^-249, far smaller than any rounding the tools apply.
 */
export function powFast(x: Q, n: number): Q {
  if (n <= 200) return x.pow(n);
  const D = 250n;
  const S = 10n ** D;
  const mul = (a: bigint, b: bigint) => (a * b + S / 2n) / S; // values are positive here
  if (x.sign() <= 0) return x.pow(n);
  let base = (x.n * S + x.d / 2n) / x.d;
  let result = S;
  let e = n;
  while (e > 0) {
    if (e & 1) result = mul(result, base);
    e >>= 1;
    if (e > 0) base = mul(base, base);
  }
  return new Q(result, S);
}
