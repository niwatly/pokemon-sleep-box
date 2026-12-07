// コードレビュー（backlog 33 の段 10、2026-11-29）で直した計算の 4 件を、固定したデータの控え（test/fixtures/db）から作った個体で試す。
//   node --test test/calc-review-g6.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadIndividual, simulate, uc1Report } from "../calc/js/uc1.js";
import { ResolveError, fillSubskillSlots } from "../calc/js/resolver.js";
import { excludeReason } from "../calc/js/uc5data.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../test/fixtures/db/${f}`, import.meta.url), "utf8"));
const species = read("species.json"), evolution = read("evolution.json"), db = read("my-pokemon.json");
const spByName = Object.fromEntries(species.species.map((x) => [x.name, x]));
const withOne = (rec) => ({ db: { ...db, pokemon: [rec] }, species, evolution });
// 進化しない・幻でない、せいかくもスキル Lv もある個体
const plain = () => structuredClone(db.pokemon.find((p) => p.nature && p.main_skill?.level && !p.mint_used
  && !["ing1", "ing2", "ing3"].some((k) => spByName[p.species_key][k]?.name === "unknown")));

test("id 22：サブスキルが [] の個体は、想定Lvで開く枠を未登録として止め、今の Lv では missing に挙げる", () => {
  const rec = { ...plain(), id: "t22", level: 14, subskills: [] };
  assert.throws(() => loadIndividual(withOne(rec), "t22", { assumedLevel: 60 }),
    (e) => e instanceof ResolveError && /サブスキルLv10枠・サブスキルLv25枠・サブスキルLv50枠が未登録/.test(e.message));
  const [, r] = loadIndividual(withOne(rec), "t22");
  assert.ok(r.missing.includes("subskills"));
  // Lv9 なら開いた枠は無いので挙げない
  const [, r9] = loadIndividual(withOne({ ...rec, level: 9 }), "t22");
  assert.ok(!r9.missing.includes("subskills"));
});

test("id 22：枠がそろっていれば、中身も並びもそのまま", () => {
  const full = plain().subskills;
  assert.equal(fillSubskillSlots(full), full);
  assert.deepEqual(fillSubskillSlots([{ unlock_level: 25, name: "A" }]).map((s) => [s.unlock_level, s.name]),
    [[10, null], [25, "A"]]);
  assert.deepEqual(fillSubskillSlots([]).map((s) => s.unlock_level), [10, 25, 50, 70, 80]);
  // Lv50 までの 3 枠の行（Lv70・80 の枠ができる前の形）は、そのまま
  const three = full.filter((s) => s.unlock_level <= 50);
  assert.equal(fillSubskillSlots(three), three);
});

test("id 24：mint_used の個体は、せいかくの行と注記に補正なしで計算したことを書く", () => {
  const rec = { ...plain(), id: "t24", nature: "おくびょう", mint_used: true };
  const out = uc1Report(withOne(rec), "t24");
  assert.match(out, /・おくびょう（真っ白ミント使用済み：補正なしで計算） \|/);
  assert.match(out, /せいかくはおくびょうに真っ白ミントを使ったので、補正なし（まじめ）で計算/);
  const [ind] = loadIndividual(withOne(rec), "t24");
  assert.equal(ind.nature, "まじめ");
  assert.doesNotMatch(uc1Report(withOne({ ...rec, mint_used: false }), "t24"), /真っ白ミント/);
});

test("id 25：常時いつのまに育成は、区間の始まりから満杯（睡眠も起床中も）", () => {
  const [ind] = loadIndividual(withOne({ ...plain(), id: "t25" }), "t25");
  const sl = simulate(ind, "sleep", 510 * 60, null, 100, { sneaky: true });
  assert.equal(sl.full_prob, 1);
  assert.equal(sl.full_time_expected_sec, 0);
  assert.equal(sl.sneaky_time_sec, 510 * 60);
  assert.equal(sl.normal_time_sec, 0);
  const aw = simulate(ind, "awake", 930 * 60, null, undefined, { sneaky: true });
  assert.equal(aw.sneaky_time_sec, 930 * 60);
  assert.equal(aw.normal_time_sec, 0);
  // 既定（sneaky なし）は前と同じ形：満杯の時刻は 1 回目のおてつだいより後
  const n = simulate(ind, "sleep", 510 * 60, null, 100);
  assert.ok(n.full_time_expected_sec == null || n.full_time_expected_sec >= n.help_times[0][1]);
});

test("id 26：幻のポケモンの unknown の食材の枠は、食材活用でも未登録として除かない", () => {
  const sp = species.species.find((x) => x.ing2?.name === "unknown");
  assert.ok(sp, "ing2 が unknown の種族");
  const base = db.pokemon.find((p) => p.species_key === sp.name) ?? plain();
  const rec = structuredClone(base);
  Object.assign(rec, { species_key: sp.name, level: 30, status: undefined, nature: rec.nature || "てれや" });
  rec.ingredients = [{ slot_level: 1, key: sp.ing1.name, count: 1 }, { slot_level: 30, key: null, count: null }, { slot_level: 60, key: null, count: null }];
  rec.main_skill = { ...rec.main_skill, level: rec.main_skill?.level ?? 1 };
  assert.equal(excludeReason(rec, spByName), null);
  // 中身の決まる枠（ing1）が未登録なら、今までどおり除く
  rec.ingredients[0].key = null;
  assert.equal(excludeReason(rec, spByName), "開いている食材の枠が未登録");
});
