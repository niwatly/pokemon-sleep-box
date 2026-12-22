// ボックス 20-detail.js：2 枚目のおてつだい（simulate の覚え、起床中と睡眠中の札、おてつだい能力）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える
// simulate の結果は (個体, 計算レベル, キャンチケ, 起床中か睡眠中か, 分) で 1 つに決まるので、Map に覚えて
// おてつだいの札（uc1Values）、1日のおてつだい（helpDay）、確率分布（distAt）で使い回す。条件が変われば鍵が変わるので
// 消さなくてよく、個体のデータを読み直したとき（clearMemos）だけ消す
const simMemo = new Map();
function sim(id, lv, mode, min) {
  const key = `${id}|${lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${mode}|${min}`;
  if (!simMemo.has(key)) {
    const [ind] = loadInd(id, lv);
    simMemo.set(key, mode === "awake" ? U.simulate(ind, "awake", min * 60, null, undefined, { sneaky: SNEAKY }) : U.simulate(ind, "sleep", min * 60, null, U.DEFAULTS.sleep_energy, { sneaky: SNEAKY }));
  }
  return simMemo.get(key);
}

// 睡眠中の食材の札の下の注記：満杯になる時刻から、いつのまに育成になる。
// 時刻は simulate の full_time_expected_sec（満杯になる時刻の期待値。区間内に満杯になる場合に限った値）。満杯になる確率が（整数の % で）100% に届かなければ確率を添え、1% 未満なら書かない。
// 起床中には出さない（起床中はすぐ回収する前提で、満杯にならない）。
// 稼働のスライダーを動かしても睡眠中のカードの高さが変わらないよう、いちばん長い睡眠（12h）で満杯になる個体は、満杯にならない間も 1 行分を取っておく（中は見せない）
// いつのまに育成になる時刻（睡眠の結果 a から。満杯になる確率が 1% 未満なら null）。確率は書かない
const sneakyAt = (a) => ((a.full_prob ?? 0) >= 0.01 && a.full_time_expected_sec != null ? hm(a.full_time_expected_sec / 60) : null);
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
// ゆめのかけらを持ってくるスキルの 1 回の量（表は calc/js/box.js の DS_PER）
const dsPer = (ctx) => BX.dsPer(ctx.ind.base.skill, ctx.lv);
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
// ── 開いた枠の円グラフ ──
//  枠を押すと、その枠がその場で大きくなり、丸と輪が円グラフに替わる（並びは変えない）。ほかの枠は小さくなり、円グラフの下に評価（yRate）を置く。
//  色は順位の輪の色を灰に寄せた色（--hue）の濃淡で、外周に順位の色の細い輪：濃いのがおてつだい、薄いのがスキルで得た分。きのみと食材は個数の 1 重の環（食材ごとに隙間で分け、絵を外に置く）。
//  スキルの枠は発動回数の分布（回数が多いほど濃い）。真ん中は合計（きのみはきのみのエナジーだけ）
const PIE_VB = "-170 -100 340 200", PIE_VW = 340;
const pieXY = (r, a) => [+(r * Math.cos((a - 90) * Math.PI / 180)).toFixed(2), +(r * Math.sin((a - 90) * Math.PI / 180)).toFixed(2)];
function pieArc(r, w, a0, a1, fill) {
  if (a1 - a0 <= 0.05) return "";
  if (a1 - a0 >= 359.9) return `<circle r="${r}" fill="none" stroke-width="${w}" style="stroke:${fill}"/>`;
  const ro = r + w / 2, ri = r - w / 2, big = a1 - a0 > 180 ? 1 : 0;
  const [x0, y0] = pieXY(ro, a0), [x1, y1] = pieXY(ro, a1), [x2, y2] = pieXY(ri, a1), [x3, y3] = pieXY(ri, a0);
  return `<path d="M${x0} ${y0}A${ro} ${ro} 0 ${big} 1 ${x1} ${y1}L${x2} ${y2}A${ri} ${ri} 0 ${big} 0 ${x3} ${y3}Z" style="fill:${fill}"/>`;
}
// 環の塗りは閉じた形の輪と同じ色（--pc）。量の棒のスキルの分はスキルの絵の色（--skill）
const PIE_ON = "var(--pc)", PIE_SK = "var(--psk)"; // スキルの量の棒も順位の濃さで薄める（--psk、src/box/detail.css）
// items：[{ img（絵の URL。無くてよい）, name, e（おてつだいのエナジー）, q（おてつだいの個数）, se, sq（スキルで得た分）, u（単位。既定は「個」）}]。center：[大きい文字, 小さい文字]
//  環は細い 1 重で、閉じた形の輪と同じ色。エナジーの割合の境目に、地の色の区切り線を上から引く。
//  量は数によらず決まった 4 か所（PIE_POS）に置き、下線から扇へまっすぐの鍵線で結ぶ（曲がるのは下線の端の 1 度だけ）。
//  下線の上に絵とおてつだいの量、下にスキルの絵とスキルの量。同じ物がおてつだいとスキルに分かれるときだけ、下線を量の棒（左がおてつだい、右がスキル）にする。
//  絵は扇や文字と分けて置く（.pb の外）。開け閉めのとき、閉じた形の丸の中の同じ絵から動かす（yvalsAnim）
const PIE_R = 67, PIE_W = 9;
const PIE_POS = [-28, -28, 46, 46]; // 1〜4 つ目の量の行の下線の高さ（左上、右上、左下、右下）。下は図の右下の入口「食材活用 ›」などと重ならない高さ
const PIE_LX0 = 77, PIE_LX1 = 169, PIE_BH = 6; // 下線の横の範囲（環の側の端、外の端）
const pieCross = (x0, y0, bx, by, ro) => { const dx = bx - x0, dy = by - y0, u = Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / (dx * dx + dy * dy))); return Math.hypot(x0 + u * dx, y0 + u * dy) < ro - 0.5; };
// 鍵線の扇の側の端：扇の真ん中を指す。まっすぐ結ぶと環を横切るときだけ、下線に近い方へずらす。
//  区切り線を指して隣の扇と紛れないよう、ずらすのは扇の両端から 3 割（狭い扇でも 6 度）を残した所まで
function pieLead(a0, a1, bx, by) {
  const ro = PIE_R + PIE_W / 2 + 2, m = (a0 + a1) / 2, ab = (Math.atan2(by, bx) * 180 / Math.PI + 450) % 360, dir = ((((ab - m) % 360) + 540) % 360) - 180 > 0 ? 1 : -1;
  const pad = Math.min((a1 - a0) / 2, Math.max(6, (a1 - a0) * 0.3)), lim = dir > 0 ? a1 - pad : a0 + pad;
  for (let a = m; dir > 0 ? a <= lim : a >= lim; a += dir * 2) { const [x, y] = pieXY(ro, a); if (!pieCross(x, y, bx, by, ro)) return [x, y]; }
  return pieXY(ro, lim);
}
function pieSvg(items, center, label, skimg) {
  const Q = items.reduce((t, x) => t + x.e + x.se, 0) || 1, n = items.length;
  let aq = 0, g = `<circle class="pring" r="${PIE_R}" fill="none" stroke-width="${PIE_W}" style="stroke:${PIE_ON}"/>`, cut = "", t = "", im = "";
  const pim = (src, x, y) => `<image class="pim" href="${src}" x="${+(x - 8).toFixed(2)}" y="${+(y - 8).toFixed(2)}" width="16" height="16"/>`;
  // 量の行の置き場は数によらず決まった 4 か所：1 つ目は左上、2 つ目は右上、3 つ目は左下、4 つ目は右下（右下は入口と重ならない高さ）。
  //  扇は時計回りに 2 つ目、4 つ目、3 つ目、1 つ目の順に並べ（どの扇も自分の行の側に来る）、扇の真ん中が行の向きに近づくよう全体を回す
  const seq = [1, 3, ...items.keys()].filter((i, j, a) => i < n && (i < 4 ? a.indexOf(i) === j : true)).filter((i) => i !== 2 && i !== 0).concat([2, 0].filter((i) => i < n)), at = new Map();
  const wrap = (d) => ((d % 360) + 540) % 360 - 180, rowDir = (i) => Math.atan2((i % 2 ? 1 : -1) * PIE_LX0, -(PIE_POS[i % 4] + PIE_BH / 2)) * 180 / Math.PI;
  for (const i of seq) { const dq = (items[i].e + items[i].se) / Q * 360; at.set(i, { a0: aq, a1: aq + dq }); aq += dq; }
  const rot = n > 1 ? seq.reduce((t, i) => t + wrap(rowDir(i) - (at.get(i).a0 + at.get(i).a1) / 2), 0) / n : 0;
  for (const i of seq) {
    const s0 = at.get(i), a0 = ((s0.a0 + rot) % 360 + 360) % 360;
    if (n > 1) { const [x0, y0] = pieXY(PIE_R - PIE_W / 2 - 3, a0), [x1, y1] = pieXY(PIE_R + PIE_W / 2 + 3, a0); cut += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" style="stroke:var(--ink);stroke-width:2"/>`; } // 区切り線は地と反対の色で、環の幅から少しはみ出す
    at.set(i, n === 1 ? { a0: 180, a1: 360 } : { a0, a1: a0 + s0.a1 - s0.a0 });
  }
  {
    items.forEach((x, i) => {
      const { a0, a1 } = at.get(i), k = i % 2 ? "r" : "l"; // 5 つ目からは 1〜4 つ目の場所に重なる（今のデータでは 4 つまで）
      const y = PIE_POS[i % 4], sg = k === "r" ? 1 : -1, xi = sg * PIE_LX0, xl = k === "r" ? PIE_LX0 : -PIE_LX1, w = PIE_LX1 - PIE_LX0;
      const split = !x.u && x.q >= 0.05 && x.sq >= 0.05, fh = split ? x.q / (x.q + x.sq) : 1;
      const [ex, ey] = pieLead(a0, a1, xi, y + PIE_BH / 2);
      t += `<line x1="${ex}" y1="${ey}" x2="${xi}" y2="${y + PIE_BH / 2}" style="stroke:var(--ink3);stroke-width:1"/>`;
      const hq = !x.u && x.q >= 0.05, hs = !!x.u || x.sq >= 0.05;
      if (!split && (hq || hs)) {
        // 下線：量の棒。おてつだいだけなら全部おてつだいの色、スキルだけなら全部スキルの色
        t += `<rect x="${xl}" y="${y}" width="${w}" height="${PIE_BH}" rx="${PIE_BH / 2}" style="fill:${hq ? PIE_ON : PIE_SK}"/>`;
      } else if (split) {
        // 下線：量の棒（左右の列とも、左がおてつだい、右がスキル）。両端は丸く、色の境は斜めに切る
        const h = PIE_BH, r = h / 2, sl = 2, xr = xl + w, xb = Math.min(xr - r - sl, Math.max(xl + r + sl, xl + w * fh));
        t += `<path d="M${xl + r} ${y}H${+(xb + sl - 0.6).toFixed(2)}L${+(xb - sl - 0.6).toFixed(2)} ${y + h}H${xl + r}A${r} ${r} 0 0 1 ${xl + r} ${y}Z" style="fill:${PIE_ON}"/>`
          + `<path d="M${+(xb + sl + 0.6).toFixed(2)} ${y}H${xr - r}A${r} ${r} 0 0 1 ${xr - r} ${y + h}H${+(xb - sl + 0.6).toFixed(2)}Z" style="fill:${PIE_SK}"/>`;
      } else t += `<line x1="${xl}" y1="${y + PIE_BH / 2}" x2="${xl + w}" y2="${y + PIE_BH / 2}" style="stroke:var(--ink3);stroke-width:1"/>`;
      const up = x.u ? `${fmtS(x.sq)}<tspan class="pu">${x.u}</tspan>` : `${x.q >= 0.05 ? fmtQ(x.q) : 0}<tspan class="pu">個</tspan>`;
      if (!x.u) {
        if (x.img) im += pim(x.img, xl + 8, y - 11);
        t += `<text class="pq pl${x.q < 0.05 ? " pz" : ""}" x="${xl + (x.img ? 20 : 2)}" y="${y - 5}">${up}</text>`;
      }
      if (x.u || x.sq >= 0.05) {
        // スキルの分は線の下に右寄せで、スキルの絵はその後ろ（行の右端）。スキルだけの扇（スキルのエナジー）は線の上に何も置かない
        const si = x.u ? x.img || skimg : skimg, sv = x.u ? up : `${fmtQ(x.sq)}<tspan class="pu">個</tspan>`;
        if (si) im += pim(si, xl + w - 8, y + 18);
        t += `<text class="pq pl pr" x="${xl + w - (si ? 19 : 0)}" y="${y + 24}">${sv}</text>`;
      }
    });
  }
  return `<svg class="ypie" viewBox="${PIE_VB}" role="img" aria-label="${label}"><g class="pb">${g}${cut}${t}<text class="pc1" x="0" y="-11">${center[0]}</text><text class="pc2" x="0" y="8">${center[1]}</text></g>${im}</svg>`;
}
// スキルの枠：グラフにせず、環の下の縁に得るものの札を留める（1 重の環は閉じた形の輪と同じ色）
//  真ん中は閉じた形の丸の中のスキルの絵を薄く大きく敷き、その上に平均の発動回数。回数の分布は「確率分布 ›」の先
//  札は「短い言葉 ＋ 数」で、右の端はいつも数（届く相手は言葉の「チームの」「メンバーの」で言い分ける）。札は 2 枚まで
//  ほかの枠に入る分（エナジー）は、奥に下がった枠（きのみは右上、食材は左上）の真下に、輪郭だけの札で出す（どの枠の分かは位置で分かる）
const TAG_H = 20, TAG_GAP = 6, TAG_ROW = 230; // 札を横に並べる幅の上限（右下の「確率分布 ›」に掛からない幅）
// 札の言葉（効果の名前と届く相手から）。「チームの」は自分を含む 1 匹ずつ、「メンバーの」は仲間に届く分（合計）
const FX_SHORT = { "自分のげんきを回復": "自分のげんき", "仲間のげんきを回復": "メンバーのげんき", "げんきを回復|チーム全体で": "メンバーのげんき", "げんきを回復|1 匹あたり": "チームのげんき", "げんきが下がる": "チームのげんき", "仲間のきのみをゲット": "チームのきのみ", "きのみジュースをゲット": "きのみジュース", "おてつだいがすぐに完了|チーム全体で": "メンバーのおてつだい完了", "おてつだいがすぐに完了|ランダムな 1 匹に": "メンバーのおてつだい完了", "おてつだいがすぐに完了|1 匹あたり": "チームのおてつだい完了", "エスパータイプのきのみのエナジーを上げる": "きのみエナジー倍率", "なべの容量を増やす": "なべの容量", "料理の大成功の確率を上げる": "料理大成功の確率", "ゆめのかけらをゲット": "ゆめのかけら", "仲間のアメをゲット": "メンバーのアメ", "その他の食材をゲット": "その他の食材" };
const tagW = (t) => [...t].reduce((w, c) => w + (c.charCodeAt(0) > 0xff ? 12 : 7), 0) + 14; // 札の幅の見積もり（--text-xs の全角 12px、半角 7px と左右の内側）
function skillTags(id, h, ind) {
  const f = fxOf(ind), out = [];
  if (!FX.isCopySkill(f.en, f.vt)) {
    for (const r of FX.skillRows(f.en, f.vt, f.lv)) {
      const v = Math.min(r.max ?? Infinity, r.per * h.skill);
      if (Math.abs(v) >= 0.05) out.push({ w: FX_SHORT[`${r.name}|${r.reach}`] ?? FX_SHORT[r.name] ?? r.name, v: `${r.sign}${fmtFx(v)}${r.unit === "%" ? "%" : ""}`, r: "" });
    }
    if ((h.other ?? 0) >= 0.05) out.push({ w: "その他の食材", v: `+${fmtFx(h.other)}`, r: "" });
  }
  return out.slice(0, 2);
}
// ほかの枠に入る分（エナジー）：きのみの枠はスキルのエナジーとスキルで得たきのみ、食材の枠はスキルで得た食材
function skillSends(h, ind) {
  const feed = skillFeeds(ind), p = berryParts(h, ind), be = p.skill + (h.berrySkill ?? 0) * p.per;
  const ie = Object.entries(h.skKind ?? {}).reduce((t, [k, q]) => t + q * ingE(k), 0);
  return { b: feed.b && be >= 0.5 ? be : 0, i: feed.i && ie >= 0.5 ? ie : 0 };
}
const SEND_X = 168, SEND_Y = -50; // 奥の枠（開いた枠の輪の真ん中から (±160, -80)、YSPIN）の真下に札の端をそろえる
function sendTag(side, e) {
  const t = `エナジー +${fmtE(e)}`, w = tagW(t), x = side > 0 ? SEND_X - w : -SEND_X;
  return `<g class="stag off"><rect x="${x}" y="${SEND_Y}" width="${w}" height="${TAG_H}" rx="${TAG_H / 2}"/><text x="${x + w / 2}" y="${SEND_Y + TAG_H / 2 + 1}">エナジー <tspan class="sv">+${fmtE(e)}</tspan></text></g>`;
}
function pieSkill(id, h, ind, img) {
  const tags = skillTags(id, h, ind), snd = skillSends(h, ind), txt = (t) => `${t.r ? `${t.r} ` : ""}${t.w} ${t.v}`, ws = tags.map((t) => tagW(txt(t)));
  // 2 枚が横に収まらなければ縦に 2 段（下の段が図の下の端に収まるよう、上の段を上げる）
  const row = ws.reduce((a, w) => a + w, 0) + TAG_GAP * (ws.length - 1) <= TAG_ROW, y0 = PIE_R - 4 - (row ? 0 : TAG_H + 4);
  let x = row ? -(ws.reduce((a, w) => a + w, 0) + TAG_GAP * (ws.length - 1)) / 2 : 0, tg = (snd.b ? sendTag(1, snd.b) : "") + (snd.i ? sendTag(-1, snd.i) : "");
  tags.forEach((t, i) => {
    const w = ws[i], tx = row ? x : -w / 2, y = row ? y0 : y0 + i * (TAG_H + 4);
    tg += `<g class="stag"><rect x="${tx}" y="${y}" width="${w}" height="${TAG_H}" rx="${TAG_H / 2}"/><text x="${tx + w / 2}" y="${y + TAG_H / 2 + 1}">${t.r ? `<tspan class="sr">${esc(t.r)} </tspan>` : ""}${esc(t.w)} <tspan class="sv">${t.v}</tspan></text></g>`;
    x += w + TAG_GAP;
  });
  const label = `平均 ${fmtS(h.skill)} 回` + tags.map((t) => `、${txt(t)}`).join("") + (snd.b ? `、きのみの枠へエナジー ${fmtE(snd.b)}` : "") + (snd.i ? `、食材の枠へエナジー ${fmtE(snd.i)}` : "");
  const bg = img ? `<image class="pim pbg" href="${img}" x="-48" y="-48" width="96" height="96"/>` : ""; // 環の内側いっぱいに近い大きさ
  return `<svg class="ypie" viewBox="${PIE_VB}" role="img" aria-label="${label}">${bg}<g class="pb"><circle class="pring" r="${PIE_R}" fill="none" stroke-width="${PIE_W}" style="stroke:${PIE_ON}"/><text class="pc1" x="0" y="-11">${fmtS(h.skill)}</text><text class="pc2" x="0" y="8">回（平均）</text>${tg}</g></svg>`;
}
// 枠ごとの円グラフと、その下の小さな行（凡例、きのみの枠のスキルのエナジー）：[円グラフ, 下の行]
function framePie(id, k, h, ind, ctx, kinds) {
  const src = (html) => html?.match(/src="([^"]+)"/)?.[1];
  if (k === "b") {
    // きのみの枠の値はきのみとスキルのエナジー。スキルのエナジー（エナジーチャージなど）は環の薄い扇で、量は発動回数
    const p = berryParts(h, ind), bs = h.berrySkill ?? 0, bq = h.berry - bs;
    const it = [{ img: src(ctx.berryIcon(16)), name: ctx.berryName, e: bq * p.per, q: bq, se: bs * p.per, sq: bs }];
    if (p.skill >= 0.5) it.push({ img: src(skillImg(ctx.skillName, 16)), name: skillLabel(ctx.skillName), e: 0, q: 0, se: p.skill, sq: h.skill, u: "回" });
    const lab = `${ctx.berryName} ${fmtQ(h.berry)} 個` + (it[1] ? `、${it[1].name} ${fmtS(h.skill)} 回 ${fmtE(p.skill)} エナジー` : "");
    return [pieSvg(it, [fmtE(p.own + p.skill), "エナジー"], lab, src(skillImg(ctx.skillName, 16))), ""];
  }
  if (k === "i") {
    const ks = kinds.length ? kinds : Object.keys(h.byKind), sk = h.skKind ?? {};
    const it = ks.map((x) => { const sq = sk[x] ?? 0, q = (h.byKind[x] ?? 0) - sq; return { img: imgUrl(`ing/${x}.webp`), name: U.INGREDIENT_JA[x] || x, e: q * ingE(x), q, se: sq * ingE(x), sq }; });
    const E = it.reduce((t, x) => t + x.e + x.se, 0);
    return [pieSvg(it, [fmtE(E), "エナジー"], it.map((x) => `${x.name} ${fmtQ(x.q + x.sq)} 個`).join("、"), src(skillImg(ctx.skillName, 16))), ""];
  }
  return [pieSkill(id, h, ind, src(skillImg(ctx.skillName, 28))), ""];
}
// 枠を開け閉めする動き（回転木馬）：枠は上から見下ろした輪の上に等間隔に並び、開いた枠が手前に回ってきて大きくなる。
//  ほかの枠は輪の奥（左上と右上）に小さく下がる。閉じた形の並び（左から順）は、真ん中（2 枠は 2 つの間）を手前に向けた輪とみる。
//  2 枠の奥は真後ろだと開いた枠の上に重なるので、輪を斜めから見て（YPHI）、奥の枠を 3 枠と同じ右上（左の枠を開いたとき）か左上に置く。
//  面を丸ごと描き直すので、描き直す前の形（輪の真ん中の位置と幅、薄さ、輪の向き）を取っておき、輪に沿って今の形まで動かす。動きを減らす設定では動かさない
//  長さはデザインシステムの例外の 0.35 秒（YSPIN_MS。回る道筋を目で追えるように）
const YSPIN_MS = 350;
const YSPIN = { 2: { ax: 185, ay: 44 }, 3: { ax: 185, ay: 53 } }; // 輪の横と縦の半径（px）。奥の枠は開いた枠の輪の真ん中から (±160, -80)。円グラフの左右の量の列の上の隅に置く
const YPHI = 25.6; // 2 枠の輪を斜めから見る角度（度）
let YROT = null; // 輪の向き（度）。前の向きから近い方へ回して持つ（回る向きを短い方にする）
function yRotFor(n, open) {
  const step = 360 / n;
  let t = open < 0 ? -(n - 1) / 2 * step : -open * step;
  if (YROT != null) { while (t - YROT > 180) t -= 360; while (t - YROT < -180) t += 360; }
  return (YROT = t);
}
const yPhi = (n, open) => n === 2 && open >= 0 ? (open ? YPHI : -YPHI) : 0;
// 輪の上の deg 度の点の、手前の点（0 度）から見た位置と手前らしさ（1 が手前、-1 が奥）
function yRingPos(n, deg, phi) {
  const c = YSPIN[n] ?? YSPIN[3], a = (deg + phi) * Math.PI / 180, f = phi * Math.PI / 180;
  return [c.ax * (Math.sin(a) - Math.sin(f)), c.ay * (Math.cos(a) - Math.cos(f)), Math.cos(deg * Math.PI / 180)];
}
// 枠の輪（閉じた形は丸の周りの輪、開いた形は円グラフの環）の真ん中の位置と、輪の直径（画面の px）。
//  開け閉めの動きは、前の輪が今の輪に重なるように枠を動かす（箱の大きさでなく輪の大きさで拡大・縮小する）
function yRingOf(b) {
  const open = b.getAttribute("aria-expanded") === "true", el = open ? b.querySelector(".ypie") : b.querySelector(".yring > svg");
  const r = (el ?? b.querySelector(".yring")).getBoundingClientRect();
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, d: el ? r.width * (open ? 2 * PIE_R / PIE_VW : 2 * RING_R / 50) : r.width };
}
// 枠の中の絵（閉じた形は丸の中の img、開いた形は円グラフの image）：絵の URL ごとに、輪の真ん中から見た位置と大きさ（輪の直径を 1 とする）、薄さ
function yIcons(b, ring) {
  const els = b.getAttribute("aria-expanded") === "true" ? b.querySelectorAll(".ypie .pim") : b.querySelectorAll(".yi img"), out = {};
  for (const el of els) {
    const r = el.getBoundingClientRect(), k = el.getAttribute("href") ?? el.getAttribute("src");
    if (!k || out[k] || !r.width) continue;
    const svg = el.ownerSVGElement; // 円グラフの中は、図の座標の 1 が画面の u px
    out[k] = { x: (r.left + r.width / 2 - ring.cx) / ring.d, y: (r.top + r.height / 2 - ring.cy) / ring.d, w: r.width / ring.d, o: +getComputedStyle(el).opacity, u: svg ? svg.getBoundingClientRect().width / PIE_VW : 0, el };
  }
  return out;
}
function yvalsSnap() {
  const g = $("detail").querySelector(".yvals");
  if (!g) return null;
  const gr = g.getBoundingClientRect(), nodes = {};
  for (const b of g.querySelectorAll(".yv")) {
    const ring = yRingOf(b);
    nodes[b.dataset.det] = { x: ring.cx - gr.left, y: ring.cy - gr.top, w: ring.d, o: +getComputedStyle(b).opacity, icons: yIcons(b, ring) };
  }
  return { h: g.offsetHeight, n: +g.dataset.n, rot: +g.dataset.rot, phi: +g.dataset.phi, open: g.querySelector('.yv[aria-expanded="true"]')?.dataset.det, nodes };
}
// 開け閉めの動きの決まり：
//  1. 拡大・縮小するのは枠（輪と絵）だけ。前の輪が今の輪にちょうど重なる倍率から始める
//  2. 文字と飾り（値、%ile、評価、入口、星、丸の地）は、動きの終わりに見えているものだけを、終わりの濃さまで薄く出す。
//     形が入れ替わる枠では、大きさの合わない飾り（星、丸の地）は動きの間は隠す
//  3. 薄さは、ここの Web Animations だけが受け持つ（CSS の transition を重ねない）
function yvalsAnim(s) {
  const g = $("detail").querySelector(".yvals");
  if (!s || !g || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const n = +g.dataset.n, rot = +g.dataset.rot, phi = +g.dataset.phi;
  if (s.n !== n) return;
  const ySpinOpt = { duration: YSPIN_MS, easing: "linear" }; // 道筋は下で間引いて置く（ease は ease(u) で掛ける）
  const yHeightOpt = { duration: YSPIN_MS, easing: "cubic-bezier(.33, 1, .68, 1)" }; // 面の高さは ease(u) と同じ曲線
  const ease = (u) => 1 - (1 - u) ** 3, N = 16, step = 360 / n, gr = g.getBoundingClientRect();
  const h = g.offsetHeight;
  if (h !== s.h) g.animate({ height: [`${s.h}px`, `${h}px`], boxSizing: ["border-box", "border-box"], overflow: ["clip", "clip"] }, yHeightOpt); // 中身が一瞬はみ出しても下の部品に重ねない
  const now = [...g.querySelectorAll(".yv")].map((b, i) => {
    const r = b.querySelector(".yring"), ring = yRingOf(b), sc = r.getBoundingClientRect().width / (r.offsetWidth || 1);
    return { b, i, x: ring.cx - gr.left, y: ring.cy - gr.top, w: ring.d, sc, o: +getComputedStyle(b).opacity, icons: yIcons(b, ring), was: s.nodes[b.dataset.det] };
  });
  // 輪の上の位置（手前の点を面の真ん中に置く）。手前の点の高さは今の形の枠の位置の平均から決め、ずれは端で打ち消す
  const fy = now.reduce((t, o) => t + o.y - yRingPos(n, o.i * step + rot, phi)[1], 0) / now.length;
  const E = (deg, f) => { const [x, y, z] = yRingPos(n, deg, f); return [gr.width / 2 + x, fy + y, z]; };
  // 終わりの濃さまで、後半で薄く出す（終わりに見えないものは動かさない）
  const fadeTo = (el, from = 0.4) => { if (!el) return; const cs = getComputedStyle(el), o = +cs.opacity; if (cs.display === "none" || !o) return; el.animate([{ opacity: 0 }, { opacity: 0, offset: from }, { opacity: o }], ySpinOpt); };
  const hide = (el) => el?.animate([{ opacity: 0 }, { opacity: 0 }], ySpinOpt);
  for (const o of now) {
    if (!o.was) continue;
    const t0 = o.i * step + s.rot, t1 = o.i * step + rot, [ex0, ey0] = E(t0, s.phi), [ex1, ey1] = E(t1, phi);
    const kf = [];
    for (let k = 0; k <= N; k++) {
      const u = k / N, e = ease(u), [ex, ey, z] = E(t0 + (t1 - t0) * e, s.phi + (phi - s.phi) * e);
      const px = ex + (1 - e) * (o.was.x - ex0) + e * (o.x - ex1), py = ey + (1 - e) * (o.was.y - ey0) + e * (o.y - ey1);
      const w = Math.exp(Math.log(o.was.w) + (Math.log(o.w) - Math.log(o.was.w)) * e);
      kf.push({ offset: u, transform: `translate(${(px - o.x) / o.sc}px, ${(py - o.y) / o.sc}px) scale(${w / o.w})`, opacity: o.was.o + (o.o - o.was.o) * e, zIndex: Math.round(3 + 2 * z) });
    }
    o.b.animate(kf, ySpinOpt);
    // 開いた形と閉じた形が入れ替わる枠：絵は消さずに前の位置から今の位置へ動かし、輪は同じ大きさのまま薄く入れ替える
    const open = o.b.getAttribute("aria-expanded") === "true", wasOpen = s.open === o.b.dataset.det;
    // 奥の枠は値と %ile を出さない：奥から手前の並びに戻る枠は後半で薄く出し、並びから奥へ下がる枠は前半で薄く消す
    const back = !open && g.classList.contains("yspin"), wasBack = !wasOpen && !!s.open;
    if (open === wasOpen) {
      const txt = o.b.querySelectorAll(":scope > :is(b, .yrk)");
      if (wasBack && !back) for (const el of txt) fadeTo(el, 0.5);
      if (!wasBack && back) for (const el of txt) el.animate([{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], ySpinOpt);
      continue;
    }
    const dl = o.w / o.sc; // 輪の直径（枠の中の px）
    for (const [k, ic] of Object.entries(o.icons)) {
      const w0 = o.was.icons[k], pu = ic.u ? ic.u / o.sc : 1; // 円グラフの中は、図の座標の 1 が pu px（枠の中の px）
      if (!w0) { fadeTo(ic.el); continue; }
      const kf = [];
      for (let k2 = 0; k2 <= N; k2++) {
        const u = k2 / N, e = ease(u), L = (v0, v1) => v0 + (v1 - v0) * e;
        kf.push({ offset: u, transform: `translate(${(L(w0.x, ic.x) - ic.x) * dl / pu}px, ${(L(w0.y, ic.y) - ic.y) * dl / pu}px) scale(${L(w0.w, ic.w) / ic.w})`, opacity: L(w0.o, ic.o) });
      }
      ic.el.animate(kf, ySpinOpt);
    }
    // 星（99 %ile 以上のきらめき）は形ごとに置き場が違うので、動きの間は隠し、終わりで出す
    const ring = o.b.querySelector(".yring");
    for (const pseudoElement of ["::before", "::after"]) ring.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], { duration: YSPIN_MS, easing: "linear", pseudoElement });
    for (const el of o.b.querySelectorAll(".yst i")) hide(el);
    const yi = o.b.querySelector(".yi"), rsvg = o.b.querySelector(".yring > svg");
    if (open) {
      o.b.querySelector(".ypie .pb")?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], ySpinOpt);
      fadeTo(o.b.querySelector(".yrt")); fadeTo(o.b.querySelector(".yft"));
      // 閉じた形の輪は、円グラフの環と同じ直径に置いたまま薄くする（大きさは変えない）
      const sw = `${dl * 50 / (2 * RING_R)}px`; // 動きを付けた後は箱の大きさを測り直さない（測ると動きの中の大きさになる）
      rsvg?.animate([{ opacity: 1, width: sw }, { opacity: 0, width: sw, offset: 0.4 }, { opacity: 0, width: sw }], ySpinOpt);
      yi?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.25 }, { opacity: 0 }], ySpinOpt); // 丸の白い地は早めに消す（円グラフの真ん中の値を隠さない）
    } else {
      // 閉じた枠の円グラフ（ふだんは隠れている）を出して薄くする。絵は丸の中の絵が受け持つ
      //  円グラフは開いた形の大きさのまま、環が閉じた形の輪に重なるように置く（閉じた形の小さな箱に押し込まない）
      const pw = dl * PIE_VW / (2 * PIE_R), at = { visibility: "visible", opacity: 1, inset: "auto", left: "50%", top: "50%", width: `${pw}px`, height: `${pw * 200 / PIE_VW}px`, translate: "-50% -50%" };
      o.b.querySelector(".ypw")?.animate([at, at], ySpinOpt);
      o.b.querySelector(".ypie .pb")?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], ySpinOpt);
      for (const el of o.b.querySelectorAll(".ypie .pim")) hide(el);
      rsvg?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], ySpinOpt);
      yi?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], ySpinOpt); // 丸の白い地は小さくなってから出す
      for (const el of o.b.querySelectorAll(":scope > :is(b, .yrk)")) fadeTo(el, 0.5);
    }
  }
  // 開いた枠の入口（「食材活用 ›」「確率分布 ›」）は、円グラフが手前に回りきってから薄く現す（開くときも、開いた枠を替えるときも）
  const side = g.querySelector(".yside");
  if (side) side.animate([{ opacity: 0 }, { opacity: +getComputedStyle(side).opacity }], { duration: 200, delay: YSPIN_MS, easing: "ease-out", fill: "backwards" });
}
// 開いた枠の評価の 1 行（円グラフの上）：小さな順位の輪、%ile、「○匹に 1 匹」（比べる相手は「?」の前提に書く）
function yRate(id, k) {
  const t = rankTop(id, k);
  if (t == null) return "";
  const pct = rankPct(t), odds = pct < 50 ? "半分より下" : `${Math.round(100 / Math.max(t, 0.01)).toLocaleString("ja-JP")} 匹に 1 匹`;
  return `<span class="yrp">${rankText(pct)}</span><span class="yro">${odds}</span>`;
}
const DET_NAME = { b: "きのみの内訳", i: "食材の内訳", s: "スキルの内訳" }; // 枠のボタンの読み上げだけに使う（内訳に見出しの文字は置かない）
function resultCells(id) {
  const { H, cols, ind, ctx, kinds } = yieldCols(id), h = H[BAND];
  if (DET && !cols.some((o) => o.k === DET)) setDet(null); // スキルの枠が無い個体に移ったら閉じる
  // 中身だけ置く。「?」はおてつだいの中で 1 つ（切り替えの右。resultView）。開いている内訳の前提（detailBody が PRE.ydet に置く）も後ろに足す
  const base = [...DETAIL_PRE, ...skillPre(id), ...yieldPre(id), rankLegend()];
  preQ("detail", () => [...base, ...(DET && PRE.ydet?.length ? [`<b>${DET_NAME[DET]}</b>`, ...PRE.ydet] : [])]);
  const n = cols.length, open = cols.findIndex((o) => o.k === DET), rot = yRotFor(n, open), phi = yPhi(n, open);
  const cell = (o, i) => {
    // 丸と輪の箱（.yring）の中に円グラフ（.ypw）も置き、開くと箱が大きくなって円グラフに替わる（動きは yvalsAnim）
    const [pie, foot] = framePie(id, o.k, h, ind, ctx, kinds);
    // 開いた枠は、円グラフの上に評価の 1 行、下に凡例。同じ種族の中の順位（22-rating.js）
    const inner = `<span class="yrt"><span class="yrate" data-rate="${o.k}">${yRate(id, o.k)}</span></span>${yRing(o.img, o.multi, `<span class="ypw">${pie}</span>`)}<b data-v="y${o.k}">${o.f(o.v(h))}</b>${rankCell(id, o.k)}${foot ? `<span class="yft">${foot}</span>` : ""}`;
    const lv = rankLv(id, o.k); // 順位の濃さときらめき（22-rating.js）
    const [bx, by] = open >= 0 && i !== open ? yRingPos(n, i * 360 / n + rot, phi).map(Math.round) : [0, 0]; // 開いているときの奥の枠の置き場
    return `<button type="button" class="yv${rankHi(id, o.k) ? " hi" : ""}${rankTop9(id, o.k) ? " top" : ""}" style="--x:${bx}px;--y:${by}px;${lv ? `--lv:${lv}` : ""}" data-i="${i}" data-label="${o.label}" data-det="${o.k}" aria-expanded="${DET === o.k}" aria-label="${yvName(id, o.k, o.label, o.f(o.v(h)))}">${inner}</button>`;
  };
  // 見出しは置かない。おてつだいの回数は時間帯の切り替えのボタンの中、「?」は切り替えの右
  //  開いた枠の右の入口（「食材活用 ›」など）は、図の右下に置く（detSide）
  const side = open >= 0 ? detSide(id) : "";
  return `<div class="yvals${open >= 0 ? " yspin" : ""}" data-band-on="${BAND}" data-n="${n}" data-rot="${rot}" data-phi="${phi}" style="--n:${n}">${cols.map(cell).join("")}${side ? `<div class="yside${(BAND === "aw" && DET === "i") || DET === "s" ? " ymid" : ""}">${side}</div>` : ""}</div>`;
}
// 内訳（data-res2。稼働のスライダーで一緒に差し替える）：開いた枠の円グラフ（framePie）の下に置く、右の入口（または睡眠中のいつのまに育成）と。高さは中身で決まる
//  きのみ：睡眠中のいつのまに育成だけ。食材：起床中は「食材活用 ›」、睡眠中はいつのまに育成
//  スキル：起床中は「確率分布 ›」（得るものは開いた枠の札）
// 睡眠中のいつのまに育成
const sneakyNote = (z) => { const sat = sneakyAt(z); return `<span class="dnote">${MOON}<span class="dnt">${sat ? `<b>${sat}</b> から いつのまに育成` : "いつのまに育成にならない"}</span></span>`; };
const fmtFx = (v) => (Math.abs(v) < 0.05 ? "—" : Math.abs(v) >= 100 ? Math.round(v).toLocaleString("ja-JP") : P.pyFixed(v, 1));
function detailBody(id) {
  if (!DET) return "";
  const { H, ind, ctx } = yieldCols(id), h = H[BAND];
  PRE.ydet = detPre(id, DET, h, ind, ctx); // 内訳の前提は、おてつだいの「?」の後ろに足す（resultCells）
  // 見出しの文字は置かない（枠のすぐ下に開くので、どの内訳かは分かる）。起床中と睡眠中の割合は、時間帯の切り替えのボタンの中（resultView）
  // きのみと食材の個数とエナジーは、開いた枠の円グラフ（framePie）に出し、右の入口は図の右下（detSide）。ここに置くものは無い
  return ""; // スキルの得るものは、開いた枠の環の下の縁の札（pieSkill）
}
// 開いた枠の入口：スキルはどの時間帯でも「確率分布 ›」、起床中の食材は「食材活用 ›」（どちらも円の真ん中の値の下）。睡眠中のきのみと食材はいつのまに育成（図の右下）
function detSide(id) {
  if (DET === "s") return `<button class="drill sm" type="button" data-act="skill">確率分布</button>`; // スキルはどの時間帯でも（確率分布の面は起床中のグラフと睡眠中の値）
  if (BAND === "aw") return DET === "i" ? uc5Drill(id) : "";
  if (BAND !== "sl") return "";
  const c = cond(id);
  return sneakyNote(sim(id, c.lv, "sleep", c.sleep));
}
// 内訳の「?」：比べる相手の条件と、1 回あたりの量や確率の出どころ
function detPre(id, k, h, ind, ctx) {
  const out = [], f = fxOf(ind), u = EN.unitEnergy(ind, f.eff), lb = skillLabel(ctx.skillName);
  if (k === "b") {
    out.push(`きのみ 1 個は ${P.pyG(u.berry)} エナジー（Lv${ind.level}。フィールドのボーナスと好きなきのみの倍率は含めない）`);
    if (u.skill > 0) out.push(`${lb} 1 回は ${P.pyG(Math.round(u.skill))} エナジー（スキル Lv${f.lv}）`);
    if (FX.zoneRate(f.eff, f.lv, 1) > 0) out.push("きのみゾーンで上がるエナジーは数えない（スキルの内訳に割合で出す）");
  } else if (k === "i") {
    const ks = Object.keys(h.byKind).filter((x) => ingE(x) > 0);
    out.push(`食材 1 個のエナジーは食材ごとの基本の値（${ks.map((x) => `${U.INGREDIENT_JA[x] || x} ${ingE(x)}`).join("、")}。料理は含めない）`);
    out.push(...skillPre(id).filter((x) => x.startsWith("食材") || x.includes("すべての食材")));
    if ((h.other ?? 0) > 0) out.push("食材ゲットで出る、食材の並びにない食材は数えない（スキルの内訳に個数で出す）");
  } else {
    const fx = FX.skillRows(f.en, f.vt, f.lv);
    for (const r of fx) out.push(`${r.name}：1 回 ${r.sign}${P.pyG(Math.round(r.per * 1000) / 1000)}${r.unit}（スキル Lv${f.lv}${r.reach ? `、${r.reach}` : ""}）`);
    if (FX.teamBerry(f.eff, f.lv) > 0) out.push(`仲間のきのみは 1 回に仲間 4 匹へ 1 匹 ${FX.teamBerry(f.eff, f.lv) / FX.TEAM_MATES} 個。きのみの種類と Lv は仲間ごとに違うので、エナジーにせず個数で出し、きのみの枠の値と順位には入れない`);
    if ((h.other ?? 0) > 0) out.push("その他の食材は、食材ゲットで出る食材の並びにない食材。どの食材が出るかが決まらないので、エナジーにせず個数で出し、食材の枠の値と順位には入れない");
    if (FX.isCopySkill(f.en, f.vt)) out.push("ゆびをふるとスキルコピーは、どのスキルがどの割合で出るかを確かめていないので、効果の量を出さない");
    out.push("量はスキル Lv ごとの表から出した期待値。確率で起きる効果は確率を掛けた値");
    out.push("チーム全体では、効果が仲間に分かれて届く量の合計。仲間は自分を含めて 5 匹の仮定");
  }
  out.push("順位は同じ種族・Lv・食材の並びの中で、せいかくとサブスキルを抽選した場合の位置。スキル Lv は相手も同じとし、スキルレベルアップは数えない。銀種と真っ白ミントは自分だけに当て、相手には当てない");
  return out;
}
// 計算の前提のうち、スキルに効く行：
//  1 行目は「<きのみ・食材・ゆめのかけら>は<スキル>の獲得分（…）を含む」、2 行目は「<スキル>は…で計算」。おてつだいの回数を増やすスキルは「きのみと食材は<スキル>によるおてつだい回数の増加分を含む」
const ING_FACTOR = { "Ingredient Draw S (Super Luck)": 0.86, "Ingredient Draw S (Hyper Cutter)": 1 + 0.1668 }; // calc/js/uc1.js の SKILL_ING_FACTOR（1 回の量に掛けた期待値の係数）
function skillPre(id) {
  const out = [];
  try {
    const ctx = skillCtx(id), en = ctx.ind.base.skill, lb = skillLabel(ctx.skillName), lv = cond(id).lv;
    if (ctx.kind === "ing") {
      const cands = drawCands(id, lv), raw = ctx.per / (ING_FACTOR[en] ?? 1);
      if (cands?.any) out.push(`食材は${lb}の獲得分（食材あたり ${P.pyFixed(ctx.per / cands.any, 1)} 個）を含む`, `${lb}は、すべての食材を入手済みと仮定して計算`); // 
      else if (Array.isArray(cands)) out.push(`食材は${lb}の獲得分（${en === "Ingredient Draw S (Super Luck)" ? "86% で" : ""}食材あたり ${P.pyG(Math.round(raw))} 個）を含む`); // 候補の割り方は書かない
      if (en === "Ingredient Draw S (Hyper Cutter)") out.push(`${lb}は大成功（${P.pyG(Math.round((ING_FACTOR[en] - 1) * 10000) / 100)}% で 2 倍）込で計算`); // 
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
//  差し替えは時間帯の切り替えと同じ形で通す（60-render.js の swapKeep：絵を使い回し、繰り返す動きをページの時計にそろえる）
function patchResult(id) {
  swapKeep($("detail"), () => {
    const v = $("detail").querySelector("[data-res]"); if (v) v.innerHTML = resultCells(id);
    const s = $("detail").querySelector("[data-res2]"); if (s) s.innerHTML = detailBody(id);
  });
  const c = cond(id), hc = { aw: sim(id, c.lv, "awake", c.awake).helps, sl: sim(id, c.lv, "sleep", c.sleep).helps }; // 切り替えのボタンの中のおてつだいの回数
  const sp = detBandPct(id); // 開いている枠の割合
  for (const b of ["aw", "sl"]) { const e = $("detail").querySelector(`[data-v="hp${b}"]`); if (e) e.textContent = `${hc[b]}回`; const m = $("detail").querySelector(`[data-v="hs${b}"]`); if (m && sp) m.textContent = `${sp[b]}%`; }
}
const sech = (t, right = "") => `<div class="sh sech"><h3>${t}</h3>${right ? `<span class="end">${right}</span>` : ""}</div>`; // section の見出し（src/ds.css の .sh）
function resultView(p) {
  const id = p.id;
  // 詳細は値の行のすぐ下。開け閉めは 60-render.js の keepMotion が高さを動かす（data-h）
  const c = cond(id), a = sim(id, c.lv, "awake", c.awake), z = sim(id, c.lv, "sleep", c.sleep), hc = { aw: a.helps, sl: z.helps };
  const q = `<button class="qb" type="button" data-pre="detail" aria-haspopup="dialog" aria-expanded="false" aria-label="計算の前提"></button>`; // 中身は resultCells が PRE.detail に置く
  return `<section class="yld" aria-label="産量"><div data-res>${resultCells(id)}</div>
    <div class="ydetw" id="ydet" data-h="ydet" data-res2>${detailBody(id)}</div>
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
const simIsDef = (id) => { const c = cond(id), d = simNeutral(); return !CAMP && !SNEAKY && SPD === 1 && Object.keys(d).every((k) => k === "evo" ? !c.fevo || c[k] === d[k] : c[k] === d[k]); }; // 進化の行き先は進化させるときだけ見る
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
//  simCond：条件の組。grow は「育成ブースト」の chip、env は「環境」の chip（いいキャンプチケット、常時いつのまに育成、おてつだいスピードダウンの受け口の属性）、
//   hb は「環境」の行の最後に足す chip（おてつだいのおてつだいボーナスの数。選抜には無い）、
//   work は稼働時間の行、reset は戻すアイコンの受け口、def は開いたときのままか（戻すアイコンを押せない形に）
// 戻すアイコン（仮定をすべて外す）。おてつだいは section の見出しの右端、選抜は環境の行の右端
const resetBtn = (attr, def) => `<button type="button" class="creset" ${attr} aria-label="仮定をすべて外す"${def ? " disabled" : ""}></button>`;
const simCond = ({ grow, camp, sneaky, spd, hb = "", work, reset, def }) => `<div class="cgrid">
    <span class="cl">育成<br>ﾌﾞｰｽﾄ</span><div class="tchips" role="group" aria-label="育成ブースト">${grow}</div>
    <span class="cl">環境</span><div class="tchips" role="group" aria-label="環境"><button type="button" class="tchip${CAMP ? " chg" : ""}" ${camp} aria-pressed="${CAMP}">いいキャンプチケット</button><button type="button" class="tchip${SNEAKY ? " chg" : ""}" ${sneaky} aria-pressed="${SNEAKY}">常時いつのまに育成</button>${simSpd(spd)}${hb}${reset ? resetBtn(reset, def) : ""}</div>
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
  const simBody = simCond({ grow: `${evo}${seed("silver", "銀種")}${seed("gold", "金種")}${mint}${slept}`, camp: 'data-act="camp"', sneaky: 'data-act="sneaky"', spd: "data-spd", hb, work });
  const pane = (k, html) => `<div class="lvp" data-lvp="${k}"${(k === "lv") === lv ? "" : " inert"}>${html}</div>`;
  return `<section class="cnd" aria-label="${lv ? "レベリング" : "シミュレーション"}">${sech(`<span class="lvt"><span${lv ? ' aria-hidden="true"' : ""}>シミュレーション</span><span${lv ? "" : ' aria-hidden="true"'}>レベリング</span></span>${tg}${lv ? preQ("growth", PRE.growth || []) : ""}`, resetBtn('data-act="sim-reset"', detIsDef(id)))}<div class="ccard">${lvPick(p, lvs, ok)}<div class="lvsw">${pane("sim", simBody)}${pane("lv", lvBody)}</div></div></section>`;
}
// 計算の前提（「?」）：持ってくるものに足し込んだ理屈のうち、この個体に効いているものだけ
function yieldPre(id) {
  // 確率分布と比較の面に共通の前提は、ここ（おてつだい）に書く。文は 見本のコメントの形
  const out = ["スキル天井込で計算", "起床中は常にげんき 81 以上を維持する仮定で計算", "睡眠中はげんき 100 から減る仮定で計算"];
  if (!SNEAKY) out.push("起床中はおてつだいの度に回収する仮定で計算"); // 真っ白ミントは chip（使用済みは押せない chip）に出ているので書かない
  out.push("きのみと食材はエナジーで表示（スキルのエナジーはきのみに含む。フィールドのボーナスと料理は含めない）"); // 22-rating.js の yieldVal
  out.push("順位は同じ種族・Lv・食材の並びの中で、せいかくとサブスキルを抽選した場合の位置（サブスキルの色は 1 枠ごとに金 14・青 33・白 53%。フレンドメダルの金の確定枠は、きのみの順位で 1 枠、食材とスキルの順位で 0 枠とし、きのみでは相手の 1 枠目を金にする。ただしこの子の 1 枠目が金でなければ当てない）。スキル Lv は相手も同じとし、スキルレベルアップは数えない（睡眠中は所持数が平均の速さで埋まる仮定で概算）");
  return out;
}
