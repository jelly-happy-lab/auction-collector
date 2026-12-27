// trades 가지에 쌓은 팔린 가격을 화면에 쓸 작은 파일로 정리합니다. 쓰는 법: node tools/sold-site.mjs 모은폴더 나올파일
import fs from "node:fs";
import { load } from "./load.mjs";
const [dir, to] = process.argv.slice(2);
if (!fs.existsSync(`${dir}/months`)) { console.log("모은 거래가 없습니다."); process.exit(0); }
load(process.env.NEED || dir);
const out = COLLECT.soldSite(Object.fromEntries(fs.readdirSync(`${dir}/months`).map(f => [f.replace(".json", ""), JSON.parse(fs.readFileSync(`${dir}/months/${f}`, "utf8"))])), Date.now(), fs.existsSync(`${dir}/state.json`) ? JSON.parse(fs.readFileSync(`${dir}/state.json`, "utf8")) : null);
fs.writeFileSync(to, JSON.stringify(out)); console.log(`팔린 가격 ${Object.keys(out.items).length}종`);
