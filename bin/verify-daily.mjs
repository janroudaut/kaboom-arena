#!/usr/bin/env node
// stdin {"date":"YYYY-MM-DD","replay":"<text>","max":ticks} -> stdout {"score","line"} | {"error"}. Run by app/models/fame.rb
// under the permission model (read-only access to public/game, nothing else); the caller enforces size and time limits.
import { verify } from "../public/game/dailycheck.js";

const chunks = [];
let size = 0;
for await (const c of process.stdin) {
  size += c.length;
  if (size > 200000) { process.stdout.write('{"error":"size"}'); process.exit(0); }
  chunks.push(c);
}
let req;
try { req = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { req = null; }
const out = req && /^\d{4}-\d\d-\d\d$/.test(req.date) && typeof req.replay === "string"
  ? await verify(req.date, req.replay, { maxTicks: Number.isInteger(req.max) ? req.max : Infinity })
  : { error: "corrupt" };
process.stdout.write(JSON.stringify(out.error ? { error: out.error } : { score: out.score, line: out.line }));
