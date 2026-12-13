# Exact MCP

An MCP server that gives agents deterministic answers for what models get wrong: unit-aware math, currency and rounding rules, business-day and time-zone date math, percentages and compound interest. Every result includes a derivation trace.

**Track:** Tools & Toolkits for AI Agents (AGENT STACK 48)

## Planned tools
- `convert` unit-aware conversion and arithmetic
- `money` currency math with explicit rounding rules
- `dates` business-day, time-zone and interval math
- `finance` percentages, compound interest, amortisation
- every tool returns `{ value, unit, steps[] }`

## Benchmark
`bench/` holds ~200 realistic questions. Run with and without the server and compare error rates (`npm run bench`). Publish the results here.

## Status
Scaffold only. See `docs/SUBMISSION_CHECKLIST.md`.
