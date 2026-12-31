// 同じ種族の中の順位の計算（calc/js/rating.js）を試す。
//   node --test test/rating.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as U0 from "../calc/js/uc1.js";
import * as BX from "../calc/js/box.js";
import * as RK from "../calc/js/rating.js";
import * as EN from "../calc/js/energy.js";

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
  assert.equal(RK.subskillGroups(4).length * RK.natureGroups(U).length, 2119); // スキルレベルアップを数えないので 2026-12-20 の試しの 5,018 より少ない
});

test("1 枠目の金の確率は 14%、きのみの数S は金 7 つの 1 つ", () => {
  const g = RK.subskillGroups(1), berry = g.find((x) => x.names.join() === "きのみの数S");
  close(berry.w, 0.14 / 7);
});

test("金の確定枠：その枠は金の中から 1 つ、重みは足して 1", () => {
  for (const gold of [1, 2, 3]) close(RK.subskillGroups(5, RK.AWAKE_SUBS, gold).reduce((a, x) => a + x.w, 0), 1);
  const g = RK.subskillGroups(1, RK.AWAKE_SUBS, 1);
  close(g.find((x) => x.names.join() === "きのみの数S").w, 1 / 7);
  close(g.find((x) => x.names.join() === "おてつだいボーナス").w, 1 / 7);
  assert.equal(g.find((x) => x.names.includes("おてつだいスピードM")), undefined); // 青は出ない
});

test("早い枠から続く金の数", () => {
  const sub = (n, l) => ({ name: n, unlock_level: l });
  assert.equal(RK.leadingGold([sub("おてつだいスピードS", 25), sub("きのみの数S", 10)]), 1);
  assert.equal(RK.leadingGold([sub("きのみの数S", 10), sub("おてつだいボーナス", 25), sub("スキル確率アップM", 50)]), 2);
  assert.equal(RK.leadingGold([sub("おてつだいスピードM", 10), sub("きのみの数S", 25)]), 0);
  assert.equal(RK.leadingGold([]), 0);
});

test("白が 4 種類とも出た後の白は金になる（5 枠目）", () => {
  // 白 4 つとほか 1 つの組で、ほかの 1 つが金の割合。ほかの 1 つが 1〜4 枠目なら金 14・青 33%、5 枠目（白が出尽くした後）なら金 67・青 33%。
  //  白は毎回 53% なので、金：青 ＝ (4×0.14 + 0.67)：(5×0.33)。前の割り直し（5 枠目の金 0.14÷0.47）なら 0.298
  const all = RK.subskillGroups(5, Object.keys(RK.SUB_TIER));
  const whites = Object.keys(RK.SUB_TIER).filter((n) => RK.SUB_TIER[n] === 3), golds = Object.keys(RK.SUB_TIER).filter((n) => RK.SUB_TIER[n] === 1);
  const w4 = all.filter((x) => whites.every((n) => x.names.includes(n)));
  const pw4 = w4.reduce((a, x) => a + x.w, 0), pg = w4.filter((x) => x.names.some((n) => golds.includes(n))).reduce((a, x) => a + x.w, 0);
  close(pg / pw4, (4 * 0.14 + 0.67) / (4 * 0.14 + 0.67 + 5 * 0.33));
});

test("起床中の式は simulate（dist: false）の数と合う（天井を数えたスキルの回数も）", () => {
  let checked = 0;
  for (const p of data.db.pokemon.slice(0, 20)) {
    let ind;
    try { [ind] = U.loadIndividual(data, p.id); U.skillItems(ind.main_skill.name, ind.main_skill.level); } catch (e) { continue; }
    const d = ind.derived(), a = U.simulate(ind, "awake", AW, null, undefined, { dist: false }), f = RK.awakeMean(U, ind, AW);
    assert.equal(f.helps, a.helps);
    close(f.berry_from_help, a.berry_from_help, 1e-6);
    close(f.skill_count, a.skill_count, 1e-6); close(f.berry_from_skill, a.berry_from_skill, 1e-6);
    checked++;
  }
  assert.ok(checked >= 5, `${checked} 体`);
});

test("当たらない個体でも、きのみ・食材とくいは 78 回目、スキル・オールとくいは 142000 ÷ 基準の時間（切り上げ）回目のおてつだいで必ず発動する", () => {
  for (const skillType of [false, true]) {
    const p = data.db.pokemon.find((x) => { try { return ["Skills", "All"].includes(U.loadIndividual(data, x.id)[0].base.specialty) === skillType; } catch { return false; } });
    const [ind] = U.loadIndividual(data, p.id), d = { ...ind.derived(), skill_rate: 0 }, step = d.help_sec * U.ENERGY_MAX_FACTOR;
    const N = skillType ? Math.ceil(142000 / ind.base.frequency) : 78;
    ind.derived = () => d;
    for (const [n, want] of [[N - 1, 0], [N, 1], [2 * N - 1, 1], [2 * N, 2]]) {
      const sec = step * (n + 0.5), a = U.simulate(ind, "awake", sec, null, undefined, { dist: false });
      assert.equal(a.helps, n);
      close(a.skill_count, want); close(RK.awakeMean(U, ind, sec).skill_count, want);
    }
  }
});

test("天井の平均：届かない回数なら n × p、K = 0 なら毎回当たる", () => {
  close(RK.pityMean(10, 0.1, 20), 1);
  close(RK.pityMean(5, 0.1, 0), 5);
  assert.ok(RK.pityMean(100, 0.02, 30) > 100 * 0.02);
});

test("睡眠中の平均の式は、満杯にならない個体で simulate のおてつだいの回数ときのみの数と合う", () => {
  const SL = 90 * 60, E = U.DEFAULTS.sleep_energy; // 満杯にならない短い睡眠
  let checked = 0;
  for (const p of data.db.pokemon.slice(0, 20)) {
    let ind;
    try { [ind] = U.loadIndividual(data, p.id); U.skillItems(ind.main_skill.name, ind.main_skill.level); } catch (e) { continue; }
    const z = U.simulate(ind, "sleep", SL, null, E, { dist: false }), f = U.sleepMean(ind, SL, E);
    assert.equal(f.helps, z.helps);
    if (z.sneaky_helps < 1e-9) { close(f.berry_from_help, z.berry_from_help, 1e-6); assert.equal(f.full_sec, null); checked++; }
  }
  assert.ok(checked >= 1, `${checked} 体`);
});

test("睡眠中の平均の式は、1 回ずつ追う simulate から大きく離れない（8.5 時間）", () => {
  const SL = U.DEFAULTS.sleep_min * 60, E = U.DEFAULTS.sleep_energy, sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  let checked = 0; const late = [];
  for (const p of data.db.pokemon) {
    let ind;
    try { [ind] = U.loadIndividual(data, p.id); U.skillItems(ind.main_skill.name, ind.main_skill.level); } catch (e) { continue; }
    const z = U.simulate(ind, "sleep", SL, null, E, { dist: false }), f = U.sleepMean(ind, SL, E);
    for (const [name, a, b, tol] of [["きのみ", f.berry_from_help, z.berry_from_help, 0.04], ["食材", sum(f.ing_from_help), sum(z.ing_from_help), 0.07], ["スキル", f.skill_count, z.skill_count, 0.07]])
      assert.ok(Math.abs(a - b) <= tol * b + 1e-9, `${p.id} ${name}: ${b} → ${a}`);
    if (f.full_sec != null) assert.ok(f.full_sec > 0 && f.full_sec <= SL, `${p.id} ${f.full_sec}`);
    if (f.full_sec != null && z.full_prob > 0.5) late.push(f.full_sec - z.full_time_expected_sec);
    checked++;
  }
  assert.ok(checked >= 100, `${checked} 体`);
  late.sort((a, b) => a - b); // 満杯の時刻が、全体として早い側にも遅い側にも寄らない
  assert.ok(Math.abs(late[late.length >> 1]) < 60, `${late[late.length >> 1]} 秒`);
});

test("睡眠中の平均の式：最後のおてつだいでちょうど満杯になる長さなら、その時刻が満杯の時刻", () => {
  // 1 回に 2 個だけを持つ個体（所持数 8 なら 4 回目で必ず満杯）
  const ind = { derived: () => ({ help_sec: 3600, ing_rate: 0, skill_rate: 0.1, carry: 8, berry_count: 2, stock_cap: 1, slots: [["honey", 1]] }), main_skill: { name: "げんきオールS", level: 1 } };
  const T = U.helpTimes(ind.derived(), "sleep", 8 * 3600, 100), end = T[3][1];
  assert.ok(Math.abs(U.sleepMean(ind, end + 60, 100).full_sec - end) < 1200);
  assert.equal(U.sleepMean(ind, end - 60, 100).full_sec, null);
});

test("睡眠中の平均の式：常時いつのまに育成は、始めから満杯できのみだけ", () => {
  const p = data.db.pokemon.find((x) => { try { U.loadIndividual(data, x.id); return true; } catch (e) { return false; } });
  const [ind] = U.loadIndividual(data, p.id), f = U.sleepMean(ind, 8 * 3600, 100, { sneaky: true });
  assert.equal(f.full_sec, 0); assert.equal(f.skill_count, 0); assert.equal(f.sneaky_time_sec, 8 * 3600);
  close(f.berry_from_help, f.helps * ind.derived().berry_count);
});

test("睡眠中も数える母集団は、所持数のサブスキルの分だけ組が増える", () => {
  assert.equal(RK.subskillGroups(4, RK.SLEEP_SUBS).length * RK.natureGroups(U).length, 7306); // スキルレベルアップを数えないので 2026-12-20 の試しの 14,209 より少ない
});

test("母集団に当てた個体は元に戻り、自分と同じ組なら同じ値", () => {
  const p = data.db.pokemon.find((x) => { try { U.loadIndividual(data, x.id); return x.level >= 25; } catch (e) { return false; } });
  const [ind] = U.loadIndividual(data, p.id), before = JSON.stringify([ind.nature, ind.subskills, ind.main_skill, ind.help_bonus]);
  const val = (x) => { const a = RK.awakeMean(U, x, AW); return BX.helpSum({ U }, a, BX.SIM0, null, 0, U.greatBerry(a, BX.SIM0).aw).berry; };
  const pop = RK.population(U, ind, { relevant: RK.AWAKE_SUBS });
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

test("きのみ 1 個のエナジーは Lv1 でタイプの基準、Lv が上がると増える", () => {
  assert.equal(EN.berryEnergy("electric", 1), 25);
  assert.equal(EN.berryEnergy("electric", 70), 137); // max(94, round(1.025^69 × 25))
  assert.ok(EN.berryEnergy("dragon", 30) > EN.berryEnergy("dragon", 29));
  assert.equal(EN.berryEnergy("unknown", 10), 0);
});

test("スキルのエナジーは表の Lv の値で、表を超える Lv は最大で打ち切り、エナジーを出さないスキルは 0", () => {
  assert.equal(EN.skillEnergy("Charge Strength S", 1), 400);
  assert.equal(EN.skillEnergy("Charge Strength M", 99), 6858);
  assert.equal(EN.skillEnergy("Energy for Everyone S", 3), 0);
});

test("産量のエナジー：きのみの枠はきのみとスキル、食材の枠は食材の個数 × 1 個のエナジー", () => {
  const e = EN.bandEnergy({ berry: 10, skill: 2, byKind: { leek: 3, honey: 1 } }, { berry: 50, skill: 400 }, { leek: 185, honey: 101 });
  assert.equal(e.berry, 10 * 50 + 2 * 400);
  assert.equal(e.ing, 3 * 185 + 101);
});

// スキルの効果の振り分け（calc/js/effects.js）
import * as FX from "../calc/js/effects.js";
test("仲間のきのみ、きのみゾーン、スキルの内訳の行の量", () => {
  assert.equal(FX.teamBerry("Berry Burst", 6), 20); // 仲間 4 匹 × 5 個
  assert.equal(FX.teamBerry("Charge Strength S", 6), 0);
  // 仲間のきのみはきのみの枠に入れず、スキルの枠に個数で出す
  assert.deepEqual(FX.skillRows("Berry Burst", null, 6).map((r) => [r.name, r.reach, r.unit, r.per]), [["仲間のきのみをゲット", "チーム全体で", "個", 20]]);
  assert.deepEqual(FX.skillRows("Energy for Everyone S (Lunar Blessing)", null, 1).map((r) => r.name), ["げんきを回復", "仲間のきのみをゲット"]);
  assert.equal(FX.skillRows("Versatile", "きのみバースト", 3)[0].per, 8); // オールマイティーがセットしたきのみバースト（2 個 × 4 匹）
  assert.equal(FX.zoneRate("Berry Zone (Psystrike)", 6, 10), 0.1); // 2% × 10 回 ÷ 2
  assert.equal(FX.zoneRate("Berry Zone (Psystrike)", 6, 100), 0.24); // 上限 24%
  assert.deepEqual(FX.skillRows("Berry Zone (Psystrike)", null, 6).map((r) => [r.unit, r.per, r.max]), [["%", 2, 24]]); // スキルの枠の行も上限 24%
  const v = FX.skillRows("Versatile", "げんきチャージS", 8);
  assert.deepEqual(v.map((r) => r.name), ["自分のげんきを回復", "仲間のアメをゲット"]);
  assert.equal(v[0].per, 43); // げんきチャージの最大 Lv で打ち切る
  assert.ok(Math.abs(v[1].per - 1.9) < 1e-9); // 1 + 3 × 30%
  assert.deepEqual(FX.skillRows("Metronome", null, 3), []);
  assert.equal(FX.isCopySkill("Skill Copy (Transform)", null), true);
});

test("相手のスキル Lv は個体の今の Lv にそろえ、スキルレベルアップは組に入らない", () => {
  const p = data.db.pokemon.find((x) => x.nature && x.level >= 25);
  const [ind] = U.loadIndividual(data, p.id), pop = RK.population(U, ind);
  for (const m of pop) {
    assert.equal(m.skillLv, ind.main_skill.level);
    assert.ok(!m.subs.some((n) => n.startsWith("スキルレベルアップ")), `${m.subs}`);
  }
});

test("銀種は自分だけに当て、相手のサブスキルは抽選のまま比べる", () => {
  const p = data.db.pokemon.find((x) => x.nature && x.level >= 25);
  const [ind] = BX.detailIndividual({ U, data }, p, 70, { ...BX.DETAIL_NEUTRAL, silver: true }, {});
  const pop = RK.population(U, ind);
  assert.ok(pop.some((m) => m.subs.includes("おてつだいスピードS") && !m.subs.includes("おてつだいスピードM")), "相手に上げる前の S が残る");
});

test("きのみのうちスキルで得た分（berrySkill）は、スキルのきのみと自分に当たったおてつだいの分", () => {
  const a = { ...BX.SIM0, berry_from_help: 40, berry_from_skill: 30, helps: 20, skill_count: 2 };
  const h = BX.helpSum({ U }, a, BX.SIM0, null, 1, 0);
  close(h.berry, 40 + 30 + 2 * 40 / 20);
  close(h.berrySkill, 30 + 2 * 40 / 20);
});

test("食材ゲットで並びにない食材は other に入り、食材のエナジーには入れない", () => {
  const a = { ...BX.SIM0, ing_from_help: { honey: 10 }, ing_from_skill_total: 30, helps: 1 };
  const h = BX.helpSum({ U }, a, BX.SIM0, { any: 3 }, 0, 0);
  close(h.byKind.honey, 20); // 10 ＋ 30 ÷ 3
  close(h.other, 20);
  close(EN.bandEnergy(h, { berry: 0, skill: 0 }, { honey: 100, a: 10, b: 40 }).ing, 20 * 100);
});

test("確定枠の重みの付け直し（reweight）は、確定枠つきの母集団の重みと同じ", () => {
  const p = data.db.pokemon.find((x) => { try { return U.loadIndividual(data, x.id)[0].level >= 25; } catch (e) { return false; } });
  const [ind] = U.loadIndividual(data, p.id), pop0 = RK.population(U, ind, { gold: 0 });
  for (const gold of [1, 2]) {
    const w = RK.reweight(U, ind, pop0, { gold }), pop = RK.population(U, ind, { gold });
    const byKey = new Map(pop.map((m) => [`${m.subs.join("|")}/${m.nature}`, m.w]));
    pop0.forEach((m, i) => close(w[i], byKey.get(`${m.subs.join("|")}/${m.nature}`) ?? 0));
    close(w.reduce((a, x) => a + x, 0), 1);
  }
});

test("チームのおてつだいボーナスが 1 つ以上なら、自分のおてつだいボーナスで組を分けず、分けたときと同じ順位になる", () => {
  const all = data.db.pokemon.filter((x) => { try { return U.loadIndividual(data, x.id)[0].level >= 50; } catch (e) { return false; } }).slice(0, 5);
  assert.ok(all.length >= 3);
  for (const p of all) for (const hb of [1, 3]) {
    const [ind] = U.loadIndividual(data, p.id), few = RK.population(U, ind, { hb }), many = RK.population(U, ind, { hb, relevant: RK.SLEEP_SUBS });
    assert.ok(few.length < many.length);
    const val = (x) => [RK.awakeMean(U, x, AW).berry_from_help, U.sleepMean(x, 8.5 * 3600, U.DEFAULTS.sleep_energy).skill_count];
    const own = { nature: ind.nature, subs: ind.subskills.map((s) => s.name), skillLv: ind.main_skill.level, helpBonus: hb };
    const mine = RK.withMember(ind, own, val), run = (pop) => pop.map((m) => RK.withMember(ind, m, val)), a = run(few), b = run(many);
    for (const gold of [0, 1]) {
      const wa = RK.reweight(U, ind, few, { hb, gold }), wb = RK.reweight(U, ind, many, { relevant: RK.SLEEP_SUBS, gold });
      for (const j of [0, 1]) close(RK.topPercent(a.map((v) => v[j]), wa, mine[j]), RK.topPercent(b.map((v) => v[j]), wb, mine[j]), 1e-7);
    }
  }
});

test("好きなきのみは、きのみのエナジーだけを 2 倍にし、スキルのエナジーは変えない", () => {
  const ind = { base: { type: "electric", skill: "Charge Strength S" }, level: 1, main_skill: { level: 1 } }, h = { berry: 10, skill: 2 };
  assert.deepEqual(EN.unitEnergy(ind, undefined, true), { berry: 50, skill: 400 });
  const sum = (fav) => { const p = EN.berryParts(h, EN.unitEnergy(ind, undefined, fav)); return p.own + p.skill; };
  assert.equal(sum(false), 10 * 25 + 800);
  assert.equal(sum(true), 10 * 50 + 800);
});
