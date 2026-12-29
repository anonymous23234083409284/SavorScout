/* Venues whose article opens in the past tense or speaks of closing, moving or being replaced: a list to read, not a verdict.
 *   node wikipedia_closed.js WORK */
const S=require("path").resolve(process.argv[2]); const D=require(S+"/wiki.json"), J=require(S+"/join.json"); const P=new Set(require("../../data/parked.json").held.pages); const V=new Set(require("../../data/near-points.json").map(v=>v.s));
const by={}; for(const r of J) for(const q of r.wq||[]) (by[q]=by[q]||[]).push(r); const texts=Object.keys(D.text).length; const seen=new Set(); let n=0;
console.log("texts",texts,"titles",Object.values(D.title).filter(Boolean).length);
const MON="January|February|March|April|May|June|July|August|September|October|November|December";
const HARD=new RegExp(`\\b(defunct|closed permanently|permanently closed|demolished|ceased operations?|was razed|has been closed|has closed|had closed|will close|to close (in|on|at|permanently)|is closing|set to close|scheduled to close|slated to close|shut down|closed (down )?(in|on) (${MON}|20[12]\\d)|closure (in|on) (${MON}|20[12]\\d)|closed its doors|now[- ]closed|being demolished|to be demolished|dead mall|vacant|abandoned|relocated to|moved to (a|its) new|replaced by|being replaced|under construction)\\b`,"i");
for(const [q,t] of Object.entries(D.title)){ if(!t||!D.text[t]) continue; const x=D.text[t].replace(/\s+/g," "); const first=x.split(/(?<=[a-z)\]]\.) (?=[A-Z])/)[0]; const past=/^[^.]{0,260}?\b(was|were) (a|an|the|one|located|originally)\b/.test(first)&&!/\bis (a|an|the|one|located)\b/.test(first.slice(0,300)); const hard=HARD.exec(x);
 if(!past&&!hard) continue; for(const r of by[q]||[]){ if(!V.has(r.s)||seen.has(r.s+t)) continue; seen.add(r.s+t); n++; const at=hard?Math.max(0,hard.index-90):0; console.log(`${P.has("/near/"+r.s)?"held ":""}${r.s} [${r.k}] | ${t} | ${past?"PAST: "+first.slice(0,170):"..."+x.slice(at,at+210)}`); } }
console.log(n);
