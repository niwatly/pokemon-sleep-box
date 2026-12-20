// ボックス 22-rating.js：おてつだいの産量のきのみの枠に、同じ種族の中の順位（ピラミッドと「○匹に 1 匹」）を添える。
// 今は起床中のきのみの枠だけ（食材、スキル、睡眠中、1 日は同じ形で後から足す）。
// 母集団と省いた式は calc/js/rating.js。画面の数は今の計算（simulate）のまま、順位だけを省いた式で出す（自分の値も同じ式で比べる）。
// 計算は母集団の組（5 千〜1 万通り）を回すので、12ms ごとに手を離して画面を止めない。条件を変えたら前の計算を捨てる。
// 計算の間は html[data-busy]（"rank:<連番>"）を付ける。撮影は印が外れて順位が描けるのを待つ
import * as RK from "./calc/rating.js";

const rankMemo = new Map(); // 鍵（rankKey）→ { top（上位 %）, ms（かかった時間）, n（組の数）} か { err }
let rankGen = 0;
const rankKey = (id) => { const c = cond(id); return `${id}|${c.lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${c.awake}`; };
const rankLater = () => new Promise((r) => setTimeout(r, 0));

// 起床中のきのみの数（helpSum の berry。画面のきのみの数と同じ足し方）を、省いた式で出す
function rankBerryAwake(ind, awakeMin) {
  const a = RK.awakeMean(U, ind, awakeMin * 60, { sneaky: SNEAKY });
  return BX.helpSum({ U }, a, BX.SIM0, null, extraHelpsOf(ind), U.greatBerry(a, BX.SIM0).aw).berry;
}
async function rankRun(id) {
  const key = rankKey(id);
  if (rankMemo.has(key)) return;
  const gen = ++rankGen, tag = busyTake("rank");
  try {
    const t0 = performance.now(), c = cond(id), [ind] = loadInd(id);
    const pop = RK.awakePopulation(U, ind, { hb: c.hb ?? 0, gold: !!c.gold });
    const mine = rankBerryAwake(ind, c.awake), vals = new Float64Array(pop.length), ws = pop.map((m) => m.w);
    let tick = performance.now();
    for (let i = 0; i < pop.length; i++) {
      vals[i] = RK.withMember(ind, pop[i], (x) => rankBerryAwake(x, c.awake));
      if (performance.now() - tick > 12) {
        await rankLater();
        if (gen !== rankGen) return; // 後から別の計算が始まった
        tick = performance.now();
      }
    }
    const ms = performance.now() - t0;
    rankMemo.set(key, { top: RK.topPercent(vals, ws, mine), ms, n: pop.length });
    console.log(`[rank] ${id} きのみ 起床中 ${pop.length} 組 ${Math.round(ms)}ms`);
  } catch (e) {
    rankMemo.set(key, { err: String(e?.message || e) });
  } finally {
    if (gen === rankGen && current === id) rankPatch(id);
    busyOff(tag);
  }
}

// 順位の見せ方：ピラミッド（塗りの線の高さ ＝ log10(100 ÷ 上位 %) ÷ 4。50% で下、1% で真ん中、0.01% で頂上）と、
//  上位 50% までは「○匹に 1 匹」（100 ÷ 上位 % を、10 未満は小数 1 桁、100 未満は整数、千未満は 10 の位、それより上は千の位で丸める）、下は「半分より下」
const rankLevel = (top) => Math.max(0.03, Math.min(1, Math.log10(100 / Math.max(top, 0.01)) / 4));
function rankOdds(top) {
  const n = 100 / Math.max(top, 0.001);
  const r = n >= 1000 ? Math.round(n / 1000) * 1000 : n >= 100 ? Math.round(n / 10) * 10 : n >= 10 ? Math.round(n) : +n.toFixed(1);
  return r.toLocaleString("ja-JP");
}
function rankPyramid(top) {
  const W = 50, H = 28, y = H - rankLevel(top) * (H - 3), hw = (W / 2) * (y / H);
  return `<svg class="pyr" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="M${W / 2},0 L${W},${H} L0,${H} Z" class="pb"/>`
    + `<line x1="${(W / 2 - hw - 3).toFixed(1)}" x2="${(W / 2 + hw + 3).toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="pm"/><circle cx="${W / 2}" cy="${y.toFixed(1)}" r="3" class="pd"/></svg>`;
}
// きのみの枠の順位の所（data-rank）。起床中でなければ、高さだけを取る（時間帯を替えても産量の高さを変えない）
function rankHtml(id) {
  if (BAND !== "aw") return "";
  const r = rankMemo.get(rankKey(id));
  if (!r) { queueMicrotask(() => rankRun(id)); return ""; }
  if (r.err) return "";
  const txt = r.top <= 50 ? `<b>${rankOdds(r.top)}</b> 匹に 1 匹` : "半分より下";
  return `${rankPyramid(r.top)}<span class="odds" data-ms="${Math.round(r.ms)}">${txt}</span>`;
}
const rankCell = (id) => `<span class="yrk" data-rank aria-label="同じ種族の中の順位">${rankHtml(id)}</span>`;
function rankPatch(id) {
  const el = $("detail")?.querySelector("[data-rank]");
  if (el) el.innerHTML = rankHtml(id);
}
const clearRank = () => { rankMemo.clear(); rankGen++; };
