// 깃허브가 정해진 시각에 실행합니다. 키는 깃허브 Secrets 의 NEXON_API_KEY 에서만 읽고 화면이나 파일에 남기지 않습니다.
import fs from "node:fs";
import { load } from "./load.mjs";

const key = (process.env.NEXON_API_KEY || "").trim(), dir = process.argv[2];
if (!key) { console.log("NEXON_API_KEY 가 없어서 시세를 받지 않았습니다."); process.exit(0); }

load(dir); COLLECT.allow(Number(process.env.DAY_MAX) || COLLECT.DAY_MAX);

const read = name => { try { return JSON.parse(fs.readFileSync(`${dir}/${name}`, "utf8")); } catch { return null; } };
const write = (name, v) => fs.writeFileSync(`${dir}/${name}`, JSON.stringify(v));
const old = read("prices.json") || {}, market = read("market.json"), gear = read("gear.json"), dye = read("dye.json"), now = Date.now();

let last = 0;
async function ask(query, cursor) {
  // 1초에 스무 번을 넘지 않게 간격을 둠 (서비스 단계 키는 500번까지)
  const gap = last + 50 - Date.now();
  if (gap > 0) await new Promise(r => setTimeout(r, gap));
  last = Date.now();
  let res, body;
  try {
    res = await fetch("https://open.api.nexon.com/mabinogi/v1/auction/list?" + new URLSearchParams(cursor ? { ...query, cursor } : query), { headers: { "x-nxopen-api-key": key }, signal: AbortSignal.timeout(20000) });
    body = await res.json();
  } catch { throw Object.assign(new Error("연결 실패"), { code: "NETWORK" }); }
  if (!res.ok) throw Object.assign(new Error("조회 실패"), { code: body?.error?.name || "HTTP" + res.status });
  return { items: body.auction_item || [], next: body.next_cursor || null };
}

// 전체를 받을 때는 여섯 분류씩 미리 받아 둠. 차례로 물으면 1분 반이 걸림. 묻는 횟수는 같음
const ahead = new Map();
async function list(query, cursor) {
  const cat = query.auction_item_category;
  if (!cat || cursor || !COLLECT.CATS.includes(cat)) return ask(query, cursor);
  if (!ahead.size) {
    const wait = COLLECT.CATS.map(name => { let ok, no; const done = new Promise((a, b) => { ok = a; no = b; }); done.catch(() => {}); ahead.set(name, done); return { name, ok, no }; });
    for (let k = 0; k < 6; k++) (async () => { for (let w; (w = wait.shift());) try { w.ok(await ask({ auction_item_category: w.name })); } catch (e) { w.no(e); } })();
  }
  return ahead.get(cat);
}

// 받을 때가 아니면 아무것도 바꾸지 않고 끝냄
const what = COLLECT.plan(old, market, now, process.env.FORCE === "yes" || !read("lows.json")), all = what === "all", job = { D: DATA, C: CALC, old, now, list };
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${what === "none" ? "no" : "yes"}\n`);
if (what === "none") { console.log("아직 받을 때가 아닙니다."); process.exit(0); }
// 장비 옵션이 아직 없으면 전체를 받기 전에 쪽이 적은 장비 분류만 먼저 받음. 염색 색상은 전체를 받을 때 함께 모음
const only = !all && !gear && COLLECT.room(old, now) >= 60 ? COLLECT.EQUIP_SMALL : null;
let prices;
if (all || only) {
  const r = await COLLECT.scan({ ...job, market, gear, dye, lows: read("lows.json"), only });
  prices = r.prices; write("market.json", r.market); write("gear.json", r.gear); write("lows.json", r.lows);
  if (r.dye.t) write("dye.json", r.dye);
  console.log(`염색 색상 ${r.dye.rows.length}줄`);
  console.log(`장비 옵션 ${r.gear.rows.length}줄`);
  console.log(`경매장 전체: 아이템 ${r.market.items.length}종, 이번에 받은 분류 ${r.market.cats.filter(c => c.t === now).length}개`);
} else prices = await COLLECT.run(job);
// 한 번 본 인챈트 옵션은 매물이 사라져도 남겨 둠
write("enchants.json", AUCTION.keepBook(read("enchants.json"), [read("gear.json"), read("deals.json")].flatMap(g => (g && g.opts) || [])));
const { stop, ...save } = prices, rec = Object.values(save.items);
write("prices.json", save);
write("history.json", COLLECT.history(read("history.json"), [old.items, save.items], now));
// 받기 전의 목록(market)과 받은 뒤의 목록을 차례로 더함. 재료만 받은 때는 지난 목록이 한 번 더 들어갈 뿐 값은 같음
const known = COLLECT.names(DATA, CALC), need = { ...known.need, ...Object.fromEntries(known.watch.map(n => [n, 1])) }, trend = COLLECT.marketHistory(read("trend.json"), market, need, now);
write("trend.json", COLLECT.marketHistory(trend, read("market.json"), need, now));
// 달마다 따로 남기는 기록. 달이 바뀐 직후에도 빠지지 않게 지난달 파일도 함께 맞춤. 화면에는 올리지 않고 prices 가지에만 쌓임
fs.mkdirSync(`${dir}/archive`, { recursive: true });
for (const m of new Set([COLLECT.monthOf(now - 3 * 864e5), COLLECT.monthOf(now)])) write(`archive/${m}.json`, COLLECT.archive(read(`archive/${m}.json`), m, read("trend.json"), read("history.json")));
console.log(`시세 추이 ${Object.keys(trend.items).length}종`);
console.log(`재료 시세 ${rec.filter(r => r.p !== null).length}종, 매물 없음 ${rec.filter(r => r.p === null).length}종, 최근 24시간 조회 ${save.calls.reduce((s, c) => s + c.n, 0)}번${stop ? ", 멈춘 이유 " + stop : ""}`);
// 키가 틀렸을 때는 실패로 표시해서 알 수 있게 함
if (["OPENAPI00002", "OPENAPI00005"].includes(stop)) process.exit(1);
