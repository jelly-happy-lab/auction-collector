// 디스코드 알림: 켠 사람들의 조건을 사이트에서 받아 새 시세와 견주고, 새로 맞은 것만 보냅니다. 쓰는 법: node tools/alert.mjs 시세폴더 거래폴더
// 웹훅 주소와 조건은 화면에 남기지 않습니다. 이미 알린 것의 표시만 거래폴더의 alerted.json 에 둡니다.
import fs from "node:fs";
import crypto from "node:crypto";
import { load } from "./load.mjs";
const [dir, box] = process.argv.slice(2), key = (process.env.NEXON_API_KEY || "").trim(), read = p => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
const site = (read(`${dir}/need.json`) || {}).site;
if (!key || !site) { console.log("알림을 볼 곳이 없습니다."); process.exit(0); }
load(dir);
const auth = { Authorization: "Bearer " + crypto.createHash("sha256").update("alert:" + key).digest("hex") };
const res = await fetch(site + "/alert", { headers: auth, signal: AbortSignal.timeout(15000) }).catch(() => null);
if (!res || !res.ok) { console.log(`알림 목록을 받지 못했습니다. ${res ? res.status : "연결 실패"}`); process.exit(0); }
const people = JSON.parse(await res.text()), market = read(`${dir}/market.json`), gear = AUCTION.readGear(read(`${dir}/gear.json`)).rows.filter(i => !i.plain), low = new Map(market.items.map(r => [r[0], r[2]])), items = market.items.map(r => ({ name: r[0], key: AUCTION.squash(r[0]), cat: market.cats[r[1]].name, min: r[2] }));
const had = read(`${box}/alerted.json`) || {}, now = {}, dead = []; let sent = 0;
for (const p of people) {
  const r = AUCTION.alertsFor(p, low, gear, had[p.id], items); now[p.id] = r.seen;
  if (!r.lines.length) continue;
  const post = () => fetch(p.hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "알파카 상단", content: [...r.lines.slice(0, 15), r.lines.length > 15 ? `그 밖에 ${r.lines.length - 15}건이 더 있어요.` : "", `${site}/auction`].filter(Boolean).join("\n").slice(0, 1900), allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(10000) }).catch(() => null);
  const a = await post();
  if (a && a.ok) sent++;
  else { if (a && [401, 403, 404].includes(a.status)) dead.push(p.id); else now[p.id] = had[p.id] || { goals: {}, wishes: {} }; } // 잠깐 안 된 것은 다음 차례에 다시
  await new Promise(ok => setTimeout(ok, 300));
}
fs.writeFileSync(`${box}/alerted.json`, JSON.stringify(now));
if (dead.length) await fetch(site + "/alert", { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ ids: dead }) }).catch(() => null);
console.log(`알림을 켠 곳 ${people.length}, 보낸 곳 ${sent}, 없어진 곳 ${dead.length}`);
