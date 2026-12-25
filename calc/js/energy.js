// きのみとスキルのエナジー（おてつだいの産量の枠をエナジーで出すため。JS だけ。calc/py には無い）。
// 食材 1 個のエナジーは data/game/ingredients.json の energy。料理とフィールドのボーナスの倍率は掛けない。
// 好きなきのみは、条件がオンのときだけ、きのみのエナジーに掛ける（FAV_BERRY。スキルのエナジーには掛けない。EX フィールドの倍率は扱わない）。
//
// きのみ 1 個のエナジー：タイプごとの基準 b0 と Lv から max(b0 + Lv − 1, round(1.025^(Lv − 1) × b0))
// スキル 1 回のエナジー：エナジーを出すスキルの、スキル Lv ごとの量（ランダムとたくわえるは期待値）。
//  ほかの効果を併せ持つスキル（ナイトメア、はどうだん、サイコブレイク）は、エナジーの分だけを数える

// タイプごとのきのみの基準のエナジー（Lv1）
export const BERRY_BASE = {
  normal: 28, fire: 27, water: 31, electric: 25, grass: 30, ice: 32, fighting: 27, poison: 32, ground: 29,
  flying: 24, psychic: 26, bug: 24, rock: 30, ghost: 26, dragon: 35, dark: 31, steel: 33, fairy: 26,
};
// タイプごとのきのみの名前（内訳の行に出す）
export const BERRY_JA = {
  normal: "キーのみ", fire: "ヒメリのみ", water: "オレンのみ", electric: "ウブのみ", grass: "ドリのみ", ice: "チーゴのみ",
  fighting: "クラボのみ", poison: "カゴのみ", ground: "フィラのみ", flying: "シーヤのみ", psychic: "マゴのみ", bug: "ラムのみ",
  rock: "オボンのみ", ghost: "ブリーのみ", dragon: "ヤチェのみ", dark: "ウイのみ", steel: "ベリブのみ", fairy: "モモンのみ",
};
export function berryEnergy(type, level) {
  const b0 = BERRY_BASE[type];
  if (b0 == null || !(level > 0)) return 0;
  return Math.max(b0 + level - 1, Math.round(1.025 ** (level - 1) * b0));
}

// スキル（種族の英名）ごとの、スキル Lv 1 からのエナジー
export const SKILL_ENERGY = {
  "Charge Strength S": [400, 569, 785, 1083, 1496, 2066, 3212],
  "Charge Strength S (Random)": [500, 711.5, 981.5, 1354, 1870, 2582.5, 4015],
  "Charge Strength S (Stockpile)": [644.3, 915.95, 1263.97, 1745.19, 2408.59, 3327.75, 4834.38],
  "Charge Strength M": [880, 1251, 1726, 2383, 3290, 4546, 6858],
  "Charge Strength M (Bad Dreams)": [2640, 3753, 5178, 7149, 9870, 13638, 18515],
  "Dream Shard Magnet S (Aura Sphere)": [200, 285, 393, 542, 748, 1033, 1501, 2042],
  "Berry Zone (Psystrike)": [1408, 2002, 2762, 3813, 5264, 7274],
};
/** スキル 1 回のエナジー。en：種族のスキルの英名（ind.base.skill）。エナジーを出さないスキルは 0 */
export function skillEnergy(en, level) {
  const t = SKILL_ENERGY[en];
  if (!t || !(level > 0)) return 0;
  return t[Math.min(level, t.length) - 1];
}

// カビゴンの好きなきのみのエナジーの倍率（通常のフィールド）
export const FAV_BERRY = 2;
/** 個体の 1 個・1 回あたりのエナジー（ind は loadIndividual の結果。en はスキルの英名で、オールマイティーはセットしたスキル。calc/js/effects.js の effectiveSkill。fav：この個体のきのみが好きなきのみか） */
export const unitEnergy = (ind, en = ind.base.skill, fav = false) => ({ berry: berryEnergy(ind.base.type, ind.level) * (fav ? FAV_BERRY : 1), skill: skillEnergy(en, ind.main_skill?.level) });

/** 産量（calc/js/box.js の helpSum の結果）をエナジーにする。u：unitEnergy、ingE：食材の key → 1 個のエナジー（すべての食材）。
 *  きのみの枠はきのみ（スキルで得た分を含む）とスキルのエナジー、食材の枠は食材（スキルで得た分を含む）のエナジー。
 *  食材ゲットで並びにない食材（h.other）は、どの食材が出るかが決まらないのでエナジーにしない（スキルの内訳に個数で出す） */
export function bandEnergy(h, u, ingE) {
  let ing = 0;
  for (const [k, v] of Object.entries(h.byKind)) ing += v * (ingE[k] ?? 0);
  const b = berryParts(h, u);
  return { berry: b.own + b.skill, ing };
}
/** きのみの枠のエナジーの内訳：きのみ（スキルで得た分を含む）の分 own、スキルのエナジー skill、きのみ 1 個のエナジー per。u：unitEnergy */
export const berryParts = (h, u) => ({ own: h.berry * u.berry, skill: h.skill * u.skill, per: u.berry });
