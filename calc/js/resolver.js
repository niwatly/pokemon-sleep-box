// 解決層: 個体の指定（＋任意の仮定）から、計算に使う個体を作る。calc/py/resolver.py を移したもの
//
// - 個体データ（my-pokemon.json の中身）の行を引き、計算に使う形にして返す。何も保存しない
// - 仮定（想定Lv・進化先）があれば、固定ルールで変換する: 進化、銀種（サブスキルのたね）フル、
//   メインスキルのたねは使わない、一緒に眠った時間は今の値のまま
// - 欠けている項目は missing に挙げ、代用できるものは代用して fills に記録する。止めるかどうかは呼び出し側のUCが決める
// - 確認できていない変換（効果量の上限を超える、フォーム違いの進化など）は ResolveError で止める
//
// ファイルは読まない。データ（個体の DB、種族、進化）は引数で受け取る（resolve の data = {db, species, evolution}）。
// 返す Resolved のフィールド名と record の中身は Python と同じ（snake_case）。
import { PyError, LookupError, get, item, pyRepr, pyStr, pySum, pySigned, cmpStr } from "./py.js";
import { skillJa } from "./skill-ja.js";

export const SPECIALTY_JA = { Berries: "きのみ", Ingredients: "食材", Skills: "スキル", All: "オール" };

export const LEVEL_MAX = 70; // 想定Lvの上限。UC3・growth の上限（Ver.3.6.0、wiki「育成/レベル」）と、計算を照合した範囲に合わせる
export const LEVEL_MAX_BEYOND = 80; // 上限の外を仮定で比べるときの上限（2026-11-27 利用者「レベル80もほしい」「仮定って意味で合ってる」。ボックスのレギュラー選抜）。おてつだいの速さの式をそのまま伸ばし、Lv80 のサブスキルの枠が開く

// 銀種（サブスキルのたね）で上がる先（wiki「どうぐ/サブスキルのたね」「サブスキル」。取得 2026-10-11。spec/growth-items.md）
export const SEED_UPGRADES = {
  "スキルレベルアップS": "スキルレベルアップM", "スキル確率アップS": "スキル確率アップM",
  "おてつだいスピードS": "おてつだいスピードM", "食材確率アップS": "食材確率アップM",
  "最大所持数アップS": "最大所持数アップM", "最大所持数アップM": "最大所持数アップL",
};
export const SKILL_LEVEL_SUBS = { "スキルレベルアップS": 1, "スキルレベルアップM": 2 };
export const SKILL_LEVEL_CHECKED_MAX = 6; // 全スキルの最大Lvは6以上（wiki「メインスキル」）
// メインスキルの系統ごとの最大Lv（docs/spec/main-skill-effects.md「スキルの最大 Lv」。出典：nitoyon の MainSkill.ts の getMaxSkillLevel と
// RaenonX の mainskill/info の maxLevel が全部一致。取得 2026-11-29）。系統は括弧の中（例「ナイトメア (エナジーチャージM)」）か外の名前から末尾の S/M/L を外して引く。
// 2026-11-29 利用者「サポートのレベル7、今調べて修正してほしい」：おてつだいサポートS などが表に無く Lv6 で打ち切っていたので、全系統を書いた。
// 載っていない系統（新しいスキル）は、どのスキルも届く Lv6 で打ち切る（実際の最大より低いことはあっても高くはならない）。
// 効果量の表（uc1.js の MAIN_SKILLS、uc5data.js の EXTRA_HELPFUL など）の長さとそろうことを test/skill-max.test.mjs が確かめる。
// 進化とスキルレベルアップで上限を超える分は打ち切る（2026-11-03 利用者「上限を超えた分は打ち切られる」）
export const SKILL_MAX_LEVEL = {
  "オールマイティー": 8, "ゆめのかけらゲット": 8,
  "食材ゲット": 7, "食材セレクト": 7, "料理アシスト": 7, "料理アドバンス": 7, "おてつだいサポート": 7, "エナジーチャージ": 7,
  "料理パワーアップ": 7, "ゆびをふる": 7, "スキルコピー": 7,
  "きのみバースト": 6, "げんきチャージ": 6, "げんきオール": 6, "げんきエール": 6, "料理チャンス": 6, "おてつだいブースト": 6, "きのみゾーン": 6,
};
/** スキル名（日本語）から SKILL_MAX_LEVEL の系統のキーを引く。表に無ければ null */
export function skillFamily(name) {
  const raw = String(name ?? "").replaceAll(" ", "");
  if (raw.startsWith("オールマイティー")) return "オールマイティー";
  const fam = (x) => x.replace(/[SML]$/, "");
  const inner = raw.match(/[（(]([^）)]+)[）)]/)?.[1];
  for (const k of [inner && inner !== "ランダム" ? fam(inner) : null, fam(raw.replace(/[（(][^）)]*[）)]/g, ""))]) {
    if (k && Object.hasOwn(SKILL_MAX_LEVEL, k)) return k;
  }
  return null;
}
export function skillMaxLevel(name) {
  const k = skillFamily(name);
  return k ? SKILL_MAX_LEVEL[k] : SKILL_LEVEL_CHECKED_MAX;
}

export const SUBSKILL_UNLOCKS = [10, 25, 50, 70, 80]; // サブスキルの枠の開放 Lv（docs/spec/individual-stats.md、docs/uc/uc2-my-pokemon-db.md）
/** 足りないサブスキルの枠を未登録（name: null）で補い、開放 Lv の順に並べる（枠がそろっていれば中身も並びもそのまま）。
 *  補うのは、枠が 1 つも無いとき（読み取りで書かなかった）は 5 枠すべて、それ以外は書いた枠の最も高い開放 Lv までの抜け。
 *  5 枠ある行は開放 Lv が違っても（Lv75・100 の古い形。撮影の S51・S52 の個体）そのまま、Lv50 までの 3 枠だけの行も Lv70・80 の枠は補わない（前と同じ） */
export function fillSubskillSlots(subskills) {
  const have = Array.isArray(subskills) ? subskills : [];
  if (have.length >= SUBSKILL_UNLOCKS.length) return have;
  const lvs = new Set(have.map((x) => x.unlock_level));
  const top = have.length ? Math.max(...lvs) : Infinity;
  const add = SUBSKILL_UNLOCKS.filter((l) => l <= top && !lvs.has(l));
  if (!add.length) return have;
  return [...have, ...add.map((l) => ({ unlock_level: l, name: null }))].sort((a, b) => a.unlock_level - b.unlock_level);
}

/** 解決できない（指定があいまい、または未確認の変換が必要） */
export class ResolveError extends PyError {}

export class Resolved {
  constructor(record, base, sleep_minutes, { virtual = false, assumptions = [], fills = [], missing = [], notes = [] } = {}) {
    this.record = record; // UC2の行と同じ形（仮定があれば変換後の値）
    this.base = base; // 種族データ（species.json）の行
    this.sleep_minutes = sleep_minutes; // 計算に使う一緒に眠った時間（分）。未登録なら区分で代用した値
    this.virtual = virtual; // 仮定を使ったか
    this.assumptions = assumptions; // 置いた仮定（出力に必ず表示する）
    this.fills = fills; // 代用した項目
    this.missing = missing; // 欠けている項目（nature / main_skill.level / exp_to_next / subskills＝今の Lv で開いている枠が未登録）
    this.notes = notes; // データの状態に関する注記
  }
}

/** 個体データから1件引く（find_record）。ref は id（p001）、ニックネーム、呼び名、種族名（日本語）のどれでもよい。
 *  引く順番: id → ニックネーム完全一致 → 呼び名 → 種族名 → ニックネームの前方一致。複数当たる・当たらないときは止める */
export function findRecord(db, ref) {
  const ps = item(db, "pokemon");
  const conds = [
    (p) => p.id === ref, (p) => p.nickname === ref, (p) => (p.aliases || []).includes(ref),
    (p) => p.species_ja === ref, (p) => Boolean(p.nickname) && p.nickname.startsWith(ref),
  ];
  for (const cond of conds) {
    const hits = ps.filter(cond);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) {
      throw new LookupError(`「${ref}」に当たる個体が複数ある: `
        + hits.map((p) => `${p.id} ${p.nickname || p.species_ja} Lv${pyStr(p.level)}`).join("、"));
    }
  }
  throw new LookupError(`「${ref}」に当たる個体がDBにない`);
}

export function _species(sp, key) {
  const hits = sp.species.filter((x) => x.name === key || get(x, "name_ja") === key);
  if (hits.length !== 1) throw new ResolveError(`種族「${key}」が種族データにない（${hits.length}件）`);
  return hits[0];
}

/** 銀種をフルに使った最終形（silver_seeds_full。spec/growth-items.md）。
 *  - 対象は開放済み（level以上で開放）の枠だけ
 *  - 上がる先を、開放済みかどうかを問わずどこかの枠で持っていれば、その枠は上がらない
 *  上がる順番をすべて試し、最終形が1通りでなければ止める */
export function silverSeedsFull(subskills, level) {
  const start = subskills.map((s) => s.name);
  const unlocked = [];
  subskills.forEach((s, i) => { if (s.name && level >= s.unlock_level) unlocked.push(i); });
  const keyOf = (t) => JSON.stringify(t);
  const seen = new Set([keyOf(start)]);
  const stack = [start];
  const ends = new Map();
  while (stack.length) {
    const cur = stack.pop();
    let moved = false;
    for (const i of unlocked) {
      const nxtName = get(SEED_UPGRADES, cur[i]);
      if (nxtName === undefined || cur.includes(nxtName)) continue;
      const nxt = [...cur.slice(0, i), nxtName, ...cur.slice(i + 1)];
      moved = true;
      if (!seen.has(keyOf(nxt))) {
        seen.add(keyOf(nxt));
        stack.push(nxt);
      }
    }
    if (!moved) ends.set(keyOf(cur), cur);
  }
  const sorted = [...ends.values()].sort((a, b) => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = cmpStr(String(a[i]), String(b[i]));
      if (c) return c;
    }
    return a.length - b.length;
  });
  // 最終形が複数でも、開放済みの枠の名前の組（順を問わない）と開いていない枠が同じなら、効き目は同じなので最初の 1 つにする
  //  （2026-11-21 メタモン：スキル確率アップS が Lv50 と Lv70 に 2 つあり、Lv70 ではどちらが M に上がっても同じ）
  const same = (t) => JSON.stringify([unlocked.map((i) => t[i]).sort(cmpStr), t.map((n, i) => (unlocked.includes(i) ? null : n))]);
  if (ends.size !== 1 && new Set(sorted.map(same)).size !== 1) {
    throw new ResolveError(`銀種フルの最終形が1通りに決まらない: ${pyRepr(sorted.map((t) => ({ tuple: t })))}`);
  }
  const final = sorted[0];
  return subskills.map((s, i) => ({ ...s, name: final[i] }));
}

// seeds（2026-11-05、ボックスの育成計画のスイッチ。JS だけ）: { silver: 銀種をフルに使う（既定）, gold: 金種＝メインスキルのたねでスキル Lv を最大まで（既定は使わない）,
//  always: Lv も進化も変えないときも、たねを当てる（2026-11-20 backlog 15。Lv70 に届いた個体の育成の条件、今の Lv の方が高い子の比較の条件） }。
//  既定のままなら Python（calc/py）と同じ
export function resolveFrom(db, sp, evo, ref, assumedLevel = null, evolveTo = null, seeds = {}) {
  const p = findRecord(db, ref);
  const rec = structuredClone(p);
  // サブスキルは 5 枠（開放 Lv10/25/50/70/80。docs/uc/uc2-my-pokemon-db.md「未登録・空欄は null」）。読み取りで枠ごと書かなかった個体（subskills が [] など）は、
  //  足りない枠を未登録（null）として補う。補わないと、開いている枠が無いものとして黙って計算し、想定Lvの未登録の止めにも掛からない（2026-11-29 backlog 33 の段 10）
  rec.subskills = fillSubskillSlots(rec.subskills);
  const base = _species(sp, p.species_key);
  const name = p.nickname || get(p, "label") || p.species_ja;

  let minutes = p.sleep_together_minutes;
  const fills = [];
  if (minutes == null) {
    const tier = get(p, "sleep_together_tier_hours") || 0;
    minutes = tier * 60;
    fills.push(`一緒に眠った時間はRaenonXの区分（${tier}時間以上）で代用`);
  }
  const notes = get(p, "verified") ? [] : ["RaenonXの登録値で、古い可能性がある"];
  const r = new Resolved(rec, base, minutes, { fills, notes });

  // 想定Lvが今と同じで、進化先の指定もない（または今の種族）なら、仮定なしとして扱う
  const sameLv = assumedLevel == null || assumedLevel === p.level;
  const noEvo = evolveTo == null || _species(sp, evolveTo).name === base.name;
  if (!(sameLv && noEvo) || seeds.always) _applyAssumptions(r, p, sp, evo, assumedLevel, evolveTo, name, seeds);

  if (r.record.nature == null) r.missing.push("nature");
  if (r.record.subskills.some((x) => x.name == null && r.record.level >= x.unlock_level)) r.missing.push("subskills");
  if (get(r.record.main_skill, "level") == null) r.missing.push("main_skill.level");
  if (get(r.record, "exp_to_next") == null) r.missing.push("exp_to_next");
  return r;
}

const rmSp = (x) => String(x ?? "").replaceAll(" ", "").replaceAll("（", "(").replaceAll("）", ")");

// 種族データで、その Lv の食材の枠の候補が unknown か（幻のポケモンなど。ing1〜3 が Lv1、30、60 の枠）
const unknownSlot = (sp, slotLevel) => get(get(sp, { 1: "ing1", 30: "ing2", 60: "ing3" }[slotLevel]) || {}, "name") === "unknown";

// 進化の行き先：種族に to（evolution.json。同じ段にフォーム違いがいる種族）があればそれ、無ければ系統の 1 つ上の段の全種族
export function evoNexts(evoMap) {
  const keys = Object.keys(evoMap);
  return (k) => get(evoMap[k], "to") ?? keys.filter((x) => evoMap[x].family === evoMap[k].family && evoMap[x].stage === evoMap[k].stage + 1);
}
// key から進化でたどれる種族（reach。JSON のキー順）と、行き先の関数（nexts）。ボックスの進化の選び肢（src/box/app/25-premise.js の evoReach）も同じものを使う（2026-11-29 backlog 33 の段 6）
export function evoReachKeys(evoMap, key) {
  const nexts = evoNexts(evoMap), seen = new Set(), stack = [key];
  while (stack.length) for (const k of nexts(stack.pop())) if (!seen.has(k)) { seen.add(k); stack.push(k); }
  return { reach: Object.keys(evoMap).filter((k) => seen.has(k)), nexts };
}

function _applyAssumptions(r, p, sp, evo, assumedLevel, evolveTo, name, { silver = true, gold = false, beyond = false } = {}) {
  const curLv = p.level;
  const lv = assumedLevel == null ? curLv : assumedLevel;
  if (lv < curLv) throw new ResolveError(`想定Lv${lv}が今のレベル（Lv${curLv}）より低い`);
  const max = beyond ? LEVEL_MAX_BEYOND : LEVEL_MAX; // beyond：上限の外を仮定で比べる（seeds.beyond。JS だけ）
  if (lv > max) throw new ResolveError(`想定Lv${lv}が上限（Lv${max}）を超える。照合していない範囲なので止める`);
  const old = r.base;
  const evoMap = evo.species;
  const keys = Object.keys(evoMap); // JSON のキー順（エラー文言の候補の並びに効く）
  const info = get(evoMap, old.name);
  const nexts = evoNexts(evoMap); // 進化の行き先（evoNexts）
  const reach = []; // old から進化でたどれる種族（JSON のキー順）
  if (info !== undefined) {
    reach.push(...evoReachKeys(evoMap, old.name).reach);
    const famAll = keys.filter((k) => evoMap[k].family === info.family);
    const sameStage = famAll.filter((k) => evoMap[k].stage === info.stage);
    const stays = evolveTo != null && _species(sp, evolveTo).name === old.name;
    if (reach.length && sameStage.length > 1 && get(info, "to") === undefined && !stays) {
      throw new ResolveError(`${old.name_ja}は同じ段階にフォーム違いがいる系統（`
        + sameStage.map((k) => _species(sp, k).name_ja).join("、")
        + "）。どのフォームに進化するかの対応表がないので止める");
    }
  }

  // 進化先
  let nw;
  if (evolveTo != null) {
    nw = _species(sp, evolveTo);
  } else if (info === undefined || !reach.length) {
    nw = old; // 進化しないポケモン、最終進化
  } else {
    const cands = reach.filter((k) => !nexts(k).length);
    if (cands.length > 1) {
      throw new ResolveError(`${name}（${old.name_ja}）の進化先が1つに決まらない。進化先を指定する: `
        + cands.map((k) => _species(sp, k).name_ja).join("、") + "（進化させないなら今の種族）");
    }
    nw = _species(sp, cands[0]);
  }
  let nEvo = 0, skillChange = null;
  if (nw.name !== old.name) {
    const a = get(evoMap, old.name), b = get(evoMap, nw.name);
    if (!a || !b || a.family !== b.family || b.stage <= a.stage || !reach.includes(nw.name)) {
      throw new ResolveError(`${old.name_ja}は${nw.name_ja}に進化しない`);
    }
    nEvo = b.stage - a.stage;
    if (nw.skill !== old.skill) {
      // 進化で既定のメインスキルが変わる（イーブイ、ムウマ、エレズン、ラルトス→エルレイドなど）：日本語名に移し、スキル Lv は引き継ぐ（進化の +1 は下で足す）。
      // 個体の今のスキルが種族の既定と違う（日本語名が合わない）ときは、どれに変わるか分からないので止める（2026-11-15）
      const fromJa = skillJa(old.skill), toJa = skillJa(nw.skill);
      if (rmSp(get(r.record.main_skill, "name")) !== rmSp(fromJa)) {
        throw new ResolveError(`進化で既定のメインスキルが変わる（${fromJa}→${toJa}）が、個体のスキル（${pyStr(get(r.record.main_skill, "name"))}）が種族の既定と違うので止める`);
      }
      skillChange = [r.record.main_skill.name, toJa];
      r.record.main_skill.name = toJa;
    }
    for (const k of ["ing1", "ing2", "ing3"]) {
      if (((get(old, k) || {}).name ?? null) !== ((get(nw, k) || {}).name ?? null)) {
        throw new ResolveError(`進化で食材の候補が変わる（${k}）。個体の食材構成の扱いを確認する`);
      }
    }
  }

  const rec = r.record;
  // 想定Lvで開く枠が未登録（null）なら、空の枠として計算すると誤った値になるので止める
  const blank = [
    ...rec.subskills.filter((s) => s.name == null && lv >= s.unlock_level).map((s) => `サブスキルLv${s.unlock_level}枠`),
    // 種族データで候補が unknown の枠（幻のポケモンの、ゲームが決めていない枠）は欠けではないので止めない。
    // ゲームでは、その枠は無い扱いで、中身の決まった枠だけで等しく選ばれる（2026-11-07 利用者）。計算は中身の決まった枠だけで割るので、そのままで合う
    ...rec.ingredients.filter((i) => i.key == null && lv >= i.slot_level && !unknownSlot(nw, i.slot_level)).map((i) => `食材Lv${i.slot_level}枠`),
  ];
  // 幻のポケモン（種族データの食材の候補に unknown がある。N1 の書き方）のサブスキルは、捕まえたときではなく、ひらめきのたねを使ったときに 1 つずつ決まる。
  //  空の枠は欠けではなく仕様どおりなので、未登録と分けて止める（2026-11-22 利用者。docs/spec/individual-stats.md「幻のポケモン」。calc/py と同じ）
  if (blank.length && [1, 30, 60].some((l) => unknownSlot(nw, l))) {
    throw new ResolveError(`想定Lv${lv}で開く${blank.join("・")}は、ひらめきのたねで決まる枠で、まだ決まっていない（幻のポケモン）`);
  }
  if (blank.length) {
    throw new ResolveError(`想定Lv${lv}で開く${blank.join("・")}が未登録。ゲーム画面で確認して登録してから計算する`);
  }
  const beforeSubs = rec.subskills.map((s) => s.name);
  const subs = silver ? silverSeedsFull(rec.subskills, lv) : rec.subskills.map((s) => ({ ...s }));

  // メインスキルLv（spec/growth-items.md）: 進化1回で+1。メインスキルのたねは使わない。
  // スキルレベルアップの分はゲーム画面のLvに含まれる扱い（N1と同じ。2026-10-11 ユーザー判断）なので、
  // 想定Lvで有効になる分（開放・銀種での強化）と、今有効な分の差を足す
  const sk = rec.main_skill;
  const slUp = (names, atLv) => pySum(names
    .map((n, i) => [n, rec.subskills[i]])
    .filter(([n, s]) => s !== undefined && n && atLv >= s.unlock_level)
    .map(([n]) => get(SKILL_LEVEL_SUBS, n, 0)));
  const slDelta = slUp(subs.map((s) => s.name), lv) - slUp(beforeSubs, curLv);
  if (get(sk, "level") != null && (nEvo || slDelta)) {
    const want = sk.level + nEvo + slDelta, max = Math.max(sk.level, skillMaxLevel(sk.name));
    sk.level = Math.min(want, max);
    if (want > max) r.skillCapped = `メインスキルLvは最大のLv${max}で打ち切り（Lv${want}分）`;
  }
  let goldUp = null;
  if (gold && get(sk, "level") != null) { const max = Math.max(sk.level, skillMaxLevel(sk.name)); if (max > sk.level) goldUp = `金種: メインスキルLv${sk.level}→${max}`; sk.level = max; delete r.skillCapped; }

  const up = subs.map((s, i) => [s, beforeSubs[i]]).filter(([s, b0]) => s.name !== b0).map(([s, b0]) => `${b0}→${s.name}`);
  Object.assign(rec, {
    level: lv, subskills: subs, species_key: nw.name, species_ja: nw.name_ja,
    specialty: item(SPECIALTY_JA, nw.specialty), exp_type: nw.exp, exp_to_next: null, virtual: true,
  });
  r.base = nw;
  r.virtual = true;
  r.assumptions = [
    `想定Lv${lv}（DBはLv${curLv}）`,
    nEvo ? `進化: ${old.name_ja}→${nw.name_ja}（メインスキルLv+${nEvo}）` : "進化なし",
    ...(skillChange ? [`進化でメインスキルが変わる: ${skillChange[0]}→${skillChange[1]}（スキルLvは引き継ぐ）`] : []),
    ...(slDelta ? [`スキルレベルアップの枠でメインスキルLv${pySigned(slDelta)}`] : []),
    ...(r.skillCapped ? [r.skillCapped] : []),
    !silver ? "銀種なし" : up.length ? "銀種フル: " + up.join("、") : "銀種フル: 上げられる枠なし",
    gold ? (goldUp || "金種: メインスキルLvはもう最大") : "メインスキルのたねは使わない",
    "一緒に眠った時間は今の値のまま",
  ];
}

/** 入口（resolve）。Python はファイルを読むが、JS はデータを受け取る。
 *  data = {db, species, evolution}。系統データは仮定があるときだけ使う（Python と同じく、無ければ空の系統） */
export function resolve(data, ref, assumedLevel = null, evolveTo = null, seeds = {}) {
  const evo = (assumedLevel || evolveTo) ? data.evolution : { species: {} };
  return resolveFrom(data.db, data.species, evo, ref, assumedLevel, evolveTo, seeds);
}
