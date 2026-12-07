// 続きから開くかの決まり（src/box/app/04-navfresh.js の navFresh）を試す（2026-11-22 利用者「直前まで使っていたなら、その続きから開く」）。
//   npm run test:navfresh
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/box/app/04-navfresh.js", import.meta.url), "utf8");
const { navFresh, NAV_FRESH_MIN } = new Function(src + "\nreturn { navFresh, NAV_FRESH_MIN };")();
const NOW = Date.parse("2026-11-22T12:00:00Z"), ago = (min) => new Date(NOW - min * 60e3).toISOString();

test("直前まで使っていたなら続きから（公開し直しの読み込み直しも、すぐの開き直しも同じ）", () => {
  assert.equal(navFresh(ago(0), NOW), true);
  assert.equal(navFresh(ago(3), NOW), true);
  assert.equal(navFresh(ago(NAV_FRESH_MIN), NOW), true, "区切りちょうどは続きから");
});

test("しばらく空いたら一覧から", () => {
  assert.equal(navFresh(ago(NAV_FRESH_MIN + 0.1), NOW), false);
  assert.equal(navFresh(ago(60 * 24), NOW), false);
});

test("時刻が無い、読めない、先すぎる状態は一覧から（端末の時計の少しのずれは許す）", () => {
  for (const at of [undefined, null, "", "きのう"]) assert.equal(navFresh(at, NOW), false, String(at));
  assert.equal(navFresh(ago(-0.5), NOW), true, "30 秒先は許す");
  assert.equal(navFresh(ago(-5), NOW), false, "5 分先は許さない");
});
