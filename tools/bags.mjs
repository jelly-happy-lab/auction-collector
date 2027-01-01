// 두카트 상인과 꽃집이 파는 주머니의 색을 서버와 채널마다 받습니다. 색은 36분마다 바뀝니다. 쓰는 법: node tools/bags.mjs 폴더
// 남기는 모양: { t, until 언제까지, lost 받지 못한 곳의 수(있으면 다음 차례에 다시 받음), servers: { 서버: [채널] }, bags: [[이름, 값, 화폐]], towns: { 상인: 마을 }, npcs: { 상인: { sets: ["주머니마다 색을 이어 쓴 글자(없으면 빈칸), 쉼표로 나눔"], at: { 서버: [채널마다 몇 번째 색 묶음인지, 모르면 -1] } } } }
import fs from "node:fs";
const key = (process.env.NEXON_API_KEY || "").trim(), dir = process.argv[2], file = `${dir}/bags.json`, wait = ms => new Promise(ok => setTimeout(ok, ms));
if (!key) { console.log("키가 없습니다."); process.exit(0); }
let old = null; try { old = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* 처음 */ }
if (old && old.until > Date.now() && old.lost === 0 && old.towns) { console.log("아직 바뀌지 않았습니다."); process.exit(0); }
const TOWNS = { "상인 네루": "티르 코네일", "상인 누누": "던바튼", "상인 라누": "반호르", "상인 메루": "이멘 마하", "상인 베루": "탈틴", "상인 에루": "타라", "상인 아루": "카브", "상인 피루": "벨바스트", "상인 세누": "스카하", "테일로": "켈라", "켄": "필리아", "카디": "발레스", "리나": "코르", "얼리": "오아시스", "귀넥": "카루 숲", "모락": "칼리다", "데위": "페라", "델": "이멘 마하", "델렌": "이멘 마하" }; // 상인이 있는 곳. 한 곳에서만 확인한 값
const NPCS = ["상인 라누", "상인 피루", "모락", "상인 아루", "리나", "상인 누누", "상인 메루", "켄", "귀넥", "얼리", "데위", "테일로", "상인 세누", "상인 베루", "상인 에루", "상인 네루", "카디", "델", "델렌"], SERVERS = ["류트", "만돌린", "하프", "울프"], MOST = 60;
// 서버 점검 때는 색이 오지 않는 것이 정상이라 조용히 끝냄(실패로 끝나면 깃허브가 그때마다 메일을 보냄). 키가 틀렸거나 하루 넘게 못 받았을 때만 실패로 알리고, 그 뒤에는 하루에 한 번쯤만
const DAY = 864e5; let why = "";
function quit(text) {
  const late = old && old.until ? Date.now() - old.until : 0, wrong = /OPENAPI0000[25]/.test(why), bad = wrong || (late > DAY && late % DAY < 40 * 6e4);
  console.log(`::${bad ? "error" : "notice"}::${text} ${bad ? (wrong ? "키를 확인해 주세요." : "하루 넘게 받지 못하고 있습니다.") : "끝난 뒤에 저절로 다시 받습니다."} 마지막 답: ${why || "없음"}`);
  process.exit(bad ? 1 : 0);
}
const codes = {}; // 넥슨이 준 답의 종류마다 몇 번인지
// 없는 채널이면 null, 받지 못하면 undefined. 색이 바뀐 직후에는 있는 채널도 400 과 함께 "준비 중"(OPENAPI00009)으로 답하므로 없는 채널로 보지 않음
async function ask(npc, server, channel) {
  for (let n = 0; n < 3; n++) {
    try {
      const res = await fetch("https://open.api.nexon.com/mabinogi/v1/npcshop/list?" + new URLSearchParams({ npc_name: npc, server_name: server, channel: String(channel) }), { headers: { "x-nxopen-api-key": key }, signal: AbortSignal.timeout(15000) }), body = await res.json();
      why = res.ok ? `지난 색 (${body.date_shop_next_update})` : `${res.status} ${(body.error || {}).name || ""}`;
      if (res.ok) return { next: Date.parse(body.date_shop_next_update), items: ((body.shop || []).find(t => t.tab_name === "주머니") || { item: [] }).item };
      const code = (body.error || {}).name || String(res.status); codes[code] = (codes[code] || 0) + 1;
      if (res.status === 400 && code !== "OPENAPI00009") return null;
    } catch { why = "연결 실패"; }
    await wait(700 * (n + 1));
  }
}
async function all(list) { const out = []; let at = 0; await Promise.all(Array.from({ length: 25 }, async () => { while (at < list.length) { const i = at++; out[i] = await ask(...list[i]); } })); return out; }
let first = null;
// 막 바뀐 때에는 새 색이 몇 분 늦게 오기도 함(2026-12-28 새벽 4시 12분에는 3분 넘게). 네 곳을 10초마다 물어 하나라도 새 색이면 시작하고, 9분까지 기다림
// 앞 차례에도 못 받았으면(점검 중) 1분만 기다림
const tries = old && old.until && Date.now() - old.until > 45 * 6e4 ? 6 : 54;
for (let n = 0; n < tries && !first; n++) { if (n) await wait(10000); first = (await Promise.all([[NPCS[0], "류트", 1], ["켄", "하프", 2], ["카디", "만돌린", 3], ["델", "울프", 1]].map(a => ask(...a)))).find(r => r && r.next > Date.now()) || null; if (!first && /OPENAPI0001[01]/.test(why)) quit("서버 점검 중입니다."); } // 점검 중에는 넥슨이 이 번호로 답함(2026-12-31 확인)
if (!first) quit("새 색을 받지 못했습니다.");
const grid = SERVERS.flatMap(s => Array.from({ length: MOST }, (_, i) => [NPCS[0], s, i + 1])), seen = await all(grid);
// 답을 못 받은 채널은 조금 뒤에 다시 물음. 그래도 못 받으면 사흘 안에 본 적이 있는 채널만 "아직 못 받은 곳"으로 셈(없는 채널까지 세면 늘 비어 보임)
for (let n = 0; n < 4; n++) { const rest = grid.map((_, i) => i).filter(i => seen[i] === undefined); if (!rest.length) break; await wait(12000); const r = await all(rest.map(i => grid[i])); rest.forEach((i, k) => { if (r[k] !== undefined) seen[i] = r[k]; }); }
const known = (old && old.known) || {}, lately = (s, c) => ((known[s] || {})[c] || 0) > Date.now() - 3 * DAY, servers = Object.fromEntries(SERVERS.map(s => [s, grid.filter((g, i) => g[1] === s && (seen[i] || (seen[i] === undefined && lately(s, g[2])))).map(g => g[2])]));
const met = Object.fromEntries(SERVERS.map(s => [s, Object.fromEntries(Object.entries(known[s] || {}).filter(([c]) => lately(s, c)))])); grid.forEach((g, i) => { if (seen[i]) met[g[1]][g[2]] = Date.now(); });
const spots = SERVERS.flatMap(s => servers[s].map(c => [s, c])), bags = [], where = new Map(), npcs = {};
const colors = i => (i.item_option || []).filter(o => o.option_type === "아이템 색상").map(o => String(o.option_value).split(",").map(n => Number(n).toString(16).padStart(2, "0")).join("")).join("");
// 막 바뀐 때에는 상인이나 채널에 따라 새 색이 늦게 옴. 빈 곳만 조금 뒤에 다시 물음
const list = NPCS.flatMap(npc => spots.map(([s, c]) => [npc, s, c])), good = r => r && r.items.length && r.next === first.next, got = list.map(([npc, s, c]) => npc === NPCS[0] ? seen[grid.findIndex(g => g[1] === s && g[2] === c)] : undefined);
let miss = list.map((_, i) => i).filter(i => !good(got[i]));
for (let n = 0; n < 6 && miss.length; n++) {
  if (n) await wait(15000);
  const r = await all(miss.map(i => list[i])); miss.forEach((i, k) => { if (good(r[k])) got[i] = r[k]; });
  miss = miss.filter(i => !good(got[i])); console.log(`${n + 1}번째, 남은 곳 ${miss.length}`);
}
const lost = miss.length;
NPCS.forEach((npc, m) => {
  const sets = [], at = Object.fromEntries(SERVERS.map(s => [s, []]));
  spots.forEach(([s], i) => {
    const r = got[m * spots.length + i];
    if (!good(r)) { at[s].push(-1); return; }
    const line = [];
    r.items.forEach(x => { const p = x.price[0] || {}; if (!where.has(x.item_display_name)) { where.set(x.item_display_name, bags.length); bags.push([x.item_display_name, p.price_value || 0, p.price_type || ""]); } line[where.get(x.item_display_name)] = colors(x); });
    const text = Array.from(line, v => v || "").join(","); let n = sets.indexOf(text); if (n < 0) n = sets.push(text) - 1; at[s].push(n);
  });
  npcs[npc] = { sets, at };
});
const asked = spots.length * NPCS.length;
if (lost > asked * .2) quit(`많이 비어서 남기지 않습니다. ${lost}/${asked}`);
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ source: "Data based on NEXON Open API", t: Date.now(), until: first.next, lost, known: met, servers, bags, towns: TOWNS, npcs }));
console.log(`::notice::채널 ${SERVERS.map(s => `${s} ${servers[s].length}`).join(", ")}. 답: ${Object.entries(codes).map(([k, n]) => `${k} ${n}번`).join(", ") || "모두 받음"}`);
console.log(`채널 ${spots.length}곳, 주머니 ${bags.length}종, 비어 있음 ${lost}`);
