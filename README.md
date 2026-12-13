# Exact MCP

**Agents estimate. This computes.**

An MCP server that gives AI agents exact answers for the arithmetic they routinely get wrong: **units, money, dates and finance**. Every answer is computed by **two independent engines**. If they disagree, the tool returns an error instead of a number. Every answer comes with a derivation and the rule it applied.

![cover](docs/assets/cover.png)

Built for **AGENT STACK 48** (Track: Tools & Toolkits for AI Agents).

## Why

Models are good at deciding *what* to calculate and unreliable at calculating it. Plain floating-point code fails in different ways: `1.005` rounds to `1.00`, a three-way split of `100.00` loses a cent, `Jan 31 + 1 month` becomes `Mar 3` in JavaScript, and "10 business days" depends on a holiday list nobody passed in. These are quiet errors in invoices, deadlines, loan terms and dosage-style unit conversions. Exact MCP prevents them at the source instead of checking afterwards.

## What it does

| Tool | Operations |
|---|---|
| `convert` | ~70 units across length, mass, volume, area, time, speed, data, energy, pressure and temperature (affine, via kelvin) |
| `money` | line total, apply percent, tax exclusive/inclusive, stacked discounts (round each step or once), sums, **fair splits that always add up**; 40 ISO currencies with correct minor units (JPY 0, KWD 3); all seven rounding modes |
| `dates` | add business days (custom weekends, holiday lists), business days between, calendar add with month-end clamping, days between, weekday, **time-zone conversion with DST handling and gap/ambiguity warnings** |
| `finance` | percent change, percent of, compound interest, effective annual rate, loan payment, remaining balance (exact powers, no float drift) |
| `list_units` | every supported unit by kind |

Every call returns the value, the working (`steps`), the `rule` applied, `warnings`, and the engine report. Pass `claimed` to **audit** an answer an agent already produced: the result says whether it matches and by how much.

```jsonc
// finance { operation: "loan_payment", principal: "200000", annual_rate_percent: "6", months: 360 }
{
  "value": "1199.10",
  "steps": ["monthly rate i = 6% / 12 = 0.005", "payment = P x i x (1+i)^n / ((1+i)^n - 1), n = 360", "payment = 1199.1010503055... -> 1199.10"],
  "rule": "Standard fixed-rate amortising loan, monthly compounding (rate/12), payments at period end. Totals use the unrounded payment.",
  "engines": { "primary": "decimal.js (80 digits)", "secondary": "BigInt rationals (exact)", "agree": true }
}
```

## The two-engine rule

| | Primary engine | Secondary engine |
|---|---|---|
| Numbers | `decimal.js`, 80 digits | exact `BigInt` rationals (written from scratch, `src/engines/rational.ts`) |
| Units | literal decimal factors | factors *derived* from defining relationships (1 mi = 1760 yd, 1 yd = 3 ft, 1 ft = 12 in, 1 in = 0.0254 m; 1 US gal = 231 in^3) |
| Rounding | decimal.js modes | own integer rounding for all 7 modes |
| Calendar | luxon | integer day-number arithmetic (Hinnant) |
| Time zones | luxon | `Intl.DateTimeFormat` offsets |

A typo in either unit table, a rounding bug, or a calendar edge case makes the engines disagree. The tool then **refuses**: `engines_disagree`, with both values. There is a test that corrupts one unit's definition and proves the tool refuses (`test/exact.test.ts`), and a test that checks the engines agree on every unit pair.

## Benchmark

1,000 questions across units (200), money (250), dates (250) and finance (300). Ground truth comes from an **independent Python implementation** (`bench/generate.py`, `Fraction`/`datetime`/`zoneinfo`), not from this code. Each question states its conventions (rounding rule, business-day rule) so there is exactly one right answer.

![results](docs/assets/results.png)

| Solver | Overall | units | money | dates | finance |
|---|---|---|---|---|---|
| **Exact MCP** | **100.0% (1000/1000)** | 200/200 | 250/250 | 250/250 | 300/300 |
| Naive float one-liners (plain JS `Number`, `toFixed`, `Date`) | 92.8% (542/584 attempted) | n/a | 222/250 | 72/84 | 248/250 |

The float baseline is **not an LLM** and only covers questions a short float one-liner can attempt (584 of 1,000). It fails exactly where conventions matter: penny rounding, splits that must sum, and month-end dates.

### Run it against your own model

The model columns are produced by the runner, not hard-coded. Add them with your API key:

```bash
export ANTHROPIC_API_KEY=...            # optional: EXACT_BENCH_MODEL=<model id>
npm run bench:llm                        # model alone vs model + Exact MCP, then rebuilds RESULTS.md and the chart
```

`llm` asks each question with no tools. `llm_tool` lets the model call the four tools and scores its final answer. (The runner was verified against a mock API; I have not published live model numbers in this repo because none were run.)

### Fuzzing found a real bug

`npm run fuzz` throws 78,000 random inputs (all rounding modes, all four currencies' minor units, weighted splits, DST zones, business-day ranges) at both engines. An earlier version disagreed on 24 weighted splits: the primary engine broke ties between equal fractional remainders using rounded quotients. The exact engine was right, the tool would have refused to answer, and the disagreement exposed the bug. The primary now compares remainders exactly and the regression is in the test suite. Current run: 78,000 calls, 0 disagreements, 0 unexpected errors.

## Quick start

```bash
npm install
npm test                 # 22 tests: engines, every unit pair, DST, fault injection, MCP over stdio
npm run playground       # http://localhost:8787  live challenge page
npm run bench            # engines + float baseline on all 1,000 questions
npm run fuzz             # 78,000 random calls; any engine disagreement is reported
```

Use as an MCP server (Claude Desktop, Claude Code, or any MCP client):

```json
{ "mcpServers": { "exact": { "command": "npx", "args": ["tsx", "/path/to/exact-mcp/src/index.ts"] } } }
```

or after `npm run build`: `{ "command": "node", "args": ["/path/to/exact-mcp/dist/index.js"] }`.

CLI: `npx tsx src/index.ts finance '{"operation":"loan_payment","principal":"200000","annual_rate_percent":"6","months":360}'`

### The live playground

`npm run playground` serves a page where anyone can type arguments, run them, see the derivation and the engine agreement, **audit a claimed answer**, and compare against what a typical floating-point one-liner produces.

## Design decisions

- **Strings in, strings out.** Numbers are accepted as strings so `"1.005"` is never silently a binary double. Results are decimal strings.
- **Conventions are explicit and returned.** Business days: start is day 0, weekends and listed holidays skipped. Holidays are supplied by the caller; the tool never guesses a national calendar.
- **Refuse over guess.** Undefined maths (percent change from zero), unknown units, mixed dimensions and engine disagreement are errors with a reason.
- **Honest warnings.** A local time that falls in a daylight-saving gap is flagged, not silently shifted.

## Limitations

- The engines are independent implementations by the same authors working from the same public definitions; independence guards against bugs and typos, not against a wrong shared definition.
- Loans assume fixed rate, monthly compounding (rate/12), payments in arrears. Day-count conventions (30/360, actual/365) are not implemented.
- Compounding uses whole periods; fractional exponents are rejected.
- Time-zone results depend on the tz database bundled with the Node runtime.
- No currency conversion (exchange rates are data, not maths).
- Tax rules and holiday calendars are inputs, not built in.

## Repository map

```
src/engines/rational.ts   exact BigInt rationals + 7 rounding modes (secondary engine)
src/tools/                convert, money, dates, finance (each runs both engines)
src/server.ts             MCP tool registration (zod schemas)
src/playground.ts         live web page and JSON API
src/naive.ts              float baseline used in the playground and benchmark
bench/                    generator, runner, scorer, report, questions.jsonl, RESULTS.md
test/                     engine, DST, fault-injection and MCP-over-stdio tests
docs/                     architecture, demo script, submission checklist, images
```

License: MIT

## Hosted endpoint

When deployed to Vercel, `POST /mcp` is a stateless Streamable HTTP MCP server. Add `https://<your-app>.vercel.app/mcp` as a remote MCP server in any compatible client. The web playground is served at `/`, and `POST /api/<tool>` returns the result plus the float baseline.
