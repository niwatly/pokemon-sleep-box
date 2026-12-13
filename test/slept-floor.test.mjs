// 眠った時間の仮定の下限。
//   node --test test/slept-floor.test.mjs
// 個体の今の値より少ない時間は「今」にする。比較の計算（candDay）、選抜からおてつだいへ写すとき（openDetailFromCand）、
//  おてつだいの面の押せない選び肢（20-detail.js）が同じものを使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../src/box/app/${f}`, import.meta.url), "utf8");
const cand = read("35-cand.js");
import { sleptFloor } from "../calc/js/box.js";
assert.match(cand, /^const sleptFloor = \(v, p\) => BX\.sleptFloor\(v, p\);$/m, "35-cand.js は calc/js/box.js の sleptFloor を使う");

test("今の値より少ない時間は「今」にする（p001 パーモット 68055 分に 500h）", () => {
  const p = { sleep_together_minutes: 68055 };
  assert.equal(sleptFloor(500, p), "now");
  assert.equal(sleptFloor(1134, p), "now"); // 68040 分 < 68055 分
  assert.equal(sleptFloor(2000, p), 2000);
  assert.equal(sleptFloor("now", p), "now");
});

test("今の値が無い個体は、選んだ時間のまま", () => {
  assert.equal(sleptFloor(500, { sleep_together_minutes: null }), 500);
  assert.equal(sleptFloor(500, {}), 500);
});

test("比較の計算、写すとき、おてつだいの面の選び肢が sleptFloor を使う", () => {
  assert.match(readFileSync(new URL("../calc/js/box.js", import.meta.url), "utf8"), /const sl = sleptFloor\(c\.sleep, p\);/, "candDay（calc/js/box.js）");
  assert.match(cand, /slept: sleptFloor\(C\.sleep, p\)/, "openDetailFromCand（candInherit）");
  assert.match(read("20-detail.js"), /simSlept\("data-slept", c\.slept, p, \(v\) => sleptFloor\(v, p\) !== v[,)]/, "condView");
});
