// ボックス 24-analysis.js：3 枚目の個体分析（おてつだいの開いた枠の「○ %ile / ○ 体に 1 体 ›」から開く）。
// 上：左に柱（同じ種族の中の高さ。一番下が無補正、一番上が 99.9 %ile の値）、右にサブスキルとせいかく、何体に 1 体いるか。その下に、入れ替えて試す「厳選シミュレーション」。
// 下：「他のポケモンと比較」。最後まで進化した種族の、50 %ile から 99.9 %ile までの帯を、近いものどうし 1 段に重ねて並べる。
// 値は来た枠のもの（きのみと食材はエナジー、スキルは発動回数）で、時間帯と条件はおてつだいの面に合わせる。
// 計算：同じ種族の中は、順位の母集団と値の表（22-rating.js の rankTab）をそのまま使い、入れ替えた姿は同じ式（rankVals）で 1 回だけ出し直す。
//  ほかの種族は calc/js/analysis.js。12ms ごとに手を離して画面を止めず、計算の間は html[data-busy]（"an:<連番>"）を付ける
import * as AN from "./calc/analysis.js";
import { SUBSKILL_UNLOCKS } from "./calc/resolver.js";

let anK = "i"; // 来た枠（b きのみ、i 食材、s スキル）
let anS = null; // 試している姿：{ key, own（開いた枠の数だけ）, nat0, subs（枠ごと。空きは null）, nat, want（数に入れるボーナス）, gold, cands }
let anBy = "e", anIng = "", anOpen = -1; // 比べるくくり（e 同じ物で稼ぐ種族、s 同じきのみ・同じ食材）、同じ食材の key、開いている段
const anKin = new Map(); // ほかの種族の帯：鍵 → { list, me } か { err }
let anGen = 0, anBusy = null;
function setAnK(k) { if (["b", "i", "s"].includes(k)) anK = k; anS = null; anBy = "e"; anIng = ""; anOpen = -1; }
const clearAn = () => { anKin.clear(); anGen++; anBusy = null; anS = null; };

const AN_NEUTRAL = "てれや"; // 無補正
const AN_KI = { b: 0, i: 1, s: 2 }, AN_BI = { aw: 0, sl: 3, day: 6 };
const anShort = (n) => ({ "おてつだいボーナス": "おてボ", "睡眠EXPボーナス": "睡眠EXP", "げんき回復ボーナス": "げんき", "ゆめのかけらボーナス": "ゆめボ", "リサーチEXPボーナス": "リサーチ" })[n]
  ?? n.replace("スキルレベルアップ", "スキルLv").replace("おてつだいスピード", "おてスピ").replace("食材確率アップ", "食材").replace("スキル確率アップ", "スキル").replace("最大所持数アップ", "所持").replace("きのみの数", "きのみ");
const anIsBonus = (n) => AN.BONUS_SUBS.includes(n);
// 値の書き方。柱と数はおてつだいと同じ桁、ほかの種族との比較は 2 桁ほどに丸める
const anW = () => (anK === "s" ? "発動回数" : "エナジー");
const anFmt = (v) => (anK === "s" ? `${P.pyFixed(v, 2)} 回` : `${Math.round(v).toLocaleString("ja-JP")} エナジー`);
const anRound = (v) => (anBy === "s" && anIng ? Math.round(v).toLocaleString("ja-JP") : anK === "s" ? P.pyFixed(v, 1) : (Math.round(v / (v < 1000 ? 10 : 100)) * (v < 1000 ? 10 : 100)).toLocaleString("ja-JP"));

// 姿（サブスキルとせいかく）の値。t：rankTab
const anMember = (t, subs, nat) => { const s = subs.filter(Boolean); return { nature: nat, subs: s, skillLv: t.ind.main_skill.level, helpBonus: Math.min(U.HELP_BONUS_MAX, Math.max(s.includes("おてつだいボーナス") ? 1 : 0, t.c.hb ?? 0)) }; };
const anVal = (t, subs, nat) => RK.withMember(t.ind, anMember(t, subs, nat), (x) => rankVals(x, t.c.awake, t.c.sleep, t.sneaky, t.k0))[AN_BI[BAND] + AN_KI[anK]];
// 食材 1 種類の個数（「同じ食材」で比べるとき）
const anCount = (t, subs, nat) => RK.withMember(t.ind, anMember(t, subs, nat), (x) => BX.helpBand(bxCtx(), RK.awakeMean(U, x, t.c.awake * 60, { sneaky: t.sneaky }), U.sleepMean(x, t.c.sleep * 60, U.DEFAULTS.sleep_energy, { sneaky: t.sneaky }), t.k0.cands, t.k0.per))[BAND].byKind[anIng] ?? 0;
const anGold0 = (t) => Math.min(RANK_GOLD[anK], t.lead);

// 試す姿の初め：持っているもの。数に入れるボーナスは、持っていればおてつだいボーナスと睡眠EXPボーナスだけ
function anInit(t, key) {
  const n = SUBSKILL_UNLOCKS.filter((x) => x <= t.ind.level).length, own = Array.from({ length: n }, (_, i) => t.ind.activeSubskills[i] ?? null);
  const s = { key, own, nat0: t.ind.nature, subs: [...own], nat: t.ind.nature, want: new Set(AN.BONUS_SUBS.slice(0, 2).filter((x) => own.includes(x))), gold: anGold0(t), cands: null };
  s.cands = anCands(t, s);
  const bi = AN_BI[BAND] + AN_KI[anK];
  s.lo = anVal(t, [], AN_NEUTRAL); s.hi = AN.quantile(t.vals[bi], t.wsOf[AN_KI[anK]], 99.9);
  return s;
}
// 入れる枠：空いている枠（元の場所が空いていればそこ）。無ければ、入れ替えても値が下がらない枠のうち、替えたもの、効かないものの順。数に入れているボーナスは追い出さない。どこに入れても下がるなら -1（選べない）
function anSlot(t, s, n) {
  const h = s.own.indexOf(n); if (h >= 0 && s.subs[h] === null) return h;
  const i = s.subs.indexOf(null); if (i >= 0) return i;
  const e0 = anVal(t, s.subs, s.nat);
  return s.subs.map((m, j) => ({ j, m, e: anVal(t, s.subs.with(j, n), s.nat), c: (m === s.own[j] ? 0 : 1e3) + (anIsBonus(m) ? 0.5 : 0) + (e0 / (anVal(t, s.subs.with(j, null), s.nat) || 1) - 1) * 100 }))
    .filter((x) => !s.want.has(x.m) && x.e >= e0 * (1 - 1e-6)).sort((a, b) => a.c - b.c)[0]?.j ?? -1;
}
// その枠に入ると増える値（%）。入っていないものは、入れ替わる枠で数える
function anGain(t, s, n) {
  if (!s.subs.length) return 0;
  const i = s.subs.includes(n) ? s.subs.indexOf(n) : Math.max(0, anSlot(t, s, n)), b = s.subs.with(i, null), e = anVal(t, b, s.nat);
  return e > 0 ? (anVal(t, b.with(i, n), s.nat) / e - 1) * 100 : 0;
}
// 選び肢：値が一番増える 4 つと、持っていて値に効くもの。ボーナスはおてつだい、睡眠EXP、リサーチEXP と持っているもの。
//  せいかくは、値の高い効き目から 3 つと今のもの。同じ値なら、下がる所が値に効かないスキル確率のものを先にし、げんき回復量が下がるもの（計算はげんき 81 以上が前提で、その損が数に出ない）は出さない
function anCands(t, s0) {
  const g = new Map(Object.keys(RK.SUB_TIER).map((n) => [n, anGain(t, s0, n)])), by = (a, b) => g.get(b) - g.get(a);
  const top = [...g.keys()].filter((n) => !anIsBonus(n) && g.get(n) > 1).sort(by).slice(0, 4), own = s0.own.filter(Boolean);
  const all = new Set([...top, ...own, AN.BONUS_SUBS[0], AN.BONUS_SUBS[1], AN.BONUS_SUBS[4]]);
  const names = Object.keys(U.NATURES).filter((n) => n !== "無補正"), v = new Map(names.map((n) => [n, anVal(t, s0.own, n)])), ref = Math.max(...v.values()) || 1;
  const E = (n) => Math.round(v.get(n) / ref * 1e4), skDown = (n) => U.NATURES[n][2] < 1, seen = new Set();
  const nt = names.filter((n) => !G.ENERGY_DOWN?.has(n)).sort((a, b) => E(b) - E(a) || skDown(b) - skDown(a)).filter((n) => !seen.has(E(n)) && seen.add(E(n))).slice(0, 3);
  return { eff: [...all].filter((n) => !anIsBonus(n) && g.get(n) > 0.5).sort(by), bonus: AN.BONUS_SUBS.filter((n) => all.has(n)), nats: nt.includes(s0.nat) ? nt : [...nt, s0.nat].sort((a, b) => E(b) - E(a)) };
}
const anHave = (s) => AN.BONUS_SUBS.filter((n) => s.want.has(n));
const anDirty = (s) => String(s.subs) !== String(s.own) || s.nat !== s.nat0 || String(anHave(s)) !== String(AN.BONUS_SUBS.slice(0, 2).filter((n) => s.own.includes(n)));
// 今の姿の数：値 e、上位 %（おてつだいと同じ）top、ボーナスも持つ個体の割合 have（%。条件が無ければ null）
function anCalc(t, s) {
  const bi = AN_BI[BAND] + AN_KI[anK], ws = t.wsOf[AN_KI[anK]], e = anVal(t, s.subs, s.nat), want = anHave(s), g0 = anGold0(t);
  return { e, top: RK.topPercent(t.vals[bi], ws, e), have: want.length || s.gold !== g0 ? AN.withHave(t.pop, t.vals[bi], e, { level: t.ind.level, have: want, gold: s.gold }) : null };
}

// ── 左の柱 ──
// 高さは値に比例する。塗りは、無補正の姿に持っているものを枠の順に足した積み上げで、区切りの横に名前を置く。
//  名前どうしと、今の値の文字が重ならないよう、上から順に下へ詰める。柱の高さは CSS で決めてあるので測らない（analysis.css の .an-mast）
const AN_H = 364;
function anMast(t, s, c) {
  const Y = (e) => (s.hi > s.lo ? (e < s.lo * (1 - 1e-6) ? -5 : Math.max(0, Math.min(100, (e - s.lo) / (s.hi - s.lo) * 100))) : e >= s.hi ? 100 : 0), y = Y(c.e), pct = rankPct(c.top);
  const up = anVal(t, [], s.nat) >= s.lo * (1 - 1e-6), L = []; // 値が下がるせいかくは、初めに引いておく
  let cur = [], e = anVal(t, [], up ? AN_NEUTRAL : s.nat);
  const add = (n, e1) => { if (e > 0 && e1 / e - 1 > 0.005) L.push([n, Y(e), Y(e1)]); e = e1; };
  for (const n of s.subs.filter(Boolean)) { cur = [...cur, n]; add(anShort(n), anVal(t, cur, up ? AN_NEUTRAL : s.nat)); }
  if (up) add(s.nat, anVal(t, cur, s.nat));
  // 今の値の文字（高さ 40px）は丸の上に置き、上の端の「99.9 %ile」に当たる高さからは丸の下へ、さらに上では「99.9 %ile」を消して「?」の下へ
  const high = y > 85, end = y > 92;
  let p = y * AN_H / 100 + (end ? -51 : high ? -34 : 2);
  const seg = L.reverse().map(([n, a, b]) => { const q = Math.min((a + Math.min(100, b)) / 2 * AN_H / 100, p - 9); p = q - 8; return `<i class="an-cut" style="bottom:${a.toFixed(2)}%"></i><span class="an-nm" style="bottom:${q.toFixed(1)}px">${n}</span>`; }).join("");
  const z = Math.max(16, 9 - p), p2 = calcP(rowP(current)), name = anW();
  return `<div class="an-tw${high ? " high" : ""}${end ? " end" : ""}${pct >= 99.9 ? " full" : ""}" style="--y:${y.toFixed(2)}%">
    <div class="an-bell"><span>99.9 %ile</span><button class="qb" type="button" data-pre="an" aria-haspopup="dialog" aria-expanded="false" aria-label="数の見かた"></button></div>
    <div class="an-mast"><i class="an-fill"></i><i class="an-ring"></i>${seg}<span class="an-nm an-zero" style="--d:${z.toFixed(1)}px">無補正</span>${anDirty(s) ? `<i class="an-was" style="bottom:${Y(anVal(t, s.own, s.nat0)).toFixed(2)}%"></i>` : ""}<img class="an-puck" src="${pkImg(p2)}" alt=""><span class="an-now" role="img" aria-label="同じ種族の中で ${pct.toFixed(1)} パーセンタイル、${name} ${anFmt(c.e)}"><b>${pct.toFixed(1)}</b><small>%ile</small><span>${anFmt(c.e)}</span></span></div></div>`;
}

// ── 右：持っているものと、何体に 1 体いるか ──
// 数の大きさは桁で変えない。1 万からは「1.2 万」の形にして幅に収める
function anOdds(pc) {
  if (pc == null) return `<span class="an-no">—</span>`;
  if (rankPct(pc) < 50) return `<b class="an-low">下位 50%</b>`;
  if (pc < 1e-7) return `<span class="an-no">厳選不可</span>`;
  const n = 100 / pc, m = n / 1e4;
  return n >= 9999.5 ? `<b>${m < 9.95 ? String(+m.toFixed(1)) : Math.round(m).toLocaleString("ja-JP")}</b><em>万</em>体に1体` : `<b>${Math.round(n).toLocaleString("ja-JP")}</b>体に1体`;
}
// サブスキルは枠の順、最後にせいかく。入れ替えたものは元の名前を打ち消し線で残す。値に効かないものは薄く、数に入れているボーナスは金の文字
function anSum(t, s, c) {
  const rows = s.subs.map((n, i) => { const w = anIsBonus(n); return { n, was: n === s.own[i] ? "" : s.own[i] ?? "", tier: RK.SUB_TIER[n] ?? 0, au: w && s.want.has(n), off: !n || (!(w && s.want.has(n)) && anGain(t, s, n) < 0.5) }; });
  rows.push({ n: s.nat, was: s.nat === s.nat0 ? "" : s.nat0, tier: 0, dn: G.ENERGY_DOWN?.has(s.nat) });
  const line = (x) => { const nm = !x.n ? (x.was ? "" : "—") : x.was ? anShort(x.n) : x.n;
    return `<div class="an-ln an-t${x.tier}${x.off ? " an-dim" : ""}${nm.length > 8 ? " an-long" : ""}">${x.was ? `<s>${x.n ? anShort(x.was) : x.was}</s>` : ""}<span${x.au ? ' class="au"' : ""}>${nm}</span>${x.dn ? "<em>げんき▼</em>" : ""}</div>`; };
  const box = (h, v) => `<div><i>${h}</i><span class="an-od">${v}</span></div>`;
  return `<div class="ccard an-sum">${rows.map(line).join("")}<div class="an-two">${box(`${anW()}で厳選`, anOdds(Math.max(c.top, 0.01)))}${box("ボーナス込で厳選", anOdds(c.have))}</div></div>`;
}
// ── 右の下：厳選シミュレーション ──
function anSim(t, s) {
  const can = (n) => s.subs.includes(n) || anSlot(t, s, n) >= 0;
  const chip = (n, on) => `<button type="button" class="tchip" data-an="${n}" aria-pressed="${on}" aria-label="${n}"${on || can(n) ? "" : " disabled"}>${anShort(n)}</button>`;
  const g0 = anGold0(t), subs = s.subs.length ? `${s.cands.eff.length ? `<span class="an-cl">${anW()}スキル</span><div class="tchips">${s.cands.eff.map((n) => chip(n, s.subs.includes(n))).join("")}</div>` : ""}
    <span class="an-cl">ボーナススキル</span><div class="tchips">${s.cands.bonus.map((n) => chip(n, s.want.has(n))).join("")}${counterChip("data-angold", "金枠確定", s.gold, { max: Math.min(3, s.subs.length), chg: s.gold !== g0 })}</div>` : "";
  return `<section class="an-sim"><div class="sh"><h3>厳選シミュレーション</h3><span class="end">${resetBtn("data-anreset", !anDirty(s) && s.gold === g0)}</span></div>
    ${subs}<span class="an-cl">せいかく</span><div class="tchips">${s.cands.nats.map((n) => `<button type="button" class="chc" data-annat="${n}" aria-pressed="${s.nat === n}">${n}</button>`).join("")}</div></section>`;
}

// ── 下：他のポケモンと比較 ──
const anKinKey = (t) => `${t.key}|${BAND}|${anK}|${anBy}|${anIng}`;
const anSeen = () => document.documentElement.dataset.pane === "growth" || matchMedia("(min-width: 720px)").matches; // 隠れている間は計算しない（おてつだいで条件を替え続けるとき）
const anPump = (n) => n.startsWith("パンプジン"); // 大きさ 4 種は、値の一番高い 1 つにまとめる
async function anKinRun(t) {
  if (t.key !== rankKey(t.id)) return; // 条件を替えた直後の、前の条件の表。順位の計算が済むと描き直して、また呼ばれる
  const key = anKinKey(t);
  if (anKin.has(key) || anBusy === key || !anSeen()) return;
  const gen = ++anGen, tag = busyTake("an"); anBusy = key;
  try {
    const o = { k: anK, band: BAND, awakeMin: t.c.awake, sleepMin: t.c.sleep, sneaky: t.sneaky, fav: FAV, hb: t.c.hb ?? 0, gold: anGold0(t), ingE: ING_E, ing: anIng }, by = anBy;
    const [ind] = loadInd(t.id), ctx = { U, D5, data }, bi = AN_BI[BAND] + AN_KI[anK];
    let tick = performance.now();
    const run = async (s) => { const g = AN.kinBandSteps(ctx, ind, s, o); for (let r = g.next(); ; r = g.next()) { if (r.done) return r.value; if (performance.now() - tick > 12) { await rankLater(); if (gen !== anGen) return null; tick = performance.now(); } } };
    // 見ている種族の帯は、順位の表から（同じ母集団）。個数で比べるときだけ計算する
    const me = o.ing ? await run(ind.base) : { a: AN.quantile(t.vals[bi], t.wsOf[AN_KI[o.k]], 50), z: AN.quantile(t.vals[bi], t.wsOf[AN_KI[o.k]], 99.9), ings: ind.ingredients.filter((i) => ind.level >= i.slot_level).map((i) => i.key) };
    if (gen !== anGen) return;
    let list = [];
    for (const s of AN.kinSpecies(ctx, ind, o.k, by, o.ing)) {
      let b; try { b = await run(s); } catch { continue; } // 効果量の分からないスキルの種族は並べない
      if (gen !== anGen) return;
      if (b.z > 0) list.push({ ...b, ja: s.name_ja });
    }
    list.sort((a, b) => b.a + b.z - a.a - a.z);
    const pump = list.find((x) => anPump(x.ja)); list = list.filter((x) => !anPump(x.ja) || (x === pump && !anPump(ind.base.name_ja)));
    if (anKin.size > 40) anKin.clear();
    anKin.set(key, { list, tiers: AN.tiers(list), me: { ...me, ja: ind.base.name_ja } });
  } catch (e) { anKin.set(key, { err: String(e?.message || e) }); }
  finally { if (gen === anGen) anBusy = null; busyOff(tag); }
  if (gen === anGen && third === "rank" && current === t.id) anDraw();
}
new MutationObserver(() => { if (third === "rank" && anSeen() && current != null && rankTab?.id === current) anKinRun(rankTab); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-pane"] });
// 目盛り：4 本ほどになる 1、2、5 の刻み
function anTicks(lo, hi) {
  const d = Math.max(1e-9, hi - lo), p = 10 ** Math.floor(Math.log10(d / 4)), st = [1, 2, 5, 10].map((x) => x * p).find((x) => d / x <= 4) ?? 10 * p, out = [];
  for (let i = Math.ceil(lo / st - 1e-9); i * st <= hi * (1 + 1e-9); i++) out.push(i * st);
  return { st, out };
}
const AN_UN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4"/></svg>`; // 重なった行を開く印（stacked list item の入口と同じ形）
const anName = (n) => n.replace(/ \(.*/, "");
function anKinHtml(t, s, c) {
  const ingImg = (k, px = "") => `<img src="${imgUrl(`ing/${k}.webp`)}" alt="${esc(U.INGREDIENT_JA[k] || k)}"${px}>`;
  const ings = [...new Set(t.ind.ingredients.filter((i) => i.key && t.ind.level >= i.slot_level).map((i) => i.key))];
  const opts = anK === "s" ? [] : anK === "b" ? [""] : ings;
  const seg = opts.length ? `<div class="seg2 an-by"><button type="button" data-anby="e" class="${anBy === "e" ? "on" : ""}" aria-pressed="${anBy === "e"}">エナジー</button>${opts.map((k) => { const on = anBy === "s" && anIng === k; return `<button type="button" data-anby="s" data-aning="${k}" class="${on ? "on" : ""}" aria-pressed="${on}" aria-label="${k ? `${esc(U.INGREDIENT_JA[k] || k)}の個数` : "同じきのみ"}">${k ? ingImg(k) : berryImg({ species_ja: t.ind.base.name_ja }, 22)}</button>`; }).join("")}</div>` : "";
  const head = `<div class="sh"><h3>他のポケモンと比較</h3>${anK === "s" ? `<small>${esc(skillLabel(t.ind.main_skill.name))}</small>` : ""}</div>${seg}`;
  const K = anKin.get(anKinKey(t)), wrap = (x) => `<section class="an-kin">${head}<div class="ccard">${x}</div></section>`;
  if (!K) return wrap(loading());
  if (K.err) return wrap(`<p class="note">計算できません：${esc(K.err)}</p>`);
  const ct = !!anIng, e = ct ? anCount(t, s.subs, s.nat) : c.e, me = K.me, all = [...K.list, me], lo = Math.min(e, ...all.map((x) => x.a)), hi = Math.max(e, ...all.map((x) => x.z)), R = hi - lo || 1;
  // 横の位置（帯の欄の幅に対する %）。自分の行の右に「99.9 %ile」を書く余白を残す
  const W = Math.min(ct ? 80 : 74, 62 / Math.max(0.01, (Math.max(me.z, e) - lo) / R)), x0 = ct ? 8 : 9, X = (v) => +(x0 + (v - lo) / R * W).toFixed(2);
  const face = (x, cls = "") => `<img src="${pkImg({ species_ja: x.ja })}" alt="${esc(anName(x.ja))}"${cls}>`;
  const bar = (v, cls = "", st = "") => `<s${cls} style="left:${X(v.a)}%;right:${+(100 - X(v.z)).toFixed(2)}%${st}"></s>`;
  const row = (l, i) => {
    const own = l[0] === me, op = anOpen === i;
    const pics = l.slice(0, 2).map((x) => face(x, own ? ' class="me"' : "")).join(""), more = l.length > 1 ? `<span class="an-un">${AN_UN}${l.length > 2 ? `<small>+${l.length - 2}</small>` : ""}</span>` : own ? "" : `<span class="an-one">${esc(anName(l[0].ja))}</span>`;
    const marks = own ? `<em style="left:${X(e)}%"></em><u style="right:${+(100 - (Math.abs(X(e) - X(me.a) + 5) < 11 ? Math.min(X(e) - 5, X(me.a)) : X(me.a))).toFixed(2)}%">50 %ile</u><u style="left:${+Math.max(X(me.z), X(e) + 3).toFixed(2)}%">99.9 %ile</u>` : "";
    const list = op ? `<div class="an-open">${l.map((x) => `<div><span class="an-who">${face(x)}<span><b>${esc(anName(x.ja))}</b>${anK === "i" ? x.ings.map((k) => ingImg(k)).join("") : ""}</span></span><span class="an-tr">${bar(x)}<u style="right:${+(100 - X(x.a)).toFixed(2)}%">${anRound(x.a)}</u><u style="left:${X(x.z)}%">${anRound(x.z)}</u></span></div>`).join("")}</div>` : "";
    return `<div class="an-row"><button type="button" class="an-rb${own ? " me" : ""}" data-anrow="${i}" aria-expanded="${op}"><span class="an-fc">${pics}${more}</span><span class="an-tr">${own ? bar(me) : l.map((x) => bar(x, "", `;opacity:${Math.max(0.1, 0.5 / l.length ** 0.6).toFixed(3)}`)).join("")}${marks}</span></button>${list}</div>`;
  };
  const med = (v) => { const b = [...v].sort((p, q) => p - q), n = b.length; return (b[(n - 1) >> 1] + b[n >> 1]) / 2; }, mid = (l) => med(l.map((v) => v.a)) + med(l.map((v) => v.z));
  const T = [...K.tiers, [me]].sort((p, q) => mid(q) - mid(p)), { st, out } = anTicks(lo, hi), tick = (v) => (st < 1 ? P.pyFixed(v, st < 0.1 ? 2 : 1) : Math.round(v).toLocaleString("ja-JP"));
  return wrap(`<div class="an-ax"><em>${ct ? "個数" : anW()}</em>${out.map((v) => `<span style="left:${X(v)}%">${tick(v)}</span>`).join("")}</div>
    <div class="an-rows" style="--x:${X(e)}">${out.map((v) => `<q style="--t:${X(v)}"></q>`).join("")}<i></i>${T.map(row).join("")}</div>${ct ? `<p class="an-cnt"><span style="left:${Math.max(12, Math.min(86, X(e)))}%">${ingImg(anIng)}<b>${anRound(e)}</b> 個</span></p>` : ""}`);
}

// ── 面 ──
// 「?」：数の見かた。頭に %ile の意味と今の姿の順位、輪の色の帯（おてつだいの輪と同じ）、下に柱や帯が何を表すか
//  「理想個体から数えて」：順位は値の大きい方から数えた位置（calc/js/rating.js の topPercent）なので、先頭は値が一番高い個体
function anPre() {
  const w = anW(), b = { aw: "起床中", sl: "睡眠中", day: "1 日" }[BAND], t = rankTab?.id === current && !rankTab.err ? rankTab : null;
  const pct = t && anS ? rankPct(anCalc(t, anS).top) : null, [gold, silver, white] = [1, 2, 3].map((k) => Math.round(RK.TIER_WEIGHT[k] * 100));
  const pos = pct == null ? "" : `<b>理想個体から数えて、1,000 体中 ${Math.max(1, Math.round((100 - pct) * 10)).toLocaleString("ja-JP")} 番目</b>`;
  const medal = RANK_GOLD[anK] && RK.leadingGold(rowP(current).subskills) ? "。銅メダルの効果（1 枠目が金スキル確定）を適用" : "";
  return { title: "数の見かた", html: `<p>%ile（パーセンタイル）は、同じ種族、同じ食材配列の中での順位。${pos}</p>${rankBands(pct)}<ul>${[
    `比較対象：Lv とスキル Lv は同じ。せいかくとサブスキルはランダム（出現率：金 ${gold}%、銀 ${silver}%、白 ${white}%）${medal}`,
    `柱：高さは${b}の${w}。無補正の姿に、サブスキルとせいかくを足した積み上げ`,
    `厳選：${w}がこれ以上の個体が、何体に 1 体いるか。「ボーナス込」は、金の文字のボーナスも持つ個体だけ`,
    "金枠確定：金色のサブスキルボーナスで、必ず金になる枠の数。「ボーナス込」だけが変わる",
    "げんきは 81 以上を保つ前提。げんき回復量が下がるせいかくの損は、数に出ない",
    `他のポケモン：同じ Lv、同じスキル Lv の、50 %ile から 99.9 %ile まで。1 本が 1 種族${anK === "i" ? "。食材配列は一番稼げるもの（食材の絵を選ぶと、一番多く取れるもの）" : ""}`].map((x) => `<li>${x}</li>`).join("")}</ul>` };
}
function anView(p) {
  PRE.an = anPre;
  const row = rows.find((r) => r.p.id === p.id);
  if (row?.block) return `<p class="note">計算できません：${esc(row.block.message)}</p>`;
  const t = rankTable(p.id);
  if (!t) return loading();
  if (t.err) return `<p class="note">計算できません：${esc(t.err)}</p>`;
  const key = `${t.key}|${BAND}|${anK}`;
  if (anS?.key !== key) { anS = anInit(t, key); anOpen = -1; }
  if (anIng && !t.ind.ingredients.some((i) => i.key === anIng && t.ind.level >= i.slot_level)) { anBy = "e"; anIng = ""; }
  const c = anCalc(t, anS);
  queueMicrotask(() => anKinRun(t));
  return `<div class="an" data-band-on="${BAND}"><div class="an-top"><div class="an-left">${anMast(t, anS, c)}</div><div class="an-right">${anSum(t, anS, c)}${anSim(t, anS)}</div></div>${anKinHtml(t, anS, c)}</div>`;
}
// 操作の後の描き直し：違う所だけを替えるので、柱の塗りと丸は前の高さから動く（CSS の transition）
function anDraw() {
  const r = rows.find((x) => x.p.id === current), box = $("growth").querySelector(".an");
  if (!r || !box || third !== "rank") return;
  const d = document.createElement("template"); d.innerHTML = anView(r.p);
  if (d.content.querySelector(".an")) morph(box, d.content.querySelector(".an").innerHTML); else renderGrowth();
}
$("growth").addEventListener("click", (e) => {
  if (third !== "rank" || !anS) return;
  const t = rankTab, s = anS, b = e.target.closest("button"); if (!b || b.disabled || t?.id !== current) return;
  const d = b.dataset;
  if ("an" in d) {
    const n = d.an, i = s.subs.indexOf(n), w = anIsBonus(n), put = () => { const j = anSlot(t, s, n); if (j >= 0) s.subs[j] = n; };
    // 外すと、そこに元からあったものに戻る。元からのボーナスは、条件から外れるだけ（おてつだいボーナスの値の分は残る）
    const off = () => { s.subs[i] = n === s.own[i] ? (w ? n : null) : s.subs.includes(s.own[i]) ? null : s.own[i]; };
    if (!w) { if (i >= 0) off(); else put(); } else if (s.want.has(n)) { s.want.delete(n); if (i >= 0) off(); } else { if (i < 0) put(); s.want.add(n); }
  } else if ("annat" in d) s.nat = d.annat;
  else if ("angold" in d) s.gold = Math.max(0, Math.min(3, s.subs.length, s.gold + +d.d));
  else if ("anreset" in d) anS = anInit(t, s.key);
  else if ("anrow" in d) anOpen = anOpen === +d.anrow ? -1 : +d.anrow;
  else if ("anby" in d) { anBy = d.anby; anIng = d.aning ?? ""; anOpen = -1; }
  else return;
  anDraw();
});
