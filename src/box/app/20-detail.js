// ボックス 20-detail.js：2 枚目のおてつだい（simulate の覚え、起床中と睡眠中の札、おてつだい能力）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える（2026-11-05 面ごとに分けた。docs/design.md「ボックスの面の区画」）
// simulate の結果は (個体, 計算レベル, キャンチケ, 起床中か睡眠中か, 分) で 1 つに決まるので、Map に覚えて
// おてつだいの札（uc1Values）、1日のおてつだい（helpDay）、確率分布（distAt）で使い回す。条件が変われば鍵が変わるので
// 消さなくてよく、個体のデータを読み直したとき（clearMemos）だけ消す（2026-11-04 点検：同じ計算を 2 回ずつ回していた）
const simMemo = new Map();
function sim(id, lv, mode, min) {
  const key = `${id}|${lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${mode}|${min}`;
  if (!simMemo.has(key)) {
    const [ind] = loadInd(id, lv);
    simMemo.set(key, mode === "awake" ? U.simulate(ind, "awake", min * 60, null, undefined, { sneaky: SNEAKY }) : U.simulate(ind, "sleep", min * 60, null, U.DEFAULTS.sleep_energy, { sneaky: SNEAKY }));
  }
  return simMemo.get(key);
}

// 睡眠中の食材の札の下の注記：満杯になる時刻から、いつのまに育成になる（2026-11-06 利用者のコメント「睡眠中のスキルと同じような感じで、〇〇からいつの間に育成、と書きたい」「食材表記の方の話ね」）。
// 時刻は simulate の full_time_expected_sec（満杯になる時刻の期待値。区間内に満杯になる場合に限った値）。満杯になる確率が（整数の % で）100% に届かなければ確率を添え、1% 未満なら書かない。
// 起床中には出さない（起床中はすぐ回収する前提で、満杯にならない）。
// 稼働のスライダーを動かしても睡眠中のカードの高さが変わらないよう、いちばん長い睡眠（12h）で満杯になる個体は、満杯にならない間も 1 行分を取っておく（中は見せない）
// いつのまに育成になる時刻（睡眠の結果 a から。満杯になる確率が 1% 未満なら null）。確率は書かない（2026-11-23 利用者のコメント「なる確率は削除で」）
const sneakyAt = (a) => ((a.full_prob ?? 0) >= 0.01 && a.full_time_expected_sec != null ? hm(a.full_time_expected_sec / 60) : null);
// 睡眠の印（三日月）。睡眠の結果から出す値に付け、時間帯の選び方によらず睡眠のことだと分かるようにする
//  （2026-11-23 利用者のコメント「いつノマに育成の表示は今睡眠中を選択してることが前提なってるからそこの違和感も揃えたい（テキストの調整以外で）」）
const MOON = `<svg class="moon" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.6 1.2A7 7 0 1 0 14.8 11 5.6 5.6 0 0 1 10.6 1.2z"/></svg>`;

function skillCtx(id) {
  const [ind] = loadInd(id);
  const ms = ind.main_skill, vt = U.versatileTarget(ms);
  const skillName = vt ? `オールマイティー（${vt}）` : ms.name;
  const [kind, per] = U.skillItems(skillName, ms.level);
  const ingKeys = [...new Set(ind.ingredients.filter((g) => g.key && ind.level >= g.slot_level).map((g) => g.key))];
  return { ind, kind, per, skillName, lv: ms.level, ingKeys, berryIcon: (px) => berryImg({ species_ja: ind.base?.name_ja ?? rows.find((r) => r.p.id === id).p.species_ja }, px) }; // 進化でタイプが変われば、進化後のきのみ（2026-11-28 利用者「進化でタイプが変わるケースを考慮できてない？」）
}

// ── おてつだい結果（2026-11-23 backlog 25。見本 docs/mock/25-summary/pane.html）──
//  1 枚のカードに、選んだ時間帯（1 日｜起床中｜睡眠中）に持ってくるもの：きのみ・食材・スキルの 3 つの枠。食材は 1 つの枠に、一番多いものを 1 行目に大きく、
//  ほかを 2 行目に 2 列で小さく（利用者「1番数持ってくるやつを一行目、それ以外を二行目」）。スキルで持ってくる分は実際のきのみと食材に足し込んである
//  （30-growth.js の helpSum。設計書「持ってくるものに足すメインスキル」）。数の下の名前は付けない（利用者「カテゴリ説明を削除」）。
//  条件（時間帯、稼働、いいキャンプチケット、銀種ブースト・金種ブースト、眠った時間）はカードの下（利用者「産量のパラメーたはさんりょうかーどの下に」）
const fmtQ = (v, d = 1) => (v < 0.05 ? "—" : v >= 100 ? Math.round(v).toLocaleString("ja-JP") : P.pyFixed(v, d)); // 0 は「—」。100 以上は小数を落とす
const fmtS = (v) => (v < 0.005 ? "—" : v >= 10 ? P.pyFixed(v, 1) : P.pyFixed(v, 2));
// ゆめのかけらを持ってくるスキル（2026-11-25 利用者のコメント「トクテイノポケモンにかぎり夢かけの量を4つ目の数値として入れたいかも」、対象は 2026-11-27「夢掛けゲットと強運かな」）：
//  スキル Lv ごとの 1 回の量（出典：nitoyon/pokesleep-tool の src/util/MainSkill.ts。getSkillValue と getSkillSubValue）。
//  ランダムは期待値。きょううんは、かけらが ×1 で出る確率 0.112 と ×5 で出る確率 0.028 を掛けた期待値（0.112 + 0.028 × 5 = 0.252）
const DS_PER = {
  "Dream Shard Magnet S": [240, 340, 480, 670, 920, 1260, 1800, 2500],
  "Dream Shard Magnet S (Aura Sphere)": [240, 340, 480, 670, 920, 1260, 1800, 2500],
  "Dream Shard Magnet S (Random)": [300, 425, 600, 837.5, 1150, 1575, 2250, 2875],
  "Ingredient Draw S (Super Luck)": [500, 720, 1030, 1440, 2000, 2800, 4000].map((x) => x * 0.252),
};
const dsPer = (ctx) => DS_PER[ctx.ind.base.skill]?.[Math.max(1, ctx.lv ?? 1) - 1] ?? null;
// ── おてつだいの面（2026-11-28 backlog 28。見本 docs/mock/28-redesign/ の案 X。設計書「おてつだい（2 枚目の面）」）──
//  上から、個体の頭 → ステータスの帯 → 産量 → 条件 → 育成計画の入口（条件 → 能力値 → 結果の真ん中を見せる。操作は変わる値の下）
const SUN = `<svg class="sun" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><path d="M8 .8v2.4M8 12.8v2.4M.8 8h2.4M12.8 8h2.4M2.9 2.9l1.7 1.7M11.4 11.4l1.7 1.7M2.9 13.1l1.7-1.7M11.4 4.6l1.7-1.7"/></svg>`;
// ステータスの帯（利用者「ステータスはもっとスリム化して産量より上に置きたいな」）：計算レベルと条件での値。計算レベルを選んでいて今より良くなる値に ↑
function statsStrip(id) {
  let d, n = null;
  try { d = loadInd(id)[0].derived(); if (cond(id).lv != null) n = loadInd(id, null)[0].derived(); } catch (e) { return ""; }
  const pct = (r) => `${P.pyFixed(r * 100, 1)}%`, up = (b) => (n && b ? `<span class="up" aria-label="上がる">↑</span>` : "");
  const it = [["おてつだい時間", U._ms(Math.floor(d.help_sec)), n && d.help_sec < n.help_sec - 1e-9], ["最大所持数", `${d.carry}`, n && d.carry > n.carry],
    ["食材確率", pct(d.ing_rate), n && d.ing_rate > n.ing_rate + 1e-9], ["スキル確率", pct(d.skill_rate), n && d.skill_rate > n.skill_rate + 1e-9]];
  return `<div class="slim vals" role="group" aria-label="ステータス">${it.map(([k, v, b], i) => `<span class="val"><small>${k}</small><b data-v="st${i}">${v}${up(b)}</b></span>`).join("")}</div>`; // 値の並び（参考の値。src/ds.css の .vals）
}
// 産量の値の列：きのみ、食材（全種類の合計。利用者「いったん食材数の合計にして、内訳の表示は別で考えた方がスムーズかも」）、スキル、ゆめのかけら（持ってくるスキルだけ）
function yieldCols(id) {
  const c = cond(id), H = helpBands(id, c.lv), p = rows.find((r) => r.p.id === id).p, ctx = skillCtx(id), ds = dsPer(ctx);
  const kinds = Object.entries(H.day.byKind).filter(([, v]) => v >= 0.05).sort((x, y) => y[1] - x[1]).map(([k]) => k);
  const ii = (k, px) => `<img src="${imgUrl(`ing/${k}.webp`)}" alt="${esc(U.INGREDIENT_JA[k] || k)}" width="${px}" height="${px}">`;
  const cols = [
    { k: "b", label: "きのみ", img: ctx.berryIcon(28), v: (h) => h.berry, f: fmtQ },
    { k: "i", label: "食材", img: kinds.length > 1 ? kinds.slice(0, 4).map((k) => ii(k, 22)).join("") : kinds.length ? ii(kinds[0], 28) : `<span class="nimg"></span>`, multi: kinds.length > 1, v: (h) => h.ing, f: fmtQ },
    { k: "s", label: "スキル", img: skillImg(ctx.skillName, 28), v: (h) => h.skill, f: fmtS },
    ...(ds == null ? [] : [{ k: "ds", label: "ゆめのかけら", img: `<img src="${imgUrl(`item/shard.webp`)}" alt="" width="28" height="28">`, v: (h) => h.skill * ds, f: (x) => (x < 0.5 ? "—" : Math.round(x).toLocaleString("ja-JP")) }]),
  ];
  return { H, cols, kinds };
}
// 数の行（稼働のスライダーで差し替える所。data-res）：値（見出しは 2026-11-28 にやめた）。値の下に起床中と睡眠中の割合の 2 色の帯。
//  詳細のある指標（食材、スキル）は押せるボタンで、数と帯の下に「▾」。押すと値の行の下に詳細が開く（2026-11-28 利用者「産量の指標には、それぞれに詳細があること、
//  タップすればそれがわかることをUIで表現したい」「最初は閉じておく」。見本 docs/mock/28-stack/ の 4 回目に「いいね」）。きのみ・ゆめのかけらは今は詳細なし
const CHEV = `<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>`;
function resultCells(id) {
  const { H, cols } = yieldCols(id), h = H[BAND];
  preQ("detail", [...DETAIL_PRE, ...skillPre(id), ...yieldPre(id)]); // 中身だけ置く。「?」は切り替えの右（resultView）
  const cell = (o) => {
    const aw = o.v(H.aw), sl = o.v(H.sl), r = aw + sl > 0 ? aw / (aw + sl) : 0.5, det = o.k === "i" || o.k === "s" ? o.k : null;
    const inner = `<span class="yi${o.multi ? " stk" : ""}">${o.img}</span><b data-v="y${o.k}">${o.f(o.v(h))}</b><span class="split" aria-hidden="true"><i style="flex:${r}"></i><i style="flex:${1 - r}"></i></span>`;
    return det ? `<button type="button" class="yv" data-det="${det}" aria-expanded="${DET === det}" aria-controls="ydet" aria-label="${det === "i" ? "食材の内訳" : "スキルの発動回数"}">${inner}${CHEV}</button>`
      : `<span class="yv" role="group" aria-label="${o.label}">${inner}<span class="nochev"></span></span>`;
  };
  // 見出しは置かない。おてつだいの回数は時間帯の切り替えのボタンの中、「?」は切り替えの右（resultView。2026-11-28 利用者「ここの見出し削除した上で、
  //  産量+起床中睡眠中の切り替え領域の上下の余白を増やし、レイアウトとしての強調度をあげたいな」「お手伝い回数をどこに置くかが課題だろうか」、見本 docs/mock/28-yld/ の「案Cがいいな」）
  return `<div class="yvals" data-band-on="${BAND}" style="--n:${cols.length}">${cols.map(cell).join("")}</div>`;
}
// 2 つの分布（回数 → 確率）を足し合わせる（1 日の発動回数 = 起床中 + 睡眠中）
const distSum = (x, y) => { const o = {}; for (const [i, p] of Object.entries(x)) for (const [j, q] of Object.entries(y)) o[+i + +j] = (o[+i + +j] ?? 0) + p * q; return o; };
// 詳細（data-res2。稼働のスライダーで一緒に差し替える）：
//  高さは中身によらず同じ（2026-11-28 利用者「詳細カードの高さは内容によらず固定したい」「もう少し高さを抑えたい」）：1 行目に見出しと右に入口（または睡眠中のいつのまに育成）、2 行目に中身
//  食材：種類ごとの数。睡眠中はいつのまに育成、起床中は「食材活用 ›」（利用者「起床中であれば食材活用に進むことができる」）。食材が 1 種類の個体も押せる（食材活用の入口がここだけなので）
//  スキル：発動回数の分布を、回数の少ない方から積み上げた帯（回数が多いほど濃い。10% 以上の所に「N回 xx%」）。起床中は「確率分布 ›」（利用者「スキルの詳細から分布に飛べるようにする」）
// 睡眠中のいつのまに育成（食材とスキルのどちらの詳細にも出す。2026-11-28 利用者「これスキルの詳細の方にもほしい」）
const sneakyNote = (z) => { const sat = sneakyAt(z); return `<span class="dnote">${MOON}${sat ? `<b>${sat}</b> から いつのまに育成` : "いつのまに育成にならない"}</span>`; };
function detailBody(id) {
  if (!DET) return "";
  const c = cond(id), { H, kinds } = yieldCols(id), h = H[BAND], aw = BAND === "aw";
  if (DET === "i") {
    const z = sim(id, c.lv, "sleep", c.sleep), sat = sneakyAt(z), ks = kinds.length ? kinds : Object.keys(h.byKind);
    const side = BAND === "sl" ? sneakyNote(z) : aw ? uc5Drill(id) : "";
    return `<div class="ydet b-${BAND}"><div class="gh">食材の内訳${side}</div><div class="dings">${ks.map((k) => `<span><img src="${imgUrl(`ing/${k}.webp`)}" alt="${esc(U.INGREDIENT_JA[k] || k)}" width="24" height="24"><b data-v="dk-${k}">${fmtQ(h.byKind[k] ?? 0)}</b></span>`).join("")}</div></div>`;
  }
  const a = sim(id, c.lv, "awake", c.awake), z = sim(id, c.lv, "sleep", c.sleep);
  const d = BAND === "aw" ? a.skill_dist || {} : BAND === "sl" ? z.skill_dist || {} : distSum(a.skill_dist || {}, z.skill_dist || {});
  const ks = Object.keys(d).map(Number).filter((k) => d[k] >= 0.001).sort((x, y) => x - y), tot = ks.reduce((s2, k) => s2 + d[k], 0) || 1, n = ks.length;
  let acc = 0; const labs = [];
  const segs = ks.map((k, i) => { const p = d[k] / tot; if (p >= 0.1) labs.push(`<span style="left:${((acc + p / 2) * 100).toFixed(1)}%"><b>${k}回</b>${Math.round(p * 100)}%</span>`); acc += p; return `<i style="flex:${p.toFixed(4)};opacity:${(0.3 + 0.7 * (n > 1 ? i / (n - 1) : 1)).toFixed(2)}"></i>`; });
  return `<div class="ydet b-${BAND}"><div class="gh">スキルの発動回数${aw ? `<button class="drill sm" type="button" data-act="skill">確率分布</button>` : BAND === "sl" ? sneakyNote(z) : ""}</div><div class="dsk"><div class="dbar" role="img" aria-label="${ks.filter((k) => d[k] / tot >= 0.1).map((k) => `${k}回 ${Math.round(d[k] / tot * 100)}%`).join("、")}">${segs.join("")}</div><div class="dlab">${labs.join("")}</div></div></div>`;
}
// 計算の前提のうち、スキルに効く行（2026-12-03 backlog 34 周 7 の問い 6。利用者が見本にコメントした文）：
//  1 行目は「<きのみ・食材・ゆめのかけら>は<スキル>の獲得分（…）を含む」、2 行目は「<スキル>は…で計算」（何体に当たるかは書かない。利用者「何体にあたるかは書かなくて良い。
//  きのみ・食材がそのスキル前提で計算されていることは書きたい」）。おてつだいの回数を増やすスキルは「きのみと食材は<スキル>によるおてつだい回数の増加分を含む」
const ING_FACTOR = { "Ingredient Draw S (Super Luck)": 0.86, "Ingredient Draw S (Hyper Cutter)": 1 + 0.1668 }; // calc/js/uc1.js の SKILL_ING_FACTOR（1 回の量に掛けた期待値の係数）
function skillPre(id) {
  const out = [];
  try {
    const ctx = skillCtx(id), en = ctx.ind.base.skill, lb = skillLabel(ctx.skillName), lv = cond(id).lv;
    if (ctx.kind === "ing") {
      const cands = drawCands(id, lv), raw = ctx.per / (ING_FACTOR[en] ?? 1);
      if (cands?.any) out.push(`食材は${lb}の獲得分（食材あたり ${P.pyFixed(ctx.per / cands.any, 1)} 個）を含む`, `${lb}は、すべての食材を入手済みと仮定して計算`); // 2026-12-03 利用者「食材ゲットSは、すべての食材を入手済みと仮定して計算」
      else if (Array.isArray(cands)) out.push(`食材は${lb}の獲得分（${en === "Ingredient Draw S (Super Luck)" ? "86% で" : ""}食材あたり ${P.pyG(Math.round(raw))} 個）を含む`); // 候補の割り方は書かない（利用者「削除。ほかも書いてないので」）
      if (en === "Ingredient Draw S (Hyper Cutter)") out.push(`${lb}は大成功（${P.pyG(Math.round((ING_FACTOR[en] - 1) * 10000) / 100)}% で 2 倍）込で計算`); // 2026-12-03 利用者「かいりぎばさみ（クチートのスキル）における大成功って考慮できてる？」
      if (en === "Ingredient Draw S (Super Luck)") { const n = Math.round(dsPer(ctx) / 0.252); out.push(`ゆめのかけらは${lb}の獲得分（11.2% で ${n.toLocaleString("ja-JP")} 個、2.8% で ${(n * 5).toLocaleString("ja-JP")} 個）を含む`); }
    } else if (ctx.kind === "berry") {
      const g = U.skillGreat(ctx.skillName);
      out.push(`きのみは${lb}の獲得分（${P.pyG(ctx.per)} 個）を含む`);
      out.push(/Draco Meteor/.test(en) ? `${lb}は自身とラティアスの 2 体で計算` : g ? `${lb}は大成功（${P.pyG(g.rate * 100)}% で ${g.mult} 倍、1 日 1 回まで）込で計算` : `${lb}は自身 1 体で計算`);
    }
    if (extraHelps(id, lv) > 0) {
      out.push(`きのみと食材は${lb}によるおてつだい回数の増加分を含む`);
      if (D5.skillKind(en) === "boost") out.push(`${lb}は同じタイプ 3 体で計算`);
    }
  } catch (e) { /* スキルが引けなければ書かない */ }
  return out;
}
// 稼働のスライダーや条件を変えたら、数の所（値と詳細）だけを差し替える（ボタンとスライダーは描き直さない）
function patchResult(id) {
  const v = $("detail").querySelector("[data-res]"); if (v) v.innerHTML = resultCells(id);
  const s = $("detail").querySelector("[data-res2]"); if (s) s.innerHTML = detailBody(id);
  const c = cond(id), hc = { aw: sim(id, c.lv, "awake", c.awake).helps, sl: sim(id, c.lv, "sleep", c.sleep).helps }; // 切り替えのボタンの中のおてつだいの回数
  for (const b of ["aw", "sl"]) { const e = $("detail").querySelector(`[data-v="hp${b}"]`); if (e) e.textContent = `${hc[b]}回`; }
}
const sech = (t, right = "") => `<div class="sh sech"><h3>${t}</h3>${right ? `<span class="end">${right}</span>` : ""}</div>`; // section の見出し（src/ds.css の .sh）
function resultView(p) {
  const id = p.id;
  // 詳細は値の行のすぐ下（2026-11-28。前の「起床中の分析」の行と睡眠の様子の行は、詳細の中に入れて無くした）。開け閉めは 60-render.js の keepMotion が高さを動かす（data-h）
  const c = cond(id), a = sim(id, c.lv, "awake", c.awake), z = sim(id, c.lv, "sleep", c.sleep), hc = { aw: a.helps, sl: z.helps };
  const q = `<button class="qb" type="button" data-pre="detail" aria-haspopup="dialog" aria-expanded="false" aria-label="計算の前提"></button>`; // 中身は resultCells が PRE.detail に置く
  return `<section class="yld" aria-label="産量"><div data-res>${resultCells(id)}</div>
    <div class="ydetw" id="ydet" data-h="ydet" data-res2>${detailBody(id)}</div>
    <div class="ybw"><div class="ybands" role="group" aria-label="時間帯">${[["aw", "起床中"], ["sl", "睡眠中"]].map(([b, l]) => `<button type="button" class="chc" data-band="${b}" aria-pressed="${BAND === b}">${b === "aw" ? SUN : MOON}${l} <small data-v="hp${b}">${hc[b]}回</small></button>`).join("")}</div>${PRE.detail?.length ? q : ""}</div></section>`;
}
// 計算レベルの選び方：育成計画の道（長さはアメの数、塗りは手持ちのアメ、点の下にそこまでのアメの数）の点を押す
//  （2026-11-28 利用者「レベルを選ぶUI、育成計画の方に統一したいんだよな」、見本 docs/mock/28-road/ の 2 案に「アメの数もありで」）。
//  せいかくが未登録などで道が組めない個体だけ、区切りのボタン
function lvPick(p, lvs, ok) {
  const c = cond(p.id);
  if (p.nature) { try { return `<div class="lvroad">${levelRoad(p, { view: c.lv, pick: true }).graph}</div>`; } catch (e) { /* 道が組めなければ区切りのボタン */ } }
  return `<div class="lvrow"><span class="seg2" role="radiogroup" aria-label="計算レベル">${lvs.map(([t, l]) => `<button type="button" role="radio" class="${c.lv === t ? "on" : ""}" data-clv="${t ?? ""}" aria-checked="${c.lv === t}"${t != null && !ok(t) ? " disabled" : ""}>${l}</button>`).join("")}</span></div>`;
}
// シミュレーション設定（2026-11-28 利用者「計算の条件」→「シミュレーション設定」、組は「育成」「環境・イベント」、稼働は「稼働時間」、
//  「眠った時間は育成家庭のほうかな」。説明のページ docs/mock/28-ds/ に「ds の方はおっけー」）：計算レベルの道、育成計画の入口、組の見出しで分けた chip の組、稼働時間の 1 行。
//  札は計算レベルを上げても自動で入らない（2026-11-28 利用者「自動では上がらないようにして」）
// 条件の組（デザインシステムの「条件の組」。2026-12-04 backlog 34 周 9。利用者「一旦これ 採用で」「これやってみようか。育成 -> 育成ブーストにして、各種 chip からはブーストを抜きたい」
//  「これやるなら 見出し列の横幅は統一したいね」「戻す アイコンは Reset Settings で」）：組の名前を左の列（「育成ブースト」「環境」「稼働時間」）に置き、組の見出しの行と「既定に戻す」の文字のボタンをやめた。
//  値の基準は中立（オフ、なし、今の値、計算の既定の時間）の 1 つ。開いたときの値は面が決める（一覧から開けば中立、選抜から開けば選抜から引き継いだ値）。
//  仮定の印（.chg）は中立と違う値に付け、戻すアイコン（.creset）は中立に戻す（中立のままなら押せない）。開いたときから仮定を置く面（選抜）は開いたときから印が付き、戻すアイコンも押せる
const simIsDef = (id) => { const c = cond(id), d = simNeutral(); return !CAMP && !SNEAKY && SPD === 1 && Object.keys(d).every((k) => k === "evo" ? !c.fevo || c[k] === d[k] : c[k] === d[k]); }; // 進化の行き先は進化させるときだけ見る
// おてつだいの戻すアイコンが押せないか：見えている方（シミュレーションかレベリング）の条件が中立か
const detIsDef = (id) => (LVSEC === "lv" ? lvIsDef(id) : simIsDef(id));
// 条件の部品（シミュレーション設定（condView）と比較の条件（35-cand.js の candSimView）が同じ HTML を使う。受け口の data-* は引数で渡す。2026-11-29 backlog 33 の段 6）
// dropdown chip の選ぶ画面は、端末の選ぶ画面の代わりにテンプレートの部品（src/lib/dropdown.js）が出す（2026-12-02 利用者「android がダサすぎた」「おけ」。
//  選ぶと select の change が出るので、受け口はそのまま。ページ全体の chip を受け持つ
import { dropdownChip } from "./lib/dropdown.js";
dropdownChip(document.body);
//  simEvo：進化の dropdown chip（attr は select の受け口、opts は [値, 名前]、cur は選んでいる値、shown は chip に出す値、chg は中立（なし）と違うか）
const simEvo = (attr, opts, cur, shown, chg = false) => `<label class="tchip sel${chg ? " chg" : ""}">進化${stk("sv", shown, opts.map(([, l]) => (l.startsWith("なし") ? "なし" : l)))}<select ${attr} aria-label="進化">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
//  進化の先が無い個体の、押せない進化の chip（値は「なし」）
const simEvoNone = (why) => `<span class="tchip sel" aria-disabled="true" aria-label="進化（なし。${esc(why)}）">進化<b class="sv">なし</b></span>`;
//  simSlept：眠った時間の dropdown chip（chip の値は「なし」か時間。p を渡すと選ぶ画面の「なし」にその個体の今の数を添える。dis(v) が真の選び肢は押せない）
const simSlept = (attr, cur, p, dis) => `<label class="tchip sel${cur !== "now" ? " chg" : ""}">眠った時間${stk("sv", pmSleepL(cur), PM_SLEEPS.map((v) => pmSleepL(v)))}<select ${attr} aria-label="一緒に眠った時間">${PM_SLEEPS.map((v) => `<option value="${v}"${String(cur) === String(v) ? " selected" : ""}${dis?.(v) ? " disabled" : ""}>${pmSleepL(v, p)}</option>`).join("")}</select></label>`;
//  simSpd：おてつだいスピードダウンの dropdown chip（アプリ全体で 1 つ。attr は select の受け口）
const simSpd = (attr) => `<label class="tchip sel${SPD !== 1 ? " chg" : ""}">おてつだいスピードダウン${stk("sv", spdL(SPD), SPDS.map(spdL))}<select ${attr} aria-label="おてつだいスピードダウン">${SPDS.map((v) => `<option value="${v}"${v === SPD ? " selected" : ""}>${spdL(v)}</option>`).join("")}</select></label>`;
// 稼働時間の slider の今の値を書き、計算の既定の時間（中立）と違うときは、行の名前と値を藍の文字にする（デザインシステムの slider の仮定の印 .chg）。
//  名前は条件の組の左の列（.cl）か、行の中の名前（.pl）
const wkOut = (o, v, d) => {
  if (!o) return; const on = d != null && v !== d; o.textContent = hm(v); o.classList.toggle("chg", on);
  const w = o.closest(".ywork"); (w?.querySelector(".pl") ?? (w?.previousElementSibling?.classList.contains("cl") ? w.previousElementSibling : null))?.classList.toggle("chg", on);
  // 戻すアイコンの押せる・押せないも合わせる（slider は面を描き直さないので。2026-12-04 周 9 の見直し）
  const r1 = $("detail").querySelector(".creset"); if (r1 && current != null) r1.disabled = detIsDef(current);
  const r2 = $("cand").querySelector(".creset"); if (r2 && candFam) r2.disabled = candIsDef();
};
//  simWork：稼働時間の行（条件の組の 1 行。左の列に名前。band が day なら 2 つの時間を文字で、起床中・睡眠中ならその 1 本の slider。key は slider の受け口の属性の名前）。
//   印は計算の既定の時間（U.DEFAULTS）と比べる
const simWork = (band, aw, sl, key) => {
  if (band === "day") { // 1日：2 つの時間を文字で。中立と違う時間の値と、行の名前に印
    const a1 = aw !== U.DEFAULTS.awake_min, s1 = sl !== U.DEFAULTS.sleep_min, c = (x) => (x ? ' class="chg"' : "");
    return `<span class="cl row${a1 || s1 ? " chg" : ""}">稼働</span><div class="ywork"><span class="wt"><span>${SUN}起床中 <b${c(a1)}>${hm(aw)}</b></span><span>${MOON}睡眠中 <b${c(s1)}>${hm(sl)}</b></span></span></div>`;
  }
  const s = band === "sl", v = s ? sl : aw, on = v !== (s ? U.DEFAULTS.sleep_min : U.DEFAULTS.awake_min);
  return `<span class="cl row${on ? " chg" : ""}">稼働</span><label class="ywork slider"><input type="range" min="60" max="${s ? 720 : 1080}" step="30" value="${v}" ${key}="${s ? "sl" : "aw"}" aria-label="${s ? "睡眠中" : "起床中"}の稼働時間"><output${on ? ' class="chg"' : ""}>${hm(v)}</output></label>`;
};
//  simCond：条件の組。grow は「育成ブースト」の chip、env は「環境」の chip（いいキャンプチケット、常時いつのまに育成、おてつだいスピードダウンの受け口の属性）、
//   work は稼働時間の行、reset は戻すアイコンの受け口、def は開いたときのままか（戻すアイコンを押せない形に）
// 戻すアイコン（仮定をすべて外す）。おてつだいは section の見出しの右端、選抜は環境の行の右端
const resetBtn = (attr, def) => `<button type="button" class="creset" ${attr} aria-label="仮定をすべて外す"${def ? " disabled" : ""}></button>`;
const simCond = ({ grow, camp, sneaky, spd, work, reset, def }) => `<div class="cgrid">
    <span class="cl">育成<br>ﾌﾞｰｽﾄ</span><div class="tchips" role="group" aria-label="育成ブースト">${grow}</div>
    <span class="cl">環境</span><div class="tchips" role="group" aria-label="環境"><button type="button" class="tchip${CAMP ? " chg" : ""}" ${camp} aria-pressed="${CAMP}">いいキャンプチケット</button><button type="button" class="tchip${SNEAKY ? " chg" : ""}" ${sneaky} aria-pressed="${SNEAKY}">常時いつのまに育成</button>${simSpd(spd)}${reset ? resetBtn(reset, def) : ""}</div>
    ${work}</div>`;
function condView(p) {
  const id = p.id, c = cond(id);
  const onOf = (x, k) => !!x[k];
  const ok = (t) => { try { loadInd(id, t); return true; } catch (e) { return false; } };
  const lvs = [[null, "今"], ...goalsOf(p).map((t) => [t, `${t}`])];
  const seed = (k2, l) => { const room = seedRoom(id, k2); return `<button type="button" class="tchip${room && seedOn(id, k2) ? " chg" : ""}" data-seed="${k2}" aria-pressed="${room && seedOn(id, k2)}"${room ? "" : ` disabled aria-label="${l}（使う余地なし）"`}>${l}</button>`; }; // 使う余地が無いときは押せない chip（グレーアウト）
  const mint = p.mint_used ? `<button type="button" class="tchip" data-mint aria-pressed="true" disabled aria-label="真っ白ミント（使用済み）">真っ白ミント</button>` : `<button type="button" class="tchip${c.mint ? " chg" : ""}" data-mint aria-pressed="${!!c.mint}">真っ白ミント</button>`;
  const slept = simSlept("data-slept", c.slept, p, (v) => sleptFloor(v, p) !== v); // 今より少ない時間は選べない（減らす計算はしない。利用者「睡眠時間を減らす操作も合わせて」）
  // 稼働時間：選んでいる時間帯の 1 本だけ（2026-11-28 利用者「設定に移す」「選んでる時間の一本だけ」）。1 日のときは 2 つの時間を文字で
  const work = simWork(BAND, c.awake, c.sleep, "data-k");
  // シミュレーション設定とレベリングの切り替え（2026-11-28 利用者「育成計画ペインを削除してレベリングというセクションに変更、このセクションをシミュレーション設定のセクションと
  //  切り替えられるようにする案」「初期値がシミュレーション設定、ボタン操作で切り替える形であれば、考えに背かない気がしてる」、見本 docs/mock/28-lv/）：計算レベルの道は共通で、その下が替わる。
  //  切り替えは見出しのすぐ右のアイコンボタン（swap_horiz の形。利用者「segmented じゃなくトグルアイコンにして」「切り替えアイコンは見出しのすぐ右にしたい」
  //  「左右方向の矢印が縦に並ぶアイコンあったよね」）。押すと見出しが替わる（利用者「切り替え前はレベリングっていう見出しも見えなくて良い」）。中身は 1 枚の card（利用者「カードで囲ったほうが良さそうだな」）
  const lv = LVSEC === "lv";
  const tg = `<button type="button" class="lvtg" data-lvsec="${lv ? "sim" : "lv"}" aria-label="${lv ? "シミュレーションに切り替える" : "レベリングに切り替える"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z"/></svg></button>`;
  // 2 つの中身は同じ所に重ねて置き、カードの高さは見えている方で決まる（隠れた方は高さ 0。2026-12-04 周 9。前は高い方に固定）。切り替えは横に滑らせ、高さも一緒に動かす（70-actions.js）
  //  （2026-11-28 利用者「アニメーション、内容が横方向にスライドしてくるやつにできないかな」「高さが変わることでカクついて見える」）
  const g = growthView(p), gi = g.indexOf('<div class="rcard pcard">');
  const lvBody = gi < 0 ? (g || `<p class="note">この個体はレベリングの計算ができません</p>`) : `<div class="lvbody pcard">${g.slice(gi + 25, g.lastIndexOf("</div>"))}</div>`;
  // 進化：選抜と同じ dropdown chip（行き先と「進化させない」。2026-11-28 利用者「お手伝い側の進化ブーストは選抜に揃えたほうがいいかも」。前は filter chip「進化ブースト」）。
  //  値は cond の fevo（進化させるか）と evo（行き先）。進化しない・最終進化の個体は押せない形で今の種族
  const ge = growthEvo(p), evOf = (x) => (onOf(x, "fevo") ? (x.evo ?? ge.def) : p.species_ja), evNow = evOf(c);
  //  中立は「なし」（進化させない）。進化の先が無い個体は押せない「進化 なし」（2026-12-04 周 9。前は今の種族の名前）
  const evo = ge.opts ? simEvo("data-gevo", ge.opts, evNow, evNow === p.species_ja ? "なし" : evNow, evNow !== p.species_ja) : simEvoNone("この先の進化が無く、進化を戻す計算はしない"); // 押せない形で薄く（2026-11-29 利用者「進化を戻す操作ってサポート外なんだっけ？」「できないでいくならちゃんとUI表示したい」）
  const simBody = simCond({ grow: `${evo}${seed("silver", "銀種")}${seed("gold", "金種")}${mint}${slept}`, camp: 'data-act="camp"', sneaky: 'data-act="sneaky"', spd: "data-spd", work });
  const pane = (k, html) => `<div class="lvp" data-lvp="${k}"${(k === "lv") === lv ? "" : " inert"}>${html}</div>`;
  return `<section class="cnd" aria-label="${lv ? "レベリング" : "シミュレーション"}">${sech(`<span class="lvt"><span${lv ? ' aria-hidden="true"' : ""}>シミュレーション</span><span${lv ? "" : ' aria-hidden="true"'}>レベリング</span></span>${tg}${lv ? preQ("growth", PRE.growth || []) : ""}`, resetBtn('data-act="sim-reset"', detIsDef(id)))}<div class="ccard">${lvPick(p, lvs, ok)}<div class="lvsw">${pane("sim", simBody)}${pane("lv", lvBody)}</div></div></section>`;
}
// 計算の前提（「?」）：持ってくるものに足し込んだ理屈のうち、この個体に効いているものだけ（レビュー。利用者「知らない理論で情報を集約されても嬉しくない」ので、数には印を付けず「?」で引ける所だけ）
function yieldPre(id) {
  // 確率分布と比較の面に共通の前提は、ここ（おてつだい）に書く（2026-11-28 利用者「不発を数えないのはむしろお手伝いに書くべきじゃない？」）。文は 2026-12-03 見本のコメントの形
  const out = ["スキル天井込で計算", "起床中は常にげんき 81 以上を維持する仮定で計算", "睡眠中はげんき 100 から減る仮定で計算"];
  if (!SNEAKY) out.push("起床中はおてつだいの度に回収する仮定で計算"); // 真っ白ミントは chip（使用済みは押せない chip）に出ているので書かない
  return out;
}
