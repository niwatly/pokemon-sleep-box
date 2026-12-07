// 進化のたどり方を 1 つ（calc/js/resolver.js の evoNexts、evoReachKeys）に寄せた（2026-11-29 backlog 33 の段 6）。
// 前にボックス（src/box/app/25-premise.js の evoReach）と解決層が別々に持っていた式と、全種族で同じ答えになるかを確かめる。
//   node --test test/evo-reach.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evoReachKeys } from "../calc/js/resolver.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));

// 寄せる前のボックスの式（25-premise.js の evoReach の中身。日本語名にする前）
function before(ev, k) {
  const keys = Object.keys(ev), nexts = (x) => ev[x]?.to ?? keys.filter((y) => ev[y].family === ev[x].family && ev[y].stage === ev[x].stage + 1);
  const seen = new Set(), stack = [k];
  while (stack.length) for (const x of nexts(stack.pop())) if (!seen.has(x)) { seen.add(x); stack.push(x); }
  const reach = keys.filter((x) => seen.has(x));
  return { finals: reach.filter((x) => !nexts(x).length), mids: reach.filter((x) => nexts(x).length) };
}

for (const dir of ["data/game", "test/fixtures/db"]) {
  test(`進化のたどり方：${dir} の全種族で、寄せる前のボックスの式と同じ`, () => {
    const ev = read(`${dir}/evolution.json`).species;
    let n = 0;
    for (const k of Object.keys(ev)) {
      const { reach, nexts } = evoReachKeys(ev, k);
      assert.deepEqual({ finals: reach.filter((x) => !nexts(x).length), mids: reach.filter((x) => nexts(x).length) }, before(ev, k), k);
      if (reach.length) n++;
    }
    assert.ok(n > 50, `進化する種族が ${n}`);
  });
}
