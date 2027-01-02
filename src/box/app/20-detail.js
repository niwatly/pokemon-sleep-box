// ボックス 20-detail.js：2 枚目のおてつだい（計算の覚え、起床中と睡眠中の札、おてつだい能力）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える
// 起床中は simulate、睡眠中は sleepMean（所持数は平均のペースで増える）で出す。結果は (個体, 計算レベル, キャンチケ, 起床中か睡眠中か, 分) で 1 つに決まるので、Map に覚えて
// おてつだいの札（uc1Values）、1日のおてつだい（helpDay）、確率分布（distAt）で使い回す。条件が変われば鍵が変わるので
// 消さなくてよく、個体のデータを読み直したとき（clearMemos）だけ消す
// スキル回数の分布（dist）は確率分布の面だけが使うので、そこだけ dist で頼む（作ると重い）。大成功のあるスキル（skillGreat）の起床中は
// 大成功の確率（greatProb）を分布から出すので、いつも作る
const simMemo = new Map();
function sim(id, lv, mode, min, dist = false) {
  const key = `${dist ? "d|" : ""}${id}|${lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${mode}|${min}`;
  if (!simMemo.has(key)) {
    const [ind] = loadInd(id, lv);
    if (mode === "sleep" && !dist) { simMemo.set(key, U.sleepMean(ind, min * 60, U.DEFAULTS.sleep_energy, { sneaky: SNEAKY })); return simMemo.get(key); }
    const vt = U.versatileTarget(ind.main_skill), o = { sneaky: SNEAKY, dist: dist || !!U.skillGreat(vt ? `オールマイティー（${vt}）` : ind.main_skill.name) };
    simMemo.set(key, U.simulate(ind, mode, min * 60, null, mode === "awake" ? undefined : U.DEFAULTS.sleep_energy, o));
  }
  return simMemo.get(key);
}

// 睡眠中の食材の札の下の注記：満杯になる時刻から、いつのまに育成になる。
// 時刻は sleepMean の full_sec（所持数が平均のペースで増えて満杯になる時刻）。
// 起床中には出さない（起床中はすぐ回収する前提で、満杯にならない）。
// 稼働のスライダーを動かしても睡眠中のカードの高さが変わらないよう、いちばん長い睡眠（12h）で満杯になる個体は、満杯にならない間も 1 行分を取っておく（中は見せない）
// いつのまに育成になる時刻（睡眠の結果 a から。区間の中で満杯にならなければ null）
const sneakyAt = (a) => (a.full_sec != null ? hm(a.full_sec / 60) : null);
// 睡眠の印（三日月）。睡眠の結果から出す値に付け、時間帯の選び方によらず睡眠のことだと分かるようにする
const MOON = `<svg class="moon" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.6 1.2A7 7 0 1 0 14.8 11 5.6 5.6 0 0 1 10.6 1.2z"/></svg>`;

function skillCtx(id) {
  const [ind] = loadInd(id);
  const ms = ind.main_skill, vt = U.versatileTarget(ms);
  const skillName = vt ? `オールマイティー（${vt}）` : ms.name;
  const [kind, per] = U.skillItems(skillName, ms.level);
  const ingKeys = [...new Set(ind.ingredients.filter((g) => g.key && ind.level >= g.slot_level).map((g) => g.key))];
  const spJa = ind.base?.name_ja ?? rows.find((r) => r.p.id === id).p.species_ja;
  return { ind, kind, per, skillName, lv: ms.level, ingKeys, berryIcon: (px) => berryImg({ species_ja: spJa }, px), berryName: EN.BERRY_JA[SP_BY[spJa]?.type] ?? "きのみ" }; // 進化でタイプが変われば、進化後のきのみ
}

// ── おてつだい結果──
//  1 枚のカードに、選んだ時間帯（1 日｜起床中｜睡眠中）に持ってくるもの：きのみ・食材・スキルの 3 つの枠。食材は 1 つの枠に、一番多いものを 1 行目に大きく、
//  ほかを 2 行目に 2 列で小さく。スキルで持ってくる分は実際のきのみと食材に足し込んである
//  数の下の名前は付けない。
//  条件（時間帯、稼働、いいキャンプチケット、銀種ブースト・金種ブースト、眠った時間）はカードの下
const fmtE = (v) => (v < 0.5 ? "—" : Math.round(v).toLocaleString("ja-JP")); // エナジー（整数）。0 は「—」
const fmtQ = (v, d = 1) => (v < 0.05 ? "—" : v >= 100 ? Math.round(v).toLocaleString("ja-JP") : P.pyFixed(v, d)); // 0 は「—」。100 以上は小数を落とす
const fmtS = (v) => (v < 0.005 ? "—" : v >= 10 ? P.pyFixed(v, 1) : P.pyFixed(v, 2));
// ── おてつだいの面──
//  上から、個体の頭 → ステータスの帯 → 産量 → 条件 → 育成計画の入口（条件 → 能力値 → 結果の真ん中を見せる。操作は変わる値の下）
const SUN = `<svg class="sun" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><path d="M8 .8v2.4M8 12.8v2.4M.8 8h2.4M12.8 8h2.4M2.9 2.9l1.7 1.7M11.4 11.4l1.7 1.7M2.9 13.1l1.7-1.7M11.4 4.6l1.7-1.7"/></svg>`;
// ステータスの帯：計算レベルと条件での値。計算レベルを選んでいて今より良くなる値に ↑
function statsStrip(id) {
  let d, n = null;
  try { d = loadInd(id)[0].derived(); if (cond(id).lv != null) n = loadInd(id, null)[0].derived(); } catch (e) { return ""; }
  const pct = (r) => `${P.pyFixed(r * 100, 1)}%`, up = (b) => (n && b ? `<span class="up" aria-label="上がる">↑</span>` : "");
  const it = [["おてつだい時間", U._ms(Math.floor(d.help_sec)), n && d.help_sec < n.help_sec - 1e-9], ["最大所持数", `${d.carry}`, n && d.carry > n.carry],
    ["食材確率", pct(d.ing_rate), n && d.ing_rate > n.ing_rate + 1e-9], ["スキル確率", pct(d.skill_rate), n && d.skill_rate > n.skill_rate + 1e-9]];
  return `<div class="slim vals" role="group" aria-label="ステータス">${it.map(([k, v, b], i) => `<span class="val"><small>${k}</small><b data-v="st${i}">${v}${up(b)}</b></span>`).join("")}</div>`; // 値の並び（参考の値。src/ds.css の .vals）
}
// 産量の値の列：きのみ、食材、スキル（いつも 3 枠）。
//  ゆめのかけらは、スキルの枠の内訳の行に入る
function yieldCols(id) {
  const c = cond(id), H = helpBands(id, c.lv), ctx = skillCtx(id), [ind] = loadInd(id);
  const kinds = Object.entries(H.day.byKind).filter(([, v]) => v >= 0.05).sort((x, y) => y[1] - x[1]).map(([k]) => k);
  const ii = (k, px) => `<img src="${imgUrl(`ing/${k}.webp`)}" alt="${esc(U.INGREDIENT_JA[k] || k)}" width="${px}" height="${px}">`;
  // スキルの分が入る枠は、丸の中にスキルの絵も寄せる（食材が 2 種類以上のときと同じ置き方。きのみ＋スキル、食材＋スキル）
  const feed = skillFeeds(ind), sk16 = skillImg(ctx.skillName, 16);
  const bImg = feed.b && sk16 ? ctx.berryIcon(16) + sk16 : ctx.berryIcon(28);
  const iKs = kinds.slice(0, feed.i && sk16 ? 3 : 4), iN = iKs.length + (feed.i && sk16 ? 1 : 0);
  const iImg = iN > 1 ? iKs.map((k) => ii(k, 16)).join("") + (feed.i && sk16 ? sk16 : "") : kinds.length ? ii(kinds[0], 28) : `<span class="nimg"></span>`;
  const cols = [
    { k: "b", label: "きのみのエナジー", img: bImg, multi: feed.b && sk16 ? 2 : 0, v: (h) => yieldVal(h, "b", ind), f: fmtE }, // きのみとスキルのエナジー（22-rating.js）
    { k: "i", label: "食材のエナジー", img: iImg, multi: iN, v: (h) => yieldVal(h, "i", ind), f: fmtE }, // 食材のエナジー
    { k: "s", label: "スキルの発動回数", img: skillImg(ctx.skillName, 28), v: (h) => h.skill, f: fmtS },
  ];
  return { H, cols, kinds, ind, ctx };
}
// 数の行（稼働のスライダーで差し替える所。data-res）：絵、値、順位。どの枠も押せるボタンで、押すと値の行の下に内訳が開く
// 枠の絵：丸の周りの輪は一周閉じ、同じ種族の中の順位が良いほど「良い」の色に濃くする（色は 22-rating.js が枠の --lv に書く。計算が済むまでは線の色）。
//  起床中と睡眠中の割合は、内訳を開いているとき時間帯の切り替えのボタンの中（bandEm）に出す。食材が 2 種類以上なら、絵を小さくして丸の中に寄せる（multi は種類の数、最大 4）
const RING_R = 22.5;
function yRing(img, multi = 0, pie = "") {
  return `<span class="yring"><svg viewBox="0 0 50 50" width="50" height="50" aria-hidden="true"><circle class="rk" cx="25" cy="25" r="${RING_R}"/></svg>`
    + `<span class="yi${multi > 1 ? ` m${multi}` : ""}">${img}</span>${pie}<span class="yst" aria-hidden="true"><i></i><i></i><i></i><i></i></span></span>`;
}
// 開いている枠の、起床中と睡眠中の割合（%。起床中の分）。時間帯の切り替えのボタンの中に出す（detBandPct）
function bandPct(o, H) {
  const aw = o.v(H.aw), sl = o.v(H.sl);
  return Math.round((aw + sl > 0 ? aw / (aw + sl) : 0.5) * 100);
}
// 内訳を開いていれば、その枠の割合（{ aw, sl }。%）。閉じていれば null
function detBandPct(id) {
  if (!DET) return null;
  const { H, cols } = yieldCols(id), col = cols.find((o) => o.k === DET);
  if (!col) return null;
  const pa = bandPct(col, H);
  return { aw: pa, sl: 100 - pa };
}
// 開いた枠の評価の 1 行（円グラフの上）：小さな順位の輪、%ile、「○体に 1 体」（比べる相手は「?」の前提に書く）
function yRate(id, k) {
  const t = rankTop(id, k);
  if (t == null) return "";
  const pct = rankPct(t), odds = pct < 50 ? "下位 50%" : `${Math.round(100 / Math.max(t, 0.01)).toLocaleString("ja-JP")} 体に 1 体`;
  return `<span class="yrp">${rankText(pct)}</span><span class="yro">${odds}</span>`;
}
// 評価の 1 行の文字の末尾に付ける › と「?」。枠のボタンの中にはボタンを置けないので、見えない同じ文字を枠の外に重ねて末尾の位置を決める。
//  文字と › は個体分析（24-analysis.js）への入口で、順位が出ているときだけ置く
const rankQ = (id, k) => { const r = yRate(id, k); return `<div class="yrq">${r ? `<button class="drill sm" type="button" data-act="rank" aria-label="個体分析"><span class="yrate" aria-hidden="true">${r}</span></button>` : ""}<button class="qb" type="button" data-pre="rank" aria-haspopup="dialog" aria-expanded="false" aria-label="順位について"></button></div>`; };
function resultCells(id) {
  const { H, cols, ind, ctx, kinds } = yieldCols(id), h = H[BAND];
  // 「?」の中身（25-premise.js）。計算の前提は時間帯の切り替えの右、順位についてはこの枠の並びの中の、開いた枠の %ile の行の文字の末尾に置く
  PRE.detail = () => detailPre(id); PRE.rank = () => rankPre(id);
  const n = cols.length, open = cols.findIndex((o) => o.k === DET);
  const cell = (o, i) => {
    // 丸と輪の箱（.yring）の中に円グラフ（.ypw）も置き、開くと箱が大きくなって円グラフに替わる（動きは yvalsAnim）
    const pie = framePie(id, o.k, h, ind, ctx, kinds);
    // 開いた枠は、円グラフの上に評価の 1 行、下に凡例。同じ種族の中の順位（22-rating.js）
    const inner = `<span class="yrt"><span class="yrate" data-rate="${o.k}">${yRate(id, o.k)}</span></span>${yRing(o.img, o.multi, `<span class="ypw">${pie}</span>`)}<b data-v="y${o.k}">${o.f(o.v(h))}</b>${rankCell(id, o.k)}`;
    const lv = rankLv(id, o.k); // 順位の濃さときらめき（22-rating.js）
    const [bx, by] = open >= 0 && i !== open ? yRingPos(yAngle(i, open)).map(Math.round) : [0, 0]; // 開いているときの奥の枠の置き場
    return `<button type="button" class="yv${rankHi(id, o.k) ? " hi" : ""}${rankTop9(id, o.k) ? " top" : ""}" style="--x:${bx}px;--y:${by}px;${lv ? `--lv:${lv}` : ""}" data-i="${i}" data-label="${o.label}" data-det="${o.k}" aria-expanded="${DET === o.k}" aria-label="${yvName(id, o.k, o.label, o.f(o.v(h)))}">${inner}</button>`;
  };
  // 見出しは置かない。おてつだいの回数は時間帯の切り替えのボタンの中、「?」は切り替えの右
  //  開いた枠の右の入口（「食材活用 ›」など）は、図の右下に置く（detSide）
  const side = open >= 0 ? detSide(id) : "";
  return `<div class="yvals${open >= 0 ? " yspin" : ""}" data-band-on="${BAND}" data-n="${n}" style="--n:${n}">${cols.map(cell).join("")}${open >= 0 ? rankQ(id, DET) : ""}${side ? `<div class="yside${(BAND === "aw" && DET === "i") || DET === "s" ? " ymid" : ""}">${side}</div>` : ""}</div>`;
}
// 睡眠中のいつのまに育成
const sneakyNote = (z) => { const sat = sneakyAt(z); return `<span class="dnote">${MOON}<span class="dnt">${sat ? `<b>${sat}</b> から いつのまに育成` : "いつのまに育成にならない"}</span></span>`; };
const fmtFx = (v) => (Math.abs(v) < 0.05 ? "—" : Math.abs(v) >= 100 ? Math.round(v).toLocaleString("ja-JP") : P.pyFixed(v, 1));
// 開いた枠の入口：スキルはどの時間帯でも「確率分布 ›」、起床中の食材は「食材活用 ›」（どちらも円の真ん中の値の下）。睡眠中のきのみと食材はいつのまに育成（図の右下）
function detSide(id) {
  if (DET === "s") return `<button class="drill sm" type="button" data-act="skill">確率分布</button>`; // スキルはどの時間帯でも（確率分布の面は起床中のグラフと睡眠中の値）
  if (BAND === "aw") return DET === "i" ? uc5Drill(id) : "";
  if (BAND !== "sl") return "";
  const c = cond(id);
  return sneakyNote(sim(id, c.lv, "sleep", c.sleep));
}
// 稼働のスライダーや条件を変えたら、数の所（値と詳細）だけを差し替える（ボタンとスライダーは描き直さない）
//  差し替えは時間帯の切り替えと同じ morph（60-render.js）で通す。順位の計算が済んだときもここで描き直す
function patchResult(id) {
  const v = $("detail").querySelector("[data-res]"); if (v) morph(v, resultCells(id));
  const c = cond(id), hc = { aw: sim(id, c.lv, "awake", c.awake).helps, sl: sim(id, c.lv, "sleep", c.sleep).helps }; // 切り替えのボタンの中のおてつだいの回数
  const sp = detBandPct(id); // 開いている枠の割合
  for (const b of ["aw", "sl"]) { const e = $("detail").querySelector(`[data-v="hp${b}"]`); if (e) e.textContent = `${hc[b]}回`; const m = $("detail").querySelector(`[data-v="hs${b}"]`); if (m && sp) m.textContent = `${sp[b]}%`; }
  kiraCheck(); // 99.9 %ile が出たら光と星（23-kira.js）
}
const sech = (t, right = "") => `<div class="sh sech"><h3>${t}</h3>${right ? `<span class="end">${right}</span>` : ""}</div>`; // section の見出し（src/ds.css の .sh）
function resultView(p) {
  const id = p.id;
  const c = cond(id), a = sim(id, c.lv, "awake", c.awake), z = sim(id, c.lv, "sleep", c.sleep), hc = { aw: a.helps, sl: z.helps };
  const q = `<button class="qb" type="button" data-pre="detail" aria-haspopup="dialog" aria-expanded="false" aria-label="計算の前提"></button>`; // 中身は resultCells が PRE.detail に置く
  return `<section class="yld" aria-label="産量"><div data-res>${resultCells(id)}</div>
    <div class="ybw"><div class="ybands" role="group" aria-label="時間帯">${[["aw", "起床中"], ["sl", "睡眠中"]].map(([b, l]) => `<button type="button" class="chc" data-band="${b}" aria-pressed="${BAND === b}">${b === "aw" ? SUN : MOON}${l} <small data-v="hp${b}">${hc[b]}回</small>${bandEm(id, b)}</button>`).join("")}</div>${q}</div></section>`;
}
// 時間帯の切り替えのボタンの中の、開いている枠の割合（内訳を閉じていれば出さない）
const bandEm = (id, b) => { const s = detBandPct(id); return s ? `<em class="bpc" data-v="hs${b}">${s[b]}%</em>` : ""; };
// 計算レベルの選び方：育成計画の道（長さはアメの数、塗りは手持ちのアメ、点の下にそこまでのアメの数）の点を押す
//  //  せいかくが未登録などで道が組めない個体だけ、区切りのボタン
function lvPick(p, lvs, ok) {
  const c = cond(p.id);
  if (p.nature) { try { return `<div class="lvroad">${levelRoad(p, { view: c.lv, pick: true }).graph}</div>`; } catch (e) { /* 道が組めなければ区切りのボタン */ } }
  return `<div class="lvrow"><span class="seg2" role="radiogroup" aria-label="計算レベル">${lvs.map(([t, l]) => `<button type="button" role="radio" class="${c.lv === t ? "on" : ""}" data-clv="${t ?? ""}" aria-checked="${c.lv === t}"${t != null && !ok(t) ? " disabled" : ""}>${l}</button>`).join("")}</span></div>`;
}
// シミュレーション設定：計算レベルの道、育成計画の入口、組の見出しで分けた chip の組、稼働時間の 1 行。
//  札は計算レベルを上げても自動で入らない
// 条件の組：組の名前を左の列（「育成ブースト」「環境」「稼働時間」）に置き、組の見出しの行と「既定に戻す」の文字のボタンをやめた。
//  値の基準は中立（オフ、なし、今の値、計算の既定の時間）の 1 つ。開いたときの値は面が決める（一覧から開けば中立、選抜から開けば選抜から引き継いだ値）。
//  仮定の印（.chg）は中立と違う値に付け、戻すアイコン（.creset）は中立に戻す（中立のままなら押せない）。開いたときから仮定を置く面（選抜）は開いたときから印が付き、戻すアイコンも押せる
const simIsDef = (id) => { const c = cond(id), d = simNeutral(); return !CAMP && !SNEAKY && !FAV && SPD === 1 && Object.keys(d).every((k) => k === "evo" ? !c.fevo || c[k] === d[k] : c[k] === d[k]); }; // 進化の行き先は進化させるときだけ見る
// おてつだいの戻すアイコンが押せないか：見えている方（シミュレーションかレベリング）の条件が中立か
const detIsDef = (id) => (LVSEC === "lv" ? lvIsDef(id) : simIsDef(id));
// 条件の部品
// dropdown chip の選ぶ画面は、端末の選ぶ画面の代わりにテンプレートの部品（src/lib/dropdown.js）が出す（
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
  // 戻すアイコンの押せる・押せないも合わせる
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
//  simCond：条件の組。grow は「育成ブースト」の chip、camp、sneaky、fav、spd は「環境」の chip（いいキャンプチケット、常時いつのまに育成、好きなきのみ、おてつだいスピードダウン）の受け口の属性（fav は選抜では渡さず、chip を出さない）、
//   hb は「環境」の行の最後に足す chip（おてつだいのおてつだいボーナスの数。選抜には無い）、
//   work は稼働時間の行、reset は戻すアイコンの受け口、def は開いたときのままか（戻すアイコンを押せない形に）
// 戻すアイコン（仮定をすべて外す）。おてつだいは section の見出しの右端、選抜は環境の行の右端
const resetBtn = (attr, def) => `<button type="button" class="creset" ${attr} aria-label="仮定をすべて外す"${def ? " disabled" : ""}></button>`;
const simCond = ({ grow, camp, sneaky, fav, spd, hb = "", work, reset, def }) => `<div class="cgrid">
    <span class="cl">育成<br>ﾌﾞｰｽﾄ</span><div class="tchips" role="group" aria-label="育成ブースト">${grow}</div>
    <span class="cl">環境</span><div class="tchips" role="group" aria-label="環境"><button type="button" class="tchip${CAMP ? " chg" : ""}" ${camp} aria-pressed="${CAMP}">いいキャンプチケット</button><button type="button" class="tchip${SNEAKY ? " chg" : ""}" ${sneaky} aria-pressed="${SNEAKY}">常時いつのまに育成</button>${fav ? `<button type="button" class="tchip${FAV ? " chg" : ""}" ${fav} aria-pressed="${FAV}">好きなきのみ</button>` : ""}${simSpd(spd)}${hb}${reset ? resetBtn(reset, def) : ""}</div>
    ${work}</div>`;
//  simHelpBonus：おてつだいボーナスの数の increment chip（個体を読めなければ出さない）
const simHelpBonus = (id) => {
  let ind; try { [ind] = loadInd(id); } catch (e) { return ""; }
  const own = ownHelpBonus(ind), v = ind.help_bonus;
  return counterChip("data-hb", "おてつだいボーナス", v, { min: own, max: U.HELP_BONUS_MAX, unit: "人", chg: v !== own });
};
function condView(p) {
  const id = p.id, c = cond(id);
  const onOf = (x, k) => !!x[k];
  const ok = (t) => { try { loadInd(id, t); return true; } catch (e) { return false; } };
  const lvs = [[null, "今"], ...goalsOf(p).map((t) => [t, `${t}`])];
  const seed = (k2, l) => { const room = seedRoom(id, k2); return `<button type="button" class="tchip${room && seedOn(id, k2) ? " chg" : ""}" data-seed="${k2}" aria-pressed="${room && seedOn(id, k2)}"${room ? "" : ` disabled aria-label="${l}（使う余地なし）"`}>${l}</button>`; }; // 使う余地が無いときは押せない chip（グレーアウト）
  const mint = p.mint_used ? `<button type="button" class="tchip" data-mint aria-pressed="true" disabled aria-label="真っ白ミント（使用済み）">真っ白ミント</button>` : `<button type="button" class="tchip${c.mint ? " chg" : ""}" data-mint aria-pressed="${!!c.mint}">真っ白ミント</button>`;
  const slept = simSlept("data-slept", c.slept, p, (v) => sleptFloor(v, p) !== v); // 今より少ない時間は選べない
  // 稼働時間：選んでいる時間帯の 1 本だけ。1 日のときは 2 つの時間を文字で
  const work = simWork(BAND, c.awake, c.sleep, "data-k");
  // シミュレーション設定とレベリングの切り替え：計算レベルの道は共通で、その下が替わる。
  //  切り替えは見出しのすぐ右のアイコンボタン。押すと見出しが替わる。中身は 1 枚の card
  const lv = LVSEC === "lv";
  const tg = `<button type="button" class="lvtg" data-lvsec="${lv ? "sim" : "lv"}" aria-label="${lv ? "シミュレーションに切り替える" : "レベリングに切り替える"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z"/></svg></button>`;
  // 2 つの中身は同じ所に重ねて置き、カードの高さは見えている方で決まる。切り替えは横に滑らせ、高さも一緒に動かす（70-actions.js）
  const g = growthView(p), gi = g.indexOf('<div class="rcard pcard">');
  const lvBody = gi < 0 ? (g || `<p class="note">この個体はレベリングの計算ができません</p>`) : `<div class="lvbody pcard">${g.slice(gi + 25, g.lastIndexOf("</div>"))}</div>`;
  // 進化：選抜と同じ dropdown chip。
  //  値は cond の fevo（進化させるか）と evo（行き先）。進化しない・最終進化の個体は押せない形で今の種族
  const ge = growthEvo(p), evOf = (x) => (onOf(x, "fevo") ? (x.evo ?? ge.def) : p.species_ja), evNow = evOf(c);
  //  中立は「なし」（進化させない）。進化の先が無い個体は押せない「進化 なし」
  const evo = ge.opts ? simEvo("data-gevo", ge.opts, evNow, evNow === p.species_ja ? "なし" : evNow, evNow !== p.species_ja) : simEvoNone("この先の進化が無く、進化を戻す計算はしない"); // 押せない形で薄く
  // おてつだいボーナス：チームの数の increment chip。中立（初めの値）は個体自身の開放分で、それより減らせない
  const hb = simHelpBonus(id);
  const simBody = simCond({ grow: `${evo}${seed("silver", "銀種")}${seed("gold", "金種")}${mint}${slept}`, camp: 'data-act="camp"', sneaky: 'data-act="sneaky"', fav: 'data-act="fav"', spd: "data-spd", hb, work });
  const pane = (k, html) => `<div class="lvp" data-lvp="${k}"${(k === "lv") === lv ? "" : " inert"}>${html}</div>`;
  return `<section class="cnd" aria-label="${lv ? "レベリング" : "シミュレーション"}">${sech(`<span class="lvt"><span${lv ? ' aria-hidden="true"' : ""}>シミュレーション</span><span${lv ? "" : ' aria-hidden="true"'}>レベリング</span></span>${tg}${lv ? preQ("growth", PRE.growth || []) : ""}`, resetBtn('data-act="sim-reset"', detIsDef(id)))}<div class="ccard">${lvPick(p, lvs, ok)}<div class="lvsw">${pane("sim", simBody)}${pane("lv", lvBody)}</div></div></section>`;
}
