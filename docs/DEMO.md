# Demo script: Exact MCP (about 90 seconds)

**Setup:** `npm run playground` open at localhost:8787; terminal with `npm run bench` ready; benchmark chart (`docs/assets/results.png`) on a second tab.

1. **Hook (10s)**: "Ask an agent to split 100 dollars three ways, add a month to January 31st, or round 1.005. Plain float code gets all three wrong. Agents guess. Exact MCP computes."
2. **Live challenge (30s)**: In the playground press the three examples: *1.005 x 1* (1.01 vs float 1.00), *Jan 31 + 1 month* (2027-02-28 vs JS Date 03-03), *split 100.00 three ways* (33.34 / 33.33 / 33.33). Then invite a judge: "Give me any calculation." Run it. Point at the derivation and "2 of 2 engines agree".
3. **Audit (10s)**: Type a wrong `claimed` value (for example `1199.00` on the 200,000 / 6% / 30-year loan). The page shows it is WRONG and by how much.
4. **Refuse over guess (15s)**: Show the fault-injection test: `npx vitest run -t "typo in one unit table"`. "I corrupted one digit in the mile. The engines disagreed and the tool refused instead of returning a wrong number."
5. **Evidence (15s)**: Show the chart: 1,000 questions, independent ground truth, Exact MCP 1000/1000. Say plainly that the float baseline covers 584 questions and scores 93%, failing on rounding, splits and month ends. (If you ran your model: show the model-alone vs model+tool bars.)
6. **Agent use (10s)**: Show the MCP config snippet and one tool call from an MCP client. "Four tools, any agent, no key needed."

**Do not claim** model-accuracy numbers you have not run. The runner is in `bench/run.ts`.
