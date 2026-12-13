import { Decimal, Q, ExactError, dec, rat, roundMode, decFixed, finish, checkClaim, sameNumber, type ExactResult, type RoundMode } from "../core.js";
import { formatScaled } from "../engines/rational.js";

/** ISO 4217 minor-unit exponents (decimal places). */
const MINOR: Record<string, number> = {
  USD: 2, EUR: 2, GBP: 2, CAD: 2, AUD: 2, NZD: 2, CHF: 2, CNY: 2, INR: 2, MXN: 2, BRL: 2, ZAR: 2, SEK: 2, NOK: 2, DKK: 2,
  PLN: 2, SGD: 2, HKD: 2, AED: 2, SAR: 2, TRY: 2, ILS: 2, THB: 2, MYR: 2, PHP: 2, NGN: 2, KES: 2, UGX: 0, EGP: 2,
  JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, HUF: 2, XOF: 0, XAF: 0, RWF: 0,
  KWD: 3, BHD: 3, OMR: 3, JOD: 3, TND: 3,
};

export function minorUnits(cur: unknown): { code: string; dp: number } {
  if (typeof cur !== "string") throw new ExactError("currency must be an ISO 4217 code such as USD");
  const code = cur.trim().toUpperCase();
  if (!(code in MINOR)) throw new ExactError(`unsupported currency "${cur}". Supported: ${Object.keys(MINOR).join(", ")}`);
  return { code, dp: MINOR[code] };
}

export interface MoneyArgs {
  operation: "line_total" | "apply_percent" | "tax_exclusive" | "tax_inclusive" | "split" | "sum" | "discount_stack";
  currency: unknown;
  amount?: unknown;
  quantity?: unknown;
  unit_price?: unknown;
  percent?: unknown;
  /** list of percentages for discount_stack, or weights for split, or amounts for sum */
  values?: unknown;
  parts?: unknown;
  rounding?: unknown;
  /** when true, round each intermediate step to minor units (how many invoices actually work) */
  round_each_step?: unknown;
  claimed?: unknown;
  tolerance?: unknown;
}

function list(v: unknown, name: string): unknown[] {
  if (!Array.isArray(v) || v.length === 0) throw new ExactError(`${name} must be a non-empty array`);
  return v;
}

export function money(args: MoneyArgs): ExactResult {
  const { code, dp } = minorUnits(args.currency);
  const mode: RoundMode = roundMode(args.rounding);
  const eachStep = args.round_each_step === true;
  const steps: string[] = [];
  const details: Record<string, string> = {};
  let primary = "";
  let secondary = "";
  let rule = "";

  // helpers per engine
  const pR = (x: Decimal) => new Decimal(decFixed(x, dp, mode));
  const sR = (x: Q) => Q.parse(formatScaled(x.scaled(dp, mode), dp));

  switch (args.operation) {
    case "line_total": {
      const price = dec(args.unit_price, "unit_price");
      const qty = dec(args.quantity, "quantity");
      const priceQ = rat(args.unit_price, "unit_price");
      const qtyQ = rat(args.quantity, "quantity");
      const exactP = price.times(qty);
      primary = decFixed(exactP, dp, mode);
      secondary = priceQ.mul(qtyQ).toFixed(dp, mode);
      steps.push(`${args.unit_price} x ${args.quantity} = ${exactP.toString()} (exact)`);
      steps.push(`round to ${dp} decimal places (${mode}) = ${primary} ${code}`);
      rule = `Exact decimal product, rounded once to ${code}'s ${dp} minor-unit places using ${mode}.`;
      break;
    }
    case "apply_percent": {
      // amount * (1 + percent/100); negative percent = discount
      const a = dec(args.amount, "amount");
      const p = dec(args.percent, "percent");
      const aQ = rat(args.amount, "amount");
      const pQ = rat(args.percent, "percent");
      const exactP = a.times(new Decimal(1).plus(p.div(100)));
      primary = decFixed(exactP, dp, mode);
      secondary = aQ.mul(Q.of(1).add(pQ.div(Q.of(100)))).toFixed(dp, mode);
      steps.push(`${args.amount} x (1 + ${args.percent}/100) = ${exactP.toString()}`);
      steps.push(`round (${mode}) = ${primary} ${code}`);
      rule = "Percentage change applied to the exact amount; a negative percent is a discount.";
      break;
    }
    case "tax_exclusive": {
      // net amount + tax at rate => gross
      const net = dec(args.amount, "amount");
      const r = dec(args.percent, "percent");
      const netQ = rat(args.amount, "amount");
      const rQ = rat(args.percent, "percent");
      const taxP = net.times(r).div(100);
      const taxPr = decFixed(taxP, dp, mode);
      const grossP = net.plus(new Decimal(taxPr));
      primary = decFixed(grossP, dp, mode);
      const taxS = netQ.mul(rQ).div(Q.of(100)).toFixed(dp, mode);
      secondary = netQ.add(Q.parse(taxS)).toFixed(dp, mode);
      details.tax = taxPr;
      details.net = net.toString();
      steps.push(`tax = ${args.amount} x ${args.percent}% = ${taxP.toString()} -> ${taxPr} (${mode})`);
      steps.push(`gross = net + tax = ${primary} ${code}`);
      rule = "Tax computed on the net amount and rounded to minor units, then added (per-invoice rounding).";
      break;
    }
    case "tax_inclusive": {
      // gross includes tax at rate => net and tax
      const gross = dec(args.amount, "amount");
      const r = dec(args.percent, "percent");
      const grossQ = rat(args.amount, "amount");
      const rQ = rat(args.percent, "percent");
      const netP = gross.div(new Decimal(1).plus(r.div(100)));
      const netPr = decFixed(netP, dp, mode);
      const taxPr = decFixed(gross.minus(new Decimal(netPr)), dp, mode);
      primary = netPr;
      const netS = grossQ.div(Q.of(1).add(rQ.div(Q.of(100)))).toFixed(dp, mode);
      secondary = netS;
      details.tax = taxPr;
      details.gross = gross.toString();
      steps.push(`net = ${args.amount} / (1 + ${args.percent}/100) = ${netP.toSignificantDigits(20).toString()} -> ${netPr} (${mode})`);
      steps.push(`tax = gross - net = ${taxPr}`);
      rule = "Net = gross / (1 + rate); tax is the remainder so that net + tax equals the gross exactly.";
      break;
    }
    case "sum": {
      const vals = list(args.values, "values");
      let acc = new Decimal(0);
      let accQ = Q.of(0);
      vals.forEach((v, i) => {
        acc = acc.plus(dec(v, `values[${i}]`));
        accQ = accQ.add(rat(v, `values[${i}]`));
      });
      primary = decFixed(acc, dp, mode);
      secondary = accQ.toFixed(dp, mode);
      steps.push(`sum of ${vals.length} exact values = ${acc.toString()}`);
      steps.push(`round (${mode}) = ${primary} ${code}`);
      rule = "Exact sum; rounded once at the end (no accumulated binary floating-point error).";
      break;
    }
    case "discount_stack": {
      const a = dec(args.amount, "amount");
      const aQ = rat(args.amount, "amount");
      const pcts = list(args.values, "values");
      let cur = a;
      let curQ = aQ;
      pcts.forEach((p, i) => {
        const d = dec(p, `values[${i}]`);
        const dQ = rat(p, `values[${i}]`);
        cur = cur.times(new Decimal(1).minus(d.div(100)));
        curQ = curQ.mul(Q.of(1).sub(dQ.div(Q.of(100))));
        if (eachStep) {
          cur = pR(cur);
          curQ = sR(curQ);
        }
        steps.push(`after ${p}% off: ${eachStep ? cur.toFixed(dp) : cur.toString()}`);
      });
      primary = decFixed(cur, dp, mode);
      secondary = curQ.toFixed(dp, mode);
      const combined = new Decimal(1).minus(pcts.reduce<Decimal>((acc, p, i) => acc.times(new Decimal(1).minus(dec(p, `values[${i}]`).div(100))), new Decimal(1)));
      details.effective_discount_percent = combined.times(100).toDecimalPlaces(6).toString();
      rule = `Stacked discounts multiply (they do not add). ${eachStep ? "Each step is rounded to minor units." : "Rounded once at the end."}`;
      break;
    }
    case "split": {
      // allocate `amount` into `parts` equal parts, or by `values` weights, summing exactly to the total
      const total = dec(args.amount, "amount");
      const totalQ = rat(args.amount, "amount");
      const scale = new Decimal(10).pow(dp);
      const totalMinorP = total.times(scale);
      const totalMinorQ = totalQ.mul(Q.of(10n ** BigInt(dp)));
      if (!totalMinorQ.d || totalMinorQ.d !== 1n) throw new ExactError(`amount has more than ${dp} decimal places for ${code}`);
      const weights: unknown[] = args.values !== undefined ? list(args.values, "values") : Array.from({ length: Number(args.parts) }, () => 1);
      if (args.values === undefined && !(Number.isInteger(args.parts) && (args.parts as number) >= 1 && (args.parts as number) <= 10000)) {
        throw new ExactError("parts must be an integer between 1 and 10000 (or pass values as weights)");
      }
      // primary: largest-remainder with decimal.js
      const wP = weights.map((w, i) => dec(w, `values[${i}]`));
      const sumW = wP.reduce((a, b) => a.plus(b), new Decimal(0));
      // exact: share_i = (total * w_i) / sumW. Compare remainders as exact integers-over-sumW, never as rounded quotients.
      const prod = wP.map((w) => totalMinorP.times(w));
      const rem = prod.map((x) => x.mod(sumW));
      const floors = prod.map((x, i) => x.minus(rem[i]).div(sumW));
      let left = totalMinorP.minus(floors.reduce((a, b) => a.plus(b), new Decimal(0))).toNumber();
      const order = rem.map((r, i) => ({ i, r })).sort((a, b) => b.r.cmp(a.r) || a.i - b.i);
      const outP = floors.map((f) => f);
      for (const o of order) {
        if (left <= 0) break;
        outP[o.i] = outP[o.i].plus(1);
        left--;
      }
      // secondary: same rule implemented on BigInt rationals
      const wQ = weights.map((w, i) => rat(w, `values[${i}]`));
      const sumWQ = wQ.reduce((a, b) => a.add(b), Q.of(0));
      const idealQ = wQ.map((w) => totalMinorQ.mul(w).div(sumWQ));
      const floorsQ = idealQ.map((x) => x.roundInt("floor"));
      let leftQ = totalMinorQ.roundInt("floor") - floorsQ.reduce((a, b) => a + b, 0n);
      const orderQ = idealQ
        .map((x, i) => ({ i, r: x.sub(Q.of(floorsQ[i])) }))
        .sort((a, b) => (a.r.cmp(b.r) !== 0 ? -a.r.cmp(b.r) : a.i - b.i));
      const outQ = [...floorsQ];
      for (const o of orderQ) {
        if (leftQ <= 0n) break;
        outQ[o.i] += 1n;
        leftQ -= 1n;
      }
      const fmtP = outP.map((m) => m.div(scale).toFixed(dp));
      const fmtQ = outQ.map((m) => formatScaled(m, dp));
      primary = fmtP.join(",");
      secondary = fmtQ.join(",");
      details.parts = primary;
      details.total = decFixed(total, dp, "half_up");
      steps.push(`work in whole minor units: ${totalMinorP.toString()} ${code} minor units`);
      steps.push(`give each share its floor, then hand the ${new Decimal(totalMinorP).minus(floors.reduce((a, b) => a.plus(b), new Decimal(0))).toString()} leftover unit(s) to the largest remainders`);
      steps.push(`shares: ${primary}`);
      rule = "Largest-remainder allocation: shares always sum to the total exactly; ties go to the earlier share.";
      break;
    }
    default:
      throw new ExactError(`unknown operation "${String((args as { operation?: string }).operation)}"`);
  }

  const agree = args.operation === "split" ? primary === secondary : sameNumber(primary, secondary);
  const result = finish({
    tool: "money",
    operation: args.operation,
    value: args.operation === "split" ? primary : primary,
    unit: code,
    details: Object.keys(details).length ? details : undefined,
    steps,
    rule,
    engines: { primary: "decimal.js", secondary: "BigInt rationals", primaryValue: primary, secondaryValue: secondary, agree },
  });
  if (args.operation !== "split") checkClaim(result, args.claimed, args.tolerance);
  return result;
}
