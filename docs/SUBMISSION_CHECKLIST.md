# Submission checklist: Exact MCP

Event: AGENT STACK 48 - AI Agents & Tools Hackathon (lablab.build)
Track: Track 2 - Tools & Toolkits for AI Agents
Deadline: Dec 13, 2026 16:00 GMT (aim for 15:00)

- [x] Project title and clear description (README)
- [x] Working MCP server (4 tools) + CLI + playground
- [ ] Track selected: Track 2 - Tools & Toolkits for AI Agents
- [ ] Technology and category tags (suggest: MCP, TypeScript, Node.js, decimal.js, luxon, Vitest, Python)
- [x] Architecture write-up -> docs/ARCHITECTURE.md
- [ ] Public GitHub repository
- [ ] Demo or application URL
- [ ] Recorded demo video (script in docs/DEMO.md)  <-- YOU MUST RECORD THIS
- [x] Cover image -> docs/assets/cover.png
- [ ] Pitch deck
- [ ] Tool entries: show an agent calling it (MCP client screenshot or recording)

Only build inside the official 48-hour window (Dec 11 16:00 UTC to Dec 13 16:00 GMT).

## Still to do by hand
- Push to a PUBLIC GitHub repo and paste the URL.
- Record the 90-second demo video.
- Pitch deck (3-5 slides: problem, how it works, benchmark chart, demo, limitations).
- Optional: run `npm run bench:llm` with your API key and add the model rows to the README.
- Host the playground (e.g. any Node host) for the demo URL, or submit the repo URL plus video.

## Remote MCP endpoint
Deployed on Vercel, `POST /mcp` is a stateless Streamable HTTP MCP server. Add `https://<your-app>.vercel.app/mcp` to any MCP client.
