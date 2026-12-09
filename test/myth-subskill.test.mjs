// 幻のポケモン（種族データの食材の候補に unknown がある種族）の、ひらめきのたねでまだ決めていないサブスキルの枠は、
//  想定Lvで開いても止めず、サブスキルなしとして計算し、仮定に出す。幻でない種族の空の枠は今までどおり止める。
//   node --test test/myth-subskill.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadIndividual } from "../calc/js/uc1.js";
import { ResolveError } from "../calc/js/resolver.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../test/fixtures/db/${f}`, import.meta.url), "utf8"));
const species = read("species.json"), evolution = read("evolution.json"), db = read("my-pokemon.json");
const spByName = Object.fromEntries(species.species.map((x) => [x.name, x]));
const isMyth = (k) => ["ing1", "ing2", "ing3"].some((s) => spByName[k]?.[s]?.name === "unknown");
const withOne = (rec) => ({ db: { ...db, pokemon: [rec] }, species, evolution });
const subs = (names) => names.map((name, i) => ({ unlock_level: [10, 25, 50, 70, 80][i], name }));

test("幻のポケモン：想定Lvで開く空のサブスキルの枠は、なしとして計算し、仮定に出す", () => {
  // 食材の 2・3 枠目も候補が unknown の種族（ダークライ）。食材の枠は止まらないので、サブスキルの枠だけを試せる
  const sp = species.species.find((x) => x.ing2?.name === "unknown" && x.ing3?.name === "unknown");
  assert.ok(sp, "食材の 2・3 枠目が unknown の種族");
  const base = structuredClone(db.pokemon.find((p) => p.nature && p.main_skill?.level && !isMyth(p.species_key)));
  const rec = { ...base, id: "tm", species_key: sp.name, species_ja: sp.name_ja, level: 27, mint_used: false,
    subskills: subs(["スキル確率アップS", "スキル確率アップM", "最大所持数アップL", null, null]),
    ingredients: [{ slot_level: 1, key: sp.ing1.name, count: 2 }, { slot_level: 30, key: null, count: null }, { slot_level: 60, key: null, count: null }] };
  for (const [lv, slots] of [[70, "サブスキルLv70枠"], [80, "サブスキルLv70枠・サブスキルLv80枠"]]) {
    const [ind, r] = loadIndividual(withOne(rec), "tm", { assumedLevel: lv, evolveTo: sp.name_ja, seeds: { silver: true, always: true, beyond: lv > 70 } });
    assert.ok(r.assumptions.includes(`${slots}はひらめきのたねでまだ決めていないので、サブスキルなしとして計算`), r.assumptions.join(" / "));
    assert.deepEqual(r.record.subskills.filter((s) => s.name).map((s) => s.name), ["スキル確率アップS", "スキル確率アップM", "最大所持数アップL"]);
    assert.ok(!r.missing.includes("subskills"));
    assert.ok(ind);
  }
  // 決めていない枠が開かない Lv では、仮定に出さない
  const [, r50] = loadIndividual(withOne(rec), "tm", { assumedLevel: 50, evolveTo: sp.name_ja });
  assert.ok(!r50.assumptions.some((a) => /ひらめきのたね/.test(a)));
});

test("幻でないポケモン：想定Lvで開く空のサブスキルの枠は、今までどおり未登録で止める", () => {
  const base = structuredClone(db.pokemon.find((p) => p.nature && p.main_skill?.level && !isMyth(p.species_key) && p.level < 70));
  const rec = { ...base, id: "tn", subskills: subs([...base.subskills.slice(0, 3).map((s) => s.name), null, null]) };
  assert.throws(() => loadIndividual(withOne(rec), "tn", { assumedLevel: 70, evolveTo: base.species_ja }),
    (e) => e instanceof ResolveError && /サブスキルLv70枠が未登録/.test(e.message));
});
