// 화면과 함께 쓰는 코드를 불러옵니다. 공개 수집 저장소에는 data.js 와 calc.js 가 없으므로, 모은 자료의 need.json 에서 재료 목록만 읽습니다.
import fs from "node:fs";
import vm from "node:vm";
globalThis.window = globalThis;
const at = f => new URL(f, import.meta.url), run = f => vm.runInThisContext(fs.readFileSync(at(f), "utf8"));
export const alone = !fs.existsSync(at("../js/data.js"));
export function load(dir) {
  if (!alone) { run("../js/data.js"); run("../js/calc.js"); }
  run("../js/auction.js"); run("./collect-core.js");
  if (!alone) return;
  globalThis.DATA = { list: JSON.parse(fs.readFileSync(`${dir}/need.json`, "utf8")) };
  // calc.js 의 buyPrice 와 같은 계산: 필요한 개수를 싼 것부터 살 때의 개당 가격
  globalThis.CALC = { buyPrice(listings, need) {
    let rest = Math.max(1, need), sum = 0, got = 0;
    listings.slice().sort((a, b) => a.price - b.price).forEach(l => { const n = Math.min(rest, l.count); sum += n * l.price; got += n; rest -= n; });
    return got ? { price: Math.ceil(sum / got), enough: rest <= 0 } : null;
  } };
}
