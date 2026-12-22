// ボックス 22-rating.js：おてつだいの産量の 3 枠（きのみ、食材、スキル）の値と、同じ種族の中の順位（枠の輪の色の濃さとパーセンタイル）。
// 値は、きのみの枠がきのみとスキルのエナジー、食材の枠が食材のエナジー、スキルの枠が発動回数（calc/js/energy.js）。
// 順位は起床中、睡眠中、1 日の 3 つの時間帯で出す。
// 母集団と省いた式は calc/js/rating.js。画面の数は今の計算（simulate）のまま、順位だけを省いた式で出す（自分の値も同じ式で比べる）。
// 計算は母集団の組（Lv70 で 1 万 4 千通りほど）を回すので、12ms ごとに手を離して画面を止めない。条件を変えたら前の計算を捨てる。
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
const berryParts = (h, ind) => EN.berryParts(h, EN.unitEnergy(ind, fxOf(ind).eff)); // 式は calc/js/energy.js（bandEnergy と同じ）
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
const rankKey = (id) => { const c = cond(id); return `${id}|${c.lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${c.awake}|${c.sleep}|${c.hb ?? ""}`; };
const rankLater = () => new Promise((r) => setTimeout(r, 0));
const RANK_KS = ["b", "i", "s"]; // 順位を出す枠（yieldCols の k）
// 比べる相手のサブスキルで、早い枠から金が確定する枠の数（フレンドメダルの金の確定枠）。枠ごとに決めて固定する：
//  きのみは 1 枠（きのみの数S など、早い枠の金で差がつく）、食材とスキルは 0 枠。ただしこの子の早い枠から続く金の数より多くは当てない
//  （calc/js/rating.js の reweight と leadingGold。確定枠の計算は 0〜3 を受けられるまま残す）
const RANK_GOLD = { b: 1, i: 0, s: 0 };

// 時間帯ごとの値（helpBand と同じ足し方）を、省いた式で出す。返り値は [aw の b, i, s, sl の b, i, s, day の b, i, s]
//  条件（稼働時間、常時いつのまに育成）は引数で受け、計算の途中で画面の条件が変わっても混ぜない
function rankVals(ind, awakeMin, sleepMin, sneaky) {
  const a = RK.awakeMean(U, ind, awakeMin * 60, { sneaky }), z = RK.sleepMean(U, ind, sleepMin * 60, U.DEFAULTS.sleep_energy, { sneaky });
  const H = BX.helpBand(bxCtx(), a, z, drawCandsOf(ind), extraHelpsOf(ind));
  return ["aw", "sl", "day"].flatMap((b) => RANK_KS.map((k) => yieldVal(H[b], k, ind)));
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
    const mine = rankVals(ind, c.awake, c.sleep, sneaky), vals = Array.from({ length: W }, () => new Float64Array(n)), ws0 = pop.map((m) => m.w);
    let tick = performance.now();
    for (let i = 0; i < n; i++) {
      const v = RK.withMember(ind, pop[i], (x) => rankVals(x, c.awake, c.sleep, sneaky));
      for (let j = 0; j < W; j++) vals[j][i] = v[j];
      if (performance.now() - tick > 12) {
        await rankLater();
        if (gen !== rankGen) return; // 後から別の計算が始まった
        tick = performance.now();
      }
    }
    const wsOf = RANK_KS.map((k) => { const g = Math.min(RANK_GOLD[k], lead); return g ? RK.reweight(U, ind, pop, { gold: g }) : ws0; });
    const top = {};
    ["aw", "sl", "day"].forEach((b, bi) => { top[b] = {}; RANK_KS.forEach((k, ki) => { top[b][k] = RK.topPercent(vals[bi * 3 + ki], wsOf[ki], mine[bi * 3 + ki]); }); });
    const ms = performance.now() - t0;
    rankMemo.set(key, { top, ms, n });
  } catch (e) {
    rankMemo.set(key, { err: String(e?.message || e) });
  } finally {
    if (gen === rankGen) rankBusyKey = null;
    if (gen === rankGen && current === id) rankPatch(id);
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
// 枠の順位の所（data-rank="<k>"）。計算が済むまでは高さだけを取る（産量の高さを変えない）
function rankHtml(id, k) {
  const r = rankMemo.get(rankKey(id));
  if (!r) { queueMicrotask(() => rankRun(id)); return ""; }
  if (r.err) return "";
  const top = r.top[BAND]?.[k];
  if (top == null) return "";
  const pct = rankPct(top);
  return `<span class="odds" data-ms="${Math.round(r.ms)}">${rankText(pct)}</span>`;
}
const rankCell = (id, k) => (RANK_KS.includes(k) ? `<span class="yrk" data-rank="${k}" aria-label="同じ種族の中の順位">${rankHtml(id, k)}</span>` : "");
// 輪と文字の濃さ（枠 .yv の --lv）。順位がまだ無いときは空（輪は線の色）。99 %ile 以上は輪を控えめにきらめかせる（.yv.hi）。
// 99.9 %ile（%ile の上限）は、輪そのものが光り、星を増やし、%ile の文字も光らせる（.yv.top）
const RANK_HI = RANK_STEPS.find((x) => x[2] === "hi")[0], RANK_TOP = RANK_STEPS.find((x) => x[2] === "top")[0];
function rankTop(id, k) { const r = rankMemo.get(rankKey(id)); return RANK_KS.includes(k) && r && !r.err ? r.top[BAND]?.[k] ?? null : null; }
const rankLv = (id, k) => { const t = rankTop(id, k); return t != null ? `${Math.round(rankLevel(t) * 100)}%` : ""; };
const rankHi = (id, k) => { const t = rankTop(id, k); return t != null && rankPct(t) >= RANK_HI; };
const rankTop9 = (id, k) => { const t = rankTop(id, k); return t != null && rankPct(t) >= RANK_TOP; };
// 産量の枠のボタンの読み上げの名前：枠の名前、値、順位（出ていれば）。中身の文字は絵と重なるので、名前は組み立てて渡す
function yvName(id, k, label, val) {
  const t = rankTop(id, k);
  return `${label} ${val}${t != null ? `、${rankPct(t).toFixed(1)} パーセンタイル` : ""}`;
}
function rankPatch(id) {
  for (const el of $("detail")?.querySelectorAll("[data-rank]") ?? []) {
    el.innerHTML = rankHtml(id, el.dataset.rank);
    const yv = el.closest(".yv"), k = el.dataset.rank, lv = rankLv(id, k);
    if (!yv) continue;
    lv ? yv.style.setProperty("--lv", lv) : yv.style.removeProperty("--lv");
    yv.classList.toggle("hi", rankHi(id, k));
    yv.classList.toggle("top", rankTop9(id, k));
    yv.setAttribute("aria-label", yvName(id, k, yv.dataset.label, yv.querySelector(":scope > b")?.textContent ?? ""));
  }
  // 開いた枠の評価（20-detail.js の yRate）も、順位が出たら書き直す
  for (const el of $("detail")?.querySelectorAll("[data-rate]") ?? []) {
    const k = el.dataset.rate, lv = rankLv(id, k);
    el.innerHTML = yRate(id, k);
    lv ? el.style.setProperty("--lv", lv) : el.style.removeProperty("--lv");
    el.classList.toggle("hi", rankHi(id, k));
    el.classList.toggle("top", rankTop9(id, k));
  }
}
// 「?」の中の、輪の色の濃さと %ile の対応と、同じ種族の 1,000 匹のうち何匹がその範囲に入るか（区間は RANK_STEPS から作る）
const RANK_BANDS = RANK_STEPS.map(([a], i) => { const b = i ? RANK_STEPS[i - 1][0] : 100; return [a, b, `${Math.round((b - a) * 10)} 匹`]; }).reverse();
function rankLegend() {
  // 色は今の時間帯の輪の色（detail.css の .yvals の --rk と同じ対応：起床中 --cat3、睡眠中 --cat4、1 日 --ok）
  const rk = { aw: "--cat3", sl: "--cat4" }[BAND] ?? "--ok";
  const col = (pct) => `color-mix(in srgb, var(${rk}) ${Math.round(rankLevel(100 - pct) * 100)}%, var(--line))`;
  const rows = RANK_BANDS.map(([a, b, n]) => `<tr><td>${a === 0 ? "50 未満" : b === 100 ? `${a} 以上` : `${a}〜${b}`}</td><td><i style="background:${col(a)}"></i></td><td>${n}</td></tr>`).join("");
  return `輪の色と順位（%ile）の対応。99 以上は輪がきらめき、99.9 は輪が光る<table class="rkl"><tr><th>%ile</th><th>輪の色</th><th>1,000 匹のうち</th></tr>${rows}</table>`;
}
const clearRank = () => { rankMemo.clear(); rankGen++; rankBusyKey = null; };
