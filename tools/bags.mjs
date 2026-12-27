// 두카트 상인과 꽃집이 파는 주머니의 색을 서버와 채널마다 받습니다. 색은 36분마다 바뀝니다. 쓰는 법: node tools/bags.mjs 폴더
// 남기는 모양: { t, until 언제까지, lost 받지 못한 곳의 수(있으면 다음 차례에 다시 받음), servers: { 서버: [채널] }, bags: [[이름, 값, 화폐]], towns: { 상인: 마을 }, npcs: { 상인: { sets: ["주머니마다 색을 이어 쓴 글자(없으면 빈칸), 쉼표로 나눔"], at: { 서버: [채널마다 몇 번째 색 묶음인지, 모르면 -1] } } } }
import fs from "node:fs";
const key = (process.env.NEXON_API_KEY || "").trim(), dir = process.argv[2], file = `${dir}/bags.json`, wait = ms => new Promise(ok => setTimeout(ok, ms));
if (!key) { console.log("키가 없습니다."); process.exit(0); }
let old = null; try { old = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* 처음 */ }
if (old && old.until > Date.now() && old.lost === 0 && old.towns) { console.log("아직 바뀌지 않았습니다."); process.exit(0); }
const TOWNS = { "상인 네루": "티르 코네일", "상인 누누": "던바튼", "상인 라누": "반호르", "상인 메루": "이멘 마하", "상인 베루": "탈틴", "상인 에루": "타라", "상인 아루": "카브", "상인 피루": "벨바스트", "상인 세누": "스카하", "테일로": "켈라", "켄": "필리아", "카디": "발레스", "리나": "코르", "얼리": "오아시스", "귀넥": "카루 숲", "모락": "칼리다", "데위": "페라", "델": "이멘 마하", "델렌": "이멘 마하" }; // 상인이 있는 곳. 한 곳에서만 확인한 값
const NPCS = ["상인 라누", "상인 피루", "모락", "상인 아루", "리나", "상인 누누", "상인 메루", "켄", "귀넥", "얼리", "데위", "테일로", "상인 세누", "상인 베루", "상인 에루", "상인 네루", "카디", "델", "델렌"], SERVERS = ["류트", "만돌린", "하프", "울프"], MOST = 60;
async function ask(npc, server, channel) { // 없는 채널이면 null, 받지 못하면 undefined
  for (let n = 0; n < 3; n++) {
    try {
      const res = await fetch("https://open.api.nexon.com/mabinogi/v1/npcshop/list?" + new URLSearchParams({ npc_name: npc, server_name: server, channel: String(channel) }), { headers: { "x-nxopen-api-key": key }, signal: AbortSignal.timeout(15000) }), body = await res.json();
      if (res.ok) return { next: Date.parse(body.date_shop_next_update), items: ((body.shop || []).find(t => t.tab_name === "주머니") || { item: [] }).item };
      if (res.status === 400) return null;
    } catch { /* 다시 */ }
    await wait(700 * (n + 1));
  }
}
async function all(list) { const out = []; let at = 0; await Promise.all(Array.from({ length: 25 }, async () => { while (at < list.length) { const i = at++; out[i] = await ask(...list[i]); } })); return out; }
let first = null;
// 막 바뀐 때에는 새 색이 몇 분 늦게 오기도 함(2026-12-28 새벽 4시 12분에는 3분 넘게). 네 곳을 10초마다 물어 하나라도 새 색이면 시작하고, 9분까지 기다림
for (let n = 0; n < 54 && !first; n++) { if (n) await wait(10000); first = (await Promise.all([[NPCS[0], "류트", 1], ["켄", "하프", 2], ["카디", "만돌린", 3], ["델", "울프", 1]].map(a => ask(...a)))).find(r => r && r.next > Date.now()) || null; }
if (!first) { console.log("새 색을 받지 못했습니다."); process.exit(1); }
const grid = SERVERS.flatMap(s => Array.from({ length: MOST }, (_, i) => [NPCS[0], s, i + 1])), seen = await all(grid), servers = Object.fromEntries(SERVERS.map(s => [s, grid.filter((g, i) => g[1] === s && seen[i] !== null).map(g => g[2]).filter(c => c <= MOST)]));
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
if (lost > asked * .2) { console.log(`많이 비어서 남기지 않습니다. ${lost}/${asked}`); process.exit(1); }
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ source: "Data based on NEXON Open API", t: Date.now(), until: first.next, lost, servers, bags, towns: TOWNS, npcs }));
console.log(`채널 ${spots.length}곳, 주머니 ${bags.length}종, 비어 있음 ${lost}`);
