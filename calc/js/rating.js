// 同じ種族の中の順位（上位何 %）を出す計算。JS だけ（calc/py には無い）。
//
// 比べる相手（母集団）：開いた個体と、種族、Lv、食材の並び、計算の条件（進化、たね、キャンチケなど）が同じで、
//  せいかくとサブスキルだけが違う個体の全部。せいかくは 25 通りを等分、サブスキルは開いた枠（SUBSKILL_UNLOCKS のうち Lv 以下）ごとに
//  等級を 金 14%・青 33%・白 53% で引き（残りの無い等級は外して割り直す）、その等級の中のまだ持っていないものから等分に 1 つ引く。
//  スキル Lv は相手も個体の今の Lv にそろえ、スキルレベルアップのサブスキルは順位に数えない（金種を節約するためのもので、個体の強さとは見ない）。
//  フレンドメダルの金の確定枠（早い枠から金が確定する枠の数）は population の gold か reweight で受ける。画面は枠ごとに固定し、
//  きのみの順位は 1 枠、食材とスキルの順位は 0 枠で母集団を作る（src/box/app/22-rating.js の RANK_GOLD）。個体の早い枠から続く金の数より多くは当てない
//
// 計算を省く前提（順位だけに使う。画面の数は simulate のまま）：
//  1. 起床中の数に効かないサブスキル（睡眠EXPボーナスなど）とせいかくの違いはまとめ、出る確率を足して 1 回だけ計算する
//  2. 起床中はおてつだいの度に回収するので所持数は満杯にならない。おてつだいの回数 × 確率の式で出す。
//     スキルの発動回数だけは天井（不発が続くと必ず発動）を数える（スキル型は天井が近く、数えないと上位の端で「○匹に 1 匹」が 2 倍ずれた）
//  3. 睡眠中は、1 回あたりの平均の個数で所持数が埋まる前提（ばらつきは無視）。満杯の後はきのみだけを持ち、スキルの抽選は無い。
//     スキルの発動は、満杯までのおてつだいで当たった回数を待機の上限で打ち切った平均。天井は数えない
//  (2026-12-20 の試しで、simulate との上位 % の差は起床中 0.02 ポイント以内、睡眠中と 1 日は最大 2.4 ポイント)
import { SUBSKILL_UNLOCKS } from "./resolver.js";

// サブスキルと等級（1 金、2 青、3 白）
export const SUB_TIER = {
  "きのみの数S": 1, "おてつだいボーナス": 1, "睡眠EXPボーナス": 1, "げんき回復ボーナス": 1, "ゆめのかけらボーナス": 1, "リサーチEXPボーナス": 1, "スキルレベルアップM": 1,
  "おてつだいスピードM": 2, "食材確率アップM": 2, "スキル確率アップM": 2, "スキルレベルアップS": 2, "最大所持数アップM": 2, "最大所持数アップL": 2,
  "おてつだいスピードS": 3, "食材確率アップS": 3, "スキル確率アップS": 3, "最大所持数アップS": 3,
};
export const TIER_WEIGHT = { 1: 0.14, 2: 0.33, 3: 0.53 };
const SUBS = Object.keys(SUB_TIER);
// 個体の早い枠から続く金の数（捕まえたときのサブスキル。unlock_level の順）。金の確定枠はこの数までしか当てない：
//  早い枠が金でない子は、確定枠なしで捕まえた子なので、その子と比べる相手にも確定枠を当てない
export function leadingGold(subskills) {
  const s = (Array.isArray(subskills) ? subskills : []).filter((x) => x?.name).slice().sort((a, b) => (a.unlock_level ?? 0) - (b.unlock_level ?? 0));
  let n = 0;
  while (n < s.length && SUB_TIER[s[n].name] === 1) n++;
  return n;
}
// 起床中の数に効くサブスキル（所持数は起床中に満杯にならないので効かない）
//  スキルレベルアップは数えない（相手のスキル Lv は個体の今の Lv にそろえる。population の注釈）
export const AWAKE_SUBS = ["きのみの数S", "おてつだいボーナス", "おてつだいスピードM", "おてつだいスピードS",
  "食材確率アップM", "食材確率アップS", "スキル確率アップM", "スキル確率アップS"];

// 睡眠中の数にも効くサブスキル（所持数の上限）。母集団はこれで組を分け、起床中も同じ組で数える
export const SLEEP_SUBS = [...AWAKE_SUBS, "最大所持数アップS", "最大所持数アップM", "最大所持数アップL"];

// k 枠を引いたときの、効くサブスキルの組（名前の配列）と出る確率。引いた組（17 個の bit）ごとの確率を 1 枠ずつ足し進め、最後に効くものだけでまとめる
//  gold：早い枠から金が確定する枠の数（フレンドメダルの確定枠。0〜3）。その枠は金の中から 1 つ
//  色の抽選は枠ごとに 金 14・青 33・白 53%。白が 4 種類とも出た後に白が出たら金になる（5 枠目にだけ起きる）
const subsMemo = new Map();
export function subskillGroups(k, relevant = AWAKE_SUBS, gold = 0) {
  const key = `${k}|${relevant.join(",")}|${gold}`;
  if (subsMemo.has(key)) return subsMemo.get(key);
  let cur = new Map([[0, 1]]);
  for (let step = 0; step < k; step++) {
    const nx = new Map();
    for (const [mask, p] of cur) {
      const left = { 1: [], 2: [], 3: [] };
      SUBS.forEach((s, i) => { if (!(mask & (1 << i))) left[SUB_TIER[s]].push(i); });
      const tw = step < gold ? { 1: 1, 2: 0, 3: 0 } : { ...TIER_WEIGHT };
      if (!left[3].length) { tw[1] += tw[3]; tw[3] = 0; } // 白が出尽くしたら、白の分は金
      const live = [1, 2, 3].filter((t) => left[t].length && tw[t] > 0), wsum = live.reduce((a, t) => a + tw[t], 0); // 色が出尽くすのは白だけ（金 7、青 6 は 5 枠で尽きない）。wsum は念のための割り直し
      for (const t of live) for (const i of left[t]) {
        const m2 = mask | (1 << i);
        nx.set(m2, (nx.get(m2) ?? 0) + p * tw[t] / wsum / left[t].length);
      }
    }
    cur = nx;
  }
  const rel = new Set(relevant), out = new Map();
  for (const [mask, p] of cur) {
    const names = SUBS.filter((s, i) => mask & (1 << i) && rel.has(s));
    const g = names.join("|");
    if (!out.has(g)) out.set(g, { names, w: 0 });
    out.get(g).w += p;
  }
  const arr = [...out.values()];
  subsMemo.set(key, arr);
  return arr;
}
// せいかくを補正の組でまとめる（25 通り。無補正の 5 つは 1 つにまとまる）
export function natureGroups(U) {
  const names = Object.keys(U.NATURES).filter((n) => n !== "無補正"), out = new Map();
  for (const n of names) { const k = U.NATURES[n].join(","); if (!out.has(k)) out.set(k, { nature: n, w: 0 }); out.get(k).w += 1 / names.length; }
  return [...out.values()];
}

// n 回のおてつだいで、確率 p で当たり、K 回続けて外れると次は必ず当たるときの、当たる回数の平均。
//  天井までの残りの回数ごとの確率を 1 回ずつ進める。母集団の中で (n, p, K) の組は少ないので覚えておく
const pityMemo = new Map();
export function pityMean(n, p, K) {
  const key = `${n}|${p}|${K}`;
  if (pityMemo.has(key)) return pityMemo.get(key);
  let st = new Float64Array(K + 1), mean = 0; st[0] = 1; // st[j]：j 回続けて外れた確率
  for (let h = 0; h < n; h++) {
    const nx = new Float64Array(K + 1);
    for (let j = 0; j <= K; j++) {
      const q = st[j]; if (!q) continue;
      const w = j >= K ? 1 : p;
      mean += q * w; nx[0] += q * w;
      if (w < 1) nx[j + 1] += q * (1 - w);
    }
    st = nx;
  }
  pityMemo.set(key, mean);
  return mean;
}

// 起床中のおてつだい（毎回回収、げんきは常に最大）の、simulate（dist: false）と同じ形の結果を式で出す
export function awakeMean(U, ind, durationSec, { sneaky = false } = {}) {
  const d = ind.derived(), step = d.help_sec * U.ENERGY_MAX_FACTOR;
  let t = 0, n = 0; // U.helpTimes と同じ足し方で回数を数える（配列は作らない）
  while (t + step <= durationSec + 1e-6) { t += step; n++; }
  const vt = U.versatileTarget(ind.main_skill), name = vt ? `オールマイティー（${vt}）` : ind.main_skill.name;
  const ing = {}; for (const [k] of d.slots) ing[k] = 0;
  if (sneaky) return { helps: n, berry_from_help: n * d.berry_count, berry_from_skill: 0, ing_from_help: ing, ing_from_skill_total: 0, skill_count: 0, skill_great: null };
  const [kind, count] = U.skillItems(name, ind.main_skill.level, { pair: !!ind.pair });
  const pI = d.ing_rate, skill = n > d.pity ? pityMean(n, d.skill_rate, d.pity) : n * d.skill_rate; // 天井に届かない回数なら式のまま
  for (const [k, c] of d.slots) ing[k] += n * pI / d.slots.length * Math.min(c, d.carry);
  const g = kind === "berry" ? U.skillGreat(name) : null;
  return { helps: n, berry_from_help: n * (1 - pI) * d.berry_count, berry_from_skill: kind === "berry" ? skill * count : 0,
    ing_from_help: ing, ing_from_skill_total: kind === "ing" ? skill * count : 0, skill_count: skill,
    skill_great: g ? { rate: g.rate, mult: g.mult, extra: (g.mult - 1) * count, p: U.greatProb(skill, g.rate), approx: true } : null };
}

// 睡眠中（durationSec 秒、げんき startEnergy から）のおてつだいの、simulate（dist: false）と同じ形の結果を、前提 3 の式で出す
export function sleepMean(U, ind, durationSec, startEnergy, { sneaky = false } = {}) {
  const d = ind.derived(), n = U.helpTimes(d, "sleep", durationSec, startEnergy).length;
  const vt = U.versatileTarget(ind.main_skill), name = vt ? `オールマイティー（${vt}）` : ind.main_skill.name;
  const ing = {}; for (const [k] of d.slots) ing[k] = 0;
  if (sneaky) return { helps: n, berry_from_help: n * d.berry_count, berry_from_skill: 0, ing_from_help: ing, ing_from_skill_total: 0, skill_count: 0, skill_great: null };
  const [kind, count] = U.skillItems(name, ind.main_skill.level, { pair: !!ind.pair });
  const pI = d.ing_rate, pS = d.skill_rate, FULL = d.carry, bc = d.berry_count;
  const avgI = d.slots.reduce((a, [, c]) => a + Math.min(c, FULL), 0) / d.slots.length, m1 = (1 - pI) * bc + pI * avgI;
  const k = m1 > 0 ? Math.min(n, FULL / m1) : n, kf = Math.floor(k); // 満杯までのおてつだいの回数
  for (const [kk, c] of d.slots) ing[kk] += k * pI / d.slots.length * Math.min(c, FULL);
  // 当たった回数が j 回以上の確率（二項分布）を、待機の上限まで足す
  const atLeast = (j) => { let s = 0, t = (1 - pS) ** kf; for (let i = 0; i < j; i++) { s += t; t *= (kf - i) / (i + 1) * pS / (1 - pS); } return 1 - s; };
  let skill = 0; for (let j = 1; j <= d.stock_cap; j++) skill += atLeast(j);
  const g = kind === "berry" ? U.skillGreat(name) : null;
  return { helps: n, berry_from_help: k * (1 - pI) * bc + (n - k) * bc, berry_from_skill: kind === "berry" ? skill * count : 0,
    ing_from_help: ing, ing_from_skill_total: kind === "ing" ? skill * count : 0, skill_count: skill,
    skill_great: g ? { rate: g.rate, mult: g.mult, extra: (g.mult - 1) * count, p: U.greatProb(skill, g.rate), approx: true } : null };
}

// 上位 % ＝ 自分より大きい割合 ＋ 同じ値の割合の半分（同じ値は相対 1e-9 で見る）
export function topPercent(vals, ws, mine) {
  let above = 0, eq = 0, tot = 0;
  for (let i = 0; i < vals.length; i++) {
    tot += ws[i];
    if (Math.abs(vals[i] - mine) <= 1e-9 * Math.max(1, Math.abs(mine))) eq += ws[i];
    else if (vals[i] > mine) above += ws[i];
  }
  return tot ? 100 * (above + eq / 2) / tot : 50;
}

/** 母集団の組（個体を替える中身と重み）。ind は画面の条件で作った個体（loadIndividual の結果）。
 *  opts.hb：チームのおてつだいボーナスの数（画面の条件。相手は自分の開放分との大きい方）、
 *  銀種や真っ白ミントは個体 1 匹に使うものなので、相手には当てない（相手のサブスキルとせいかくは抽選のまま）。
 *  opts.gold：早い枠から金が確定する枠の数（画面の条件。subskillGroups）、
 *  opts.relevant：組を分けるサブスキル（既定は睡眠中も数える SLEEP_SUBS。起床中だけなら AWAKE_SUBS で組が減る） */
export function population(U, ind, { hb = 0, relevant = SLEEP_SUBS, gold = 0 } = {}) {
  const k = SUBSKILL_UNLOCKS.filter((l) => l <= ind.level).length;
  const subs = subskillGroups(k, relevant, Math.min(gold, k)), nats = natureGroups(U);
  // スキル Lv は相手も個体の今の Lv（スキルレベルアップの分を含む画面の Lv）にそろえる。引き算をしないので、最大で打ち切った Lv でもずれない
  const skillLv = ind.main_skill.level;
  const out = [];
  for (const s of subs) {
    const helpBonus = Math.min(U.HELP_BONUS_MAX, Math.max(s.names.includes("おてつだいボーナス") ? 1 : 0, hb ?? 0));
    for (const n of nats) out.push({ w: s.w * n.w, nature: n.nature, subs: s.names, skillLv, helpBonus });
  }
  return out;
}

/** 同じ母集団の相手に、別の確定枠の数（gold）での重みを付け直す（population の w と同じ並び）。
 *  確定枠が多い母集団の組は、少ない母集団の組の一部なので、値は 1 回だけ計算して重みだけを替えれば足りる（無い組の重みは 0） */
export function reweight(U, ind, pop, { relevant = SLEEP_SUBS, gold = 0 } = {}) {
  const k = SUBSKILL_UNLOCKS.filter((l) => l <= ind.level).length;
  const sw = new Map(subskillGroups(k, relevant, Math.min(gold, k)).map((s) => [s.names.join("|"), s.w]));
  const nw = new Map(natureGroups(U).map((n) => [n.nature, n.w]));
  return pop.map((m) => (sw.get(m.subs.join("|")) ?? 0) * nw.get(m.nature));
}

/** 起床中だけの母集団（population の relevant を AWAKE_SUBS にしたもの） */
export const awakePopulation = (U, ind, o = {}) => population(U, ind, { ...o, relevant: AWAKE_SUBS });

/** 母集団の 1 体を ind に当てて fn(ind) を呼び、ind を元に戻す */
export function withMember(ind, m, fn) {
  const keep = { nature: ind.nature, subskills: ind.subskills, main_skill: ind.main_skill, help_bonus: ind.help_bonus };
  ind.nature = m.nature;
  ind.subskills = m.subs.map((name, i) => ({ unlock_level: SUBSKILL_UNLOCKS[i], name }));
  ind.main_skill = { ...ind.main_skill, level: m.skillLv };
  ind.help_bonus = m.helpBonus;
  try { return fn(ind); } finally { Object.assign(ind, keep); }
}
