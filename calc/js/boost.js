// UC4: アメブースト計画の表を作る。calc/py/boost_table.py を移したもの
//
// - 計画データ（方針・目標・アメの数・手持ち資源）は利用者のデータの boost-plan.json（形は docs/uc/uc4-boost-plan.md）、個体は解決層（resolveFrom）を通して個体の DB から受け取る
// - 各行は「その個体だけを単独で目標まで上げる場合」の値。配分（かけらをどの順で使うか）はしない
// - 方針: 残したい／ゴール／ブーストのみ
// - アメの数は計画の members[].candy を読む（旧版と同じ）。個体の DB の candy を使うときは withDbCandy で計画に写してから渡す（R22。
//   scripts/pokesleep.mjs boost と同じ。前は scripts/legacy.py boost）
// - ファイルは読まない。データ（計画、個体の DB、種族）は引数で受け取る
//
// Python と合わせるための書き方:
// - exp_between は growth.js の expBetween（偶数への丸め）。数の区切りは pyIntComma、小数 1 桁は pyFixed
// - 旧版の SystemExit（id が無い、あとEXPが未登録）は BoostExit で止め、そこまでに出した行を partial に持たせる
// - BOOSTS['plan'] の書き換え（表では使っていない）と、モジュールの大域変数のキャッシュ（_cache）は移さない（呼ぶたびに作る）
import { LookupError, pyFixed, pyIntComma } from "./py.js";
import { expBetween, candyExp, SHARDS_PER_CANDY } from "./growth.js";
import { resolveFrom } from "./resolver.js";

/** 旧版の SystemExit（終了コード 1、文言を標準エラーに出す）にあたる止め方 */
export class BoostExit extends Error {
  constructor(message, partial = "") {
    super(message);
    this.name = "SystemExit";
    this.partial = partial; // 止まるまでに出した表の行（標準出力）
  }
}

/** 計画の前提（前処理）: CANDY_VALUE、BUDGET、UNIV、BOOST_UPTO、BOOST_CAP */
export function planConsts(plan) {
  const CANDY_VALUE = plan.rules.candy_value_in_shards;
  const BUDGET = plan.resources.dream_shards;
  const uc = plan.resources.universal_candy;
  const UNIV = uc.S * 3 + uc.M * 20 + uc.L * 100;
  let BOOST_UPTO = -Infinity;
  for (let L = 2; L < 71; L++) if (3 * SHARDS_PER_CANDY[L] < CANDY_VALUE) BOOST_UPTO = L;
  if (BOOST_UPTO === -Infinity) throw new Error("max() arg is an empty sequence");
  const BOOST_CAP = plan.boost.daily_limit ? plan.boost.daily_limit * 7 : null; // 7 日間の上限
  return { CANDY_VALUE, BUDGET, UNIV, BOOST_UPTO, BOOST_CAP };
}

/** 1 個ずつアメを使う。decideBoost(lv) でブースト判定。目標・アメ上限・かけら上限で停止（run） */
export function run(p, tgt, decideBoost, maxCandy = null, maxShards = null) {
  const nat = p.nature || "無補正", et = p.exp_type;
  let lv = p.level;
  let carry = expBetween(lv, lv + 1, et) - p.exp_to_next;
  let used = 0, nb = 0, sh = 0;
  while (lv < tgt) {
    if (maxCandy != null && used >= maxCandy) break;
    const b = Boolean(decideBoost(lv));
    const cost = SHARDS_PER_CANDY[lv + 1] * (b ? 5 : 1);
    if (maxShards != null && sh + cost > maxShards) break;
    carry += candyExp(lv, nat, b ? 2 : 1); sh += cost; used += 1; nb += b ? 1 : 0;
    while (lv < tgt && carry >= expBetween(lv, lv + 1, et)) { carry -= expBetween(lv, lv + 1, et); lv += 1; }
  }
  const left = lv < 70 ? expBetween(lv, lv + 1, et) - carry : 0;
  return { level: lv, exp_to_next: left, used, boosted: nb, shards: sh };
}

// 呼ぶたびに数え、k 個目までブーストする判定（Python の lambda lv,k=k,cnt=[0]: ...）
const firstK = (k) => { let cnt = 0; return () => { cnt += 1; return cnt <= k; }; };

export function planKeep(p, C, tgt, univLeft, budget, K) {
  let r = run(p, tgt, (lv) => lv + 1 <= K.BOOST_UPTO, C + univLeft, budget);
  if (r.level < tgt && r.used >= C + univLeft) { // アメ不足 → 57 以降もブーストして届かせる
    r = run(p, tgt, () => true, C + univLeft, budget);
  }
  return r;
}

export function planGoal(p, C, tgt, univLeft, budget, K) {
  // 自前アメ内で、最小ブースト（低レベルから）で届くか。届かなければばんのうアメを足す
  let best = null;
  for (let u = 0; u < univLeft + 1; u += 10) {
    let lo = 0, hi = C + u;
    const reach = (k) => run(p, tgt, firstK(k), C + u);
    if (reach(C + u).level < tgt) continue;
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2);
      if (reach(m).level >= tgt) hi = m;
      else lo = m + 1;
    }
    const r = reach(lo);
    const univUsed = Math.max(0, r.used - C);
    const score = r.shards + K.CANDY_VALUE * univUsed;
    if (best === null || score < best[0]) best = [score, r, univUsed];
    if (univUsed < u) break;
  }
  if (best === null) { // ばんのうアメ全部でも届かない → 全部ブーストで行けるところまで
    const r = run(p, tgt, () => true, C + univLeft);
    return [r, Math.max(0, r.used - C)];
  }
  let [, r, uu] = best;
  if (r.shards > budget) {
    r = run(p, tgt, firstK(r.boosted), C + uu, budget);
    uu = Math.max(0, r.used - C);
  }
  return [r, uu];
}

/** 計画の個体を id で解決層から受け取る（find）。あとEXPが欠けている個体は止める */
function finder(db, species) {
  const cache = new Map();
  return (id) => {
    if (!cache.has(id)) {
      let r;
      try {
        r = resolveFrom(db, species, { species: {} }, id);
      } catch (e) {
        if (e instanceof LookupError) throw new BoostExit(`DBに id=${id} の個体が見つからない（${e.message}）`);
        throw e;
      }
      if (r.missing.includes("exp_to_next")) {
        throw new BoostExit(`id=${id}（${r.record.nickname || r.record.species_ja}）のあとEXPが未登録。UC2で登録してから作り直す`);
      }
      cache.set(id, r.record);
    }
    return cache.get(id);
  };
}

export function solve(m, univ, budget, find, K) {
  const p = find(m.id), C = m.candy, tgt = m.target;
  if (p.level >= tgt) return [p, { level: p.level, exp_to_next: p.exp_to_next, used: 0, boosted: 0, shards: 0 }, 0];
  let r, uu;
  if (m.policy === "残したい") {
    r = planKeep(p, C, tgt, univ, budget, K); uu = Math.max(0, r.used - C);
  } else if (m.policy === "ブーストのみ") { // 目標までアメをすべてブーストで使う（足りなければばんのうアメ）
    r = run(p, tgt, () => true, C + univ, budget); uu = Math.max(0, r.used - C);
  } else {
    [r, uu] = planGoal(p, C, tgt, univ, budget, K);
  }
  return [p, r, uu];
}

/** 表（Markdown）。boost_table.py の標準出力と一字一句同じ文字列（末尾の改行を含む）。
 *  plan: boost-plan.json、db: my-pokemon.json、species: species.json */
export function boostTable({ plan, db, species }) {
  const K = planConsts(plan);
  const find = finder(db, species);
  const c = pyIntComma;
  const lines = [];
  lines.push("| # | 個体 | 方針 | 現在→目標 | アメ準備<br>（自前／ばんのう） | アメ消費<br>（ブースト／通常） | 個体 | かけら | 1Lvあたり |");
  lines.push("|---|---|---|---|---|---|---|---|---|");
  const tot = [0, 0, 0, 0, 0]; // own, univ, boosted, normal, shards
  try {
    plan.members.forEach((m, idx) => {
      const [p, r, uu] = solve(m, K.UNIV, 10 ** 12, find, K);
      const own = Math.min(r.used, m.candy);
      const gain = r.level - p.level;
      const per = p.level >= m.target ? "達成済み" : (gain > 0 ? `${pyFixed(r.shards / gain / 10000, 1)}万` : "—");
      const name = m.label.includes(p.species_ja) ? m.label : m.label + "（" + p.species_ja + "）";
      lines.push(`| ${idx + 1} | ${name} | ${m.policy} | Lv${p.level}→${m.target} | ${c(own)}／${c(uu)} | `
        + `${c(r.boosted)}／${c(r.used - r.boosted)} | ${name} | ${c(r.shards)} | ${per} |`);
      [own, uu, r.boosted, r.used - r.boosted, r.shards].forEach((v, x) => { tot[x] += v; });
    });
  } catch (e) {
    if (e instanceof BoostExit) e.partial = lines.map((l) => l + "\n").join("");
    throw e;
  }
  // 合計行。各行は単独の値なので、合計も単独の値の和
  lines.push(`| | **合計** | | | ${c(tot[0])}／${c(tot[1])} | ${c(tot[2])}／${c(tot[3])} | **合計** | ${c(tot[4])} | |`);
  const cap = K.BOOST_CAP ? `上限 ${c(K.BOOST_CAP)}` : "";
  lines.push(`| | **手持ち** | | | ばんのう ${c(K.UNIV)} | ${cap} | **手持ち** | ${c(K.BUDGET)} | |`);
  lines.push("");
  lines.push("※ 各行は、その個体だけを単独で目標まで上げる場合の値。かけらの配分・優先順は12月上旬に決める");
  return lines.map((l) => l + "\n").join("");
}

/** 個体の DB の candy を計画の members[].candy に写した計画を返す（scripts/pokesleep.mjs boost の前処理。前は scripts/legacy.py。R22）。
 *  DB にも計画にもアメの数が無い個体があれば止める */
export function withDbCandy(plan, db) {
  const out = structuredClone(plan);
  const rows = new Map(db.pokemon.map((p) => [p.id, p]));
  const missing = [];
  for (const m of out.members) {
    const rec = rows.get(m.id);
    if (rec !== undefined && rec.candy != null) m.candy = rec.candy;
    else if (m.candy == null) missing.push(m.id);
  }
  if (missing.length) throw new BoostExit("アメの数が個体の DB に無い: " + missing.join(", "));
  return out;
}
