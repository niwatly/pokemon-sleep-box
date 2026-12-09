// おてつだいボーナスの数（チームの数。自分の分を含む）を、おてつだいスピードの軽減幅に足す計算を試す。
//   node --test test/help-bonus.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as U from "../calc/js/uc1.js";

const root = new URL("../", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const data = { db: json("test/fixtures/db/my-pokemon.json"), species: json("test/fixtures/db/species.json"), evolution: json("test/fixtures/db/evolution.json") };
// おてつだいスピードM とおてつだいボーナスが開いている個体（架空の固定データ）
const ID = "p005";

// 表示のおてつだい時間を、軽減幅 cut から作る（uc1.js の derived と同じ式）
const dispOf = (ind, cut) => {
  const b = ind.base, [natTime] = U.NATURES[ind.nature];
  const rib = U.ribbonStage(ind.sleep_together_minutes), left = b.evolutionLeft;
  const ribCut = left > 0 ? (rib >= 4 ? { 2: 0.25, 1: 0.12 }[left] : rib >= 2 ? { 2: 0.11, 1: 0.05 }[left] : 0) : 0;
  const mult = Math.floor((1 - (ind.level - 1) * 0.002) * natTime * (1 - cut) * (1 - ribCut) * 10000 + 1e-6) / 10000;
  return Math.floor(b.frequency * mult + 1e-9);
};

test("既定（0）はステータス画面の値で、自分のおてつだいボーナスも含めない", () => {
  const [ind] = U.loadIndividual(data, ID);
  assert.ok(ind.activeSubskills.includes("おてつだいボーナス"));
  assert.equal(ind.help_bonus, 0);
  assert.equal(ind.derived().display_sec, dispOf(ind, 0.14));
});

test("数 1 つにつき軽減幅に 0.05 を足し、上限 0.35 はおてつだいスピードと共通", () => {
  const at = (n) => U.loadIndividual(data, ID, { helpBonus: n })[0];
  assert.equal(at(1).derived().display_sec, dispOf(at(1), 0.19));
  assert.equal(at(4).derived().display_sec, dispOf(at(4), 0.34));
  assert.equal(at(5).derived().display_sec, dispOf(at(5), 0.35), "0.39 は 0.35 で止まる");
  assert.ok(at(1).derived().help_sec < at(0).derived().help_sec);
  assert.equal(U.HELP_BONUS_MAX, 5);
});
