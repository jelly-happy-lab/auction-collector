/*
  [경매장 자료] 깃허브가 10분마다 받는 경매장 시세와 팔린 가격를 읽습니다 (tools/collect.mjs). 화면은 auction-page.js 에 있습니다.
  넥슨 API 키는 깃허브 Secrets 에만 있고, 이 페이지에서는 키를 쓰거나 묻지 않습니다. 키를 코드에 적으면 안 됩니다.
*/
window.AUCTION = (function () {
  const load = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const store = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (e) { return false; } };

  // 시세는 10분마다 모음. 모은 시각에서 10분이 지나기 전에는 새것이 없으므로 묻지 않음 (이용자가 많아져도 서버가 덜 바쁘게)
  const DUE = "mabi-due", STEP = 6e5, TEN = ["front.json", "market.json", "gear.json", "prices.json", "sold.json", "dye.json"], dues = () => { try { return JSON.parse(load(DUE)) || {}; } catch (e) { return {}; } };
  // early: 이 브라우저에 남아 있는 지난 파일을 먼저 돌려받음. 새 파일을 기다리는 동안 화면을 채움
  // 같은 파일을 받는 중에 또 부르면 그것을 함께 기다림
  const flying = new Map();
  function saved(file, early) {
    if (flying.has(file)) return flying.get(file);
    const p = getSaved(file, early).finally(() => flying.delete(file)); flying.set(file, p); return p;
  }
  async function getSaved(file, early) {
    const url = "data/" + file; // 사이트와 함께 올라가는 시세 파일
    let box = null; const due = dues()[file] || 0; // 새것이 나올 때. 그전에는 받아 둔 것을 그대로 씀
    try {
      box = await caches.open("mabi-saved");
      const old = await box.match(url), got = old && Date.parse(old.headers.get("date"));
      if (old && (Date.now() - got < 9e4 || Date.now() < due)) return await old.json(); // 1분 반 안에 받은 것은 다시 묻지 않음 (화면을 옮겨 다닐 때)
      const j = early && old && await old.json();
      if (j && Date.now() - (j.updated || (j.cats ? Math.max(...j.cats.map(c => c.t)) : got)) < 30 * 864e5) early(j);
    } catch (e) { box = null; }
    try {
      const soon = window.EARLY && EARLY[url]; if (soon) delete EARLY[url]; // auction.html 이 미리 부른 것은 한 번만 씀
      const r = (soon && await soon) || await fetch(url, { cache: "no-cache" });
      if (!r.ok) return null;
      if (box) box.put(url, r.clone()).catch(() => {});
      const j = await r.json(), at = j.updated || Math.max(0, ...(j.cats || []).map(c => c.t || 0)); if (box && TEN.includes(file) && at) store(DUE, JSON.stringify({ ...dues(), [file]: at + STEP }));
      return j;
    } catch (e) { return null; }
  }
  // 가장 최근에 모은 시각만. 작은 파일이라 자주 물어도 가벼움
  let newest = 0;
  const newestAt = async () => { if (newest && Date.now() < newest + STEP) return newest; try { const r = await fetch("data/prices.json", { cache: "no-cache" }); return r.ok ? newest = (await r.json()).updated || 0 : 0; } catch (e) { return 0; } };
  const itemsOf = early => early && (j => early(j.items || {})), shared = async early => ((await saved("prices.json", itemsOf(early))) || {}).items || {}; // 재료 시세
  const history = async early => ((await saved("history.json", itemsOf(early))) || {}).items || {}; // 재료 시세를 하루에 하나씩, 최근 1년
  // 경매장 아이템의 하루 최저가. 아이템을 처음 눌렀을 때 한 번만 받고, [[날짜 번호, 가격]] 으로 바꿔 돌려줌
  let trends = null;
  const trendFile = early => saved("trend.json", early), trendIn = (d, name) => { const l = d && d.items[name]; return l ? l.map((p, k) => [d.first + k, p]).filter(x => x[1]) : []; };
  async function trendOf(name) {
    trends = trends || trendFile();
    const d = await trends;
    if (!d) trends = null; // 연결이 끊겨 못 받았으면 다음에 다시 받음
    return trendIn(d, name);
  }
  // 시세 추이 그래프와 "평소보다" 한 줄. list = [[날짜 번호, 하루 최저가]], price = 지금 최저가. 끝 점과 견주는 값은 지금 최저가, 최저와 최고는 기록 전체. 없으면 빈 글자
  const trendBox = (list, price) => { const l = CALC.withNow(list, price, Date.now()); return chartBox(l, CALC.gapText(l), list); };
  function chartBox(list, note = "", all = list) {
    if (!list || !list.length) return "";
    if (list.length < 2) return `<h3>시세 추이</h3><p class="hint">시세를 모으기 시작했어요. 다음 날 시세부터 그래프로 보여 드려요.</p>`;
    const n = v => Math.round(v).toLocaleString("ko-KR"), p = [...list, ...all].map(x => x[1]), low = Math.min(...p), high = Math.max(...p), from = list[0][0], end = list[list.length - 1], span = end[0] - from;
    const X = d => (6 + (d - from) / span * 288).toFixed(1), Y = v => (high === low ? 32 : 56 - (v - low) / (high - low) * 48).toFixed(1), day = d => { const x = new Date(d * 864e5); return `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일`; };
    return `<h3>시세 추이</h3><div class="trend"><svg viewBox="0 0 300 64" role="img" aria-label="${day(from)}부터 ${day(end[0])}까지 최저 ${n(low)}골드, 최고 ${n(high)}골드"><polyline points="${list.map(([d, v]) => `${X(d)},${Y(v)}`).join(" ")}"/><circle cx="${X(end[0])}" cy="${Y(end[1])}" r="4"/></svg><p><span>${day(from)}</span><span>${day(end[0])}</span></p></div>
      <p>최저 <b>${n(low)}</b>, 최고 <b>${n(high)}</b>${note ? `<br>${note}` : ""}</p>`;
  }
  const shops = () => saved("shops.json"); // 두카트로 사는 물건. 모양은 tools/shops.mjs
  const bags = () => saved("bags.json"); // 상점 주머니의 색. 모양은 tools/bags.mjs
  /*
    팔린 기록 (deals.json, 모양은 collect-core.js 의 dealsSite). 매물과 같은 모양의 줄로 바꿔서 세공, 인챈트 조건도 그대로 쓸 수 있게 함. at 은 팔린 시각(밀리초)
    catOf = 이름 -> 분류
  */
  function readDeals(j, catOf) {
    const l = readGear({ cats: [{ name: "", t: j.updated }], names: j.names, opts: j.opts, rows: j.rows.map(r => [r[1], 0, r[2], r[3], r[4] || [], ""]) }).rows;
    l.forEach((r, i) => { r.at = j.rows[i][0] * 6e4; r.cat = catOf(r.name) || ""; r.group = groupOf(r.cat); });
    return l.filter(r => r.name !== "(Unknown)");
  }
  const enchants = () => saved("enchants.json"); // 한 번 본 인챈트 옵션. 모양은 keepBook
  const deals = () => saved("deals.json");
  const front = () => saved("front.json"); // 첫 화면만 채우는 작은 요약. 모양은 collect-core.js 의 frontSite. 없으면 null
  const sold = early => saved("sold.json", early); // 실제로 팔린 가격. 모양은 collect-core.js 의 soldSite
  let lows = null; const lowsFile = () => saved("lows.json");
  const lowsOf = async name => { lows = lows || saved("lows.json"); const d = await lows; if (!d) lows = null; return d ? d.items[name] || null : null; }; // 싼 매물 몇 개. 아이템을 처음 눌렀을 때 한 번만 받음
  const forget = () => { trends = lows = null; }; // 시세가 새로 왔을 때
  const market = early => saved("market.json", early); // 경매장 전체: 아이템별 최저가와 매물 수

  const gear = early => saved("gear.json", early); // 인챈트, 세공, 개조가 붙은 장비

  const dye = () => saved("dye.json"); // 염색 앰플의 색상별 최저가

  /*
    분류표. [게임 경매장의 묶음, 위쪽 줄의 묶음, 분류들]. 묶음과 순서는 게임 경매장의 카테고리 창을 따름
    기타 재료만 찾기 쉽게 생활 재료에 둠. 여기에 없는 분류는 "기타"
  */
  const TREE = [
    ["근거리 장비", "무기", "한손 장비, 양손 장비, 검, 도끼, 둔기, 랜스, 핸들, 너클, 체인 블레이드"],
    ["원거리 장비", "무기", "활, 석궁, 듀얼건, 수리검, 아틀라틀, 원거리 소모품"],
    ["마법 장비", "무기", "실린더, 스태프, 원드, 마도서, 힐링 원드"],
    ["점성술 장비", "무기", "대형 낫, 오브"],
    ["갑옷 장비", "방어구", "중갑옷, 경갑옷, 천옷"],
    ["방어 장비", "방어구", "장갑, 신발, 모자/가발, 방패, 로브"],
    ["액세서리", "액세서리", "얼굴 장식, 액세서리, 날개, 꼬리"],
    ["특수 장비", "특수 장비", "악기, 생활 도구, 마리오네트, 에코스톤, 에이도스, 유물, 기타 장비"],
    ["설치물", "기타", "의자/사물, 낭만농장/달빛섬"],
    ["인챈트 용품", "스크롤", "인챈트 스크롤, 마법가루"],
    ["스크롤", "스크롤", "도면, 옷본, 마족 스크롤, 기타 스크롤"],
    ["마기그래피 용품", "기타", "마기그래프, 마기그래프 도안"],
    ["서적", "기타", "책, 마비노벨, 페이지"],
    ["소모품", "소모품", "포션, 음식, 허브, 던전 통행증, 알반 훈련석, 개조석, 보석, 변신 메달, 염색 앰플, 스케치, 핀즈비즈, 기타 소모품"],
    ["토템", "토템", "토템, 펫 토템, 애뮬릿, 대미지 스킨"],
    ["생활 재료", "생활 재료", "주머니, 천옷/방직, 제련/블랙스미스, 힐웬 공학, 매직 크래프트, 기타 재료"],
    ["기타", "기타", "제스처, 말풍선 스티커, 피니 펫, 불타래, 퍼퓸, 분양 메달, 뷰티 쿠폰, 기타"]
  ].map(([name, top, l]) => ({ name, top, cats: l.split(", ") }));
  const GROUPS = ["무기", "방어구", "액세서리", "특수 장비", "스크롤", "소모품", "토템", "생활 재료", "기타"];
  const topOf = new Map(TREE.flatMap(t => t.cats.map(c => [c, t.top]))), groupOf = cat => topOf.get(cat) || "기타";
  // 묶음 안의 작은 묶음("근거리 장비"). 하나뿐인 묶음에는 두지 않고, 위쪽 묶음과 이름이 겹치면 다르게 부름
  const SECTS = TREE.filter(t => TREE.filter(x => x.top === t.top).length > 1).map(t => ({ ...t, id: t.name === "스크롤" ? "그 밖의 스크롤" : t.name === "기타" ? "그 밖의 물품" : t.name }));
  const sectOf = cat => (SECTS.find(s => s.cats.includes(cat)) || (groupOf(cat) === "기타" ? { id: "그 밖의 물품" } : { id: "" })).id, sectTop = id => (SECTS.find(s => s.id === id) || { top: "" }).top;
  // 묶음을 바꾸기 전(2026-12-28)에 저장한 조건도 그대로 맞게 함
  const OLD = { "장신구": "액세서리, 얼굴 장식, 날개, 꼬리, 기타 장비", "강화": "인챈트 스크롤, 마족 스크롤, 기타 스크롤, 에코스톤, 개조석, 보석, 마법가루, 토템, 유물, 에이도스, 알반 훈련석", "재료": "허브, 제련/블랙스미스, 천옷/방직, 힐웬 공학, 매직 크래프트, 기타 재료, 도면, 옷본, 스케치, 불타래" };
  const inGroup = (g, cat) => OLD[g] ? OLD[g].split(", ").includes(cat) : sectTop(g) ? sectOf(cat) === g : groupOf(cat) === g;
  const worn = cat => ["무기", "방어구", "액세서리"].includes(groupOf(cat)) || ["악기", "마리오네트", "기타 장비"].includes(cat); // 인챈트와 세공이 붙는 장비

  // 색상 옵션이면 화면에 칠할 색을 돌려줌. "255,120,30", "R:255 G:120 B:30", "#FF781E", "0xFFFF781E" 를 알아봄
  function colorOf(o) {
    if (!/색상/.test(`${o.option_type} ${o.option_sub_type}`)) return null;
    const t = [o.option_value, o.option_value2, o.option_desc].filter(v => v !== null && v !== undefined).join(" ");
    const rgb = t.match(/(?:^|[^0-9a-z#])(\d{1,3})(?:\s*[,:/]\s*|\s+)(?:G\s*:?\s*)?(\d{1,3})(?:\s*[,:/]\s*|\s+)(?:B\s*:?\s*)?(\d{1,3})(?![0-9a-z])/i);
    if (rgb && rgb.slice(1).every(n => n <= 255)) return `rgb(${rgb.slice(1).map(Number).join(",")})`;
    const hex = t.match(/(?:#|0x|^|[^0-9a-z])(?:[0-9a-f]{2})?([0-9a-f]{6})(?![0-9a-z])/i);
    return hex ? "#" + hex[1].toLowerCase() : null;
  }

  const squash = t => String(t || "").replace(/\s+/g, "").toLowerCase();

  // "#FF781E", "FF781E", "255,120,30" 을 [255, 120, 30] 으로. 색상 코드가 아니면 null
  function readColor(text) {
    const t = String(text || "").trim(), hex = t.match(/^(?:#|0x)?(?:ff)?([0-9a-f]{6})$/i), rgb = t.match(/^(?:rgb\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)?$/);
    if (hex) return [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16));
    return rgb && rgb.slice(1).every(n => n <= 255) ? rgb.slice(1).map(Number) : null;
  }
  const hexOf = c => "#" + c.map(n => n.toString(16).padStart(2, "0")).join("");
  // 눈에 보이는 색의 차이. 0 이면 같은 색, 30 안쪽은 거의 같은 색
  function colorGap(a, b) {
    const m = (a[0] + b[0]) / 2, [r, g, l] = a.map((n, i) => n - b[i]);
    return Math.sqrt((2 + m / 256) * r * r + 4 * g * g + (2 + (255 - m) / 256) * l * l);
  }
  // R, G, B 가운데 가장 많이 다른 것의 차이. 주머니의 "오차"
  const mostGap = (a, b) => Math.max(...a.map((n, i) => Math.abs(n - b[i])));
  // 세 단계로 고르던 때의 값을 오차로 (일치, 근접, 비슷 -> 0, 13, 37)
  const errOf = v => String({ 0: 0, 40: 13, 110: 37 }[v] ?? Math.round((Number(v) || 0) / 3));
  // 매물에 든 색을 차례대로
  const colorsOf = i => (i.item_option || []).map(colorOf).filter(Boolean).map(readColor);

  // ---------- 장비 옵션 ----------
  // 상세에서 보여 줄 순서. 여기 없는 종류는 뒤로
  const RANK = ["인챈트", "세공 옵션", "에르그", "특별 개조", "장인 개조", "보석 개조", "일반 개조", "세트 효과"];
  const rank = type => (RANK.indexOf(type) + 1) || 99;
  /*
    gear.json 을 화면에서 쓰기 좋게 풀어 줌. 한 줄 = 옵션이 같은 장비
    { name, cat, min, n, opts: [{ type, sub, value, desc, text }], pre, suf 인챈트, reforge: [{ name, level, key }], extra: 에르그와 특별 개조, sets 세트 효과, tints }
  */
  // 토템, 에코스톤, 유물의 옵션 하나를 이름과 수치로. text 는 목록에 보여 줄 말
  const CHARM = ["토템", "펫 토템", "애뮬릿", "에코스톤", "유물", "분양 메달"], CHARM_ROWS = [1, 2, 3], MORE = ["음식", "주머니"]; // MORE: 분류를 골랐을 때만 옵션으로 찾음. 이름이 같으면 값도 견줄 만함
  function charmOf(o) {
    const make = (kind, name, value, text) => ({ kind, name, value: Number(value) || 0, key: squash(name), text: text || `${name} ${value}` });
    if (o.type === "토템 효과") return make("토템 효과", o.sub, parseFloat(o.value), `${o.sub} ${String(o.value).replace(/(\.\d*?)0+(?=\D|$)/, "$1").replace(/\.(?=\D|$)/, "")}`);
    if (o.type === "토템 추가 옵션") return make("추가 옵션", o.sub, parseFloat(o.value));
    if (o.type === "토템 강화 제한") return { ...make("강화", o.sub, parseFloat(o.value)), quiet: true };
    if (o.type === "에코스톤 등급") return make("등급", "등급", parseFloat(o.value));
    if (o.type === "에코스톤 고유 능력") return make("고유 능력", o.sub, parseFloat(o.value));
    if (o.type === "에코스톤 각성 능력") { const m = o.value.match(/^(.+?)\s+(\d+)\s*레벨/); return m ? make("각성 능력", m[1], m[2], `${m[1]} ${m[2]}레벨`) : make("각성 능력", o.value, 0, o.value); }
    if (o.type === "품질") return make("품질", "품질", parseFloat(o.value));
    if (o.type === "사용 효과" || o.type === "조미료 효과") { const m = o.value.match(/^(.+?)\s*([\d.]+)\s*(%?)\s*(증가|감소)$/); return m ? make(o.type, m[1], m[4] === "감소" ? -m[2] : m[2], `${m[1]} ${m[4] === "감소" ? "-" : ""}${m[2]}${m[3]}`) : make(o.type, o.value, 0, o.value); }
    if (o.type === "펫 정보") return { ...make("펫 능력치", o.sub, parseFloat(o.value)), quiet: !/^(누적 레벨|최대 소환 시간|전용 파우치)/.test(o.sub) }; // 능력치가 많아 목록에는 셋만
    // 예: "아이스 윈드밀 대미지 60% 증가 (최대 600%)" -> 아이스 윈드밀 대미지 증가, 60
    if (o.type === "무리아스 유물") { const m = o.value.match(/^(.*\D)([\d.]+)([^\d(]*)\(최대/); return m ? make("유물 효과", `${m[1].trim()} ${m[3].replace("%", "").trim()}`.trim(), m[2], o.value) : make("유물 효과", o.value, 0, o.value); }
    return null;
  }
  function readGear(g) {
    const opts = g.opts.map(t => {
      const [type, sub, value, desc] = t.split("|"), o = { type, sub, value, desc, text: [type, sub, value, desc].join(" ") };
      if (type === "인챈트") o.enchant = value.replace(/\s*\(.*$/, "");
      const m = type === "세공 옵션" && value.match(/^(.+?)\s*\(?\s*(\d+)\s*레벨/);
      if (m) o.reforge = { name: m[1].trim(), level: Number(m[2]), key: squash(m[1]) };
      if (type === "에르그") o.extra = `에르그 ${sub} ${value.split(" ~ ")[0]}`;
      if (type === "에르그") o.erg = { grade: sub, level: parseInt(value, 10) || 0 };
      if (type === "특별 개조") { o.extra = `특별 개조 ${sub}${value}`; o.special = { grade: sub, level: parseInt(value, 10) || 0 }; }
      if (type === "세트 효과") { const e = value.split(" ~ "); o.set = { name: e[0].trim(), key: squash(e[0]), level: parseInt(e[1], 10) || 0 }; }
      const c = charmOf(o); if (c) { o.charm = c; if (!c.quiet) o.extra = c.text; }
      return o;
    });
    const enchants = new Set(opts.filter(o => o.enchant).map(o => squash(o.enchant)));
    return { updated: Math.max(...g.cats.map(c => c.t)), missing: g.cats.filter(c => !c.t).map(c => c.name), enchants, rows: g.rows.map(([n, c, min, count, list, tint]) => {
      const l = list.map(o => opts[o]), of = sub => (l.find(o => o.enchant && o.sub === sub) || {}).enchant || "", pre = of("접두"), suf = of("접미"), reforge = l.filter(o => o.reforge).map(o => o.reforge), name = g.names[n], cat = g.cats[c].name, charms = l.filter(o => o.charm).map(o => o.charm);
      return { name, plain: !l.length && !tint, cat, group: groupOf(cat), min, n: count, opts: l, pre, suf, preKey: squash(pre), sufKey: squash(suf), reforge, extra: l.filter(o => o.extra).map(o => o.extra), sets: l.filter(o => o.set).map(o => o.set), key: squash([pre, suf, name, ...reforge.map(r => r.name), ...charms.map(c => c.name)].join(" ")), charms, tints: (tint.match(/.{6}/g) || []).map(t => "#" + t) };
    }) };
  }
  // 찾는 세공이 서로 다른 줄에 모두 있는지. want = [{ name, level 이상 }]
  function reforged(have, want) {
    if (!want.length) return true;
    const [w, ...rest] = want;
    return have.some((r, i) => r.key.includes(w.name) && r.level >= w.level && (!w.most || r.level <= w.most) && reforged(have.filter((x, j) => j !== i), rest));
  }

  // 검색어: 붙여 쓴 것이 통째로 들었거나, 띄어 쓴 낱말이 모두 들었는지
  // 자음만 적으면(ㄱㅇㅍㄹ) 첫소리로 찾고, 글자를 쓰는 중의 마지막 자음(균ㅇ)은 빼고 찾음
  const FIRST_SOUND = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", sounds = new Map();
  const soundOf = key => { let s = sounds.get(key); if (s === undefined) { s = key.replace(/[가-힣]/g, c => FIRST_SOUND[Math.floor((c.charCodeAt(0) - 44032) / 588)]); sounds.set(key, s); } return s; };
  const words = text => { let t = String(text || ""); if (/^\s*[ㄱ-ㅎ]\s*$/.test(t)) return () => true; if (/^[ㄱ-ㅎ\s]+$/.test(t) && squash(t).length > 1) { const q = squash(t); return key => soundOf(key).includes(q); } t = t.replace(/([가-힣])[ㄱ-ㅎㅏ-ㅣ]+$/, "$1");
    const all = squash(t), each = String(t || "").trim().split(/\s+/).map(squash).filter(Boolean); return key => !all || key.includes(all) || (each.length > 1 && each.every(w => key.includes(w))); };
  /*
    장비 매물이 조건에 맞는지 보는 함수를 만듦. f = 상세 검색 칸의 글자 { pre, suf, r1 이름, l1 최소, m1 최대 (3까지), rn 세공 개수, s1 능력치 이름, sl1, sm1 (6까지), erg, ergl, ergm 에르그, sp, spl, spm 특별 개조, set, setl, setm 세트 효과 (set2, set3, set4 까지), etc }
    c = { word, cat, group, top 최대 가격, f }. 저장한 조건도 같은 모양
  */
  // 에르그와 특별 개조: 등급과 레벨 이상. 아무것도 적지 않았으면 모두 맞음
  // 게임의 세부 옵션 검색에 있는 능력치. [옵션 종류, 두 값 중 무엇을 볼지: 0 앞, 1 뒤(최대), 2 더하기]
  const STAT_ROWS = [1, 2, 3, 4, 5, 6], SET_ROWS = ["", "2", "3", "4"]; // SET_ROWS: 세트 효과는 장비 하나에 넷까지 붙음. 첫 줄의 이름(set)은 전에 저장한 조건과 같게 둠
  const STATS = { "최대 공격력": ["공격", 1], "크리티컬": ["크리티컬", 0], "밸런스": ["밸런스", 0], "최대 부상률": ["부상률", 1], "피어싱 레벨": ["피어싱 레벨", 2], "방어": ["방어력", 0], "보호": ["보호", 0], "마법 방어": ["마법 방어력", 0], "마법 보호": ["마법 보호", 0], "전용 해제 가능 횟수": ["남은 전용 해제 가능 횟수", 0] };
  function statOf(i, name) { // 없으면 null
    const [type, how] = STATS[name], o = i.opts.find(x => x.type === type && !x.sub); if (!o) return null;
    const v = o.value.split(" ~ ").map(t => parseInt(t.replace("+", ""), 10) || 0); return how === 2 ? v.reduce((a, b) => a + b, 0) : how === 1 ? v[v.length - 1] : v[0];
  }
  const within = (v, least, most) => v >= least && (!most || v <= most);
  const graded = (kind, grade, least, most) => i => (!grade && !least && !most) || i.opts.some(o => o[kind] && (!grade || o[kind].grade === grade) && within(o[kind].level, least, most));
  // 장비 개조: "4 ~ 5" 는 다섯 번 가운데 네 번 개조한 것. 앞의 수를 봄
  const upgraded = (i, least, most) => { if (!least && !most) return true; const o = i.opts.find(x => x.type === "일반 개조"); return !!o && within(parseInt(o.value, 10) || 0, least, most); };
  // 게임의 옵션 검색에서 그 분류에 나오는 것 (2027-01-01 캡처). erg 에르그, sp 특별 개조, up 장비 개조, wear 의상 등급과 성별
  const ARMOR = ["중갑옷", "경갑옷", "천옷"], FITS = { erg: [], sp: ["악기"], up: ["악기", "생활 도구", "방패", ...ARMOR], wear: [...ARMOR, "장갑", "신발", "모자/가발", "로브"] };
  const fits = (what, cat) => FITS[what].includes(cat) || (what !== "wear" && groupOf(cat) === "무기" && cat !== "원거리 소모품");
  // 이름이 꼭 같은 것이 있으면 그것만, 없으면 이름에 든 것에서 수치를 봄. 0.4 같은 소수도 읽음
  function charmFit(have, name, least, most) {
    const q = squash(name), n = v => parseFloat(String(v || "").replace(/,/g, "")) || 0; if (!q) return true;
    return charmOn(have, q).some(c => c.value >= n(least) && (!n(most) || c.value <= n(most)));
  }
  const charmOn = (have, q) => { const same = have.filter(c => c.key === q); return same.length ? same : have.filter(c => c.key.includes(q)); };
  const charmVal = (i, name) => { const l = charmOn(i.charms, squash(name)); return l.length ? Math.max(...l.map(c => c.value)) : null; }; // 고른 옵션의 수치
  function gearTest(c) {
    const f = c.f || {}, num = v => Number(String(v || "").replace(/[^\d]/g, "")) || 0, hit = words(c.word), pre = squash(f.pre), suf = squash(f.suf), etc = String(f.etc || "").trim().split(/\s+/).map(squash).filter(Boolean), top = num(c.top), low = num(c.low);
    const want = [1, 2, 3].map(n => ({ name: squash(f["r" + n]), level: num(f["l" + n]), most: num(f["m" + n]) })).filter(r => r.name || r.level || r.most), lines = num(f.rn);
    const cat = c.cat === "팔리아스 유물" ? "유물" : c.cat; // 전에 쓰던 이름
    const typed = String(f.bt || "").trim(), tint = readColor(typed), far = f.be !== undefined && f.be !== "", gapOf = far ? mostGap : colorGap, near = far ? Number(f.be) || 0 : f.bn === "0" ? 0 : Number(f.bn) || 40; // be: 오차(R, G, B마다의 차이). bn 은 세 단계로 고르던 때의 조건
    return i => hit(i.key) && (cat || c.any || !MORE.includes(i.cat)) && (!typed || (!!tint && i.tints.some(t => gapOf(readColor(t), tint) <= near))) && (cat ? i.cat === cat : !c.group || inGroup(c.group, i.cat)) && (!top || i.min <= top) && i.min >= low && (!pre || i.preKey.includes(pre)) && (!suf || i.sufKey.includes(suf))
      && graded("erg", f.erg, num(f.ergl), num(f.ergm))(i) && graded("special", f.sp, num(f.spl), num(f.spm))(i) && upgraded(i, num(f.upl), num(f.upm)) && (!f.look || i.opts.some(o => o.type === "의장 등급" && o.value === f.look)) && (!f.sex || i.name.includes(f.sex)) && (!lines || i.reforge.length === lines) && STAT_ROWS.every(n => { const k = f["s" + n]; if (!STATS[k]) return true; const v = statOf(i, k); return v !== null && within(v, num(f["sl" + n]), num(f["sm" + n])); }) && SET_ROWS.every(n => !f["set" + n] || i.opts.some(o => o.set && o.set.key.includes(squash(f["set" + n])) && within(o.set.level, num(f["setl" + n]), num(f["setm" + n]))))
      && reforged(i.reforge, want) && CHARM_ROWS.every(n => charmFit(i.charms, f["c" + n], f["cl" + n], f["cm" + n])) && (!etc.length || i.opts.some(o => { const k = squash(o.text); return etc.every(w => k.includes(w)); }));
  }
  /*
    큰 금액을 읽기 쉽게: 억 자리, 만 자리, 만보다 작은 자리를 서로 다른 색으로. 쉼표는 그대로 세 자리마다
    199,500,000 -> 억 "1", 만 "99,50", 나머지 "0,000". 만보다 작은 금액은 나누지 않음
  */
  function goldText(n) {
    const t = Math.round(n).toLocaleString("ko-KR"); if (Math.abs(n) < 1e4) return t;
    const cut = k => { let i = t.length; while (k) if (t[--i] !== ",") k--; return i; }, m = cut(4), e = Math.abs(n) >= 1e8 ? cut(8) : 0;
    return `${e ? `<i class="eok">${t.slice(0, e)}</i>` : ""}${t.slice(e, m)}<i class="low">${t.slice(m)}</i>`;
  }
  const bigText = n => n < 1e4 ? n.toLocaleString("ko-KR") : [[Math.floor(n / 1e8), "억"], [Math.floor(n % 1e8 / 1e4), "만"]].filter(x => x[0]).map(x => x[0].toLocaleString("ko-KR") + x[1]).join(" ");
  const spanOf = (a, b, unit = "") => a && b ? (a === b ? a + unit : `${a}~${b}${unit}`) : a ? `${a}${unit} 이상` : b ? `${b}${unit} 이하` : "";
  /*
    장비 매물 비교표. list = readGear 의 줄들. 돌려주는 값: [{ part 묶음, label, cells: [{ text, lines 설명 줄, best }] }]
    best: 둘 이상이 수치를 가졌고 서로 다를 때 가장 좋은 칸 (가격은 낮은 것, 나머지는 높은 것). 어느 쪽이 좋은지 말하기 어려운 것은 표시하지 않음
  */
  const midOf = l => l.slice().sort((a, b) => a - b)[l.length >> 1];
  /*
    아이템 하나의 팔린 기록(readDeals 의 줄들)을 옵션마다 묶음. 두 번 넘게 팔린 옵션만, 비싼 순서
    돌려주는 값: [{ part 종류, text, deals 그 거래들, n 거래 수, mid 중간 가격, low, high }]
    세공은 인챈트 없이 팔린 것만 셈. 비싼 인챈트와 함께 팔린 값이 세공의 값처럼 보이지 않게
    늘 함께 팔린 접두와 접미는 한 줄로 합치고, 늘 함께 다니는 에코스톤의 등급과 고유 능력은 앞의 것만 남김
  */
  function optionDeals(list) {
    const m = new Map(), put = (n, part, text) => { const k = part + "\n" + text, g = m.get(k) || { part, text, at: [] }; if (g.at[g.at.length - 1] !== n) g.at.push(n); m.set(k, g); };
    list.forEach((r, n) => {
      if (r.pre) put(n, "접두", r.pre); if (r.suf) put(n, "접미", r.suf);
      if (!r.pre && !r.suf) r.reforge.forEach(x => put(n, "세공", `${x.name} ${x.level}`));
      if (!MORE.includes(r.cat)) r.charms.filter(c => !c.quiet).forEach(c => put(n, c.kind, c.text));
    });
    const l = [...m.values()].filter(g => g.at.length > 1), same = (a, b) => a.at.join() === b.at.join();
    l.filter(g => g.part === "접두").forEach(a => { const b = l.find(g => g.part === "접미" && same(a, g)); if (b) { Object.assign(a, { part: "인챈트", text: `${a.text} ${b.text}` }); l.splice(l.indexOf(b), 1); } });
    const plain = g => !["접두", "접미", "인챈트", "세공"].includes(g.part);
    return l.filter((g, n) => !plain(g) || !l.slice(0, n).some(x => plain(x) && same(x, g))).map(({ at, ...g }) => { const p = at.map(n => list[n].min); return { ...g, deals: at.map(n => list[n]), n: p.length, mid: midOf(p), low: Math.min(...p), high: Math.max(...p) }; }).sort((a, b) => b.mid - a.mid || b.n - a.n);
  }
  /*
    매물 i 와 옵션이 비슷한 팔린 기록. 같은 아이템만 보고, 닮은 순서로 다섯 건까지
    닮은 정도 = 겹치는 옵션의 무게 / 둘 중 옵션이 많은 쪽의 무게. 인챈트는 3, 세공과 그 밖의 수치 옵션은 2 에 레벨이 가까운 만큼. 절반이 안 되면 뺌
  */
  function similarDeals(i, list) {
    const put = r => r.charms.filter(c => !c.quiet), weigh = r => (r.pre ? 3 : 0) + (r.suf ? 3 : 0) + 2 * (r.reforge.length + put(r).length), near = (a, b) => 1 - Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1);
    const both = (a, b, v) => a.reduce((s, x) => { const y = b.find(z => z.key === x.key); return s + (y ? 2 * near(x[v], y[v]) : 0); }, 0);
    return list.filter(r => r.name === i.name).map(r => { const top = Math.max(weigh(i), weigh(r)); return [top ? ((i.pre && i.preKey === r.preKey ? 3 : 0) + (i.suf && i.sufKey === r.sufKey ? 3 : 0) + both(i.reforge, r.reforge, "level") + both(put(i), put(r), "value")) / top : 1, r]; })
      .filter(x => x[0] >= .5).sort((a, b) => b[0] - a[0] || b[1].at - a[1].at).slice(0, 5).map(x => x[1]);
  }
  const LOOKS = [["공격", "최대 공격력"], ["부상률"], ["크리티컬", "크리티컬"], ["밸런스", "밸런스"], ["피어싱 레벨", "피어싱 레벨"], ["방어력", "방어"], ["보호", "보호"], ["마법 방어력", "마법 방어"], ["마법 보호", "마법 보호"], ["남은 전용 해제 가능 횟수", "전용 해제 가능 횟수"]];
  function compareRows(list) {
    const out = [], add = (part, label, cells, way = 1) => { // cells = [{ text, num, lines }] 또는 null
      if (!cells.some(Boolean)) return;
      const nums = cells.filter(c => c && typeof c.num === "number").map(c => c.num), top = way < 0 ? Math.min(...nums) : Math.max(...nums), show = nums.length > 1 && nums.some(n => n !== top);
      out.push({ part, label, cells: cells.map(c => c ? { text: c.text, lines: c.lines || [], best: show && c.num === top } : { text: "", lines: [], best: false }) });
    };
    const names = f => { const m = new Map(); list.forEach(i => new Set(f(i)).forEach(n => m.set(n, (m.get(n) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]).map(x => x[0]); }; // 여럿에 있는 것부터
    const one = (i, type) => i.opts.find(o => o.type === type && !o.set), commas = t => String(t || "").split(",").map(x => x.trim()).filter(Boolean);
    add("가격", "가격", list.map(i => ({ text: i.min.toLocaleString("ko-KR"), num: i.min })), -1);
    ["접두", "접미"].forEach(sub => add("인챈트", sub, list.map(i => { const o = i.opts.find(x => x.enchant && x.sub === sub); return o ? { text: o.value, lines: commas(o.desc) } : null; })));
    names(i => i.reforge.map(r => r.name)).forEach(n => add("세공", n, list.map(i => { const l = i.reforge.filter(r => r.name === n).map(r => r.level); return l.length ? { text: `${l.join(", ")}레벨`, num: Math.max(...l) } : null; })));
    LOOKS.forEach(([type, stat]) => add("능력치", type === "남은 전용 해제 가능 횟수" ? "전용 해제 가능 횟수" : type, list.map(i => { const o = one(i, type); if (!o) return null; const v = stat && STATS[stat] ? statOf(i, stat) : null; return { text: o.value, ...(v === null ? {} : { num: v }) }; })));
    add("개조", "에르그", list.map(i => { const o = i.opts.find(x => x.erg); return o ? { text: `${o.erg.grade} ${o.erg.level}` } : null; }));
    add("개조", "특별 개조", list.map(i => { const o = i.opts.find(x => x.special); return o ? { text: `${o.special.grade} ${o.special.level}` } : null; }));
    add("개조", "장인 개조", list.map(i => { const o = one(i, "장인 개조"); return o ? { text: "", lines: commas(o.value) } : null; }));
    ["보석 개조", "일반 개조", "의장 등급"].forEach(t => add("개조", t, list.map(i => { const o = one(i, t); return o ? { text: o.value.replace(" ~ ", " / ") } : null; })));
    [...new Set(list.flatMap(i => i.opts.filter(o => o.charm).map(o => o.charm.kind)))].forEach(kind => names(i => i.opts.filter(o => o.charm && o.charm.kind === kind).map(o => o.charm.name)).forEach(n => add(kind, n, list.map(i => {
      const o = i.opts.find(x => x.charm && x.charm.kind === kind && x.charm.name === n); if (!o) return null;
      const t = o.charm.text; return { text: t === n ? "있음" : t.startsWith(n) ? t.slice(n.length).trim() : t, ...(t === n ? {} : { num: o.charm.value }) }; }))));
    names(i => i.opts.filter(o => o.set).map(o => o.set.name)).forEach(n => add("세트 효과", n, list.map(i => { const o = i.opts.find(x => x.set && x.set.name === n); return o ? { text: String(o.set.level), num: o.set.level } : null; })));
    return out;
  }
  function wishName(w) {
    const f = w.f, join = (...l) => l.filter(Boolean).join(" "), top = Number(String(w.top || "").replace(/[^\d]/g, "")), low = Number(String(w.low || "").replace(/[^\d]/g, ""));
    return [w.word, w.cat || w.group, f.pre, f.suf, ...[1, 2, 3].map(n => join(f["r" + n], spanOf(f["l" + n], f["m" + n], "레벨"))), f.rn && `세공 ${f.rn}개`, ...STAT_ROWS.map(n => f["s" + n] && join(f["s" + n], spanOf(f["sl" + n], f["sm" + n]))), ...CHARM_ROWS.map(n => f["c" + n] && join(f["c" + n], spanOf(f["cl" + n], f["cm" + n]))), (f.erg || f.ergl || f.ergm) && join("에르그", f.erg, spanOf(f.ergl, f.ergm)), (f.sp || f.spl || f.spm) && join("특별 개조", f.sp, spanOf(f.spl, f.spm)), (f.upl || f.upm) && join("장비 개조", spanOf(f.upl, f.upm, "회")), f.look && `의상 등급 ${f.look}`, f.sex, ...SET_ROWS.map(n => f["set" + n] && join(f["set" + n], spanOf(f["setl" + n], f["setm" + n]))), f.etc, f.bt && `색상 ${f.bt}${Number(f.be) ? ` ±${f.be}` : ""}`, low && `${bigText(low)}${low < 1e4 ? "골드" : ""} 이상`, top && `${bigText(top)}${top < 1e4 ? "골드" : ""} 이하`].filter(Boolean).join(", ");
  }
  /*
    장비 옵션이 하나도 없는 조건은 아이템 목록에서 찾음 (예: 보석 분류, 3,000골드 이하)
    markFor 는 본 매물의 표시. 아이템은 "이름:가격" 이고, 더 싸졌을 때만 새것으로 침
  */
  const byPrice = w => !Object.values(w.f || {}).some(Boolean);
  function itemTest(w) {
    const hit = words(w.word), top = Number(String(w.top || "").replace(/[^\d]/g, "")), low = Number(String(w.low || "").replace(/[^\d]/g, ""));
    return i => top > 0 && i.min <= top && i.min >= low && hit(i.key) && (w.cat ? i.cat === w.cat : !w.group || inGroup(w.group, i.cat));
  }
  const markFor = w => byPrice(w) ? i => `${i.name}:${i.min}` : markOf;
  function newFor(w, rows, had) { // had: 지난번 표시들. 새로 나온 줄만
    if (!byPrice(w)) { const s = new Set(had); return rows.filter(i => !s.has(markOf(i))); }
    const told = new Map(had.map(m => { const at = m.lastIndexOf(":"); return [m.slice(0, at), Number(m.slice(at + 1))]; }));
    return rows.filter(i => !told.has(i.name) || i.min < told.get(i.name));
  }
  // 매물 한 줄을 알아보는 짧은 표시. 이름, 옵션, 가격 중 하나라도 다르면 다른 매물로 봄
  function markOf(i) {
    let h = 5381; for (const ch of [i.name, i.min, ...i.opts.map(o => o.text), ...(i.cat === "주머니" ? i.tints : [])].join("|")) h = (h * 33 ^ ch.codePointAt(0)) >>> 0;
    return h.toString(36);
  }

  // 옵션 이름을 고르기 쉽게 묶음. 앞에서부터 맞는 것
  const KINDS = [["마리오네트", /마리오네트|인형|막:/], ["음악", /음악|연주|악기|행진곡|비바체|서곡|노래|자장가/], ["연금술", /연금술|실린더|플레이머|캐논|블래스트|샌드|헤일스톰|골렘/], ["마법", /마법|볼트|스피어|파이어|아이스|라이트닝|메테오|캐스팅|마나 소비/], ["능력치", /^(체력|지력|솜씨|의지|행운|최대생명력|최대마나|최대스태미나)$/], ["방어", /방어|보호|저항|면역/], ["공격", /대미지|공격|크리티컬|피어싱|밸런스|부상률/]];
  const kindOf = name => (KINDS.find(k => k[1].test(name)) || ["그 밖"])[0];
  const KIND_ORDER = ["공격", "능력치", "마법", "방어", "연금술", "음악", "마리오네트", "그 밖"];

  // ---------- 인챈트 ----------
  // "컴뱃 마스터리 랭크 3단 이상일 때 최대대미지 68 증가" -> { cond, stat, value 줄면 음수, unit }. 수치가 없는 글은 stat 이 빈 글자
  function readEffect(text) {
    const m = text.trim().match(/^(?:(.*(?:때|경우))\s+)?(.+?)\s+([\d.]+)\s*(%?)\s*(증가|감소)$/);
    return m ? { cond: m[1] || "", stat: m[2], value: Number(m[3]) * (m[5] === "감소" ? -1 : 1), unit: m[4] } : { cond: "", stat: "", value: 0, unit: "", text: text.trim() };
  }
  /*
    인챈트 스크롤 목록. 스크롤에는 옵션 설명이 없어서, 같은 인챈트가 붙은 장비 매물에서 읽은 옵션을 이어 붙임
    items = 화면용 아이템 줄. 돌려주는 값: [{ ...아이템 줄, title, rank, sub 접두|접미, effects [{ cond, stat, unit, low, high }] 매물에서 본 가장 작은 값과 큰 값 }]
  */
  const SCREEN = typeof ENCHANTS_GAME === "undefined" ? {} : ENCHANTS_GAME; // 게임 화면에서 읽은 인챈트. 가장 먼저 씀
  const KNOWN = typeof ENCHANTS === "undefined" ? {} : ENCHANTS; // 실제 수치 폭을 아는 인챈트 (enchants.js)
  function enchantsIn(opts) { // 이름 -> { sub, list 옵션들 }
    const all = new Map();
    opts.forEach(t => {
      const [type, sub, name, desc] = t.split("|"); if (type !== "인챈트") return;
      const e = all.get(name) || { sub, list: new Map() }; all.set(name, e);
      (desc || "").split(",").filter(Boolean).map(readEffect).forEach(f => {
        const k = [f.cond, f.stat, f.unit, f.text || "", f.value < 0].join("|"), had = e.list.get(k);
        if (had) { had.low = Math.min(had.low, f.value); had.high = Math.max(had.high, f.value); } else e.list.set(k, { cond: f.cond, stat: f.stat, unit: f.unit, text: f.text, low: f.value, high: f.value });
      });
    });
    return all;
  }
  /*
    한 번 본 인챈트 옵션을 기억하는 책(enchants.json). { 이름: [접두|접미, [가장 작은 값으로 쓴 옵션, 가장 큰 값으로 쓴 옵션]] }
    매물이 사라져도 옵션을 알 수 있음. 옵션의 종류가 전과 다르면 패치로 바뀐 것으로 보고 새로 적음
  */
  const pageOf = (name, [sub, descs]) => enchantsIn(descs.map(d => ["인챈트", sub, name, d].join("|"))).get(name);
  function keepBook(book, opts) {
    const out = { ...(book || {}) };
    enchantsIn(opts).forEach((e, name) => {
      if (!e.list.size) return;
      const had = out[name] && pageOf(name, out[name]);
      if (had && had.list.size === e.list.size && [...e.list.keys()].every(k => had.list.has(k))) e.list.forEach((f, k) => { const h = had.list.get(k); f.low = Math.min(f.low, h.low); f.high = Math.max(f.high, h.high); });
      const text = k => [...e.list.values()].map(f => f.stat ? `${f.cond ? f.cond + " " : ""}${f.stat} ${Math.abs(f[k])}${f.unit} ${f[k] < 0 ? "감소" : "증가"}` : f.text).join(",");
      out[name] = [e.sub, [...new Set([text("low"), text("high")])]];
    });
    return out;
  }
  function readEnchants(g, items, book) {
    const all = enchantsIn(g.opts); Object.entries(book || {}).forEach(([name, v]) => { const e = pageOf(name, v); if (e) all.set(name, e); });
    Object.entries(typeof ENCHANTS_HOLD === "undefined" ? {} : ENCHANTS_HOLD).forEach(([name, v]) => { const had = all.get(name); if (!KNOWN[name] && (!had || !had.list.size)) all.set(name, pageOf(name, v)); });
    // 옵션 종류가 매물에서 본 것과 같으면 폭만 넓히고, 다르면 매물을 믿음
    Object.entries(KNOWN).forEach(([name, v]) => { const e = pageOf(name, v), had = all.get(name); if (!e) return;
      if (!had || !had.list.size) all.set(name, e);
      else if (had.list.size === e.list.size && [...e.list.keys()].every(k => had.list.has(k))) e.list.forEach((f, k) => { const h = had.list.get(k); h.low = Math.min(h.low, f.low); h.high = Math.max(h.high, f.high); }); });
    Object.entries(SCREEN).forEach(([name, v]) => all.set(name, pageOf(name, v)));
    return items.filter(i => i.cat === "인챈트 스크롤").map(i => {
      const name = i.name.replace(/^.*?스크롤:\s*/, ""), e = all.get(name), m = name.match(/^(.*?)\s*\(랭크 (.+)\)$/), effects = e ? [...e.list.values()] : [];
      return { ...i, title: m ? m[1] : name, rank: m ? m[2] : "", sub: e ? e.sub : "", effects, key: squash([i.name, ...effects.map(effectText)].join(" ")) };
    });
  }
  function effectText(f) {
    if (!f.stat) return f.text || "";
    const a = Math.abs(f.low), b = Math.abs(f.high), n = a === b ? `${a}` : `${Math.min(a, b)}~${Math.max(a, b)}`;
    return `${f.cond ? f.cond + " " : ""}${f.stat} ${n}${f.unit} ${f.high < 0 ? "감소" : "증가"}`;
  }
  // 옵션 글이 이로우면 "up"(파랑), 해로우면 "down"(빨강), 모르면 "". 게임 화면의 색과 같음: 수리비 증가와 전용으로 만듦은 빨강, 마나 소비 감소 3 증가는 파랑
  function tone(text) {
    const t = String(text).trim(); if (/전용으로 만듦$|불가$/.test(t)) return "down"; if (/인챈트 가능$/.test(t)) return "up";
    const way = (t.match(/(감소|증가)$/) || [])[1]; if (!way) return "";
    return /(수리비|소모량?|소비|감소량|쿨타임|대기시간)[\s\d.~%초]*(감소|증가)$/.test(t) === (way === "감소") ? "up" : "down";
  }
  // 인챈트 하나가 주는 옵션의 합 (가장 잘 붙었을 때). exact 면 이름이 꼭 같은 것만, 아니면 이름에 든 것 모두. 없으면 null
  function effectSum(i, stat, exact) {
    const q = squash(stat), l = i.effects.filter(f => f.stat && (exact ? squash(f.stat) === q : squash(f.stat).includes(q)));
    return l.length ? l.reduce((s, f) => s + Math.max(f.low, f.high), 0) : null;
  }

  /*
    디스코드로 알릴 것. p = { goals: { 이름: 목표 가격 }, wishes: [조건] }, low = 이름 -> 최저가, gear = 장비 매물 줄, had = 지난번 { goals: { 이름: 알린 가격 }, wishes: { 조건 번호: [매물 표시] } }
    처음 보는 조건은 지금 있는 매물을 본 것으로 치고, 목표 가격은 이미 맞으면 한 번 알림. 목표 가격은 전에 알린 값보다 더 내려야 다시 알림
    돌려주는 값: { lines: [보낼 글], seen: 다음에 쓸 had }
  */
  function alertsFor(p, low, gear, had, items = []) {
    const old = had || { goals: {}, wishes: {} }, seen = { goals: {}, wishes: {} }, lines = [], n = v => Math.round(v).toLocaleString("ko-KR");
    Object.entries(p.goals || {}).forEach(([name, goal]) => {
      const v = low.get(name); if (!v || v > goal) return; // 목표보다 다시 비싸지면 잊고, 다음에 내려오면 다시 알림
      const told = old.goals[name]; seen.goals[name] = told ? Math.min(told, v) : v;
      if (!told || v < told) lines.push(`**${name}** ${n(v)}골드 (목표 ${n(goal)}골드)`);
    });
    (p.wishes || []).forEach(w => {
      if (byPrice(w)) { // 목표 가격처럼, 처음에도 이미 맞는 것이 있으면 한 번 알림
        const rows = items.filter(itemTest(w)), was = old.wishes[w.id] || [], add = newFor(w, rows, was).sort((a, b) => a.min - b.min), told = new Map(was.map(m => [m.slice(0, m.lastIndexOf(":")), Number(m.slice(m.lastIndexOf(":") + 1))]));
        seen.wishes[w.id] = rows.map(i => `${i.name}:${Math.min(i.min, told.get(i.name) || Infinity)}`).slice(0, 2000);
        if (add.length) lines.push(`**${wishName(w)}** ${n(add.length)}종: ${add.slice(0, 6).map(i => `${i.name} ${n(i.min)}골드`).join(", ")}${add.length > 6 ? ` 외 ${n(add.length - 6)}종` : ""}`);
        return;
      }
      const rows = gear.filter(gearTest(w)), marks = rows.map(markOf), known = old.wishes[w.id] && new Set(old.wishes[w.id]), add = known ? rows.filter((r, i) => !known.has(marks[i])).sort((a, b) => a.min - b.min) : [];
      seen.wishes[w.id] = marks.slice(0, 2000);
      if (add.length) lines.push(`**${wishName(w)}** 새 매물 ${n(add.length)}건: ${[add[0].pre, add[0].suf, add[0].name].filter(Boolean).join(" ")} ${n(add[0].min)}골드${add.length > 1 ? "부터" : ""}`);
    });
    return { lines, seen };
  }

  /*
    주머니 색 찾기. data = bags.json
    f = { server (빈 글자면 모든 서버), bag 이름(없으면 모두, "@더 튼튼한" 이면 그렇게 시작하는 것 모두), town 마을, channel 채널 번호,
          parts: [A, B, C] 마다 { color [r,g,b], near 허용할 차이 } 또는 null. 적은 부분은 모두 맞아야 함
          color, near, part: 한 색을 어느 부분에서든(part -1) 또는 한 부분에서 }
    돌려주는 값: [{ server, bag, price, money, npc, colors: ["aabbcc"], hits [맞은 부분], hit 그중 첫째(없으면 -1), gap 맞은 부분의 차이 중 가장 큰 것, channels: [번호], every 모든 채널인지 }]. 가까운 색부터
  */
  // 조건 f 에 맞는 주머니 이름인지, 색들(["aabbcc"])이 맞는지. 상점(findBags)과 경매장(bagSales)이 함께 씀
  const bagFits = f => { const only = f.bags && f.bags.length ? f.bags : null; return n => (!f.bag || (f.bag[0] === "@" ? n.startsWith(f.bag.slice(1) + " ") : n === f.bag)) && (!only || only.includes(n) !== !!f.not); };
  function bagMatch(f) { // 맞으면 { gap 차이, hits 맞은 파트, hit 그중 첫째 }, 아니면 null
    const gapOf = f.unit ? mostGap : colorGap, rgb = h => [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16)), parts = (f.parts || []).map(p => p && p.color ? p : null), some = parts.some(Boolean);
    return colors => {
      if (some) {
        const gaps = parts.map((p, i) => !p ? null : colors[i] ? gapOf(rgb(colors[i]), p.color) : Infinity);
        if (!gaps.every((g, i) => g === null || g <= parts[i].near)) return null;
        const hits = gaps.flatMap((g, i) => g === null ? [] : [i]); return { gap: Math.max(...hits.map(i => gaps[i])), hits, hit: hits[0] };
      }
      if (!f.color) return { gap: 0, hits: [], hit: -1 };
      let best = null; colors.forEach((hex, i) => { if ([0, 1, 2].includes(f.part) && f.part !== i) return; const g = gapOf(rgb(hex), f.color); if (g <= f.near && (!best || g < best.gap)) best = { gap: g, hits: [i], hit: i }; });
      return best;
    };
  }
  // 경매장의 주머니 매물에서 찾기. raw = gear.json. 이름과 색이 같은 매물은 이미 한 줄. 싼 것부터
  function bagSales(raw, f) {
    const c = raw.cats.findIndex(x => x.name === "주머니"), fits = bagFits(f), match = bagMatch(f);
    return raw.rows.flatMap(([n, k, min, count, , tint]) => { const bag = raw.names[n]; if (k !== c || !tint || !fits(bag)) return []; const colors = tint.match(/.{6}/g), m = match(colors); return m ? [{ bag, colors, min, n: count, ...m }] : []; }).sort((a, b) => a.min - b.min || a.gap - b.gap);
  }
  function findBags(data, f) {
    const out = [], fits = bagFits(f), match = bagMatch(f), only = Number(f.channel) || 0;
    (f.server ? [f.server] : Object.keys(data.servers)).forEach(server => {
      const list = data.servers[server] || [];
      Object.entries(data.npcs).forEach(([npc, { sets, at }]) => {
        const mine = at[server] || []; if (f.town && (data.towns || {})[npc] !== f.town) return;
        sets.forEach((text, n) => {
          const channels = list.filter((c, i) => mine[i] === n && (!only || c === only)); if (!channels.length) return;
          text.split(",").forEach((line, b) => {
            if (!line || !data.bags[b] || !fits(data.bags[b][0])) return;
            const colors = line.match(/.{6}/g) || [], best = match(colors);
            if (best) out.push({ server, bag: data.bags[b][0], price: data.bags[b][1], money: data.bags[b][2], npc, colors, ...best, channels, every: !only && channels.length === list.length });
          });
        });
      });
    });
    return out.sort((a, b) => a.gap - b.gap || a.price - b.price || b.channels.length - a.channels.length);
  }
  // 저장한 조건(looks)의 글과, findBags 에 넣을 모양. look = { server, bag, town, channel, any: "#aabbcc", near, parts: [[색, 비슷한 정도] 또는 0] }
  const bagFind = w => ({ server: w.server, bag: w.bag, bags: w.bags, not: w.not, unit: w.unit, town: w.town, channel: w.channel, color: readColor(w.any), near: Number(w.near), part: -1, parts: (w.parts || []).map(p => p && readColor(p[0]) ? { color: readColor(p[0]), near: Number(p[1]) } : null) });
  const bagText = w => [w.server || "모든 서버", w.town, w.channel && `${w.channel}채널`, !(w.bags && w.bags.length && !w.not) && w.bag && (w.bag[0] === "@" ? `${w.bag.slice(1)} 주머니` : w.bag), w.bags && w.bags.length && `${w.bags.length > 2 ? `${w.bags[0]} 외 ${w.bags.length - 1}종` : w.bags.join(", ")}${w.not ? " 제외" : ""}`, ...(w.parts || []).map((p, i) => p && `${"ABC"[i]} ${readColor(p[0]).join(",")}${w.unit && Number(p[1]) ? ` ±${p[1]}` : ""}`), w.any && `${readColor(w.any).join(",")}${w.unit && Number(w.near) ? ` ±${w.near}` : ""}`].filter(Boolean).join(", ");

  /*
    디스코드로 보낼 주머니 카드. c = { server, bag, near, part, colors: ["#aabbcc"] }. 카드의 색 막대가 실제 주머니 색
    같은 상인의 같은 채널에서 살 수 있는 것은 카드 하나로 묶음. 돌려주는 값: { content, embeds } 또는 맞는 것이 없으면 null
  */
  function bagPost(data, c) {
    if (c.looks && c.looks.length) return lookPost(data, c.looks);
    const town = n => [(data.towns || {})[n], n].filter(Boolean).join(" "), bar = h => { const v = parseInt(h, 16); return v === 0 ? 1 : v === 0xffffff ? 0xfffffe : v; }, end = Math.floor(data.until / 1000);
    const found = (c.colors || []).map(hex => ({ hex: hex.toUpperCase(), l: findBags(data, { server: c.server, bag: c.bag, color: readColor(hex), near: Number(c.near), part: Number(c.part) }) })).filter(x => x.l.length);
    if (!found.length) return null;
    const each = Math.max(1, Math.min(4, Math.floor(10 / found.length)));
    const embeds = found.slice(0, 10).flatMap(({ hex, l }) => {
      const groups = [];
      l.forEach(r => { const k = r.npc + r.channels.join(), g = groups.find(x => x.k === k); if (g) { if (g.bags.length < 5) g.bags.push(r); g.n++; } else if (groups.length < each) groups.push({ k, r, bags: [r], n: 1 }); });
      return groups.map(({ r, bags, n }) => ({ title: town(r.npc), color: bar(r.colors[r.hit]), description: `채널 **${r.every ? "전체" : r.channels.join(", ")}**\n${bags.map(b => `${b.bag}  \`파트 ${"ABC"[b.hit]} #${b.colors[b.hit].toUpperCase()}\``).join("\n")}${n > bags.length ? `\n외 ${n - bags.length}종` : ""}`, footer: { text: `찾는 색 ${hex}` } }));
    });
    return { content: `**주머니 색 알림** ${c.server}, <t:${end}:t>까지 (<t:${end}:R>)\n${found.map(x => `${x.hex} ${x.l.length.toLocaleString("ko-KR")}건`).join(", ")}`, embeds };
  }
  // 저장한 조건마다 카드로. 같은 상인의 같은 채널은 하나로 묶음
  function lookPost(data, looks) {
    const end = Math.floor(data.until / 1000), bar = h => { const v = parseInt(h, 16); return v === 0 ? 1 : v === 0xffffff ? 0xfffffe : v; }, found = looks.map(w => ({ w, l: findBags(data, bagFind(w)) })).filter(x => x.l.length);
    if (!found.length) return null;
    const each = Math.max(1, Math.min(4, Math.floor(10 / found.length))), embeds = found.slice(0, 10).flatMap(({ w, l }) => {
      const groups = []; l.forEach(r => { const k = r.server + r.npc + r.channels.join(), g = groups.find(x => x.k === k); if (g) { if (g.bags.length < 5) g.bags.push(r); g.n++; } else if (groups.length < each) groups.push({ k, r, bags: [r], n: 1 }); });
      return groups.map(({ r, bags, n }) => ({ title: [w.server ? "" : r.server, (data.towns || {})[r.npc], r.npc].filter(Boolean).join(" "), color: bar(r.colors[Math.max(0, r.hit)]), description: `채널 **${r.every ? "전체" : r.channels.join(", ")}**\n${bags.map(b => `${b.bag}  \`${b.colors.map((h, i) => `${"ABC"[i]} ${[0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16)).join(",")}`).join(" / ")}\``).join("\n")}${n > bags.length ? `\n외 ${n - bags.length}종` : ""}`, footer: { text: bagText(w) } }));
    });
    return { content: `**주머니 색 알림** <t:${end}:t>까지 (<t:${end}:R>)\n${found.map(x => `${bagText(x.w)}: ${x.l.length.toLocaleString("ko-KR")}건`).join("\n").slice(0, 1500)}`, embeds };
  }
  // 서버에 맡길 알림 조건. 여러 화면이 함께 쓰므로 저장된 값에서 바로 읽음. hook = { id, url }
  function alertBody(hook) {
    const read = (k, d) => { try { return JSON.parse(load(k)) || d; } catch (e) { return d; } }, favs = read("mabi-auction-favs", []), goals = read("mabi-auction-goals", {}), b = read("mabi-bags", {});
    return { id: hook.id, hook: hook.url, goals: Object.fromEntries(favs.filter(f => goals[f]).map(f => [f, goals[f]])), wishes: (read("mabi-auction-wish", {}).list || []).filter(w => !w.mute), bags: b.alert && (b.looks || []).some(w => !w.mute) ? { looks: b.looks.filter(w => !w.mute) } : b.alert && !b.looks && (b.saved || []).length ? { ...b.alert, colors: b.saved } : null };
  }

  // 검색 조건을 링크에 담을 짧은 글자로, 다시 조건으로. fields = 담아도 되는 칸 이름들. 모르는 칸과 너무 긴 글은 버리고, 쓸 것이 없으면 null
  const packWish = (w, fields) => { const text = JSON.stringify([w.word || "", w.cat || "", w.group || "", w.top || "", w.low || "", Object.fromEntries(fields.filter(k => w.f && w.f[k]).map(k => [k, w.f[k]]))]); return btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  function unpackWish(text, fields) {
    try {
      const [word, cat, group, top, low, f] = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))), ok = v => typeof v === "string" && v.length <= 60 ? v : "";
      const w = { word: ok(word), cat: ok(cat), group: ok(group), top: ok(top).replace(/[^\d,]/g, ""), low: ok(low).replace(/[^\d,]/g, ""), f: Object.fromEntries(fields.map(k => [k, ok((f || {})[k])]).filter(x => x[1])) };
      return w.word || w.cat || w.group || w.top || w.low || Object.keys(w.f).length ? w : null;
    } catch (e) { return null; }
  }
  return { front, packWish, unpackWish, enchants, tone, keepBook, findBags, bagSales, bagFind, bagText, bagPost, alertBody, byPrice, itemTest, markFor, newFor, alertsFor, STATS, compareRows, optionDeals, similarDeals, midOf, goldText, STAT_ROWS, SET_ROWS, CHARM, CHARM_ROWS, MORE, charmVal, statOf, wishName, bigText, kindOf, KIND_ORDER, readEffect, readEnchants, effectText, effectSum, words, gearTest, markOf, newestAt, shared, history, shops, lowsFile, bags, sold, deals, readDeals, lowsOf, forget, trendOf, trendFile, trendIn, trendBox, chartBox, market, gear, dye, readGear, reforged, rank, readColor, hexOf, colorGap, mostGap, errOf, colorsOf, GROUPS, TREE, fits, SECTS, sectOf, sectTop, inGroup, worn, groupOf, colorOf, squash, load, store };
})();
