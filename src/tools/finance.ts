import { powFast } from "../engines/rational.js";
import { Decimal, Q, ExactError, dec, rat, roundMode, decimals, decFixed, finish, checkClaim, sameNumber, type ExactResult } from "../core.js";

export interface FinanceArgs {
  operation: "percent_change" | "percent_of" | "compound" | "loan_payment" | "effective_annual_rate" | "remaining_balance";
  old_value?: unknown;
  new_value?: unknown;
  percent?: unknown;
  base?: unknown;
  principal?: unknown;
  annual_rate_percent?: unknown;
  periods_per_year?: unknown;
  years?: unknown;
  months?: unknown;
  after_payments?: unknown;
  decimals?: unknown;
  rounding?: unknown;
  claimed?: unknown;
  tolerance?: unknown;
}

function posInt(v: unknown, name: string, max = 12000): number {
  if (typeof v === "string" && /^\d+$/.test(v)) v = Number(v);
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max) throw new ExactError(`${name} must be an integer between 1 and ${max}`);
  return v as number;
}

/** (1+r)^n for integer n, exact, in decimal.js (no float). */
function powInt(base: Decimal, n: number): Decimal {
  return base.pow(n);
}

export function finance(args: FinanceArgs): ExactResult {
  const dp = decimals(args.decimals, 2);
  const mode = roundMode(args.rounding);
  const steps: string[] = [];
  const details: Record<string, string> = {};
  let primary = "";
  let secondary = "";
  let rule = "";
  let unit: string | undefined;

  switch (args.operation) {
    case "percent_change": {
      const o = dec(args.old_value, "old_value");
      const n = dec(args.new_value, "new_value");
      if (o.isZero()) throw new ExactError("old_value must not be zero: a percentage change from zero is undefined");
      const oQ = rat(args.old_value, "old_value");
      const nQ = rat(args.new_value, "new_value");
      const p = n.minus(o).div(o.abs()).times(100);
      primary = decFixed(p, dp, mode);
      secondary = nQ.sub(oQ).div(oQ.abs()).mul(Q.of(100)).toFixed(dp, mode);
      steps.push(`change = ${args.new_value} - ${args.old_value} = ${n.minus(o).toString()}`);
      steps.push(`percent change = change / |${args.old_value}| x 100 = ${p.toSignificantDigits(20).toString()}%`);
      unit = "%";
      rule = "Percent change = (new - old) / |old| x 100.";
      break;
    }
    case "percent_of": {
      const p = dec(args.percent, "percent");
      const b = dec(args.base, "base");
      const pQ = rat(args.percent, "percent");
      const bQ = rat(args.base, "base");
      const r = p.div(100).times(b);
      primary = decFixed(r, dp, mode);
      secondary = pQ.div(Q.of(100)).mul(bQ).toFixed(dp, mode);
      steps.push(`${args.percent}% of ${args.base} = ${args.percent}/100 x ${args.base} = ${r.toString()}`);
      rule = "Percent of a base = percent / 100 x base.";
      break;
    }
    case "compound": {
      const P = dec(args.principal, "principal");
      const r = dec(args.annual_rate_percent, "annual_rate_percent");
      const PQ = rat(args.principal, "principal");
      const rQ = rat(args.annual_rate_percent, "annual_rate_percent");
      const m = posInt(args.periods_per_year, "periods_per_year", 366);
      const years = dec(args.years, "years");
      const nD = years.times(m);
      if (!nD.isInteger() || nD.gt(12000) || nD.lt(1)) throw new ExactError("years x periods_per_year must be a whole number of periods (1 to 12000)");
      const n = nD.toNumber();
      const i = r.div(100).div(m);
      const iQ = rQ.div(Q.of(100)).div(Q.of(m));
      const fv = P.times(powInt(new Decimal(1).plus(i), n));
      primary = decFixed(fv, dp, mode);
      secondary = PQ.mul(powFast(Q.of(1).add(iQ), n)).toFixed(dp, mode);
      details.interest_earned = decFixed(fv.minus(P), dp, mode);
      steps.push(`periodic rate i = ${args.annual_rate_percent}% / ${m} = ${i.toSignificantDigits(20).toString()}`);
      steps.push(`periods n = ${m} x ${args.years} = ${n}`);
      steps.push(`FV = P x (1 + i)^n = ${args.principal} x (1 + i)^${n} = ${fv.toSignificantDigits(25).toString()}`);
      rule = "Compound interest FV = P(1 + i)^n with a nominal annual rate and whole compounding periods (exact power, no floating point).";
      break;
    }
    case "effective_annual_rate": {
      const r = dec(args.annual_rate_percent, "annual_rate_percent");
      const rQ = rat(args.annual_rate_percent, "annual_rate_percent");
      const m = posInt(args.periods_per_year, "periods_per_year", 366);
      const e = powInt(new Decimal(1).plus(r.div(100).div(m)), m).minus(1).times(100);
      primary = decFixed(e, dp, mode);
      secondary = powFast(Q.of(1).add(rQ.div(Q.of(100)).div(Q.of(m))), m).sub(Q.of(1)).mul(Q.of(100)).toFixed(dp, mode);
      steps.push(`EAR = (1 + ${args.annual_rate_percent}%/${m})^${m} - 1 = ${e.div(100).toSignificantDigits(20).toString()}`);
      unit = "%";
      rule = "Effective annual rate = (1 + nominal/m)^m - 1.";
      break;
    }
    case "loan_payment":
    case "remaining_balance": {
      const P = dec(args.principal, "principal");
      const r = dec(args.annual_rate_percent, "annual_rate_percent");
      const PQ = rat(args.principal, "principal");
      const rQ = rat(args.annual_rate_percent, "annual_rate_percent");
      const n = posInt(args.months, "months", 1200);
      const i = r.div(100).div(12);
      const iQ = rQ.div(Q.of(100)).div(Q.of(12));
      const pay = i.isZero() ? P.div(n) : P.times(i).times(powInt(new Decimal(1).plus(i), n)).div(powInt(new Decimal(1).plus(i), n).minus(1));
      const payQ = iQ.isZero()
        ? PQ.div(Q.of(n))
        : PQ.mul(iQ).mul(powFast(Q.of(1).add(iQ), n)).div(powFast(Q.of(1).add(iQ), n).sub(Q.of(1)));
      steps.push(`monthly rate i = ${args.annual_rate_percent}% / 12 = ${i.toSignificantDigits(20).toString()}`);
      steps.push(`payment = P x i x (1+i)^n / ((1+i)^n - 1), n = ${n}`);
      if (args.operation === "loan_payment") {
        primary = decFixed(pay, dp, mode);
        secondary = payQ.toFixed(dp, mode);
        const total = pay.times(n);
        details.total_paid_exact = decFixed(total, dp, mode);
        details.total_interest_exact = decFixed(total.minus(P), dp, mode);
        details.payment_exact = pay.toSignificantDigits(20).toString();
        steps.push(`payment = ${pay.toSignificantDigits(20).toString()} -> ${primary}`);
        rule = "Standard fixed-rate amortising loan, monthly compounding (rate/12), payments at period end. Totals use the unrounded payment.";
      } else {
        const k = posInt(args.after_payments, "after_payments", n);
        const bal = P.times(powInt(new Decimal(1).plus(i), k)).minus(pay.times(powInt(new Decimal(1).plus(i), k).minus(1)).div(i.isZero() ? 1 : i));
        const balQ = PQ.mul(powFast(Q.of(1).add(iQ), k)).sub(iQ.isZero() ? payQ.mul(Q.of(k)) : payQ.mul(powFast(Q.of(1).add(iQ), k).sub(Q.of(1))).div(iQ));
        const balFixed = i.isZero() ? P.minus(pay.times(k)) : bal;
        primary = decFixed(balFixed, dp, mode);
        secondary = balQ.toFixed(dp, mode);
        steps.push(`balance after ${k} payments = P(1+i)^${k} - pay x ((1+i)^${k} - 1)/i`);
        rule = "Outstanding balance on a fixed-rate amortising loan using the unrounded payment.";
      }
      break;
    }
    default:
      throw new ExactError(`unknown operation "${String((args as { operation?: string }).operation)}"`);
  }

  const result = finish({
    tool: "finance",
    operation: args.operation,
    value: primary,
    unit,
    details: Object.keys(details).length ? details : undefined,
    steps,
    rule,
    engines: { primary: "decimal.js (80 digits)", secondary: "BigInt rationals (exact)", primaryValue: primary, secondaryValue: secondary, agree: sameNumber(primary, secondary) },
  });
  checkClaim(result, args.claimed, args.tolerance);
  return result;
}
