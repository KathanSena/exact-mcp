import { Decimal } from "decimal.js";

export interface Q {
  id: string; category: string; tool: string; args: Record<string, unknown>; question: string; truth: string;
  kind: "number_rel" | "string_num" | "list_num" | "string" | "instant";
}

const NUM = /-?\d[\d,]*(?:\.\d+)?(?:[eE][+-]?\d+)?|-?\.\d+/g;

/** Pull the model's final answer out of free text. Lenient on formatting, strict on value. */
export function extract(kind: Q["kind"], text: string): string {
  const t = text.trim();
  if (kind === "string") {
    const iso = /\d{4}-\d{2}-\d{2}/.exec(t);
    if (iso) return iso[0];
    const day = /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)/i.exec(t);
    return day ? day[1][0].toUpperCase() + day[1].slice(1).toLowerCase() : t;
  }
  if (kind === "instant") {
    const m = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?\s*(?:Z|[+-]\d{2}:?\d{2})?/.exec(t);
    return m ? m[0].trim() : t;
  }
  if (kind === "list_num") return (t.match(NUM) ?? []).map((x) => x.replace(/,/g, "")).join(",");
  const all = (t.match(NUM) ?? []).map((x) => x.replace(/,/g, ""));
  return all.length ? all[all.length - 1] : t; // models often restate inputs first; the last number is the answer
}

export function isCorrect(q: Q, got: string | null | undefined): boolean {
  if (got === null || got === undefined || got === "") return false;
  try {
    switch (q.kind) {
      case "number_rel": {
        const g = new Decimal(got), t = new Decimal(q.truth);
        if (t.isZero()) return g.abs().lte("1e-9");
        return g.minus(t).abs().div(t.abs()).lte("1e-9");
      }
      case "string_num":
        return new Decimal(got).equals(new Decimal(q.truth));
      case "list_num": {
        const a = got.split(","), b = q.truth.split(",");
        return a.length === b.length && a.every((x, i) => new Decimal(x).equals(new Decimal(b[i])));
      }
      case "instant": {
        const norm = (s: string) => s.replace(" ", "T").replace(/([+-]\d{2})(\d{2})$/, "$1:$2").replace(/Z$/, "+00:00").replace(/T(\d{2}:\d{2})(?=[+\-Z])/, "T$1:00");
        const a = Date.parse(norm(got)), b = Date.parse(norm(q.truth));
        return Number.isFinite(a) && a === b;
      }
      default:
        return got.trim() === q.truth;
    }
  } catch {
    return false;
  }
}
