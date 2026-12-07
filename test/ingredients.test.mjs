// 食材の正本（data/game/ingredients.json）と、写しを持つ所が同じかを試す（2026-11-29 backlog 33 の段 4）。
//   node --test test/ingredients.test.mjs
// 写しを持つ所：calc/js/uc1.js の INGREDIENT_JA（ブラウザが import する計算なので JSON を読まずに表で持つ）、
// calc/js/uc5-dex.json の ing_energy（scripts/uc5-dex.mjs --write がここから作る）、固定したデータの控え（test/fixtures/db/uc5-dex.json）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INGREDIENT_JA } from "../calc/js/uc1.js";
import { ingEnergy } from "../scripts/uc5-dex.mjs";

const root = new URL("../", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const ING = json("data/game/ingredients.json").ingredients;

test("正本は id の順に並び、key と日本語名が重ならない", () => {
  assert.deepEqual(ING.map((e) => e.id), ING.map((_, i) => i + 1));
  assert.equal(new Set(ING.map((e) => e.key)).size, ING.length);
  assert.equal(new Set(ING.map((e) => e.name_ja)).size, ING.length);
  assert.ok(ING.every((e) => Number.isInteger(e.energy) && e.energy > 0));
});

test("calc/js/uc1.js の INGREDIENT_JA は正本と同じ（並びも）", () => {
  assert.deepEqual(Object.entries(INGREDIENT_JA), ING.map((e) => [e.key, e.name_ja]));
});

test("uc5-dex.json の ing_energy は正本から作ったものと同じ", () => {
  const want = ingEnergy({ ingredients: ING });
  assert.deepEqual(json("calc/js/uc5-dex.json").ing_energy, want);
  assert.deepEqual(json("test/fixtures/db/uc5-dex.json").ing_energy, want);
});

test("料理と種族の食材は、すべて正本にある", () => {
  const keys = new Set(ING.map((e) => e.key));
  for (const m of json("data/game/meals.json").meals) for (const i of m.ingredients) assert.ok(keys.has(i.key), `${m.name} の ${i.key}`);
  for (const s of json("data/game/species.json").species) for (const g of [s.ing1, s.ing2, s.ing3]) if (g && g.name !== "unknown") assert.ok(keys.has(g.name), `${s.name} の ${g.name}`);
});
