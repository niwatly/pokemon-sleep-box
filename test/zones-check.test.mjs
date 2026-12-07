// 区画の決まりの突き合わせ（test/lib/page.mjs の checkZones）が、当たらない選び方と測れない画面を黙って飛ばさない。
// 区画の決まりの置き場 test/zones.json（無くてよい）があれば、その required が区画の名前と状態の名前に合うかも見る
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { checkZones } from "./lib/page.mjs";
import { animateDurations } from "./lib/motion.mjs";

const SIZE = { width: 390, height: 720 };
const defs = [{ id: "d", title: "詳細", app: "x", zones: [
  { name: "値", sel: "#detail .val", required: ["開いた"], height: 40 },
  { name: "見出し", sel: "#detail .head", required: true },
  { name: "注記", sel: "#detail .warn" },
] }];
const m = (o) => ({ state: "開いた", vh: 720, zones: {}, missing: [], bad: [], over: {}, ...o });
const run = (shots) => checkZones("s", "x", SIZE, shots, { steady: false, defs }).fails;

test("全部の区画があれば通る（required でない区画は無くてよい）", () => {
  assert.deepEqual(run([{ act: "a", m: { d: m({ zones: { 値: { top: 0, h: 40 }, 見出し: { top: 0, h: 10 } }, missing: ["注記"] }) } }]), []);
});
test("required の区画が無ければ失敗", () => {
  const f = run([{ act: "a", m: { d: m({ zones: { 見出し: { top: 0, h: 10 } }, missing: ["値", "注記"] }) } }]);
  assert.equal(f.length, 1);
  assert.match(f[0], /値：.*区画が無い/);
});
test("状態つきの required は、その状態のときだけ", () => {
  assert.deepEqual(run([{ act: "a", m: { d: m({ state: "default", zones: { 見出し: { top: 0, h: 10 } }, missing: ["値"] }) } }]), []);
});
test("決まりの高さと違えば失敗、known に当たれば別の一覧", () => {
  assert.match(run([{ act: "a", m: { d: m({ zones: { 値: { top: 0, h: 41 }, 見出し: { top: 0, h: 10 } } }) } }]).join(), /高さ 41px/);
  const k = [{ ...defs[0], known: [{ check: "height", why: "直す前" }] }];
  const r = checkZones("s", "x", SIZE, [{ act: "a", m: { d: m({ zones: { 値: { top: 0, h: 41 }, 見出し: { top: 0, h: 10 } } }) } }], { steady: false, defs: k });
  assert.deepEqual(r.fails, []); assert.equal(r.known.length, 1);
});
test("測れなかった画面（MEASURE の例外）と、選び方の例外は失敗", () => {
  assert.match(run([{ act: "a", m: { d: { error: "SyntaxError: '#detail .val[' is not a valid selector" } } }]).join(), /測れない/);
  assert.match(run([{ act: "a", m: { d: m({ zones: { 値: { top: 0, h: 40 }, 見出し: { top: 0, h: 10 } }, bad: ["注記（#detail .warn[）：not a valid selector"] }) } }]).join(), /注記/);
});
test("zones.json の required は、区画の名前と状態の名前に合う", { skip: existsSync(new URL("./zones.json", import.meta.url)) ? false : "test/zones.json が無い" }, () => {
  const screens = JSON.parse(readFileSync(new URL("./zones.json", import.meta.url), "utf8")).screens;
  for (const s of screens) {
    const states = new Set(["default", ...(s.states || []).map(([n]) => n)]);
    for (const z of s.zones) if (Array.isArray(z.required)) for (const st of z.required) assert.ok(states.has(st), `${s.id}／${z.name} の required の状態 ${st} が states に無い`);
  }
});

// 動きの長さを読む部品（test/lib/motion.mjs。test/app.spec.mjs の「動きの長さが --duration 以内」が使う）
test("element.animate の長さを、括弧を含む keyframes の後のオプション、数、トークン、定数の名前から読む", () => {
  const src = [
    "el.animate([{ transform: `translateY(${dy}px)` }, { transform: \"none\" }], { duration: 200, easing: \"ease-out\" });",
    "el.animate(k, 150);",
    "const MOVE = 300; el.animate(k, { duration: MOVE });",
    "const o = { duration: durationMs(), fill: \"both\" }; el.animate(k, o);",
    "el.animate(k, { duration: d * 2 });",
  ].join("\n");
  assert.deepEqual(animateDurations(src).map((a) => a.ms), [200, 150, 300, 200, null]);
});
