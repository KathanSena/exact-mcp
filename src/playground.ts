import { createServer } from "node:http";
import { runToolSafe, EXAMPLES, TOOL_NAMES } from "./registry.js";
import { naive } from "./naive.js";

export const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Exact MCP playground</title>
<style>
:root{--bg:#0f1115;--card:#171a21;--ink:#e8ebf1;--mut:#9aa3b2;--ok:#3ecf8e;--bad:#ff6b6b;--acc:#7aa2ff;--line:#262b36}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:980px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:26px;margin:0 0 4px}p.sub{color:var(--mut);margin:0 0 22px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media(max-width:800px){.grid{grid-template-columns:1fr}}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px}
label{display:block;font-size:12px;color:var(--mut);margin:0 0 6px;text-transform:uppercase;letter-spacing:.06em}
select,textarea,input{width:100%;background:#0c0e12;color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:10px;font:13px ui-monospace,Menlo,Consolas,monospace}
textarea{min-height:190px;resize:vertical}
button{background:var(--acc);color:#0b1020;border:0;border-radius:8px;padding:10px 16px;font-weight:600;cursor:pointer}
button.ghost{background:transparent;color:var(--acc);border:1px solid var(--line);padding:6px 10px;font-weight:500;font-size:12px;margin:0 6px 6px 0}
.row{display:flex;gap:10px;align-items:end;margin-top:12px}.row>div{flex:1}
.big{font-size:34px;font-weight:700;letter-spacing:-.5px;word-break:break-all}
.pill{display:inline-block;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600}
.ok{background:#12372a;color:var(--ok)}.bad{background:#3a1c1c;color:var(--bad)}
ol{margin:8px 0 0 18px;padding:0;color:#cfd5e1;font-size:13px}code{font-family:ui-monospace,Menlo,Consolas,monospace}
.cmp{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.cmp div{border:1px solid var(--line);border-radius:10px;padding:10px}.cmp small{color:var(--mut);display:block}
.mut{color:var(--mut);font-size:13px}
</style></head><body><main>
<h1>Exact MCP <span class="mut" style="font-size:15px">live playground</span></h1>
<p class="sub">Exact answers for units, money, dates and finance. Every result is computed by two independent engines; if they disagree, you get an error instead of a number.</p>
<div class="grid">
 <div class="card">
  <label>Tool</label><select id="tool">${TOOL_NAMES.map((t) => `<option>${t}</option>`).join("")}</select>
  <label style="margin-top:12px">Try an example</label><div id="ex"></div>
  <label style="margin-top:6px">Arguments (JSON)</label><textarea id="args" spellcheck="false"></textarea>
  <div class="row"><div><label>Audit a claimed answer (optional)</label><input id="claimed" placeholder="e.g. 1199.10"></div><button id="run">Run</button></div>
 </div>
 <div class="card" id="out"><span class="mut">Pick an example or write your own arguments, then press Run.</span></div>
</div></main>
<script>
const EX=${JSON.stringify(EXAMPLES)};
const $=s=>document.querySelector(s);
function esc(s){return String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}
function renderEx(){const t=$('#tool').value;$('#ex').innerHTML='';EX[t].forEach(e=>{const b=document.createElement('button');b.className='ghost';b.textContent=e.title;b.onclick=()=>{$('#args').value=JSON.stringify(e.args,null,2);run()};$('#ex').appendChild(b)});$('#args').value=JSON.stringify(EX[t][0].args,null,2)}
$('#tool').onchange=renderEx;renderEx();
async function run(){
  let args;try{args=JSON.parse($('#args').value)}catch(e){$('#out').innerHTML='<span class="pill bad">Invalid JSON</span> '+esc(e.message);return}
  const c=$('#claimed').value.trim();if(c)args.claimed=c;
  const r=await fetch('/api/'+$('#tool').value,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)});
  const j=await r.json();let h='';
  if(!j.ok){h='<span class="pill bad">Refused</span><p>'+esc(j.error)+'</p>'}
  else{const x=j.result;
    h='<div class="mut">'+esc(x.tool+' / '+x.operation)+'</div><div class="big">'+esc(x.value)+' <span class="mut" style="font-size:16px">'+esc(x.unit||'')+'</span></div>';
    h+='<p><span class="pill '+(x.engines.agree?'ok':'bad')+'">'+(x.engines.agree?'2 of 2 engines agree':'ENGINES DISAGREE')+'</span> <span class="mut">'+esc(x.engines.primary+' vs '+x.engines.secondary)+'</span></p>';
    if(x.claim)h+='<p><span class="pill '+(x.claim.matches?'ok':'bad')+'">claimed '+esc(x.claim.claimed)+(x.claim.matches?' is correct':' is WRONG')+'</span>'+(x.claim.difference&&!x.claim.matches?' <span class="mut">off by '+esc(x.claim.difference)+'</span>':'')+'</p>';
    if(x.details)h+='<p class="mut">'+Object.entries(x.details).map(([k,v])=>esc(k)+': <code>'+esc(v)+'</code>').join(' &nbsp; ')+'</p>';
    h+='<ol>'+x.steps.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>';
    if(x.rule)h+='<p class="mut"><b>Rule:</b> '+esc(x.rule)+'</p>';
    if(x.warnings&&x.warnings.length)h+='<p><span class="pill bad">warning</span> '+x.warnings.map(esc).join(' ')+'</p>';
    if(j.naive!==null){const same=j.naive===x.value;h+='<div class="cmp"><div><small>Exact MCP</small><b>'+esc(x.value)+'</b></div><div><small>Typical floating-point one-liner</small><b style="color:'+(same?'inherit':'var(--bad)')+'">'+esc(j.naive)+'</b>'+(same?'':' <span class="pill bad">differs</span>')+'</div></div>'}
  }
  $('#out').innerHTML=h}
$('#run').onclick=run;
</script></body></html>`;

export function startPlayground(port: number) {
  const server = createServer((req, res) => {
    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(PAGE);
      return;
    }
    const m = /^\/api\/(\w+)$/.exec(req.url ?? "");
    if (req.method === "POST" && m && (TOOL_NAMES as string[]).includes(m[1])) {
      let body = "";
      req.on("data", (c) => {
        body += c;
        if (body.length > 100_000) req.destroy();
      });
      req.on("end", () => {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(body || "{}");
        } catch {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "body must be JSON", code: "bad_input" }));
          return;
        }
        const r = runToolSafe(m[1], args);
        const claimless = { ...args };
        delete claimless.claimed;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ...r, naive: naive(m[1], claimless) }));
      });
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
  server.listen(port, () => console.error(`Exact MCP playground: http://localhost:${port}`));
  return server;
}
