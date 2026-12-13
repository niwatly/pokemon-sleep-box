// ばけのかわ（きのみバースト。ミミッキュ）の計算を試す。
//   node --test test/disguise.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as U from "../calc/js/uc1.js";
import { skillFamily, skillMaxLevel } from "../calc/js/resolver.js";
import { skillJa } from "../calc/js/skill-ja.js";

const root = new URL("../", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const DIS = "ばけのかわ（きのみバースト）";
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} と ${b}`);
// 2 つの分布の畳み込み（1 日の回数 = 起床中 + 睡眠中。src/box/app/20-detail.js の distSum と同じ）
const distSum = (x, y) => { const o = {}; for (const [i, p] of Object.entries(x)) for (const [j, q] of Object.entries(y)) o[+i + +j] = (o[+i + +j] ?? 0) + p * q; return o; };

test("Lv ごとの個数と最大 Lv（きのみバーストの系統）", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((l) => U.skillItems(DIS, l)), [8, 10, 15, 17, 19, 21].map((n) => ["berry", n]));
  assert.deepEqual(U.skillItems("ばけのかわ (きのみバースト)", 6), ["berry", 21], "半角括弧とスペース");
  assert.equal(skillJa("Berry Burst (Disguise)").replaceAll(" ", "").replace("(", "（").replace(")", "）"), DIS);
  assert.equal(skillFamily(skillJa("Berry Burst (Disguise)")), "きのみバースト");
  assert.equal(skillMaxLevel(DIS), 6);
  assert.deepEqual(U.skillGreat("ばけのかわ (きのみバースト)"), { rate: 0.185, mult: 3 });
  assert.equal(U.skillGreat("きのみバースト"), null, "通常のきのみバーストに大成功は無い");
});

test("大成功の期待値の式：2B·Σ P(k)(1 − 0.815^k)", () => {
  const q = 0.815;
  close(U.greatProb({ 0: 1 }, 0.185), 0);
  close(U.greatProb({ 1: 1 }, 0.185), 0.185);
  close(U.greatProb({ 0: 0.5, 2: 0.5 }, 0.185), 0.5 * (1 - q ** 2));
  close(U.greatProb(3, 0.185), 1 - q ** 3, 1e-12);
  // 1 日の値 = n·B + 2B·(1 − q^n)（1 日の回数が n に決まっているとき）
  const B = 21, n = 4, sim = { skill_great: { extra: 2 * B, p: U.greatProb({ [n]: 1 }, 0.185) } };
  close(n * B + U.greatBerry(sim, null).day, n * B + 2 * B * (1 - q ** n));
  assert.ok(U.greatBerry(sim, null).day < n * B * 0.185 * 2, "発動ごとに 0.185×2 を掛けるより少ない");
});

test("1 日 1 回の上限：大きな n で上乗せは 2B に近づき、超えない", () => {
  const B = 8;
  let prev = 0;
  for (const n of [1, 2, 5, 10, 20, 50, 100, 400]) {
    const g = U.greatBerry({ skill_great: { extra: 2 * B, p: U.greatProb({ [n]: 1 }, 0.185) } }, { skill_great: { extra: 2 * B, p: U.greatProb({ [n]: 1 }, 0.185) } });
    assert.ok(g.day <= 2 * B + 1e-12 && g.day >= prev, `n=${n}`);
    prev = g.day;
  }
  close(prev, 2 * B, 1e-9);
});

test("ミミッキュの個体：分布の 1 日の値と、時間帯ごとの和が 1 日を超えない", () => {
  const data = { db: json("test/fixtures/db-mimikyu/my-pokemon.json"), species: json("data/game/species.json"), evolution: json("data/game/evolution.json") };
  const [ind] = U.loadIndividual(data, "nmwq5a0fv2w");
  const a = U.simulate(ind, "awake", U.DEFAULTS.awake_min * 60), z = U.simulate(ind, "sleep", U.DEFAULTS.sleep_min * 60, null, U.DEFAULTS.sleep_energy);
  const per = U.skillItems(ind.main_skill.name, ind.main_skill.level)[1];
  assert.equal(a.skill_great.extra, 2 * per);
  close(a.berry_from_skill, a.skill_count * per, 1e-9); // berry_from_skill は大成功なしの量
  const g = U.greatBerry(a, z), day = U.greatProb(distSum(a.skill_dist, z.skill_dist), 0.185) * 2 * per;
  close(g.day, day, 1e-9); // 1 日の回数の分布から出した値と同じ
  close(g.aw + g.sl, g.day, 1e-9);
  assert.ok(g.aw <= a.skill_great.p * 2 * per + 1e-12 && g.sl <= z.skill_great.p * 2 * per + 1e-12, "時間帯だけの式の値を超えない");
  assert.ok(g.day > 0 && g.day < 2 * per);
  // 平均だけの形は近似（少し多め）。上限は超えない
  const am = U.simulate(ind, "awake", U.DEFAULTS.awake_min * 60, null, undefined, { dist: false });
  const zm = U.simulate(ind, "sleep", U.DEFAULTS.sleep_min * 60, null, U.DEFAULTS.sleep_energy, { dist: false });
  const gm = U.greatBerry(am, zm);
  assert.equal(am.skill_great.approx, true);
  assert.ok(gm.day >= g.day - 1e-9 && gm.day < 2 * per && Math.abs(gm.day - g.day) / g.day < 0.1, `近似 ${gm.day} 正確 ${g.day}`);
});

test("pokesleep.mjs uc1 でミミッキュが止まらない", () => {
  const out = execFileSync("node", [fileURLToPath(new URL("scripts/pokesleep.mjs", root)), "uc1", "nmwq5a0fv2w", "--data", fileURLToPath(new URL("test/fixtures/db-mimikyu", root))], { encoding: "utf8" });
  assert.match(out, /ミミッキュ/);
  assert.match(out, /スキルで得るきのみ（大成功を含む）/);
  assert.match(out, /1日に1回まで/);
});

test("ボックスの helpBand は 1 日の上乗せを時間帯に割って渡す", () => {
  const src = readFileSync(new URL("calc/js/box.js", root), "utf8");
  assert.match(src, /export function helpSum\(\{ U \}, a, z, cands, per, gb = U\.greatBerry\(a, z\)\.day\)/);
  assert.match(src, /const g = ctx\.U\.greatBerry\(a, z\);\n  return \{ day: helpSum\(ctx, a, z, cands, per, g\.day\), aw: helpSum\(ctx, a, SIM0, cands, per, g\.aw\), sl: helpSum\(ctx, SIM0, z, cands, per, g\.sl\) \}/);
  // ページは box.js の helpBand を使う
  assert.match(readFileSync(new URL("src/box/app/30-growth.js", root), "utf8"), /const helpBand = \(a, z, cands, per\) => BX\.helpBand\(bxCtx\(\), a, z, cands, per\);/);
});
