/*
  [시세 모으기] 재료 시세와 경매장 전체 목록을 어떻게 받을지 정하고 결과를 정리합니다.
  깃허브에서는 collect.mjs 가, 검사할 때는 tests.html 이 부릅니다. 키와 통신은 여기서 다루지 않습니다.
  매물 목록은 남기지 않고, 아이템별로 계산한 값만 남깁니다.
*/
window.COLLECT = (function () {
  const HOUR = 36e5, DAY = 24 * HOUR;
  let DAY_MAX = 6000; // 서비스 단계 키는 하루 2천만 번. 잘못 되풀이해도 과하지 않게 스스로 둔 한도 (전체 한 번에 약 350번)
  const EVERY = 2 * HOUR, EVERY_NONE = 20 * HOUR; // 재료를 다시 받는 최소 간격, 매물이 없던 재료의 간격
  const CATS = "개조석, 검, 경갑옷, 기타, 기타 소모품, 기타 스크롤, 기타 장비, 기타 재료, 꼬리, 날개, 낭만농장/달빛섬, 너클, 던전 통행증, 도끼, 도면, 둔기, 듀얼건, 랜스, 로브, 마기그래프, 마기그래프 도안, 마도서, 마리오네트, 마법가루, 마비노벨, 마족 스크롤, 말풍선 스티커, 매직 크래프트, 모자/가발, 방패, 변신 메달, 보석, 분양 메달, 불타래, 뷰티 쿠폰, 생활 도구, 석궁, 수리검, 스케치, 스태프, 신발, 실린더, 아틀라틀, 악기, 알반 훈련석, 액세서리, 양손 장비, 얼굴 장식, 에이도스, 에코스톤, 염색 앰플, 오브, 옷본, 원거리 소모품, 원드, 음식, 의자/사물, 인챈트 스크롤, 장갑, 제련/블랙스미스, 제스처, 주머니, 중갑옷, 책, 천옷, 천옷/방직, 체인 블레이드, 토템, 유물, 퍼퓸, 페이지, 포션, 피니 펫, 핀즈비즈, 한손 장비, 핸들, 허브, 활, 힐웬 공학, 대형 낫, 힐링 원드, 펫 토템, 애뮬릿, 대미지 스킨".split(", "); // 뒤의 다섯은 넥슨 문서에 없지만 게임과 API 에는 있음 (2026-12-28 확인)
  // 세공과 인챈트를 모으는 장비 분류
  const CHARM = ["토템", "펫 토템", "애뮬릿", "에코스톤", "유물", "분양 메달"]; // 효과와 수치가 매물마다 다른 것. 장비처럼 옵션까지 모음
  const EQUIP = "검, 도끼, 둔기, 랜스, 활, 석궁, 아틀라틀, 듀얼건, 수리검, 너클, 스태프, 원드, 실린더, 체인 블레이드, 핸들, 오브, 마도서, 한손 장비, 양손 장비, 악기, 마리오네트, 경갑옷, 중갑옷, 천옷, 로브, 장갑, 신발, 모자/가발, 방패, 액세서리, 얼굴 장식, 날개, 꼬리, 기타 장비, 생활 도구, 대형 낫, 힐링 원드".split(", ").concat(CHARM);
  const MORE = ["음식", "주머니"], WITH = EQUIP.concat(MORE); // 매물은 옵션까지 모으고(음식 효과, 주머니 색), 팔린 기록은 이름으로만 셈
  const BIG = ["천옷", "모자/가발", "액세서리", "신발", "장갑", "날개"]; // 쪽이 많은 장비 분류
  const EQUIP_SMALL = EQUIP.filter(c => !BIG.includes(c));
  // 이름이 모두 같아서 표시 이름으로 나눠야 하는 분류
  const BY_DISPLAY = ["옷본", "도면", "분양 메달", "변신 메달", "마기그래프", "마기그래프 도안", "스케치", "불타래"];

  // 조회할 재료와 일주일에 필요한 개수
  function names(D, C) {
    if (D.list) return { need: D.list.need, spare: D.list.spare, extra: new Set(D.list.extra), direct: new Set(D.list.direct), watch: D.list.watch || [] }; // 공개 수집 저장소에서는 미리 뽑아 둔 목록(need.json)만 씀
    const items = D.posts.flatMap(p => C.itemsOf(D, p.id));
    const need = C.needs(D, items.map(i => ({ item: i, qty: i.limit })));
    Object.keys(D.crops).forEach(n => { delete need[n]; }); // 등급마다 이름이 다른 농장 작물은 조회하지 않음
    D.guarantees.forEach(g => { if (g.item) need[g.item] = 1; }); // 보증서 가격도 함께
    // 다음에 뽑힐 수 있는 6티어의 재료. 따로 조회하지 않고, 전체를 받을 때만 함께 정리함
    const spare = C.needs(D, Object.values(D.tier6All).flat().map(i => ({ item: i, qty: i.limit })));
    Object.keys(spare).forEach(n => { if (n in need || D.crops[n]) delete spare[n]; });
    return { need, spare, extra: new Set(D.guarantees.map(g => g.item).filter(Boolean)), direct: new Set(items.flatMap(i => Object.keys(i.mats))), watch: [...new Set([...D.jobs.flatMap(j => Object.keys(j.gives)), ...D.rare.map(r => r.name), ...D.wild.map(r => r.name), ...Object.keys(spare)])].filter(n => !(n in need)) }; // watch: 매물이 적어도 날마다의 최저가를 남길 것 (알바 보상, 채집물, 다른 달 6티어의 재료)
  }

  // 다시 받을 때가 된 재료를 오래된 것부터. 같은 때 받았으면 교환 재료부터. 보증서는 처음 한 번만 받고, 그 뒤에는 전체를 받을 때 함께 새로 고침
  function due(D, C, old, now) {
    const { need, direct, extra } = names(D, C), rec = old.items || {};
    return Object.keys(need).filter(n => !rec[n] || !extra.has(n) && now - rec[n].t >= (rec[n].p === null ? EVERY_NONE : EVERY))
      .sort((a, b) => (rec[a] ? rec[a].t : 0) - (rec[b] ? rec[b].t : 0) || direct.has(b) - direct.has(a));
  }

  const usedOf = (old, now) => (old.calls || []).filter(c => now - c.t < DAY);
  const unknown = e => e.code === "OPENAPI00003" || e.code === "OPENAPI00004"; // 넥슨이 모르는 이름
  function price(C, list, need, now) {
    const r = C.buyPrice(list, need);
    return r ? { p: r.price, t: now, ...(r.enough ? {} : { few: true }) } : { p: null, t: now };
  }
  function start({ D, C, old, now }) {
    const { need, spare } = names(D, C), calls = usedOf(old, now), items = {};
    Object.keys({ ...need, ...spare }).forEach(n => { const r = (old.items || {})[n]; if (r && now - r.t < 30 * DAY) items[n] = r; });
    return { need, spare, calls, items, left: DAY_MAX - calls.reduce((s, c) => s + c.n, 0) };
  }
  const finish = (s, now, used, stop) => {
    if (used) s.calls.push({ t: now, n: used });
    return { source: "Data based on NEXON Open API", updated: now, items: s.items, calls: s.calls, stop };
  };

  /*
    재료만 이름으로 하나씩 조회. list({ item_name }, 다음 쪽) -> { items, next }
    돌려주는 값: { items: { 이름: { p: 가격 또는 null, t: 받은 시각, few: 매물 부족 } }, calls, stop }
  */
  async function run({ D, C, old, now, list }) {
    const s = start({ D, C, old, now });
    let used = 0, stop = "";
    for (const name of due(D, C, old, now)) {
      let all = [], next = null, page = 0;
      try {
        do {
          if (used >= s.left) { stop = "LIMIT"; break; }
          used++;
          const r = await list({ item_name: name }, next);
          all = all.concat(r.items.filter(i => i.item_name === name && !half(i))); next = r.next;
        } while (next && ++page < 4);
      } catch (e) { if (!unknown(e)) stop = e.code || "ERROR"; }
      if (stop) break;
      s.items[name] = price(C, all.map(i => ({ price: i.auction_price_per_unit, count: i.item_count })), s.need[name], now);
    }
    return finish(s, now, used, stop);
  }

  // 목록에서 아이템을 나누는 이름. 인챈트 스크롤은 어떤 인챈트인지까지
  // 만들다 만 아이템은 이름이 완성품과 같아서 최저가를 헷갈리게 함. 재료 시세에서는 빼고, 경매장에서는 다른 이름으로 나눔
  const half = i => /미완성/.test(i.item_display_name || "") && !/미완성/.test(i.item_name);
  function label(i) {
    if (half(i)) return i.item_name + " (미완성)";
    if (i.auction_item_category === "인챈트 스크롤") {
      const o = (i.item_option || []).find(x => /인챈트 종류/.test(x.option_type || ""));
      if (o && o.option_value) return `${i.item_name}: ${o.option_value}`;
    }
    if (i.auction_item_category === "분양 메달") { const o = (i.item_option || []).find(x => x.option_type === "펫 정보" && x.option_sub_type === "종족명"); if (o && o.option_value) return `분양 메달: ${o.option_value}`; } // 이름이 모두 같아서 펫 이름으로 나눔
    return BY_DISPLAY.includes(i.auction_item_category) ? i.item_display_name || i.item_name : i.item_name;
  }

  /*
    장비 한 개의 옵션을 "종류|구분|값|설명" 글자로. 화면에서 다시 나눠 보여 줌
    내구력과 숙련은 매물마다 달라서 빼고, 색상은 따로 둠. 인챈트, 세공, 개조, 에르그처럼 값이 달라지는 옵션이 없으면 빈 목록 (최저가는 market 에 있음)
  */
  const PLAIN = /^(내구력|숙련)/, WORTH = /인챈트|세공|에르그|개조|세트/;
  // 토템, 에코스톤, 유물의 옵션. 유물에는 인챈트도 붙음
  function charmOpts(i) {
    return (i.item_option || []).filter(o => /^(토템|에코스톤|무리아스 유물)/.test(o.option_type || "") || (o.option_type === "펫 정보" && !/종족명|나이|펫 포인트/.test(o.option_sub_type || "")) || (i.auction_item_category === "유물" && o.option_type === "인챈트")).map(o => [o.option_type, o.option_sub_type || "", String(o.option_value === null || o.option_value === undefined ? "" : o.option_value).replace(/\s+/g, " ").replace(/\s*\([\d.]+\s*\)$/, "").trim(), o.option_type === "인챈트" ? String(o.option_desc || "").trim() : ""].map(t => t.replace(/\|/g, "/")).join("|"));
  }
  const geared = i => EQUIP.includes(i.auction_item_category) || charmOpts(i).length > 0; // 옵션까지 모으는 아이템인지
  // 음식의 품질과 효과. 효과의 차례 번호는 뜻이 없어 뺌. 보석의 크기는 2026-02-12 패치에서 없어져 모으지 않음
  const moreOpts = i => (i.item_option || []).filter(o => /^(품질|사용 효과|조미료 효과)$/.test(o.option_type || "") && o.option_value).map(o => [o.option_type, "", String(o.option_value).replace(/\|/g, "/").replace(/\s+/g, " ").trim(), ""].join("|"));
  const tintOf = (i, opts) => opts.length || i.auction_item_category === "주머니" ? AUCTION.colorsOf(i).slice(0, 3).map(t => AUCTION.hexOf(t).slice(1)).join("") : "";
  function optionsOf(i) {
    if (MORE.includes(i.auction_item_category)) return moreOpts(i);
    const charm = charmOpts(i); if (charm.length || CHARM.includes(i.auction_item_category)) return charm;
    const list = (i.item_option || []).filter(o => o.option_type && !PLAIN.test(o.option_type) && !/색상/.test(`${o.option_type} ${o.option_sub_type || ""}`));
    if (!list.some(o => WORTH.test(o.option_type))) return [];
    const text = v => v === null || v === undefined ? "" : String(v).replace(/\|/g, "/").trim();
    return list.map(o => [o.option_type, o.option_sub_type, [text(o.option_value), text(o.option_value2)].filter(Boolean).join(" ~ "), o.option_desc].map(text).join("|"));
  }

  // 염색 앰플 한 개의 색. AUCTION(js/auction.js)의 색상 읽기를 함께 씀
  const DYE = "염색 앰플";
  function dyeOf(i) {
    const c = AUCTION.colorsOf(i)[0];
    return c ? AUCTION.hexOf(c).slice(1) : "";
  }

  /*
    두 시간마다 확인할 때 이번에 무엇을 받을지. 돌려주는 값: all 경매장 전체, mats 교역 재료만, none 아직 받을 때가 아님
    전체는 3시간이 지나면. 깃허브가 한 시간쯤 늦어도 하루 네 번(11, 15, 19, 23시쯤)이 됨. 실패하면 다음 확인 때 다시 함
    재료는 마지막으로 받고 5시간이 지나면. 전체를 받으면 재료도 함께 새로워짐
  */
  const middleOf = l => l.sort((a, b) => a - b)[l.length >> 1] || 0;
  function plan(old, market, now, force) {
    const full = market ? middleOf(market.cats.map(c => c.t)) : 0, mats = middleOf(Object.values((old && old.items) || {}).filter(r => r.p !== null).map(r => r.t));
    const can = canScan(old || {}, market, now);
    if (can && (force || !market || now - full >= 3 * HOUR)) return "all";
    return force || now - mats >= 5 * HOUR ? "mats" : "none";
  }

  // 하루에 남은 횟수로 경매장 전체를 받을 수 있는지 (지난번에 든 횟수에 여유를 더함)
  const room = (old, now) => DAY_MAX - usedOf(old, now).reduce((s, c) => s + c.n, 0);
  const canScan = (old, market, now) => room(old, now) >= ((market && market.pages) || 330) + 15;

  /*
    경매장 전체를 분류별로 받아 아이템별 최저가와 매물 수로 정리. 재료 시세도 함께 새로 계산함
    끝까지 받지 못한 분류는 지난 자료를 그대로 둠
    market: { updated, pages, cats: [{ name, t }], items: [[이름, 분류 번호, 최저가, 매물 수, 총 개수, 등록가의 중간값]] }
    gear: { cats: [{ name, t }], names: [장비 이름], opts: ["종류|구분|값|설명"], rows: [[이름 번호, 분류 번호, 최저가, 매물 수, [옵션 번호], 색상 코드]] }
      옵션이 모두 같은 장비를 한 줄로 묶음. 색상은 그중 가장 싼 매물의 것
    dye: { t, names: [이름], rows: [[이름 번호, 색상 코드, 최저가, 매물 수]], other: [색을 읽지 못한 옵션 예시] }
    lows: { updated, items: { 이름: [[개당 가격, 개수] 싼 순서 열둘] } } 매물이 둘 이상이고 장비가 아닌 것. 염색 앰플은 색이 정해지지 않은 것만(정해진 것은 색마다 dye 에 있음). 아이템을 눌렀을 때 보여 줌
    only: 이 분류만 받고 나머지는 지난 자료를 둠
  */
  async function scan({ D, C, old, market, gear: hadGear, dye, lows: hadLows, now, list, only }) {
    const s = start({ D, C, old, now }); s.need = { ...s.spare, ...s.need };
    const before = market || { cats: [], items: [] };
    const cats = CATS.map(name => { const o = before.cats.find(c => c.name === name); return { name, t: o && now - o.t < 30 * DAY ? o.t : 0 }; });
    let dyes = dye || { t: 0, names: [], rows: [], other: [] };
    const lows = {}, oldLows = (hadLows && hadLows.items) || {}, rows = [], mats = {}, gear = new Map(), had = hadGear || { cats: [], names: [], opts: [], rows: [] };
    const gearCats = WITH.map(name => { const o = had.cats.find(c => c.name === name); return { name, t: o && now - o.t < 30 * DAY ? o.t : 0 }; });
    const keep = (name, cat, min, n, opts, tint) => {
      const k = [name, cat, ...opts, ...(WITH[cat] === "주머니" ? [tint] : [])].join("\n"), g = gear.get(k);
      if (!g) gear.set(k, [name, cat, min, n, opts, tint]);
      else { if (min < g[2]) { g[2] = min; g[5] = tint; } g[3] += n; }
    };
    let used = 0, stop = "", look = before.look || []; // look: 인챈트 스크롤에 옵션 설명이 오는지 알아보려고 남기는 예시 둘
    for (let c = 0; c < CATS.length; c++) {
      const got = new Map(), seen = {}, found = [], e = WITH.indexOf(CATS[c]), tint = new Map(), other = new Set();
      let next = null, done = false;
      if (!stop && (!only || only.includes(CATS[c]))) try {
        do {
          if (used >= s.left) { stop = "LIMIT"; break; }
          used++;
          const r = await list({ auction_item_category: CATS[c] }, next);
          if (CATS[c] === "인챈트 스크롤" && r.items.length) look = r.items.slice(0, 2).map(i => i.item_option || []);
          r.items.forEach(i => {
            const k = label(i), g = got.get(k) || [k, c, Infinity, 0, 0, [], []];
            g[2] = Math.min(g[2], i.auction_price_per_unit); g[3]++; g[4] += i.item_count; g[5].push(i.auction_price_per_unit); g[6].push([i.auction_price_per_unit, i.item_count]); got.set(k, g);
            if (e >= 0) {
              const opts = optionsOf(i); // 옵션이 없는 장비는 이름별로 한 줄로 묶임
              found.push([half(i) || CATS[c] === "분양 메달" ? label(i) : i.item_name, e, i.auction_price_per_unit, 1, opts, tintOf(i, opts)]);
            }
            if (CATS[c] === DYE) {
              const hex = dyeOf(i), k2 = i.item_name + "|" + hex, d = tint.get(k2) || [i.item_name, hex, Infinity, 0];
              if (hex) { d[2] = Math.min(d[2], i.auction_price_per_unit); d[3]++; tint.set(k2, d); }
              else if (other.size < 8) (i.item_option || []).forEach(o => other.add([o.option_type, o.option_sub_type, o.option_value].filter(Boolean).join(" ").slice(0, 60)));
            }
            if (i.item_name in s.need && !half(i)) (seen[i.item_name] = seen[i.item_name] || []).push({ price: i.auction_price_per_unit, count: i.item_count });
          });
          next = r.next; done = !next;
        } while (next);
      } catch (e) { if (unknown(e)) done = true; else stop = e.code || "ERROR"; }
      if (done) {
        cats[c].t = now; rows.push(...[...got.values()].map(g => [...g.slice(0, 5), g[5].sort((a, b) => a - b)[g[5].length >> 1]]));
        if ((e < 0 || CHARM.includes(CATS[c]) || MORE.includes(CATS[c]))) got.forEach(g => { if (g[3] > 1 && !(CATS[c] === DYE && [...tint.values()].some(d => d[0] === g[0]))) lows[g[0]] = g[6].sort((a, b) => a[0] - b[0]).slice(0, 12); });
        if (e >= 0) { gearCats[e].t = now; found.forEach(f => keep(...f)); }
        if (CATS[c] === DYE) {
          const names = [...new Set([...tint.values()].map(d => d[0]))];
          dyes = { source: "Data based on NEXON Open API", updated: now, t: now, names, rows: [...tint.values()].map(d => [names.indexOf(d[0]), ...d.slice(1)]), other: [...other].slice(0, 8) };
        }
        Object.entries(seen).forEach(([n, l]) => { mats[n] = (mats[n] || []).concat(l); });
      } else if (cats[c].t) before.items.filter(r => before.cats[r[1]].name === CATS[c]).forEach(r => { if (oldLows[r[0]]) lows[r[0]] = oldLows[r[0]]; });
      if (!done && cats[c].t) rows.push(...before.items.filter(r => before.cats[r[1]].name === CATS[c]).map(r => [r[0], c, ...r.slice(2)]));
      if (!done && e >= 0 && gearCats[e].t) had.rows.filter(r => had.cats[r[1]].name === CATS[c]).forEach(r => keep(had.names[r[0]], e, r[2], r[3], r[4].map(o => had.opts[o]), r[5]));
    }
    Object.keys(mats).forEach(n => { s.items[n] = price(C, mats[n], s.need[n], now); });
    // 모든 분류를 끝까지 봤는데도 없던 재료는 매물 없음
    if (!stop && !only) Object.keys(s.need).filter(n => !mats[n]).forEach(n => { s.items[n] = { p: null, t: now }; });
    return { prices: finish(s, now, used, stop), market: { source: "Data based on NEXON Open API", updated: now, pages: stop || only ? before.pages || 0 : used, cats, look, items: rows }, gear: pack(), dye: dyes, lows: { source: "Data based on NEXON Open API", updated: now, items: lows } };
    // 같은 글자를 되풀이하지 않게 번호로 바꿈
    function pack() {
      const names = [], opts = [], id = (list, map, v) => { if (!map.has(v)) { map.set(v, list.length); list.push(v); } return map.get(v); }, a = new Map(), b = new Map();
      const packed = [...gear.values()].map(g => [id(names, a, g[0]), g[1], g[2], g[3], g[4].map(o => id(opts, b, o)), g[5]]);
      return { source: "Data based on NEXON Open API", cats: gearCats, names, opts, rows: packed };
    }
  }

  /*
    재료 시세를 하루에 하나씩, 그날의 가장 낮은 값으로 남김. 1년이 지난 것은 지움. 지금 시세는 30일 안에 새로 받고(넥슨 안내), 이 기록은 우리가 하루에 하나로 정리한 값
    old: 지난 기록, lists: 재료 시세 묶음들. 돌려주는 값: { updated, items: { 이름: [[날짜 번호, 가격]] } }. 날짜 번호 = 1970년부터 센 한국 날짜
  */
  const dayOf = t => Math.floor((t + 9 * HOUR) / DAY);
  const KEEP = 365, SPAN = 180; // 재료는 1년, 종류가 많은 경매장 전체는 휴대폰에서 받을 수 있게 반년
  function history(old, lists, now) {
    const items = {}, first = dayOf(now) - KEEP + 1;
    const put = (name, day, p) => {
      if (day < first || !(p > 0)) return;
      const l = items[name] = items[name] || [], had = l.find(x => x[0] === day);
      if (had) had[1] = Math.min(had[1], p); else l.push([day, p]);
    };
    Object.entries((old && old.items) || {}).forEach(([n, l]) => l.forEach(([day, p]) => put(n, day, p)));
    lists.forEach(l => Object.entries(l || {}).forEach(([n, r]) => put(n, dayOf(r.t), r.p)));
    Object.values(items).forEach(l => l.sort((a, b) => a[0] - b[0]));
    return { source: "Data based on NEXON Open API", updated: now, items };
  }

  /*
    경매장 아이템의 하루 최저가. 장비(무기, 방어구, 장신구)는 옵션마다 값이 달라 빼고, 매물이 10건 이상인 아이템과 교역 재료, 알바 보상, 채집물(need)만 새로 넣음
    한 번 넣은 아이템은 매물이 줄어도 이어서 남김. 휴대폰에서 가볍게 받도록 날짜는 한 번만 적음
    돌려주는 값: { updated, first: 첫 칸의 날짜 번호, items: { 이름: [첫날 값, 다음 날 값, ...] } }. 값이 없는 날은 0
  */
  // 추이를 쌓을 매물 수. 1억이 넘는 아이템은 귀해서 매물이 적으므로 3건부터
  const MANY = 10, DEAR = 1e8, FEW = 3;
  function marketHistory(old, market, need, now) {
    const today = dayOf(now), start = today - SPAN + 1, all = {};
    const put = (name, day, p) => {
      if (day < start || day > today || !(p > 0)) return;
      const l = all[name] = all[name] || new Array(SPAN).fill(0), k = day - start;
      l[k] = l[k] ? Math.min(l[k], p) : p;
    };
    const worn = new Set(((market && market.items) || []).filter(i => AUCTION.worn(market.cats[i[1]].name)).map(i => i[0]));
    Object.entries((old && old.items) || {}).forEach(([n, l]) => { if (!worn.has(n)) l.forEach((p, k) => put(n, old.first + k, p)); });
    const kept = new Set(Object.keys(all));
    ((market && market.items) || []).forEach(([n, c, min, count]) => {
      const cat = market.cats[c];
      if (cat.t && !AUCTION.worn(cat.name) && (count >= MANY || (min >= DEAR && count >= FEW) || n in need || kept.has(n))) put(n, dayOf(cat.t), min);
    });
    // 아무 값도 없는 앞쪽 날짜와, 끝의 빈칸은 덜어 냄
    const lists = Object.values(all), skip = Math.max(0, Math.min(SPAN - 1, ...lists.map(l => l.findIndex(Boolean))));
    const items = Object.fromEntries(Object.entries(all).map(([n, l]) => { let end = SPAN; while (!l[end - 1]) end--; return [n, l.slice(skip, end)]; }));
    return { source: "Data based on NEXON Open API", updated: now, first: start + skip, items };
  }

  /*
    달마다 따로 남기는 기록. 화면에서 쓰는 추이는 기간이 지나면 덜어 내지만, 이 파일은 지우지 않고 계속 쌓음
    old: 그 달의 지난 파일, month: "2026-12". 돌려주는 값: { month, items: { 이름: { 일: 가격 } } }
  */
  const monthOf = t => new Date(t + 9 * HOUR).toISOString().slice(0, 7);
  function archive(old, month, trend, hist) {
    const items = JSON.parse(JSON.stringify((old && old.items) || {}));
    const put = (n, day, p) => { const d = new Date(day * DAY).toISOString(); if (!(p > 0) || d.slice(0, 7) !== month) return; const l = items[n] = items[n] || {}, k = Number(d.slice(8, 10)); l[k] = l[k] ? Math.min(l[k], p) : p; };
    Object.entries(trend.items).forEach(([n, l]) => l.forEach((p, k) => put(n, trend.first + k, p)));
    Object.entries(hist.items).forEach(([n, l]) => l.forEach(([day, p]) => put(n, day, p)));
    return { source: "Data based on NEXON Open API", month, items };
  }

  /*
    [팔린 가격] 넥슨은 최근 1시간의 거래만 줌. 겹치게 받아서 거래 번호로 두 번 세지 않게 하고, 아이템마다 하루씩 정리해 쌓음
    book: { seen: { 거래 번호: 시각(분) }, days: { "2026-12-27": { 이름: [분류 번호, 개수, 골드, 마지막 시각(분), { 가격: 거래 수 }] } }, months: { "2026-12": { 이름: { 일: [가운데 값, 거래 수, 개수, 최저, 최고] } } }, dear: { "2026-12": [[시각(분), 이름, 가격, 개수, [옵션]]] } }
    deals: 넥슨이 준 거래들. 돌려주는 값: { book, added 새로 더한 거래 수 }. days 는 이틀치만 남기고,
    gear: { "2026-12-27": { opts: [글자], rows: [[시각(분), 이름, 가격, 개수, [옵션 번호]]] } } 인챈트나 세공이 붙은 장비 거래. 날마다 한 파일이라 오늘과 어제 것만 넘겨받아 더함
    months 와 dear(1억 이상 거래)는 계속 쌓음
  */
  const dateOf = min => new Date(min * 6e4 + 9 * HOUR).toISOString().slice(0, 10);
  const minuteOf = text => { const s = String(text), t = Date.parse(s); return Math.floor((Number.isNaN(t) ? Date.parse(s.replace(/^(\S+T\d\d:\d\d).*$/, "$1:00Z")) : t) / 6e4); };
  function soldOf(prices) { // { 가격: 거래 수 } -> [가운데 값, 거래 수, 최저, 최고]
    const l = Object.entries(prices).map(([p, n]) => [Number(p), n]).sort((a, b) => a[0] - b[0]), all = l.reduce((s, x) => s + x[1], 0);
    let k = 0; const mid = l.find(x => (k += x[1]) * 2 >= all);
    return [mid[0], all, l[0][0], l[l.length - 1][0]];
  }
  function sold(old, deals, now) {
    const book = { seen: {}, days: {}, months: {}, dear: {}, gear: {}, hours: {}, recent: [], last: {}, ...JSON.parse(JSON.stringify(old || {})) }, nowMin = Math.floor(now / 6e4), touched = new Set(), index = {};
    let added = 0;
    deals.forEach(i => {
      const at = minuteOf(i.date_auction_buy), price = i.auction_price_per_unit, id = i.auction_buy_id;
      if (!id || book.seen[id] || !(price > 0) || !(at > nowMin - 180 && at <= nowMin + 5)) return;
      book.seen[id] = at; added++;
      { const h = Math.floor(at / 60), l = book.hours[h] = book.hours[h] || {}, k = label(i); l[k] = (l[k] || 0) + 1; book.recent.push([at, k, price, i.item_count]); }
      const date = dateOf(at), day = book.days[date] = book.days[date] || {}, name = label(i), r = day[name] = day[name] || [CATS.indexOf(i.auction_item_category), 0, 0, 0, {}];
      r[1] += i.item_count; r[2] += price * i.item_count; r[3] = Math.max(r[3], at); r[4][price] = (r[4][price] || 0) + 1; touched.add(date + "\n" + name);
      const worth = geared(i) && optionsOf(i).length > 0;
      if (!worth) (book.last[name] = book.last[name] || []).push([at, price, i.item_count]); // 옵션이 있는 장비는 gear 에 다 있음
      if (geared(i)) {
        const opts = optionsOf(i), g = opts.length && (book.gear[date] = book.gear[date] || { opts: [], rows: [] }), at2 = g && (index[date] = index[date] || new Map(g.opts.map((o, k) => [o, k])));
        if (g) g.rows.push([at, name, price, i.item_count, opts.map(o => { if (!at2.has(o)) { at2.set(o, g.opts.length); g.opts.push(o); } return at2.get(o); })]);
      }
      if (price >= DEAR) (book.dear[date.slice(0, 7)] = book.dear[date.slice(0, 7)] || []).push([at, name, price, i.item_count, geared(i) ? optionsOf(i) : []]);
    });
    touched.forEach(k => {
      const [date, name] = k.split("\n"), r = book.days[date][name], [mid, n, low, high] = soldOf(r[4]), m = book.months[date.slice(0, 7)] = book.months[date.slice(0, 7)] || {};
      (m[name] = m[name] || {})[Number(date.slice(8))] = [mid, n, r[1], low, high];
    });
    Object.keys(book.seen).forEach(id => { if (book.seen[id] < nowMin - 180) delete book.seen[id]; });
    // 시간마다 센 거래 수는 하루 남짓, 방금 팔린 것은 10만 골드 이상 백 건과 나머지 쉰 건만 남김
    Object.keys(book.hours).forEach(h => { if (h < Math.floor(nowMin / 60) - 25) delete book.hours[h]; });
    { const l = book.recent.sort((a, b) => b[0] - a[0]); book.recent = [...l.filter(r => r[2] >= 1e5).slice(0, 100), ...l.filter(r => r[2] < 1e5).slice(0, 50)].sort((a, b) => b[0] - a[0]); }
    // 아이템마다 마지막으로 팔린 열두 건. 한 달이 지난 것은 지움
    Object.keys(book.last).forEach(k => { const l = book.last[k].filter(r => r[0] > nowMin - 43200).sort((a, b) => b[0] - a[0]).slice(0, 12); if (l.length) book.last[k] = l; else delete book.last[k]; });
    Object.keys(book.days).forEach(d => { if (d < dateOf(nowMin - 1440)) delete book.days[d]; });
    return { book, added };
  }

  /*
    거래 찾기에 쓸 자료. last = { 이름: [[시각(분), 가격, 개수]] }, gears = { 날짜: { opts, rows } } (sold 의 gear)
    돌려주는 값: { names, opts, rows: [[시각(분), 이름 번호, 가격, 개수, [옵션 번호]]] } 새것부터. 옵션이 있는 장비는 일주일치 전부, 나머지는 아이템마다 열두 건
  */
  function dealsSite(last, gears, now) {
    const names = [], opts = [], at = new Map(), ot = new Map(), id = (m, l, v) => { if (!m.has(v)) { m.set(v, l.length); l.push(v); } return m.get(v); }, rows = [];
    Object.entries(last || {}).forEach(([n, l]) => l.forEach(r => rows.push([r[0], id(at, names, n), r[1], r[2]])));
    Object.values(gears || {}).forEach(g => g.rows.forEach(r => { if (r[0] > now / 6e4 - 10080) rows.push([r[0], id(at, names, r[1]), r[2], r[3], r[4].map(o => id(ot, opts, g.opts[o]))]); }));
    return { source: "Data based on NEXON Open API", updated: now, names, opts, rows: rows.sort((a, b) => b[0] - a[0]) };
  }

  /*
    화면에 올릴 팔린 가격. months: { "2026-12": 달 기록 }
    돌려주는 값: { first 기록이 시작된 날짜 번호, items: { 이름: [최근 7일 거래 수, 최근 7일 거래가(가운데 값), 마지막으로 팔린 날짜 번호, 그날 거래가, 최근 1시간 거래 수, 최근 24시간 거래 수, 24시간 거래가, 기록 전체 거래 수, 기록 전체 거래가] }, recent: [[시각(분), 이름, 가격, 개수]] }
    state: 시간마다 센 것(hours), 이틀치(days), 방금 팔린 것(recent)이 든 state.json. 없으면 뒤의 세 값은 0
  */
  function soldSite(months, now, state) {
    const all = {}, items = {}, today = dayOf(now); let first = today;
    Object.entries(months).forEach(([m, list]) => Object.entries(list).forEach(([name, days]) => Object.entries(days).forEach(([d, r]) => {
      const day = Date.parse(`${m}-${String(d).padStart(2, "0")}T00:00:00Z`) / DAY; first = Math.min(first, day); (all[name] = all[name] || []).push([day, r[0], r[1]]);
    })));
    Object.entries(all).forEach(([name, l]) => {
      l.sort((a, b) => a[0] - b[0]);
      const every = {}; l.forEach(([, mid, n]) => { every[mid] = (every[mid] || 0) + n; }); const [allMid, allN] = soldOf(every);
      const week = {}; l.filter(x => x[0] > today - 7).forEach(([, mid, n]) => { week[mid] = (week[mid] || 0) + n; });
      const [mid, n] = Object.keys(week).length ? soldOf(week) : [0, 0], last = l[l.length - 1];
      items[name] = [n, mid, last[0], last[1], 0, 0, 0, allN, allMid];
    });
    // 한 시간 칸으로 세어 두었으므로, 걸쳐 있는 맨 뒤 칸은 겹치는 만큼만 나눠 더함
    const min = now / 6e4, h = Math.floor(min / 60), part = 1 - (min % 60) / 60, one = {}, day = {};
    Object.entries((state && state.hours) || {}).forEach(([k, l]) => { const back = h - Number(k); Object.entries(l).forEach(([name, c]) => { if (back <= 24) day[name] = (day[name] || 0) + (back === 24 ? c * part : c); if (back <= 1) one[name] = (one[name] || 0) + (back === 1 ? c * part : c); }); });
    const days = Object.values((state && state.days) || {});
    Object.keys(day).forEach(name => { if (!items[name]) return; const p = {}; days.forEach(d => { if (d[name]) Object.entries(d[name][4]).forEach(([v, c]) => { p[v] = (p[v] || 0) + c; }); }); items[name][4] = Math.round(one[name] || 0); items[name][5] = Math.round(day[name]); items[name][6] = Object.keys(p).length ? soldOf(p)[0] : items[name][1]; });
    return { source: "Data based on NEXON Open API", updated: now, first, hoursFrom: Math.min(h, ...Object.keys((state && state.hours) || {}).map(Number)), items, recent: (state && state.recent) || [] };
  }

  /*
    경매장 첫 화면에만 쓰는 작은 요약(front.json). 큰 파일(매물, 거래, 장비)을 받기 전에 첫 화면을 바로 채움
    고르는 계산(calc.js 의 picks)은 화면이 하고, 여기서는 뽑힐 만한 것을 넉넉히 담기만 함. 모양은 market.json, sold.json 과 같음
  */
  function frontSite(market, gear, dye, sold, now) {
    const S = sold.items, MOST = 30, cat = r => market.cats[r[1]].name, plain = r => S[r[0]] && !AUCTION.worn(cat(r)) && cat(r) !== "염색 앰플" && r[0] !== "(Unknown)", l = market.items.filter(plain);
    const hot = l.filter(r => S[r[0]][5] > 0 && (S[r[0]][6] || S[r[0]][1] || S[r[0]][3]) >= 1e5).sort((a, b) => S[b[0]][5] - S[a[0]][5]).slice(0, MOST);
    const cheap = l.filter(r => { const s = S[r[0]], gap = r[2] / s[1] - 1; return s[0] >= 5 && s[1] >= 1e5 && gap < -.09 && gap > -.61; }).sort((a, b) => (S[b[0]][1] - b[2]) - (S[a[0]][1] - a[2])).slice(0, MOST * 2);
    const items = [...new Set([...hot, ...cheap])], names = new Set(items.map(r => r[0])), rows = AUCTION.readGear(gear).rows, food = new Map();
    rows.filter(i => i.cat === "음식" && names.has(i.name)).forEach(i => food.set(i.name, (food.get(i.name) || new Set()).add(i.charms.filter(c => c.kind !== "품질").map(c => c.text).sort().join())));
    return { source: market.source, updated: market.updated, made: now, cats: market.cats.map(c => ({ name: c.name, t: c.t })), items, mixed: [...food].filter(x => x[1].size > 1).map(x => x[0]),
      sold: { updated: sold.updated, first: sold.first, hoursFrom: sold.hoursFrom, items: Object.fromEntries(items.map(r => [r[0], S[r[0]]])), recent: sold.recent.filter(r => r[1] !== "(Unknown)").slice(0, 20) },
      counts: { item: market.items.length, gear: rows.filter(i => !i.plain).filter(AUCTION.gearTest({ word: "", cat: "", group: "", top: "", low: "", f: {} })).length, ench: market.items.filter(r => cat(r) === "인챈트 스크롤").length, dye: (dye.rows || []).length, deal: Object.values(S).reduce((n, r) => n + (r[4] || 0), 0) } };
  }

  // 아이템 하나의 지금 매물. 돌려주는 값: { ready, t, name, min, n 매물 수, count 총 개수, low [[가격, 개수] 싼 순서 열둘], gear 장비면 gear.json 과 같은 모양 }
  function live(list, name, now) {
    const l = list.filter(i => i.item_name === name && !half(i)).sort((a, b) => a.auction_price_per_unit - b.auction_price_per_unit), out = { ready: true, t: now, name, min: l.length ? l[0].auction_price_per_unit : null, n: l.length, count: l.reduce((s, i) => s + i.item_count, 0), low: l.slice(0, 12).map(i => [i.auction_price_per_unit, i.item_count]) };
    if (!l.length || !l.some(i => geared(i) || MORE.includes(i.auction_item_category))) return out;
    const opts = [], at = new Map(), rows = new Map(), id = o => { if (!at.has(o)) { at.set(o, opts.length); opts.push(o); } return at.get(o); };
    l.forEach(i => { const o = optionsOf(i), tint = tintOf(i, o), k = o.join("\n") + (i.auction_item_category === "주머니" ? tint : ""), r = rows.get(k); if (r) r[3]++; else rows.set(k, [0, 0, i.auction_price_per_unit, 1, o.map(id), tint]); });
    return { ...out, gear: { cats: [{ name: l[0].auction_item_category, t: now }], names: [name], opts, rows: [...rows.values()] } };
  }

  return { allow: n => { DAY_MAX = n; }, live, sold, soldSite, frontSite, dealsSite, dateOf, KEEP, SPAN, archive, monthOf, plan, history, marketHistory, run, scan, canScan, room, due, names, label, optionsOf, CATS, EQUIP, EQUIP_SMALL, DYE, get DAY_MAX() { return DAY_MAX; } };
})();
