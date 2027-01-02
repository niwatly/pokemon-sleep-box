// 個体分析の計算（calc/js/analysis.js）を試す。
//   node --test test/analysis.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as U0 from "../calc/js/uc1.js";
import * as BX from "../calc/js/box.js";
import * as RK from "../calc/js/rating.js";
import * as EN from "../calc/js/energy.js";
import * as AN from "../calc/js/analysis.js";

const U = { ...U0, ...U0.withTeam(U0.TEAM_BOX) };
const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const data = { db: json("test/fixtures/db/my-pokemon.json"), species: json("test/fixtures/db/species.json"), evolution: json("test/fixtures/db/evolution.json") };
const ctx = { U, data };
const INGE = Object.fromEntries(json("data/game/ingredients.json").ingredients.map((x) => [x.key, x.energy]));
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} と ${b}`);
const ind = (id) => U.loadIndividual(data, id)[0];
const AW = U.DEFAULTS.awake_min, SL = U.DEFAULTS.sleep_min;

test("ほしいボーナスも持つ個体の割合：おてつだいボーナスは 1 枠なら 14% の 7 つの 1 つ、確定枠なら 7 つの 1 つ", () => {
  const x = ind("p053"), pop = RK.population(U, x), vals = pop.map(() => 1), one = { level: 10, have: ["おてつだいボーナス"] };
  // 値はみな同じ（同じ値は半分）なので、割合はボーナスを持つ確率の半分
  const p1 = RK.population(U, Object.assign(Object.create(Object.getPrototypeOf(x)), x, { level: 10 }));
  close(AN.withHave(p1, p1.map(() => 1), 1, one), 100 * 0.14 / 7 / 2);
  close(AN.withHave(p1, p1.map(() => 1), 1, { ...one, gold: 1 }), 100 / 7 / 2);
  close(AN.withHave(pop, vals, 1, { level: x.level }), 50); // 条件が無ければ全員
  close(AN.withHave(pop, vals, 2, { level: x.level }), 0);
});
test("ボーナスの条件を足すほど減る。条件が無ければ順位と同じ", () => {
  const x = ind("p053"), pop = RK.population(U, x), vals = pop.map((m) => RK.withMember(x, m, (y) => BX.helpBand(ctx, RK.awakeMean(U, y, AW * 60), BX.SIM0, BX.drawCandsOf(ctx, x), 0).aw.berry)), line = AN.quantile(vals, pop.map((m) => m.w), 80);
  const f = (have, gold = 0) => AN.withHave(pop, vals, line, { level: x.level, have, gold });
  const all = f([]), a = f(["睡眠EXPボーナス"]), b = f(["睡眠EXPボーナス", "おてつだいボーナス"]);
  close(all, RK.topPercent(vals, pop.map((m) => m.w), line));
  assert.ok(all > a && a > b && b > 0);
});
test("%ile の所の値：重みで数える", () => {
  assert.equal(AN.quantile([30, 10, 20], [1, 1, 2], 50), 20);
  assert.equal(AN.quantile([30, 10, 20], [1, 1, 2], 25), 10);
  assert.equal(AN.quantile([30, 10, 20], [1, 1, 2], 99.9), 30);
});
test("自分の種族の帯は、順位の母集団の 50 %ile と 99.9 %ile と同じ", () => {
  for (const id of ["p053", "p011", "p001"]) {
    const x = ind(id), pop = RK.population(U, x), ws = pop.map((m) => m.w), u = EN.unitEnergy(x), per = BX.extraHelpsOf(ctx, x), cands = BX.drawCandsOf(ctx, x);
    for (const k of ["b", "i", "s"]) {
      const vals = pop.map((m) => RK.withMember(x, m, (y) => { const h = BX.helpBand(ctx, RK.awakeMean(U, y, AW * 60), BX.SIM0, cands, per).aw; return k === "s" ? h.skill : k === "b" ? h.berry * u.berry + h.skill * u.skill : EN.bandEnergy(h, u, INGE).ing; }));
      const b = AN.kinBand(ctx, x, x.base, { k, band: "aw", awakeMin: AW, sleepMin: SL, ingE: INGE });
      close(b.a, AN.quantile(vals, ws, 50), 1e-6); close(b.z, AN.quantile(vals, ws, 99.9), 1e-6);
    }
  }
});
test("比べる種族：最後まで進化した種族だけで、自分は入らない。スキルは同じスキルだけ、同じきのみは同じタイプだけ", () => {
  const x = ind("p053"), names = (...a) => AN.kinSpecies(ctx, x, ...a).map((s) => s.name);
  for (const k of ["b", "i", "s"]) { const n = names(k); assert.ok(n.length > 0); assert.ok(!n.includes(x.base.name)); assert.ok(!n.includes("Pichu")); assert.ok(!n.includes("Larvitar")); }
  assert.ok(AN.kinSpecies(ctx, x, "s").every((s) => s.skill === x.base.skill));
  assert.ok(AN.kinSpecies(ctx, x, "b", "s").every((s) => s.type === x.base.type));
  const ing = x.ingredients[0].key;
  assert.ok(AN.kinSpecies(ctx, x, "i", "s", ing).every((s) => AN.ingSets(s, x.level).some((q) => q.some((i) => i.key === ing))));
});
test("食材配列：開いた枠の選び肢の掛け合わせ", () => {
  const s = data.species.species.find((y) => y.name === "Charizard");
  assert.deepEqual([1, 30, 60].map((l) => AN.ingSets(s, l).length), [1, 2, 6]);
});
test("近い種族の段：全部が 1 回ずつ、高い順。段の数は上限まで", () => {
  const L = Array.from({ length: 30 }, (_, i) => ({ i, a: (i * 37) % 30 * 10, z: (i * 37) % 30 * 10 + 50 })), T = AN.tiers(L);
  assert.ok(T.length <= 6);
  assert.deepEqual(T.flat().map((x) => x.i).sort((a, b) => a - b), L.map((x) => x.i));
  const mid = T.flat().map((x) => x.a + x.z); assert.deepEqual(mid, [...mid].sort((a, b) => b - a));
  assert.equal(AN.tiers([{ a: 1, z: 2 }, { a: 1.01, z: 2.01 }]).length, 1);
  assert.deepEqual(AN.tiers([]), []);
});
