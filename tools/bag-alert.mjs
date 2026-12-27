// 저장한 색의 주머니가 나오면 디스코드로 알립니다. 색이 바뀐 뒤 사람마다 한 번만. 쓰는 법: node tools/bag-alert.mjs 폴더
// 폴더의 site.txt 는 사이트 주소, told.json 은 이미 알린 때(보낸 사람의 번호 -> 그 색이 끝나는 때). 웹후크와 조건은 화면에 남기지 않습니다
import fs from "node:fs";
import crypto from "node:crypto";
import vm from "node:vm";
const dir = process.argv[2], key = (process.env.NEXON_API_KEY || "").trim(), read = f => { try { return fs.readFileSync(`${dir}/${f}`, "utf8"); } catch { return ""; } }, json = f => { try { return JSON.parse(read(f)); } catch { return null; } };
const site = read("site.txt").trim(), data = json("bags.json");
if (!key || !site || !data || data.until < Date.now()) { console.log("알릴 것이 없습니다."); process.exit(0); }
globalThis.window = globalThis; vm.runInThisContext(fs.readFileSync(new URL("../js/auction.js", import.meta.url), "utf8") + ";globalThis.AUCTION = AUCTION;");
const res = await fetch(site + "/alert", { headers: { Authorization: "Bearer " + crypto.createHash("sha256").update("alert:" + key).digest("hex") }, signal: AbortSignal.timeout(15000) }).catch(() => null);
if (!res || !res.ok) { console.log(`알림 목록을 받지 못했습니다. ${res ? res.status : "연결 실패"}`); process.exit(0); }
const people = JSON.parse(await res.text()).filter(p => p.bags), had = json("told.json") || {}, told = {}; let sent = 0;
for (const p of people) {
  if (had[p.id] === data.until) { told[p.id] = data.until; continue; }
  const l = AUCTION.bagLines(data, p.bags); if (!l.length) continue;
  let text = "주머니 색 알림"; for (const x of l) if (text.length + x.length < 1750) text += "\n\n" + x;
  const r = await fetch(p.hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "알파카 상단", content: `${text}\n\n${site}/shop`, allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (r && r.ok) { told[p.id] = data.until; sent++; }
  await new Promise(ok => setTimeout(ok, 300));
}
fs.writeFileSync(`${dir}/told.json`, JSON.stringify(told));
console.log(`주머니 알림을 켠 곳 ${people.length}, 보낸 곳 ${sent}`);
