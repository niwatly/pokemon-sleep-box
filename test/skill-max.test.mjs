// メインスキルの最大 Lv（calc/js/resolver.js の SKILL_MAX_LEVEL）と、効果量の表の長さがそろうかを試す（2026-11-29 利用者「サポートのレベル7、今調べて修正してほしい」）。
//   node --test test/skill-max.test.mjs
// 正解：nitoyon の MainSkill.ts の getMaxSkillLevel と RaenonX の mainskill/info の maxLevel（全部一致。取得 2026-11-29。docs/spec/main-skill-effects.md「スキルの最大 Lv」）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { skillMaxLevel, skillFamily, SKILL_MAX_LEVEL } from "../calc/js/resolver.js";
import { skillJa } from "../calc/js/skill-ja.js";
import { MAIN_SKILLS } from "../calc/js/uc1.js";
import * as D from "../calc/js/uc5data.js";

const root = new URL("../", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));

// 種族のスキル（英名）ごとの最大 Lv
const MAX = {
  "Dream Shard Magnet S": 8, "Dream Shard Magnet S (Random)": 8, "Dream Shard Magnet S (Aura Sphere)": 8, Versatile: 8,
  "Extra Helpful S": 7, "Ingredient Magnet S": 7, "Ingredient Magnet S (Plus)": 7, "Ingredient Magnet S (Present)": 7,
  "Charge Strength S": 7, "Charge Strength S (Random)": 7, "Charge Strength S (Stockpile)": 7, "Charge Strength M": 7, "Charge Strength M (Bad Dreams)": 7,
  "Cooking Power-Up S": 7, "Cooking Power-Up S (Minus)": 7, Metronome: 7, "Skill Copy (Transform)": 7, "Skill Copy (Mimic)": 7,
  "Ingredient Draw S": 7, "Ingredient Draw S (Super Luck)": 7, "Ingredient Draw S (Hyper Cutter)": 7, "Cooking Assist S (Bulk Up)": 7, "Cooking Advance S (Mystical Fire)": 7,
  "Charge Energy S": 6, "Charge Energy S (Moonlight)": 6, "Energizing Cheer S": 6, "Energizing Cheer S (Nuzzle)": 6, "Energizing Cheer S (Heal Pulse)": 6,
  "Energy for Everyone S": 6, "Energy for Everyone S (Lunar Blessing)": 6, "Energy for Everyone S (Berry Juice)": 6, "Tasty Chance S": 6, "Helper Boost": 6,
  "Berry Burst": 6, "Berry Burst (Disguise)": 6, "Berry Burst (Draco Meteor)": 6, "Berry Zone (Psystrike)": 6,
};

test("種族のスキルはすべて表の系統に当たり、最大 Lv が出典と一致する", () => {
  const skills = [...new Set(json("data/game/species.json").species.map((s) => s.skill))];
  for (const en of skills) {
    const ja = skillJa(en);
    assert.ok(skillFamily(ja), `${ja}（${en}）が SKILL_MAX_LEVEL の系統に無い`);
    assert.ok(Object.hasOwn(MAX, en), `${en} の正解が無い（新しいスキル。最大 Lv を調べて MAX と SKILL_MAX_LEVEL に足す）`);
    assert.equal(skillMaxLevel(ja), MAX[en], `${ja}（${en}）`);
  }
});

test("おてつだいサポートS は Lv7（2026-11-29 利用者）", () => {
  assert.equal(skillMaxLevel("おてつだいサポートS"), 7);
  assert.equal(SKILL_MAX_LEVEL["おてつだいサポート"], 7);
});

test("効果量の表の長さが最大 Lv とそろう", () => {
  for (const [name, [, vals]] of Object.entries(MAIN_SKILLS)) assert.equal(vals.length, skillMaxLevel(name), `uc1.js MAIN_SKILLS ${name}`);
  assert.equal(D.EXTRA_HELPFUL.length, skillMaxLevel("おてつだいサポートS"));
  for (const v of Object.values(D.HELPER_BOOST)) assert.equal(v.length, skillMaxLevel("おてつだいブースト"));
  assert.equal(D.DRAW.length, skillMaxLevel("食材セレクトS"));
  const lvs = (o) => Object.keys(o).map(Number).sort((a, b) => a - b);
  const g = skillMaxLevel("いやしのはどう (げんきエールS)");
  assert.deepEqual(lvs(D.HEAL_PULSE), Array.from({ length: g }, (_, i) => i + 1), "HEAL_PULSE は Lv1〜最大");
  assert.deepEqual(lvs(D.HEAL_PULSE_PAIR), Array.from({ length: g }, (_, i) => i + 1), "HEAL_PULSE_PAIR は Lv1〜最大");
  // ページのかけらの量（src/box/app/20-detail.js の DS_PER）
  const src = readFileSync(new URL("src/box/app/20-detail.js", root), "utf8");
  const body = src.match(/const DS_PER = \{([\s\S]*?)\n\};/)[1];
  for (const m of body.matchAll(/"([^"]+)": \[([^\]]*)\]/g)) {
    assert.equal(m[2].split(",").length, skillMaxLevel(skillJa(m[1])), `20-detail.js DS_PER ${m[1]}`);
  }
});

test("いやしのはどうの回数（ラティオスなし・あり）", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((l) => D.healPulse(l)), [1, 2, 2, 3, 4, 4]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((l) => D.healPulse(l, true)), [2, 3, 4, 5, 6, 7]);
});
