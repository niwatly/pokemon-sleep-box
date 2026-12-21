// メインスキルの効果の振り分け（おてつだいの産量の 3 枠：きのみ、食材、スキル）と、スキルの枠の内訳の行。JS だけ。calc/py には無い。
//  きのみか食材の枠に入る効果だけを持つスキル（エナジーチャージ、食材ゲットなど）は、スキルの枠を出さない（skillShown）。
//  きのみの枠には、きのみゾーンで自分のきのみが増える分（zoneRate）も入る。きのみバーストで仲間が得るきのみ（teamBerry）は、
//  仲間のきのみの種類と Lv が決まらないのでエナジーにせず、スキルの枠に個数で出す。
//  スキルの枠の内訳は、上の 2 枠に入らない効果を 1 回あたりの量で持つ（skillRows）。量はスキル Lv ごとの表（期待値）。
//  表は種族のスキルの英名（ind.base.skill）で引く。オールマイティーはセットしたスキルの英名に替えて引き（effectiveSkill）、アメの行を足す

// オールマイティーがセットできるスキル（和名 → 英名）
export const VERSATILE_EN = {
  "エナジーチャージS": "Charge Strength S", "げんきチャージS": "Charge Energy S", "げんきエールS": "Energizing Cheer S",
  "エナジーチャージM": "Charge Strength M", "ゆめのかけらゲットS": "Dream Shard Magnet S", "おてつだいサポートS": "Extra Helpful S",
  "食材ゲットS": "Ingredient Magnet S", "料理パワーアップS": "Cooking Power-Up S", "ゆびをふる": "Metronome",
  "料理チャンスS": "Tasty Chance S", "げんきオールS": "Energy for Everyone S", "きのみバースト": "Berry Burst",
};
/** 効果を引くスキルの英名。en：種族のスキル（ind.base.skill）、vt：オールマイティーがセットしたスキルの和名（無ければ null） */
export const effectiveSkill = (en, vt) => (en === "Versatile" && vt && VERSATILE_EN[vt] ? VERSATILE_EN[vt] : en);
const at = (t, lv) => t[Math.max(1, Math.min(lv ?? 1, t.length)) - 1];

// きのみの枠だけ、食材の枠だけ、または両方にだけ効くスキル（スキルの枠を出さない）。
//  きのみゾーンは仲間のエスパータイプのきのみにも、きのみバーストは仲間のきのみにも効くので、ここに入れずスキルの枠を出す
const ONLY_TOP = new Set([
  "Charge Strength S", "Charge Strength S (Random)", "Charge Strength S (Stockpile)", "Charge Strength M",
  "Ingredient Magnet S", "Ingredient Magnet S (Plus)", "Ingredient Draw S", "Ingredient Draw S (Hyper Cutter)",
]);
/** スキルの枠を出すか。en は種族のスキル（オールマイティーはアメの行があるのでいつも出す） */
export const skillShown = (en, vt) => en === "Versatile" || !ONLY_TOP.has(effectiveSkill(en, vt));

// きのみバーストなどで仲間 1 匹が得るきのみの数（スキル Lv 1 から）。仲間は 4 匹として数える。
//  仲間のきのみはタイプによらずチームの 4 匹すべてに届く（nitoyon の calculateBerryBurstStrength も 4 匹に同じ数を配る）。
//  表の数は、チームの同じタイプの種族の数で変わるスキルでは、りゅうせいぐんが 2 種族（ラティアスと一緒）、みかづきのいのりが 1 種族のときの値
export const TEAM_BERRY = {
  "Berry Burst": [1, 2, 2, 3, 4, 5], "Berry Burst (Disguise)": [1, 2, 2, 3, 4, 5],
  "Berry Burst (Draco Meteor)": [1, 1, 2, 2, 3, 4], "Energy for Everyone S (Lunar Blessing)": [1, 1, 1, 1, 1, 1],
};
export const TEAM_MATES = 4;
/** 1 回の発動で仲間 4 匹が得るきのみの合計 */
export const teamBerry = (en, lv) => (TEAM_BERRY[en] ? at(TEAM_BERRY[en], lv) * TEAM_MATES : 0);

// きのみゾーン（サイコブレイク）：1 回の発動で、エスパータイプのきのみのエナジーが上がる割合（%。重ねて上限 24%）。
//  その日の発動で上がった分だけを数え、発動は 1 日に均等に散らばる前提で、1 日の平均の上がり幅を「発動回数 × 割合 ÷ 2」とする
export const ZONE_RATE = { "Berry Zone (Psystrike)": [0.6, 0.8, 1, 1.2, 1.6, 2] };
export const ZONE_MAX = 24;
/** 1 日の平均で、自分のきのみのエナジーが上がる割合（0〜0.24）。n：その時間帯の発動回数 */
export const zoneRate = (en, lv, n) => (ZONE_RATE[en] ? Math.min(ZONE_MAX, at(ZONE_RATE[en], lv) * n / 2) / 100 : 0);

// スキルの枠の内訳の行。name はゲームの言い方、reach は右の数の意味を決める補足（"1 匹あたり"、"チーム全体で"、なし）、
//  unit は単位、sign は "+" か "−"、per はスキル Lv 1 からの 1 回あたりの量（期待値）
const G = (name, reach, per, unit = "", sign = "+", max = Infinity) => ({ name, reach, per, unit, sign, max }); // max：合計の上限
const TEAM_BERRY_ROW = (en) => G("仲間のきのみをゲット", "チーム全体で", TEAM_BERRY[en].map((x) => x * TEAM_MATES), "個");
const HEAL_PULSE_BONUS = [1, 1, 2, 2, 2, 3]; // いやしのはどう：ラティオスと一緒のときに増えるおてつだいの回数
export const SKILL_ROWS = {
  "Charge Energy S": [G("自分のげんきを回復", "", [12, 16, 21, 27, 34, 43])],
  "Charge Energy S (Moonlight)": [G("自分のげんきを回復", "", [12, 16, 21, 27, 34, 43]), G("仲間のげんきを回復", "チーム全体で", [12, 16, 21, 27, 34, 43].map((x) => x * 0.45))], // 約 45% で仲間 1 匹にも
  "Energizing Cheer S": [G("げんきを回復", "チーム全体で", [12, 15, 20, 25, 33, 44])],
  "Energizing Cheer S (Nuzzle)": [G("げんきを回復", "チーム全体で", [9, 12, 16, 20, 27, 35])],
  "Energizing Cheer S (Heal Pulse)": [G("げんきを回復", "チーム全体で", [6, 8, 10, 13, 17, 22].map((x) => x * 2)), G("おてつだいがすぐに完了", "チーム全体で", [1, 2, 2, 3, 4, 4].map((x, i) => (x + HEAL_PULSE_BONUS[i]) * 2), "回")],
  "Energy for Everyone S": [G("げんきを回復", "1 匹あたり", [5, 7, 9, 11, 15, 18])],
  "Energy for Everyone S (Lunar Blessing)": [G("げんきを回復", "1 匹あたり", [3, 4, 5, 7, 9, 11]), TEAM_BERRY_ROW("Energy for Everyone S (Lunar Blessing)")],
  "Berry Burst": [TEAM_BERRY_ROW("Berry Burst")],
  "Berry Burst (Disguise)": [TEAM_BERRY_ROW("Berry Burst (Disguise)")],
  "Berry Burst (Draco Meteor)": [TEAM_BERRY_ROW("Berry Burst (Draco Meteor)")],
  "Energy for Everyone S (Berry Juice)": [G("げんきを回復", "1 匹あたり", [5, 7, 9, 11, 15, 18]), G("きのみジュースをゲット", "", [0.185, 0.185, 0.185, 0.185, 0.185, 0.185], "個")],
  "Extra Helpful S": [G("おてつだいがすぐに完了", "チーム全体で", [6, 7, 8, 9, 10, 11, 12], "回")],
  "Skillful Help S": [G("おてつだいがすぐに完了", "チーム全体で", [3, 3, 4, 4, 5, 6, 7], "回")],
  "Berry Zone (Psystrike)": [G("エスパータイプのきのみのエナジーを上げる", "", ZONE_RATE["Berry Zone (Psystrike)"], "%", "+", ZONE_MAX)], // 1 日の発動の合計（重ねて上限 24%）
  "Helper Boost": [G("おてつだいがすぐに完了", "1 匹あたり", [3, 4, 5, 6, 7, 8], "回")], // 同じタイプ 3 体
  "Cooking Power-Up S": [G("なべの容量を増やす", "", [7, 10, 12, 17, 22, 27, 31], "個")],
  "Cooking Power-Up S (Minus)": [G("なべの容量を増やす", "", [5, 7, 9, 12, 16, 20, 24], "個"), G("げんきを回復", "チーム全体で", [8, 10, 13, 17, 23, 30, 35])], // プラスルと一緒の前提
  "Cooking Advance S (Mystical Fire)": [G("なべの容量を増やす", "", [7, 10, 12, 17, 22, 27, 31], "個"), G("料理の大成功の確率を上げる", "", [1, 2, 2, 3, 3, 4, 5], "%")],
  "Cooking Assist S (Bulk Up)": [G("料理の大成功の確率を上げる", "", [1, 2, 2, 3, 3, 4, 5], "%")],
  "Tasty Chance S": [G("料理の大成功の確率を上げる", "", [4, 5, 6, 7, 8, 10], "%")],
  "Dream Shard Magnet S": [G("ゆめのかけらをゲット", "", [240, 340, 480, 670, 920, 1260, 1800, 2500], "個")],
  "Dream Shard Magnet S (Random)": [G("ゆめのかけらをゲット", "", [300, 425, 600, 837.5, 1150, 1575, 2250, 2875], "個")],
  "Dream Shard Magnet S (Aura Sphere)": [G("ゆめのかけらをゲット", "", [240, 340, 480, 670, 920, 1260, 1800, 2500], "個")],
  "Ingredient Draw S (Super Luck)": [G("ゆめのかけらをゲット", "", [500, 720, 1030, 1440, 2000, 2800, 4000].map((x) => x * 0.252), "個")], // ×1 が 11.2%、×5 が 2.8%
  "Ingredient Magnet S (Present)": [G("仲間のアメをゲット", "", [4, 4, 4, 4, 4, 4, 4].map((x) => x * 0.344), "個")], // 34.4% で仲間 1 匹にアメ 4 個
  "Charge Strength M (Bad Dreams)": [G("げんきが下がる", "1 匹あたり", [12, 12, 12, 12, 12, 12, 12], "", "−")], // あくタイプ以外の仲間
};
const VERSATILE_CANDY = [0, 0, 0, 0, 0, 1, 2, 3]; // オールマイティー：アメが増える回数（30% ずつ）
/** スキルの枠の内訳の行：[{ name, reach, unit, sign, per（1 回あたり）}]。ゆびをふるとスキルコピーは、出るスキルで変わるので行を持たない */
export function skillRows(en, vt, lv) {
  const e = effectiveSkill(en, vt), rows = (SKILL_ROWS[e] ?? []).map((r) => ({ ...r, per: at(r.per, lv) }));
  if (en === "Versatile") rows.push({ ...G("仲間のアメをゲット", "", null, "個"), per: 1 + at(VERSATILE_CANDY, lv) * 0.3 });
  return rows;
}
/** 出るスキルで効果が変わるスキル（行を持たない理由を書く） */
export const isCopySkill = (en, vt) => /^(Metronome|Skill Copy)/.test(effectiveSkill(en, vt));
