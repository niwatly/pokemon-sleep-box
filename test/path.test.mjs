// 面の並び（道筋）と、見える面・パンくずの決まり（src/box/app/03-path.js）を試す（2026-11-22 設計書「画面遷移」、backlog 23）。
//   npm run test:path
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/box/app/03-path.js", import.meta.url), "utf8");
const { FLOWS, paneStart, crumbDepth, crumbItems } = new Function(src + "\nreturn { FLOWS, paneStart, crumbDepth, crumbItems };")();
const at = (flow, pane) => [FLOWS[flow], FLOWS[flow].indexOf(pane)];

test("4 段はレギュラー選抜からおてつだいへ進むときの 1 通りだけ", () => {
  assert.deepEqual(Object.entries(FLOWS).filter(([, s]) => s.length > 3).map(([k]) => k), ["candd"]);
  assert.deepEqual(FLOWS.candd, ["list", "cand", "detail", "growth"]);
});

test("1 枚の幅では、見る面を左端に置き、パンくずはその面まで", () => {
  for (const [flow, seq] of Object.entries(FLOWS)) seq.forEach((p, i) => {
    assert.equal(paneStart(seq, i, 1), i, `${flow}/${p}`);
    assert.equal(crumbDepth(seq, i, 1, false), i, `${flow}/${p}`);
  });
});

test("2 枚の幅では、見る面とその手前を並べる", () => {
  assert.equal(paneStart(...at("ind", "list"), 2), 0);
  assert.equal(paneStart(...at("ind", "detail"), 2), 0);
  assert.equal(paneStart(...at("ind", "growth"), 2), 1);
  assert.equal(paneStart(...at("candd", "cand"), 2), 0);
  assert.equal(paneStart(...at("candd", "detail"), 2), 1, "選抜とおてつだい");
  assert.equal(paneStart(...at("candd", "growth"), 2), 2, "おてつだいと掘り下げ");
  assert.equal(crumbDepth(...at("ind", "list"), 2, false), 1, "一覧を見ていても、右に見えているおてつだいまで");
  assert.equal(crumbDepth(...at("candd", "growth"), 2, false), 3);
});

test("3 枚の幅では、3 段までの並びは全部、4 段は見る面に合わせて一覧か選抜から", () => {
  for (const flow of ["ind", "cand"]) FLOWS[flow].forEach((p, i) => assert.equal(paneStart(FLOWS[flow], i, 3), 0, `${flow}/${p}`));
  assert.equal(paneStart(...at("candd", "list"), 3), 0);
  assert.equal(paneStart(...at("candd", "cand"), 3), 0, "選抜へ戻ると一覧が見える");
  assert.equal(paneStart(...at("candd", "detail"), 3), 1, "選抜・おてつだい・掘り下げ");
  assert.equal(paneStart(...at("candd", "growth"), 3), 1);
  assert.equal(crumbDepth(...at("candd", "cand"), 3, false), 2);
  assert.equal(crumbDepth(...at("candd", "detail"), 3, false), 3);
  assert.equal(crumbDepth(...at("cand", "cand"), 3, false), 1);
});

test("個体を選んでいなければ、パンくずは一覧まで", () => {
  assert.equal(crumbDepth(...at("ind", "list"), 3, true), 0);
  assert.equal(crumbDepth(...at("candd", "list"), 2, true), 0);
});

test("狭い幅で 4 つ以上なら、途中を「…」にたたむ", () => {
  assert.deepEqual(crumbItems(["list", "detail", "growth"], true), ["list", "detail", "growth"]);
  assert.deepEqual(crumbItems(FLOWS.candd, true), ["list", { more: ["cand"] }, "detail", "growth"]);
  assert.deepEqual(crumbItems(FLOWS.candd, false), FLOWS.candd, "広い幅ではたたまない");
});
