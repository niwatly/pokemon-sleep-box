// UC3: 個体の育成計画（必要リソースの計算）。calc/py/growth.py を移したもの
//
// 関数は growth.py と 1 対 1（exp_between → expBetween など）。返す値のキーは Python と同じ（snake_case）。
// Python の round() は偶数への丸めなので pyRound を使う（900 タイプで累計 EXP が奇数の 17 レベルで Math.round とずれる）。
// 浮動小数の掛け算・足し算の順は Python のまま。
import { pyRound, pySum, at, item, ZeroDivisionError } from "./py.js";

export const MAX_LEVEL = 70; // Ver.3.6.0 時点のレベル上限（wiki「育成/レベル」）

// 600タイプの累計EXP（index = レベル）
export const TOTAL_EXP = [
  0, 0, 54, 125, 233, 361, 525, 727, 971, 1245, 1560, 1905, 2281, 2688, 3107,
  3536, 3976, 4430, 4899, 5382, 5879, 6394, 6931, 7489, 8068, 8668, 9290, 9933,
  10598, 11284, 11992, 12721, 13469, 14235, 15020, 15823, 16644, 17483, 18340,
  19215, 20108, 21018, 21946, 22891, 23854, 24834, 25831, 26846, 27878, 28927,
  29993, 31355, 32917, 34664, 36610, 38805, 41084, 43488, 46021, 48687, 51493,
  54358, 57280, 60257, 63286, 66363, 69458, 72574, 75718, 78907, 82162,
];
// そのレベルに上げるためのアメ1個あたりのゆめのかけら（index = 到達レベル）
export const SHARDS_PER_CANDY = [
  0, 0, 14, 18, 22, 27, 30, 34, 39, 44, 48, 50, 52, 53, 56, 59, 62, 66, 68, 71,
  74, 78, 81, 85, 88, 92, 95, 100, 105, 111, 117, 122, 126, 130, 136, 143, 151,
  160, 167, 174, 184, 192, 201, 211, 221, 227, 236, 250, 264, 279, 295, 309,
  323, 338, 356, 372, 391, 437, 486, 538, 593, 651, 698, 750, 804, 866, 932,
  1004, 1084, 1173, 1272,
];
export const EXP_TYPE_RATE = { 600: 1.0, 900: 1.5, 1080: 1.8, 1320: 2.2 };

// RaenonX「せいかく」(R1): EXP獲得量▲=1.18 / ▼=0.82
export const EXP_UP = new Set(["せっかち", "おくびょう", "むじゃき", "ようき"]);
export const EXP_DOWN = new Set(["のんき", "ゆうかん", "なまいき", "れいせい"]);
// げんき回復量の上がる・下がる性格（2026-11-21 利用者「一部の性格で補正が表示されない」。計算の表 NATURES は計算に効く 3 つだけで、げんき回復量を持っていなかった。表示だけに使う）
export const ENERGY_UP = new Set(["ずぶとい", "わんぱく", "のうてんき", "のんき"]);
export const ENERGY_DOWN = new Set(["さみしがり", "おっとり", "おとなしい", "せっかち"]);

// アメブースト（イベントごとに倍率が違う）。[EXP倍率, かけら倍率, 1日の上限（nullは無制限）]
export const BOOSTS = {
  none: [1, 1, null],
  mini: [2, 4, 50], // ミニアメブースト
  holiday2023: [2, 6, null], // ホリデー2023
  holiday2025: [2, 5, 500], // ホリデー2024・2025
};

export function expBetween(lv1, lv2, expType) {
  const r = item(EXP_TYPE_RATE, expType);
  return pyRound(at(TOTAL_EXP, lv2) * r) - pyRound(at(TOTAL_EXP, lv1) * r);
}

export function candyExp(level, nature, boostExp = 1) {
  const up = EXP_UP.has(nature), down = EXP_DOWN.has(nature);
  let base;
  if (level < 25) base = up ? 47 : down ? 33 : 40;
  else if (level < 30) base = up ? 41 : down ? 29 : 35;
  else base = up ? 30 : down ? 21 : 25;
  return base * boostExp;
}

/** アメだけで目標レベルに上げる（plan_candy）。expToNext: 画面の「あとEXP」
 *  boost: BOOSTS のキー。boostedCandy: ブーストを適用するアメの個数（null なら1日の上限、上限なしなら全部）
 *  アメは1個ずつ使い、余ったEXPは次のレベルに持ち越す（N1・RaenonXと同じ） */
export function planCandy(level, expToNext, target, expType, nature, { boost = "none", boostedCandy = null } = {}) {
  const [bexp, bshard, limit] = item(BOOSTS, boost);
  if (boostedCandy == null) boostedCandy = limit != null ? limit : 10 ** 9;
  if (boost === "none") boostedCandy = 0;
  const needTotal = expBetween(level, target, expType) - (expBetween(level, level + 1, expType) - expToNext);
  let candy = 0, shards = 0;
  let carry = expBetween(level, level + 1, expType) - expToNext; // 今のレベル内で獲得済みのEXP
  let left = boostedCandy;
  const perLevel = [];
  for (let lv = level; lv < target; lv++) {
    let req = expBetween(lv, lv + 1, expType) - carry;
    let n = 0, s = 0;
    while (req > 0) {
      const b = left > 0;
      req -= candyExp(lv, nature, b ? bexp : 1);
      s += at(SHARDS_PER_CANDY, lv + 1) * (b ? bshard : 1);
      n += 1;
      if (b) left -= 1;
    }
    candy += n;
    shards += s;
    carry = -req;
    perLevel.push([lv + 1, n, s]);
  }
  return {
    exp: needTotal, candy, shards, boosted_used: boost !== "none" ? boostedCandy - left : 0,
    leftover_exp: carry, per_level: perLevel,
  };
}

/** 睡眠だけ（plan_sleep）。1日の睡眠EXP = Floor[Round(スコア×(1+0.14×ボーナス数)) × 日の倍率 × せいかく補正]（N1） */
export function planSleep(level, expToNext, target, expType, nature, { score = 100, expBonusCount = 0, dayRate = 1.0 } = {}) {
  const need = expBetween(level, target, expType) - (expBetween(level, level + 1, expType) - expToNext);
  const rate = EXP_UP.has(nature) ? 1.18 : EXP_DOWN.has(nature) ? 0.82 : 1.0;
  const perDay = Math.floor(pyRound(score * (1 + 0.14 * expBonusCount)) * dayRate * rate);
  if (perDay === 0) throw new ZeroDivisionError("division by zero");
  const days = Math.ceil(need / perDay);
  return { exp: need, exp_per_day: perDay, days };
}

/** おひるね島だけ（plan_nap）。1日150EXP（チケット使用中の7日×枚数は600）、せいかくは上昇1.18のみ。
 *  獲得EXP = Floor[1日の獲得EXP × せいかく補正 × 経過分 ÷ 1440]。7日未満で引き取ると半減 */
export function planNap(level, expToNext, target, expType, nature, { tickets = 0 } = {}) {
  const need = expBetween(level, target, expType) - (expBetween(level, level + 1, expType) - expToNext);
  const rate = EXP_UP.has(nature) ? 1.18 : 1.0;
  const ticketMin = tickets * 7 * 1440;
  function earned(minutes) {
    const tmin = Math.min(minutes, ticketMin);
    const e = Math.floor(600 * rate * tmin / 1440) + Math.floor(150 * rate * (minutes - tmin) / 1440);
    // 【要確認】チケット期間と通常期間を別々に切り捨てるか、合算してから切り捨てるか
    return minutes >= 7 * 1440 ? e : Math.floor(e / 2);
  }
  // 7日未満で引き取る（半減）選択肢は使わない（2026-10-11 ユーザー判断）→ 最短でも7日
  let lo = 7 * 1440, hi = 3650 * 1440;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (earned(mid) >= need) hi = mid;
    else lo = mid + 1;
  }
  return { exp: need, minutes: lo, days: lo / 1440 };
}

// ---- おひるね島 + ゴンベのものひろい（推定） ----
// 出典: wiki「検証/ゴンベのものひろい確率調査」中間報告(2026-08-23)。頻度・割合とも推定値
export const PICKUP_PER_DAY = 13 / 7; // 週13回と仮定（wikiの目安は週12〜15回）
// [割合, ポケモンのアメ換算個数, ゆめのかけら]。並びは Python の dict の順（和の順に効く）
export const PICKUP_RATES = {
  candy1: [0.1477, 1, 0], candy3: [0.1655, 3, 0], candy5: [0.1471, 5, 0],
  typeS: [0.1423, 4, 0], // タイプのアメS = アメ4個分（wikiの換算）
  universalS: [0.1395, 3, 0], // ばんのうアメS = アメ3個分（wikiの換算）
  shard1000: [0.1286, 0, 1000], shard5000: [0.1293, 0, 5000],
};
export const CANDY_PER_PICKUP = pySum(Object.values(PICKUP_RATES).map(([p, c]) => p * c)); // ≒2.367
export const SHARD_PER_PICKUP = pySum(Object.values(PICKUP_RATES).map(([p, , s]) => p * s)); // ≒775.1

/** おひるね島に stintDays ごとに預け直し、引き取るたびに拾ったアメ（換算込みの期待値）を
 *  その場で同じ個体に使う（plan_nap_pickup）。最後の滞在は7日以上で、目標に届いた日に引き取る。
 *  tickets: おひるねリラックスチケットの枚数（JS だけの拡張。2026-11-03 ボックスの育成計画のため。Python に無い）。
 *  最初の 枚数×7日 を 600/日 とし、滞在ごとに planNap と同じく Floor[600×補正×チケットの日数] + Floor[150×補正×残りの日数]。
 *  チケット中らちこのひろいの頻度と中身は変わらないと置く（未確認。spec/growth.md）。tickets=0 なら Python と同じ値。
 *  戻り値の数値はすべて期待値（推定）。届かなければ null */
export function planNapPickup(level, expToNext, target, expType, nature, { stintDays = 14, maxDays = 3650, tickets = 0 } = {}) {
  const rate = EXP_UP.has(nature) ? 1.18 : 1.0;
  let lv = level, carry = expBetween(level, level + 1, expType) - expToNext;
  let totalDays = 0;
  const ticketDays = tickets * 7;
  // 滞在の d 日目までの島の EXP（滞在は totalDays 日目から始まる）
  const napExp = (d) => {
    const t = Math.max(0, Math.min(d, ticketDays - totalDays));
    return t ? Math.floor(600 * rate * t) + Math.floor(150 * rate * (d - t)) : Math.floor(150 * rate * d);
  };
  let candyGot = 0.0, shardsGot = 0.0, shardsUsed = 0.0;

  function addExp(lv, carry, e) {
    carry += e;
    while (lv < target && carry >= expBetween(lv, lv + 1, expType)) {
      carry -= expBetween(lv, lv + 1, expType);
      lv += 1;
    }
    return [lv, carry];
  }

  function useCandy(lv, carry, n) {
    // 期待値の個数（小数可）のアメを使う。レベルごとのEXPとかけらで按分
    let usedShards = 0.0;
    while (n > 1e-9 && lv < target) {
      const per = candyExp(lv, nature);
      const need = expBetween(lv, lv + 1, expType) - carry;
      const k = Math.min(n, need / per);
      carry += k * per;
      usedShards += k * at(SHARDS_PER_CANDY, lv + 1);
      n -= k;
      if (carry >= expBetween(lv, lv + 1, expType) - 1e-9) {
        carry -= expBetween(lv, lv + 1, expType);
        lv += 1;
      }
    }
    return [lv, carry, usedShards];
  }

  while (totalDays < maxDays) {
    for (let d = 1; d <= stintDays; d++) {
      const nap = napExp(d); // 1日=1440分ちょうどなので Floor[150×補正×d]（チケットなし）
      const picks = PICKUP_PER_DAY * d;
      const [l2, c2] = addExp(lv, carry, nap);
      const [l3, , sUsed] = useCandy(l2, c2, picks * CANDY_PER_PICKUP);
      if (d >= 7 && l3 >= target) {
        return {
          days: totalDays + d, candy_got: candyGot + picks * CANDY_PER_PICKUP,
          shards_got: shardsGot + picks * SHARD_PER_PICKUP,
          shards_used: shardsUsed + sUsed, final_level: l3,
        };
      }
    }
    // 引き取って預け直す
    const nap = napExp(stintDays);
    const picks = PICKUP_PER_DAY * stintDays;
    [lv, carry] = addExp(lv, carry, nap);
    let sUsed;
    [lv, carry, sUsed] = useCandy(lv, carry, picks * CANDY_PER_PICKUP);
    candyGot += picks * CANDY_PER_PICKUP;
    shardsGot += picks * SHARD_PER_PICKUP;
    shardsUsed += sUsed;
    totalDays += stintDays;
  }
  return null;
}

/** 睡眠を sleepWeeks 週、おひるね島を napWeeks 週足したあと、目標レベルまでに残るアメの数（plan_weeks。2026-11-09 backlog 04）。
 *  睡眠の EXP は planSleep の1日の量 × 7 × 週数。島の EXP は planNap と同じ式で、napWeeks×7 日の1回の滞在（チケットは最初から）。
 *  EXP は Lv に依らないので、睡眠と島の順は結果に効かない。足した EXP で上がったところから planCandy で数え、
 *  pickup なら島で拾うアメ（換算込みの期待値）を引く。拾うアメも最後にまとめて使う置き方（planNapPickup は滞在ごとに使う）。
 *  candy は買う・持っている分から出すアメ（0 未満にしない）、shards は拾った分も含めて使うアメ全部のかけら */
export function planWeeks(level, expToNext, target, expType, nature,
  { sleepWeeks = 0, napWeeks = 0, expBonusCount = 0, score = 100, tickets = 0, pickup = false } = {}) {
  const st = weeksState(level, expToNext, target, expType, nature, { sleepWeeks, napWeeks, expBonusCount, score, tickets });
  let candyAll = 0, shards = 0;
  if (st.lv < target) ({ candy: candyAll, shards } = planCandy(st.lv, st.etn, target, expType, nature));
  const picked = pickup ? PICKUP_PER_DAY * 7 * napWeeks * CANDY_PER_PICKUP : 0.0;
  return {
    exp: st.need, sleep_exp: st.sleepExp, nap_exp: st.napExp, level: st.lv, candy_all: candyAll,
    pickup_candy: picked, candy: Math.max(0, Math.ceil(candyAll - picked - 1e-9)), shards,
  };
}

// 睡眠と島の EXP を足したあとの Lv と、次の Lv までの EXP（planWeeks と planResult が使う。目標で止める）
function weeksState(level, expToNext, target, expType, nature, { sleepWeeks, napWeeks, expBonusCount, score, tickets }) {
  const need = expBetween(level, target, expType) - (expBetween(level, level + 1, expType) - expToNext);
  const perDay = planSleep(level, expToNext, target, expType, nature, { score, expBonusCount }).exp_per_day;
  const sleepExp = perDay * 7 * sleepWeeks;
  const rate = EXP_UP.has(nature) ? 1.18 : 1.0;
  const napDays = 7 * napWeeks, t = Math.min(napDays, tickets * 7);
  const napExp = Math.floor(600 * rate * t) + Math.floor(150 * rate * (napDays - t));
  let lv = level, carry = expBetween(level, level + 1, expType) - expToNext + sleepExp + napExp;
  while (lv < target && carry >= expBetween(lv, lv + 1, expType)) {
    carry -= expBetween(lv, lv + 1, expType);
    lv += 1;
  }
  return { need, sleepExp, napExp, lv, etn: lv < target ? expBetween(lv, lv + 1, expType) - carry : 0 };
}

/** 育成結果（2026-11-09 利用者。backlog 04）：手持ちのアメ owned を使い、睡眠 sleepWeeks 週・おひるね島 napWeeks 週を足した結果。
 *  ものひろいありなら、島で拾うアメ（期待値、planWeeks の pickup_candy）も手持ちに足して使う。
 *  届くなら { reached: true, level: target, left: 使った後に残るアメ（切り捨て） }、
 *  届かないなら { reached: false, level: 手持ちを使い切って届く Lv, short: 目標までに足りないアメ（planWeeks の candy − owned、切り上げ） }。
 *  手持ちで使うのは整数の個数（拾うアメの端数は使わない）。JS だけの計算（Python に無い） */
export function planResult(level, expToNext, target, expType, nature,
  { owned = 0, sleepWeeks = 0, napWeeks = 0, expBonusCount = 0, score = 100, tickets = 0, pickup = false } = {}) {
  const w = planWeeks(level, expToNext, target, expType, nature, { sleepWeeks, napWeeks, expBonusCount, score, tickets, pickup });
  const have = owned + w.pickup_candy;
  if (have >= w.candy_all - 1e-9) return { reached: true, level: target, left: Math.floor(have - w.candy_all + 1e-9) };
  const st = weeksState(level, expToNext, target, expType, nature, { sleepWeeks, napWeeks, expBonusCount, score, tickets });
  const lv = levelByCandy(st.lv, st.etn, Math.floor(have + 1e-9), expType, nature, { cap: target }).level;
  return { reached: false, level: lv, short: w.candy - owned };
}

/** 手持ちのアメを使い切ったときの到達レベル（level_by_candy）。上限に届いたら残りは使わない。
 *  boostedCandy: ブーストを適用する個数（null なら全部） */
export function levelByCandy(level, expToNext, candies, expType, nature,
  { boost = "none", boostedCandy = null, cap = MAX_LEVEL } = {}) {
  const [bexp, bshard] = item(BOOSTS, boost);
  if (boost === "none") boostedCandy = 0;
  else if (boostedCandy == null) boostedCandy = candies;
  let carry = expBetween(level, level + 1, expType) - expToNext;
  let lv = level, used = 0, shards = 0;
  while (used < candies && lv < cap) {
    const b = used < boostedCandy;
    carry += candyExp(lv, nature, b ? bexp : 1);
    shards += at(SHARDS_PER_CANDY, lv + 1) * (b ? bshard : 1);
    used += 1;
    while (lv < cap && carry >= expBetween(lv, lv + 1, expType)) {
      carry -= expBetween(lv, lv + 1, expType);
      lv += 1;
    }
  }
  const left = lv < cap ? expBetween(lv, lv + 1, expType) - carry : 0;
  return { level: lv, exp_to_next: left, used, unused: candies - used, shards };
}
