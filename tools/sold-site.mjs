// trades 가지에 쌓은 팔린 가격을 화면에 쓸 작은 파일로 정리합니다. 쓰는 법: node tools/sold-site.mjs 모은폴더 나올파일
import fs from "node:fs";
import { load } from "./load.mjs";
const [dir, to] = process.argv.slice(2);
if (!fs.existsSync(`${dir}/months`)) { console.log("모은 거래가 없습니다."); process.exit(0); }
load(process.env.NEED || dir);
const out = COLLECT.soldSite(Object.fromEntries(fs.readdirSync(`${dir}/months`).map(f => [f.replace(".json", ""), JSON.parse(fs.readFileSync(`${dir}/months/${f}`, "utf8"))])), Date.now(), fs.existsSync(`${dir}/state.json`) ? JSON.parse(fs.readFileSync(`${dir}/state.json`, "utf8")) : null);
fs.writeFileSync(to, JSON.stringify(out)); console.log(`팔린 가격 ${Object.keys(out.items).length}종`);
// 거래 찾기에 쓸 자료는 같은 폴더의 deals.json 으로
const read = f => { try { return JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")); } catch { return null; } }, days = fs.existsSync(`${dir}/gear`) ? fs.readdirSync(`${dir}/gear`).sort().slice(-8) : [];
const deals = COLLECT.dealsSite(read("last.json"), Object.fromEntries(days.map(f => [f, read("gear/" + f)]).filter(x => x[1])), Date.now());
fs.writeFileSync(to.replace(/[^/]*$/, "deals.json"), JSON.stringify(deals)); console.log(`거래 ${deals.rows.length}건`);
// 경매장 첫 화면용 요약. 같은 폴더에 매물 시세가 있을 때만. 잘못되어도 다른 파일에는 영향이 없게
try {
  const beside = f => JSON.parse(fs.readFileSync(to.replace(/[^/]*$/, f), "utf8")), front = JSON.stringify(COLLECT.frontSite(beside("market.json"), beside("gear.json"), beside("dye.json"), out, Date.now()));
  fs.writeFileSync(to.replace(/[^/]*$/, "front.json"), front); console.log(`첫 화면 요약 ${Math.round(front.length / 1024)}KB`);
} catch (e) { console.log("첫 화면 요약은 만들지 못했습니다. " + e.message); }
