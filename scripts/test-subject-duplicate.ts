import { isSameSubject, subjectKey } from "../src/lib/generation/subject-duplicate";

const title57 =
  "解体現場の廃材分別で品質を保つための実装手順と現場チェック体制";
const title58 =
  "解体現場の廃材分別で品質を落とさないための実装手順と現場チェック体制";
const other = "解体現場の廃材選別で効率を上げるための実装手順と分別基準の運用";

const same = isSameSubject(title57, title58);
const different = isSameSubject(title57, other);

console.log("57 key:", subjectKey(title57));
console.log("58 key:", subjectKey(title58));
console.log("57 and 58 duplicate:", same);
console.log("57 and 38 duplicate:", different);

if (!same) {
  console.error("FAIL: 57番と58番が重複と判定されませんでした");
  process.exit(1);
}
if (different) {
  console.error("FAIL: 別主題まで重複と判定されました");
  process.exit(1);
}
console.log("PASS");
