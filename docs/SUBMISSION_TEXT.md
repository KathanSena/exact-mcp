# Copy-paste text for the lablab form

**Title:** Exact MCP: arithmetic agents can't get wrong

**Track:** 02 Tools & Toolkits for AI Agents

**Tags:** MCP, TypeScript, Model Context Protocol, Vercel, decimal arithmetic, verification, tool use

**Short description (1-2 lines):**
An MCP server that gives agents exact answers for units, money, dates and finance. Every result is computed by two independent engines and the tool refuses to answer if they disagree.

**Long description:**
LLM agents handle small calculations by pattern, so they can be fluent and wrong: 1.005 rounds the wrong way, a three-way split loses a cent, January 31 plus a month lands in March. Exact MCP exposes four tools (convert, money, dates, finance) plus list_units. Each answer is computed twice: decimal.js at 80 digits, luxon and literal unit tables on one side, and BigInt rationals, derived unit definitions, integer day numbers and Intl time zones on the other. If the engines differ, the tool returns engines_disagree instead of a number. Every result includes a derivation and the rule applied, and any tool accepts a "claimed" value so an agent can audit an answer it already produced.
Evidence: 1,000 benchmark questions scored against independent Python ground truth (Fraction, datetime, zoneinfo): 1000/1000 correct. A plain float baseline scores 92.8% on the 584 questions it can attempt. A fuzz run of 78,000 random calls found and fixed a real weighted-split tie-break bug, and the final run had zero disagreements. We have not run live model accuracy numbers; the runner is in the repo.
Use it three ways: add the hosted /mcp URL to any MCP client, run it locally over stdio, or try the web playground.

**Architecture:** see docs/ARCHITECTURE.md (two-engine rule, claim audit, fault-injection test, fuzzing, Vercel deployment with a stateless Streamable HTTP /mcp endpoint).

**Links to fill in:** GitHub repo, demo URL (Vercel), video (Exact-MCP-demo.mp4), cover (docs/assets/cover.png), deck (exported from the Slides artifact).
