// ボックス 22-rating.js：おてつだいの産量の 3 枠（きのみ、食材、スキル）の値と、同じ種族の中の順位（枠の輪の色の濃さとパーセンタイル）。
// 値は、きのみの枠がきのみとスキルのエナジー、食材の枠が食材のエナジー、スキルの枠が発動回数（calc/js/energy.js）。
// 順位は起床中、睡眠中、1 日の 3 つの時間帯で出す。
// 母集団と起床中の速い式は calc/js/rating.js。産量の数と同じ前提で、睡眠中は同じ式（U.sleepMean）を使う（自分の値も同じ式で出し直して比べる）。
// 計算は母集団の組（Lv70 で 7,306 通り。おてつだいボーナスを足した条件では 5,018 通り）を回すので、12ms ごとに手を離して画面を止めない。条件を変えたら前の計算を捨てる。
// 計算の間は html[data-busy]（"rank:<連番>"）を付ける。撮影は印が外れて順位が描けるのを待つ
import * as RK from "./calc/rating.js";
import * as EN from "./calc/energy.js";
import * as FX from "./calc/effects.js";

let ING_E = {}; // 食材の key → 1 個のエナジー（data/ingredients.json。起動で置く）
const ingE = (k) => ING_E[k] ?? 0; // 食材 1 個のエナジー（内訳の行と「?」）
function setIngE(j) { ING_E = Object.fromEntries((j?.ingredients ?? []).map((x) => [x.key, x.energy])); }
// 個体のスキル（英名。オールマイティーはセットしたスキルも）と Lv
const fxOf = (ind) => { const vt = U.versatileTarget(ind.main_skill); return { en: ind.base.skill, vt, eff: FX.effectiveSkill(ind.base.skill, vt), lv: ind.main_skill?.level }; };
// きのみの枠の内訳（エナジー）：きのみ（スキルで得た分を含む）とスキルのエナジー。きのみゾーンの上乗せは数えない（スキルの内訳に割合で出す）
const unitE = (ind) => EN.unitEnergy(ind, fxOf(ind).eff, FAV); // 個体の 1 個・1 回のエナジー（好きなきのみの条件を当てる）
const berryParts = (h, ind) => EN.berryParts(h, unitE(ind)); // 式は calc/js/energy.js（bandEnergy と同じ）
// 産量の枠の値（yieldCols と順位が同じものを使う）。h：helpBand の 1 つの時間帯、ind：個体（1 個・1 回のエナジーを決める）
function yieldVal(h, k, ind) {
  if (k === "s") return h.skill;
  if (k === "b") { const p = berryParts(h, ind); return p.own + p.skill; }
  return EN.bandEnergy(h, EN.unitEnergy(ind), ING_E).ing;
}
// スキルの枠を出すか（きのみか食材の枠に入る効果だけのスキルは出さない。calc/js/effects.js）
// スキルの分がきのみの枠（スキルのエナジー、きのみバーストで自分が得るきのみ）や食材の枠（食材ゲット、食材セレクト）に入るか。
//  おてつだいサポート・ブーストは、自分に当たったおてつだいの分が両方の枠に入る
//  スキルで得る物の種類（きのみ、食材）は、量を出す表（calc/js/uc1.js の skillItems）の種類で決める。名前で決めると、表と食い違う
const skillKind = (ind) => { const ms = ind.main_skill ?? {}, vt = U.versatileTarget(ms); try { return U.skillItems(vt ? `オールマイティー（${vt}）` : ms.name, ms.level ?? 1)[0]; } catch { return null; } };
const skillFeeds = (ind) => { const f = fxOf(ind), x = extraHelpsOf(ind) > 0, kind = skillKind(ind); return { b: x || EN.skillEnergy(f.eff, f.lv ?? 1) > 0 || kind === "berry", i: x || kind === "ing" }; };

const rankMemo = new Map(); // 鍵（rankKey）→ { top: { aw, sl, day } のそれぞれに { b, i, s }（上位 %）, ms（かかった時間）, n（組の数）} か { err }
let rankGen = 0, rankBusyKey = null; // rankBusyKey：いま計算している鍵（同じ鍵で描き直しても、走っている計算を捨てない）
// 直前に計算し終えた母集団と値の表。個体分析（24-analysis.js）が、ほしいボーナスを持つ個体の割合と、柱の一番上（99.9 %ile の値）を出すのに使う。大きいので 1 つだけ持つ
let rankTab = null; // { key, id, ind, c（条件の写し）, sneaky, k0, pop, vals, wsOf, lead, top }
// 直前に出した順位（同じ個体だけ）。条件を変えた直後、計算が済むまでは前の順位を出し続け、%ile と星を消さない
let rankLast = null; // { id, r }
// 今の条件の順位。まだ無ければ計算を始め、同じ個体の直前の順位を返す（別の個体なら null）
function rankGet(id) {
  const r = rankMemo.get(rankKey(id));
  if (r) { rankLast = { id, r }; return r; }
  queueMicrotask(() => rankRun(id));
  return rankLast?.id === id ? rankLast.r : null;
}
const rankKey = (id) => { const c = cond(id); return `${id}|${c.lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${FAV}|${SPD}|${c.awake}|${c.sleep}|${c.hb ?? ""}`; };
const rankLater = () => new Promise((r) => setTimeout(r, 0));
const RANK_KS = ["b", "i", "s"]; // 順位を出す枠（yieldCols の k）
// 比べる相手のサブスキルで、早い枠から金が確定する枠の数（フレンドメダルの金の確定枠）。枠ごとに決めて固定する：
//  きのみは 1 枠（きのみの数S など、早い枠の金で差がつく）、食材とスキルは 0 枠。ただしこの子の早い枠から続く金の数より多くは当てない
//  （calc/js/rating.js の reweight と leadingGold。確定枠の計算は 0〜3 を受けられるまま残す）
const RANK_GOLD = { b: 1, i: 0, s: 0 };

// 時間帯ごとの値（helpBand と同じ足し方）を、相手の数だけ回せる速い式で出す。返り値は [aw の b, i, s, sl の b, i, s, day の b, i, s]
//  条件（稼働時間、常時いつのまに育成）は引数で受け、計算の途中で画面の条件が変わっても混ぜない
function rankVals(ind, awakeMin, sleepMin, sneaky, k) {
  const a = RK.awakeMean(U, ind, awakeMin * 60, { sneaky }), z = U.sleepMean(ind, sleepMin * 60, U.DEFAULTS.sleep_energy, { sneaky });
  const H = BX.helpBand(bxCtx(), a, z, k.cands, k.per);
  return ["aw", "sl", "day"].flatMap((b) => { const h = H[b]; return [h.berry * k.u.berry + h.skill * k.u.skill, EN.bandEnergy(h, k.u0, ING_E).ing, h.skill]; });
}
async function rankRun(id) {
  const key = rankKey(id);
  if (rankMemo.has(key) || rankBusyKey === key) return;
  const gen = ++rankGen, tag = busyTake("rank");
  rankBusyKey = key;
  try {
    // 条件は鍵を作った時点の値に写して使う。cond(id) は画面の操作で書き換わるので、手を離している間に変わると
    //  相手の後半だけが新しい条件で計算され、古い鍵のまま残る
    const t0 = performance.now(), c = { ...cond(id) }, sneaky = SNEAKY, [ind] = loadInd(id);
    // 母集団は確定枠なし（0 枠）で作り、値は 1 回だけ出す。確定枠を当てる枠（きのみ）は、同じ相手の重みだけを付け直す（RK.reweight）
    const lead = RK.leadingGold(rowP(id).subskills);
    const pop = RK.population(U, ind, { hb: c.hb ?? 0, gold: 0 }), W = 9, n = pop.length;
    const k0 = { cands: drawCandsOf(ind), per: extraHelpsOf(ind), u: unitE(ind), u0: EN.unitEnergy(ind) };
    const mine = rankVals(ind, c.awake, c.sleep, sneaky, k0), vals = Array.from({ length: W }, () => new Float64Array(n)), ws0 = pop.map((m) => m.w);
    let tick = performance.now();
    for (let i = 0; i < n; i++) {
      const v = RK.withMember(ind, pop[i], (x) => rankVals(x, c.awake, c.sleep, sneaky, k0));
      for (let j = 0; j < W; j++) vals[j][i] = v[j];
      if (performance.now() - tick > 12) {
        await rankLater();
        if (gen !== rankGen) return; // 後から別の計算が始まった
        tick = performance.now();
      }
    }
    const wsOf = RANK_KS.map((k) => { const g = Math.min(RANK_GOLD[k], lead); return g ? RK.reweight(U, ind, pop, { hb: c.hb ?? 0, gold: g }) : ws0; });
    const top = {};
    ["aw", "sl", "day"].forEach((b, bi) => { top[b] = {}; RANK_KS.forEach((k, ki) => { top[b][k] = RK.topPercent(vals[bi * 3 + ki], wsOf[ki], mine[bi * 3 + ki]); }); });
    const ms = performance.now() - t0;
    rankMemo.set(key, { top, ms, n });
    rankTab = { key, id, ind, c, sneaky, k0, pop, vals, wsOf, lead, top };
  } catch (e) {
    rankMemo.set(key, { err: String(e?.message || e) });
  } finally {
    if (gen === rankGen) rankBusyKey = null;
    if (gen === rankGen && current === id) { patchResult(id); if (third === "rank") { renderGrowth(); refreshPop("an"); } }
    busyOff(tag);
  }
}

// 順位の見せ方：枠の丸の周りの輪の色（良いほど時間帯の色に濃い）と、パーセンタイル（下から何 %、小数 1 桁。大きいほどよい。
//  選抜の並び替えにも同じ値を使える）。文字も輪と同じ濃さにする。表記は「99.8 %ile」。替えるときは rankText だけを直す
// 区間の表（輪の濃さ、きらめきと光、「?」の対応表はこの 1 つから作る）。[区間の下の端の %ile, 濃さ, 飾り]、上から順に当てる
//  濃さは区間ごとに決めた値（式で続けて変えると 90 台の差が見えにくい）。飾り：hi は輪がきらめき、top は輪が光る
const RANK_STEPS = [[99.9, 1, "top"], [99, 1, "hi"], [95, 0.82], [90, 0.65], [80, 0.5], [50, 0.25], [0, 0.05]];
const rankLevel = (top) => { const pct = rankPct(top); return RANK_STEPS.find(([a]) => pct >= a)?.[1] ?? 0.05; };
const rankPct = (top) => Math.min(99.9, Math.max(0, Math.round((100 - top) * 10) / 10)); // 下から何 %（小数 1 桁、100 は出さない）。輪の濃さ、きらめき、光もこの出す値で決め、文字と食い違わせない
const rankText = (pct) => `<b>${pct.toFixed(1)}</b> %ile`;
// 枠の順位の所（data-rank="<k>"）。順位が無い間は高さだけを取る（産量の高さを変えない）
function rankHtml(id, k) {
  const r = rankGet(id);
  if (!r || r.err) return "";
  const top = r.top[BAND]?.[k];
  if (top == null) return "";
  const pct = rankPct(top);
  return `<span class="odds" data-ms="${Math.round(r.ms)}">${rankText(pct)}</span>`;
}
const rankCell = (id, k) => (RANK_KS.includes(k) ? `<span class="yrk" data-rank="${k}" aria-label="同じ種族の中の順位">${rankHtml(id, k)}</span>` : "");
// 輪と文字の濃さ（枠 .yv の --lv）。順位が無いとき（別の個体を開いた直後）は空（輪は線の色）。99 %ile 以上は輪を控えめにきらめかせる（.yv.hi）。
// 99.9 %ile（%ile の上限）は、輪そのものが光り、星を増やし、%ile の文字も光らせる（.yv.top）
const RANK_HI = RANK_STEPS.find((x) => x[2] === "hi")[0], RANK_TOP = RANK_STEPS.find((x) => x[2] === "top")[0];
function rankTop(id, k) { const r = rankGet(id); return RANK_KS.includes(k) && r && !r.err ? r.top[BAND]?.[k] ?? null : null; }
const rankLv = (id, k) => { const t = rankTop(id, k); return t != null ? `${Math.round(rankLevel(t) * 100)}%` : ""; };
const rankHi = (id, k) => { const t = rankTop(id, k); return t != null && rankPct(t) >= RANK_HI; };
const rankTop9 = (id, k) => { const t = rankTop(id, k); return t != null && rankPct(t) >= RANK_TOP; };
// 産量の枠のボタンの読み上げの名前：枠の名前、値、順位（出ていれば）。中身の文字は絵と重なるので、名前は組み立てて渡す
function yvName(id, k, label, val) {
  const t = rankTop(id, k);
  return `${label} ${val}${t != null ? `、${rankPct(t).toFixed(1)} パーセンタイル` : ""}`;
}
// 「?」の中の、輪の色の濃さと %ile の対応の帯（区間は RANK_STEPS から作る）。pct は今の枠の %ile で、入る区間に印を付ける（null なら付けない）
function rankBands(pct) {
  // 色は今の時間帯の輪の色（detail.css の .yvals の --rk と同じ対応：起床中 --cat3、睡眠中 --cat4、1 日 --ok）
  const rk = { aw: "--cat3", sl: "--cat4" }[BAND] ?? "--ok", at = pct == null ? null : RANK_STEPS.find(([a]) => pct >= a);
  return `<div class="rkb">${[...RANK_STEPS].reverse().map((s) => `<span${s === at ? ' class="on"' : ""}><i style="background:color-mix(in srgb, var(${rk}) ${Math.round(s[1] * 100)}%, var(--line))"></i><small>${s[0] === 0 ? `${RANK_STEPS.at(-2)[0]} 未満` : `${s[0]}〜`}</small></span>`).join("")}</div>`;
}
const clearRank = () => { rankMemo.clear(); rankGen++; rankBusyKey = null; rankTab = null; };
// 今の条件の表。無ければ（ほかの個体の計算で入れ替わった後など）計算し直し、済むまでは null。計算できないときは { err }
function rankTable(id) {
  const key = rankKey(id), m = rankMemo.get(key);
  if (m?.err) return m;
  if (m && rankTab?.key === key) return rankTab;
  rankMemo.delete(key); rankGet(id);
  return null;
}
