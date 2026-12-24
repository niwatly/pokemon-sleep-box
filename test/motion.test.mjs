// element.animate の動きの長さの読み方
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { animateDurations } from "./lib/motion.mjs";

const ms = (src) => animateDurations(src).map((a) => a.ms);

test("keyframes に括弧があっても duration まで届く（前の読み方はここで止まり、900 を見逃した）", () => {
  assert.deepEqual(ms("el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 900 })"), [900]);
  assert.deepEqual(ms('el.animate({ transform: [`translateX(${dir * 100}%)`, "translateX(0)"] }, { easing: "ease-out", duration: 300 })'), [300]);
});
test("定数の名前、数のオプション、オプションを入れた名前をたどる", () => {
  assert.deepEqual(ms("const CAND_MOVE = 900;\ne.animate([{ transform: `translateY(${dy}px)` }], { duration: CAND_MOVE, delay: CAND_MOVE })"), [900]);
  assert.deepEqual(ms("el.animate([{ opacity: 0 }], 250)"), [250]);
  assert.deepEqual(ms("const d = 120, dir = 1, o = { duration: d, easing: 'ease-out' };\na.animate({ opacity: [0, 1] }, o);"), [120]);
});
test("トークン（--duration）を読む式は 200、掛けた式と読めない式は null", () => {
  assert.deepEqual(ms('el.animate([], { duration: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--duration")) || 200 })'), [200]);
  assert.deepEqual(ms("const DUR = durationMs();\nel.animate([], { duration: DUR })"), [200]);
  assert.deepEqual(ms('el.animate([], { duration: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--duration")) * 3 })'), [null]);
  assert.deepEqual(ms("el.animate([], opts())"), [null]);
  assert.deepEqual(ms("el.animate([{ opacity: 0 }])"), [null]);
});
// 例外は産量の枠の回転木馬（box/app/21-yield.js の YSPIN_MS、450ms。test/app.spec.mjs の「動きの長さ」と同じ）。99.9 %ile が出たときの光と星（23-kira.js）は飾りの動きなので見ない
test("今のページの animate は全部読めて、200ms 以内", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const found = [];
  for (const d of ["box/app/", "uc5/app/"]) for (const f of readdirSync(root + d).filter((f) => f.endsWith(".js") && f !== "23-kira.js")) for (const a of animateDurations(readFileSync(root + d + f, "utf8"))) found.push([`${d}${f}:${a.at}`, a.ms, d + f === "box/app/21-yield.js" && a.expr === "YSPIN_MS" ? 450 : 200]);
  assert.ok(found.length >= 10, `animate が ${found.length} か所しか見つからない`);
  assert.deepEqual(found.filter(([, v, max]) => v == null || v > max), []);
});
