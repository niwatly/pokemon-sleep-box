// 同じ種族の中の順位の計算（calc/js/rating.js）を試す。
//   node --test test/rating.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as U0 from "../calc/js/uc1.js";
import * as BX from "../calc/js/box.js";
import * as RK from "../calc/js/rating.js";

const U = { ...U0, ...U0.withTeam(U0.TEAM_BOX) };
const root = new URL("../", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const data = { db: json("test/fixtures/db/my-pokemon.json"), species: json("test/fixtures/db/species.json"), evolution: json("test/fixtures/db/evolution.json") };
const AW = U.DEFAULTS.awake_min * 60;
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} と ${b}`);

test("サブスキルの組の重みは足して 1 になり、効かないものはまとまる", () => {
  for (const k of [0, 1, 3, 4, 5]) {
    const g = RK.subskillGroups(k);
    close(g.reduce((a, x) => a + x.w, 0), 1);
    for (const x of g) assert.ok(x.names.every((n) => RK.AWAKE_SUBS.includes(n)));
  }
  assert.equal(RK.subskillGroups(0).length, 1);
  assert.equal(RK.subskillGroups(4).length * RK.natureGroups(U).length, 5018); // 2026-12-20 の試しの数
});

test("1 枠目の金の確率は 14%、きのみの数S は金 7 つの 1 つ", () => {
  const g = RK.subskillGroups(1), berry = g.find((x) => x.names.join() === "きのみの数S");
  close(berry.w, 0.14 / 7);
});

test("起床中の式は、天井に届かない個体で simulate（dist: false）の数と合う", () => {
  let checked = 0;
  for (const p of data.db.pokemon.slice(0, 20)) {
    let ind;
    try { [ind] = U.loadIndividual(data, p.id); U.skillItems(ind.main_skill.name, ind.main_skill.level); } catch (e) { continue; }
    const d = ind.derived(), a = U.simulate(ind, "awake", AW, null, undefined, { dist: false }), f = RK.awakeMean(U, ind, AW);
    assert.equal(f.helps, a.helps);
    close(f.berry_from_help, a.berry_from_help, 1e-6);
    if (a.helps <= d.pity) { close(f.skill_count, a.skill_count, 1e-6); close(f.berry_from_skill, a.berry_from_skill, 1e-6); }
    checked++;
  }
  assert.ok(checked >= 5, `${checked} 体`);
});

test("母集団に当てた個体は元に戻り、自分と同じ組なら同じ値", () => {
  const p = data.db.pokemon.find((x) => { try { U.loadIndividual(data, x.id); return x.level >= 25; } catch (e) { return false; } });
  const [ind] = U.loadIndividual(data, p.id), before = JSON.stringify([ind.nature, ind.subskills, ind.main_skill, ind.help_bonus]);
  const val = (x) => { const a = RK.awakeMean(U, x, AW); return BX.helpSum({ U }, a, BX.SIM0, null, 0, U.greatBerry(a, BX.SIM0).aw).berry; };
  const pop = RK.awakePopulation(U, ind);
  close(pop.reduce((a, m) => a + m.w, 0), 1);
  const vals = pop.map((m) => RK.withMember(ind, m, val));
  assert.equal(JSON.stringify([ind.nature, ind.subskills, ind.main_skill, ind.help_bonus]), before);
  const top = RK.topPercent(vals, pop.map((m) => m.w), val(ind));
  assert.ok(top > 0 && top < 100, `${top}`);
});

test("上位 % は、上の割合と同じ値の割合の半分の和", () => {
  close(RK.topPercent([1, 2, 3, 4], [1, 1, 1, 1], 3), 37.5);
  close(RK.topPercent([1, 2, 3, 4], [1, 1, 1, 1], 5), 0);
  close(RK.topPercent([1, 2, 3, 4], [1, 1, 1, 1], 0), 100);
});
