// ボックス 22-rating.js：おてつだいの産量の 3 枠（きのみ、食材、スキル）の値と、同じ種族の中の順位（ピラミッドとパーセンタイル）。
// 値は、きのみの枠がきのみとスキルのエナジー、食材の枠が食材のエナジー、スキルの枠が発動回数（calc/js/energy.js）。
// 順位は起床中、睡眠中、1 日の 3 つの時間帯で出す。
// 母集団と省いた式は calc/js/rating.js。画面の数は今の計算（simulate）のまま、順位だけを省いた式で出す（自分の値も同じ式で比べる）。
// 計算は母集団の組（Lv70 で 1 万 4 千通りほど）を回すので、12ms ごとに手を離して画面を止めない。条件を変えたら前の計算を捨てる。
// 計算の間は html[data-busy]（"rank:<連番>"）を付ける。撮影は印が外れて順位が描けるのを待つ
import * as RK from "./calc/rating.js";
import * as EN from "./calc/energy.js";
import * as FX from "./calc/effects.js";

let ING_E = {}; // 食材の key → 1 個のエナジー（data/ingredients.json。起動で置く）
function setIngE(j) { ING_E = Object.fromEntries((j?.ingredients ?? []).map((x) => [x.key, x.energy])); }
// 個体のスキル（英名。オールマイティーはセットしたスキルも）と Lv
const fxOf = (ind) => { const vt = U.versatileTarget(ind.main_skill); return { en: ind.base.skill, vt, eff: FX.effectiveSkill(ind.base.skill, vt), lv: ind.main_skill?.level }; };
// きのみの枠の内訳（エナジー）：自分のきのみ（きのみゾーンで上がる分を除く）、きのみゾーンの上乗せ、スキルのエナジー、仲間のきのみ
function berryParts(h, ind) {
  const f = fxOf(ind), u = EN.unitEnergy(ind, f.eff), own = h.berry * u.berry;
  return { own, zone: own * FX.zoneRate(f.eff, f.lv, h.skill), skill: h.skill * u.skill, team: h.skill * FX.teamBerry(f.eff, f.lv) * u.berry, teamN: h.skill * FX.teamBerry(f.eff, f.lv), per: u.berry };
}
// 産量の枠の値（yieldCols と順位が同じものを使う）。h：helpBand の 1 つの時間帯、ind：個体（1 個・1 回のエナジーを決める）
function yieldVal(h, k, ind) {
  if (k === "s") return h.skill;
  if (k === "b") { const p = berryParts(h, ind); return p.own + p.zone + p.skill + p.team; }
  return EN.bandEnergy(h, EN.unitEnergy(ind), ING_E).ing;
}
// スキルの枠を出すか（きのみか食材の枠に入る効果だけのスキルは出さない。calc/js/effects.js）
// スキルの分がきのみの枠（スキルのエナジー、仲間のきのみ、きのみゾーン）や食材の枠（食材ゲット、食材セレクト）に入るか
const skillFeeds = (ind) => { const f = fxOf(ind); return { b: EN.skillEnergy(f.eff, f.lv ?? 1) > 0 || FX.teamBerry(f.eff, f.lv ?? 1) > 0 || FX.zoneRate(f.eff, f.lv ?? 1, 1) > 0, i: /^Ingredient (Magnet|Draw) S|^Cooking Assist S \(Bulk Up\)/.test(f.eff) }; };
const skillShownOf = (ind) => { const f = fxOf(ind); return FX.skillShown(f.en, f.vt); };

const rankMemo = new Map(); // 鍵（rankKey）→ { top: { aw, sl, day } のそれぞれに { b, i, s }（上位 %）, ms（かかった時間）, n（組の数）} か { err }
let rankGen = 0, rankBusyKey = null; // rankBusyKey：いま計算している鍵（同じ鍵で描き直しても、走っている計算を捨てない）
const rankKey = (id) => { const c = cond(id); return `${id}|${c.lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${c.awake}|${c.sleep}`; };
const rankLater = () => new Promise((r) => setTimeout(r, 0));
const RANK_KS = ["b", "i", "s"]; // 順位を出す枠（yieldCols の k）

// 時間帯ごとの値（helpBand と同じ足し方）を、省いた式で出す。返り値は [aw の b, i, s, sl の b, i, s, day の b, i, s]
function rankVals(ind, awakeMin, sleepMin) {
  const a = RK.awakeMean(U, ind, awakeMin * 60, { sneaky: SNEAKY }), z = RK.sleepMean(U, ind, sleepMin * 60, U.DEFAULTS.sleep_energy, { sneaky: SNEAKY });
  const H = BX.helpBand(bxCtx(), a, z, drawCandsOf(ind), extraHelpsOf(ind));
  return ["aw", "sl", "day"].flatMap((b) => RANK_KS.map((k) => yieldVal(H[b], k, ind)));
}
async function rankRun(id) {
  const key = rankKey(id);
  if (rankMemo.has(key) || rankBusyKey === key) return;
  const gen = ++rankGen, tag = busyTake("rank");
  rankBusyKey = key;
  try {
    const t0 = performance.now(), c = cond(id), [ind] = loadInd(id);
    const pop = RK.population(U, ind, { hb: c.hb ?? 0, silver: !!c.silver }), W = 9;
    const mine = rankVals(ind, c.awake, c.sleep), vals = Array.from({ length: W }, () => new Float64Array(pop.length)), ws = pop.map((m) => m.w);
    let tick = performance.now();
    for (let i = 0; i < pop.length; i++) {
      const v = RK.withMember(ind, pop[i], (x) => rankVals(x, c.awake, c.sleep));
      for (let j = 0; j < W; j++) vals[j][i] = v[j];
      if (performance.now() - tick > 12) {
        await rankLater();
        if (gen !== rankGen) return; // 後から別の計算が始まった
        tick = performance.now();
      }
    }
    const top = {};
    ["aw", "sl", "day"].forEach((b, bi) => { top[b] = {}; RANK_KS.forEach((k, ki) => { top[b][k] = RK.topPercent(vals[bi * 3 + ki], ws, mine[bi * 3 + ki]); }); });
    const ms = performance.now() - t0;
    rankMemo.set(key, { top, ms, n: pop.length });
    console.log(`[rank] ${id} ${pop.length} 組 ${Math.round(ms)}ms`);
  } catch (e) {
    rankMemo.set(key, { err: String(e?.message || e) });
  } finally {
    if (gen === rankGen) rankBusyKey = null;
    if (gen === rankGen && current === id) rankPatch(id);
    busyOff(tag);
  }
}

// 順位の見せ方：ピラミッド（塗りの線の高さ ＝ log10(100 ÷ 上位 %) ÷ 4。50% で下、1% で真ん中、0.01% で頂上）と、
//  パーセンタイル（下から何 %、小数 1 桁。大きいほどよい。選抜の並び替えにも同じ値を使える）。
//  表記は「99.8 %ile」。替えるときは rankText だけを直す
const rankLevel = (top) => Math.max(0.03, Math.min(1, Math.log10(100 / Math.max(top, 0.01)) / 4));
const rankPct = (top) => Math.min(99.9, Math.max(0, 100 - top)); // 下から何 %（100 は出さない）
const rankText = (pct) => `<b>${pct.toFixed(1)}</b> %ile`;
function rankPyramid(top) { // 小さいピラミッド（16 × 13）。線の高さが順位
  const W = 16, H = 13, y = H - rankLevel(top) * (H - 2), hw = (W / 2) * (y / H);
  return `<svg class="pyr" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="M${W / 2},0 L${W},${H} L0,${H} Z" class="pb"/>`
    + `<line x1="${(W / 2 - hw - 1).toFixed(1)}" x2="${(W / 2 + hw + 1).toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="pm"/></svg>`;
}
// 枠の順位の所（data-rank="<k>"）。計算が済むまでは高さだけを取る（産量の高さを変えない）
function rankHtml(id, k) {
  const r = rankMemo.get(rankKey(id));
  if (!r) { queueMicrotask(() => rankRun(id)); return ""; }
  if (r.err) return "";
  const top = r.top[BAND]?.[k];
  if (top == null) return "";
  const pct = rankPct(top);
  return `${rankPyramid(top)}<span class="odds${pct >= 50 ? "" : " lo"}" data-ms="${Math.round(r.ms)}">${rankText(pct)}</span>`;
}
const rankCell = (id, k) => (RANK_KS.includes(k) ? `<span class="yrk" data-rank="${k}" aria-label="同じ種族の中の順位">${rankHtml(id, k)}</span>` : "");
function rankPatch(id) {
  for (const el of $("detail")?.querySelectorAll("[data-rank]") ?? []) el.innerHTML = rankHtml(id, el.dataset.rank);
}
const clearRank = () => { rankMemo.clear(); rankGen++; rankBusyKey = null; };
