import { runToolSafe, TOOL_NAMES } from "../dist/registry.js";
import { naive } from "../dist/naive.js";

export default function handler(req, res) {
  const name = String(req.query.tool || "");
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only", code: "bad_input" });
  if (!TOOL_NAMES.includes(name)) return res.status(404).json({ ok: false, error: "unknown tool", code: "bad_input" });
  const args = typeof req.body === "object" && req.body ? req.body : {};
  const r = runToolSafe(name, args);
  const rest = { ...args };
  delete rest.claimed;
  res.status(200).json({ ...r, naive: naive(name, rest) });
}
