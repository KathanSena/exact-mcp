# Architecture: Exact MCP

## Problem
LLM agents delegate arithmetic to themselves or to throwaway scripts. Both produce quiet errors in conventions: rounding, splits, month ends, business days, time zones, unit definitions.

## Design
```
 agent (any MCP client)
        |  tools/call  (JSON args; numbers as strings)
        v
  src/server.ts  --zod-->  src/registry.ts  runTool(name, args)
        |
        +--> convert  (units.ts)    primary: decimal literal factors      | secondary: derived exact rationals
        +--> money    (money.ts)    primary: decimal.js                   | secondary: BigInt rationals
        +--> finance  (finance.ts)  primary: decimal.js (80 digits)       | secondary: BigInt rationals
        +--> dates    (dates.ts)    primary: luxon                        | secondary: day numbers + Intl
                         |
                         v
                 core.finish(): engines agree? -> result {value, steps, rule, warnings, engines, claim?}
                                          no   -> ExactError(engines_disagree) -> MCP isError
```

### Why two engines
Independent code paths turn "probably right" into "agreed twice or refused". The failure modes they catch:
- table typos (unit factors, currency exponents),
- rounding-mode bugs (tie behaviour for negatives, half-even),
- calendar edge cases (leap years, month-end clamp, week arithmetic),
- DST handling (primary: luxon; secondary: Intl offsets; gap and ambiguity are surfaced as warnings).

### Number handling
- Inputs are validated as numeric strings (`toDecimalString`); JS numbers are stringified, never used for arithmetic.
- The secondary engine (`Q`, BigInt numerator/denominator) is exact for +, -, x, /, integer powers; rounding is done once, at the end, on the exact value.
- Money rounds to the currency's ISO 4217 minor unit; `split` uses largest-remainder on whole minor units so shares always sum to the total.

### Auditing claims
Any tool accepts `claimed`. The result carries `{claimed, matches, difference}` so an orchestrator can check another agent's number without re-deriving it.

### Surfaces
- MCP over stdio (`src/index.ts`, `src/server.ts`).
- CLI (`exact-mcp <tool> '<json>'`).
- HTTP playground (`src/playground.ts`): `POST /api/<tool>` returns the result plus the naive float answer for comparison.

## Verification
- 22 tests: rounding modes, every unit pair across all dimensions (engines must agree), DST cases, month-end clamping, split sums, fault injection (a corrupted unit makes the tool refuse), MCP client over stdio.
- Fuzzing (`bench/fuzz.ts`): 78,000 random calls, engines must agree; it found and fixed a split tie-break bug.
- 1,000-question benchmark with independent Python ground truth (`bench/`).

## Using sandboxes and discovery
The engines are pure and deterministic, so they run safely anywhere. For deployments that execute the server on behalf of untrusted agents, run it inside an isolated sandbox (for example Sandcovery or BoxLite). The server can also be published to an agent/tool index such as Wellknown. Neither is required, and neither is implemented in this repo.
