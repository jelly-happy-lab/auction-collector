// 경매장에서 팔린 내역을 받아 trades 가지에 쌓습니다. 깃허브가 45분마다 실행합니다 (.github/workflows/trades.yml). 정리하는 법은 collect-core.js 의 sold
// 하루 약 2,500번을 조회하므로 서비스 단계 키가 있어야 합니다. 한도에 걸리면 시세 받기를 방해하지 않게 20시간 쉽니다.
import fs from "node:fs";
import { load } from "./load.mjs";

const key = (process.env.NEXON_API_KEY || "").trim(), dir = process.argv[2], now = Date.now();
if (!key) { console.log("NEXON_API_KEY 가 없습니다."); process.exit(0); }
load(process.env.NEED || dir);
const read = name => { try { return JSON.parse(fs.readFileSync(`${dir}/${name}`, "utf8")); } catch { return null; } };
const write = (name, v) => fs.writeFileSync(`${dir}/${name}`, JSON.stringify(v));
const say = changed => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed ? "yes" : "no"}\n`); };

const state = read("state.json") || { seen: {}, days: {}, runs: [] }, prev = state.runs[state.runs.length - 1];
if (prev && prev.stop === "OPENAPI00007" && now - prev.t < 20 * 36e5) { say(false); console.log("한도에 걸려 쉬는 중입니다."); process.exit(0); }

// 공개 수집 저장소가 10분마다 받고 있으면 여기서는 쉼 (FAST 는 그쪽에서만 켬)
if (prev && !process.env.FAST && now - prev.t < 20 * 6e4) { say(false); console.log("다른 곳에서 방금 받았습니다."); process.exit(0); }

let calls = 0, stop = "";
const deals = [], failed = [], wait = COLLECT.CATS.slice();
async function page(cat, cursor) {
  calls++;
  const res = await fetch("https://open.api.nexon.com/mabinogi/v1/auction/history?" + new URLSearchParams(cursor ? { auction_item_category: cat, cursor } : { auction_item_category: cat }), { headers: { "x-nxopen-api-key": key }, signal: AbortSignal.timeout(15000) });
  const body = await res.json();
  if (!res.ok) throw Object.assign(new Error("조회 실패"), { code: body?.error?.name || "HTTP" + res.status });
  return { items: body.auction_history || [], next: body.next_cursor || null };
}
// 여섯 분류씩 동시에. 연결이 잠깐 끊긴 것은 한 번 더 해 봄. 받은 데까지는 버리지 않음
await Promise.all(Array.from({ length: 6 }, async () => {
  while (wait.length && !stop) {
    const cat = wait.shift(); let next = null, tries = 0, pages = 0;
    do {
      try { const r = await page(cat, next); deals.push(...r.items); next = r.next; pages++; }
      catch (e) {
        if (["OPENAPI00002", "OPENAPI00005", "OPENAPI00007"].includes(e.code)) { stop = e.code; break; }
        if (e.code === "OPENAPI00004" || ++tries > 1) { failed.push(cat + " " + (e.code || "NETWORK")); break; }
      }
    } while (next && pages < 40 && !stop);
  }
}));

const files = (kind, from = "") => Object.fromEntries((fs.existsSync(`${dir}/${kind}`) ? fs.readdirSync(`${dir}/${kind}`) : []).filter(f => f >= from).map(f => [f.replace(".json", ""), read(`${kind}/${f}`)]));
const { book, added } = COLLECT.sold({ seen: state.seen, days: state.days, hours: state.hours || {}, recent: state.recent || [], last: read("last.json") || {}, months: files("months"), dear: files("dear"), gear: files("gear", COLLECT.dateOf(now / 6e4 - 1440)) }, deals, now);
for (const kind of ["months", "dear", "gear"]) { fs.mkdirSync(`${dir}/${kind}`, { recursive: true }); for (const [m, v] of Object.entries(book[kind])) write(`${kind}/${m}.json`, v); }
const run = { t: now, calls, got: deals.length, added, sec: Math.round((Date.now() - now) / 1000), ...(stop ? { stop } : {}), ...(failed.length ? { failed: failed.slice(0, 5) } : {}) };
write("last.json", book.last);
write("state.json", { source: "Data based on NEXON Open API", runs: [...state.runs, run].slice(-64), seen: book.seen, days: book.days, hours: book.hours, recent: book.recent });
say(true); console.log(JSON.stringify(run));
if (["OPENAPI00002", "OPENAPI00005"].includes(stop)) process.exitCode = 0; // 까닭은 state.json 에 남음
