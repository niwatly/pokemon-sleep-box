// ボックス 21-yield.js：おてつだいの産量の枠を開いた形（円グラフ）と、開け閉めの動き（回転木馬）。
// 枠の並び、値、順位の置き場（yieldCols、resultCells）は 20-detail.js、順位の計算は 22-rating.js。
// 動きの長さの例外（YSPIN_MS）はこのファイルに閉じる（test/motion.test.mjs と test/app.spec.mjs の「動きの長さ」）
// ── 開いた枠の円グラフ ──
//  枠を押すと、その枠が回転木馬で手前に回ってきて大きくなり、丸と輪が円グラフ（1 重の環）に替わる（動きは yvalsAnim）。
//  環はエナジーの割合で扇に分け、境目に区切り線を引く。量は決まった 4 か所の下線の上に書き、鍵線で扇へ結ぶ。
//  塗りは順位の輪の色（--pc）、スキルの量の棒は --psk。スキルの枠は発動回数の分布の円。評価は円の上の 1 行（yRate）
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
//  絵と真ん中の値は扇やほかの文字と分けて置く（絵は .pb の外、値は別の svg の .ypv）。開け閉めのとき、閉じた形の同じ絵と値から動かす（yvalsAnim）
const PIE_R = 67, PIE_W = 9;
// 環は文字や絵と別の svg に分けて下に敷く。99.9 %ile の光（CSS の filter）は、svg の中の要素に掛けると Safari が描かないので、svg ごと光らせる
const PIE_RING = `<svg class="yprg" viewBox="${PIE_VB}" aria-hidden="true"><circle class="pring" r="${PIE_R}" fill="none" stroke-width="${PIE_W}" style="stroke:${PIE_ON}"/></svg>`;
// 真ん中の値も別の svg に分けて上に敷く。svg の中の文字を動かすと、1 コマごとに置き直しの計算が走ってコマ落ちするので、svg ごと動かす
const pieVal = (t) => `<svg class="ypv" viewBox="${PIE_VB}" aria-hidden="true"><text class="pc1" x="0" y="-11">${t}</text></svg>`;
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
  let aq = 0, cut = "", t = "", im = "";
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
  return `${PIE_RING}<svg class="ypie" viewBox="${PIE_VB}" role="img" aria-label="${label}"><g class="pb">${cut}${t}<text class="pc2" x="0" y="8">${center[1]}</text></g>${im}</svg>${pieVal(center[0])}`;
}
// スキルの枠：グラフにせず、環の下の縁に得るものの札を留める（1 重の環は閉じた形の輪と同じ色）
//  真ん中は閉じた形の丸の中のスキルの絵を薄く大きく敷き、その上に平均の発動回数。回数の分布は「確率分布 ›」の先
//  札は「短い言葉 ＋ 数」で、右の端はいつも数（届く相手は言葉の「チームの」「メンバーの」で言い分ける）。札は 2 枚まで
//  ほかの枠に入る分（エナジー）は、奥に下がった枠（きのみは右上、食材は左上）の真下に、輪郭だけの札で出す（どの枠の分かは位置で分かる）
const TAG_H = 20, TAG_GAP = 2, TAG_ROW = 230; // 札どうしの間（横に並べても縦に 2 段でも同じ）と、札を横に並べる幅の上限
const TAG_Y1 = PIE_R - 4, TAG_Y2 = 48; // 札の上の端。1 段は環に重ね、2 段の上の段は円の中の入口「確率分布 ›」（.yside.ymid）の押せる範囲より下から始める
// 札の言葉（効果の名前と届く相手から）。「チームの」は自分を含む 1 匹ずつ、「メンバーの」は仲間に届く分（合計）
const FX_SHORT = { "自分のげんきを回復": "自分のげんき", "仲間のげんきを回復": "メンバーのげんき", "げんきを回復|チーム全体で": "メンバーのげんき", "げんきを回復|1 匹あたり": "チームのげんき", "げんきが下がる": "チームのげんき", "仲間のきのみをゲット": "チームのきのみ", "きのみジュースをゲット": "きのみジュース", "おてつだいがすぐに完了|チーム全体で": "メンバーのおてつだい完了", "おてつだいがすぐに完了|ランダムな 1 匹に": "メンバーのおてつだい完了", "おてつだいがすぐに完了|1 匹あたり": "チームのおてつだい完了", "エスパータイプのきのみのエナジーを上げる": "きのみエナジー倍率", "なべの容量を増やす": "なべの容量", "料理の大成功の確率を上げる": "料理大成功の確率", "ゆめのかけらをゲット": "ゆめのかけら", "仲間のアメをゲット": "メンバーのアメ", "その他の食材をゲット": "その他の食材" };
const TAG_BASE = TAG_H / 2 + 4.3; // 札の文字の下端（札の上の端から。言葉と数の縦の真ん中が札の真ん中に来る）
const tagW = (t) => [...t].reduce((w, c) => w + (c.charCodeAt(0) > 0xff ? 12 : 7), 0) + 14; // 札の幅の見積もり（--text-xs の全角 12px、半角 7px と左右の内側）
function skillTags(id, h, ind) {
  const f = fxOf(ind), out = [];
  if (!FX.isCopySkill(f.en, f.vt)) {
    for (const r of FX.skillRows(f.en, f.vt, f.lv)) {
      const v = Math.min(r.max ?? Infinity, r.per * h.skill);
      if (Math.abs(v) >= 0.05) out.push({ w: FX_SHORT[`${r.name}|${r.reach}`] ?? FX_SHORT[r.name] ?? r.name, v: `${r.sign}${fmtFx(v)}${r.unit === "%" ? "%" : ""}` });
    }
    if ((h.other ?? 0) >= 0.05) out.push({ w: "その他の食材", v: `+${fmtFx(h.other)}` });
  }
  return out.slice(0, 2);
}
// ほかの枠に入る分（エナジー）：きのみの枠はスキルのエナジーとスキルで得たきのみ、食材の枠はスキルで得た食材
function skillSends(h, ind) {
  const feed = skillFeeds(ind), p = berryParts(h, ind), be = p.skill + (h.berrySkill ?? 0) * p.per;
  const ie = Object.entries(h.skKind ?? {}).reduce((t, [k, q]) => t + q * ingE(k), 0);
  return { b: feed.b && be >= 0.5 ? be : 0, i: feed.i && ie >= 0.5 ? ie : 0 };
}
const SEND_X = 168, SEND_Y = -50; // 奥の枠（開いた枠の輪の真ん中から (±144, -80)、YSPIN）の真下に置き、札の端を枠の端とほぼそろえる
function sendTag(side, e) {
  const t = `エナジー +${fmtE(e)}`, w = tagW(t), x = side > 0 ? SEND_X - w : -SEND_X;
  return `<g class="stag off"><rect x="${x}" y="${SEND_Y}" width="${w}" height="${TAG_H}" rx="${TAG_H / 2}"/><text x="${x + w / 2}" y="${SEND_Y + TAG_BASE}">エナジー <tspan class="sv">+${fmtE(e)}</tspan></text></g>`;
}
function pieSkill(id, h, ind, img) {
  const tags = skillTags(id, h, ind), snd = skillSends(h, ind), txt = (t) => `${t.w} ${t.v}`, ws = tags.map((t) => tagW(txt(t)));
  // 2 枚が横に収まらなければ縦に 2 段（上の段は入口の下から始め、下の段へ積む。図の下の端に収まる）
  const row = ws.reduce((a, w) => a + w, 0) + TAG_GAP * (ws.length - 1) <= TAG_ROW, y0 = row ? TAG_Y1 : TAG_Y2;
  let x = row ? -(ws.reduce((a, w) => a + w, 0) + TAG_GAP * (ws.length - 1)) / 2 : 0, tg = (snd.b ? sendTag(1, snd.b) : "") + (snd.i ? sendTag(-1, snd.i) : "");
  tags.forEach((t, i) => {
    const w = ws[i], tx = row ? x : -w / 2, y = row ? y0 : y0 + i * (TAG_H + TAG_GAP);
    tg += `<g class="stag"><rect x="${tx}" y="${y}" width="${w}" height="${TAG_H}" rx="${TAG_H / 2}"/><text x="${tx + w / 2}" y="${y + TAG_BASE}">${esc(t.w)} <tspan class="sv">${t.v}</tspan></text></g>`;
    x += w + TAG_GAP;
  });
  const label = `平均 ${fmtS(h.skill)} 回` + tags.map((t) => `、${txt(t)}`).join("") + (snd.b ? `、きのみの枠へエナジー ${fmtE(snd.b)}` : "") + (snd.i ? `、食材の枠へエナジー ${fmtE(snd.i)}` : "");
  const bg = img ? `<image class="pim pbg" href="${img}" x="-48" y="-48" width="96" height="96"/>` : ""; // 環の内側いっぱいに近い大きさ
  return `${PIE_RING}<svg class="ypie" viewBox="${PIE_VB}" role="img" aria-label="${label}">${bg}<g class="pb"><text class="pc2" x="0" y="8">回（平均）</text>${tg}</g></svg>${pieVal(fmtS(h.skill))}`;
}
// 枠ごとの円グラフ（SVG の文字列）
function framePie(id, k, h, ind, ctx, kinds) {
  const src = (html) => html?.match(/src="([^"]+)"/)?.[1];
  if (k === "b") {
    // きのみの枠の値はきのみとスキルのエナジー。スキルのエナジー（エナジーチャージなど）は環の薄い扇で、量は発動回数
    const p = berryParts(h, ind), bs = h.berrySkill ?? 0, bq = h.berry - bs;
    const it = [{ img: src(ctx.berryIcon(16)), name: ctx.berryName, e: bq * p.per, q: bq, se: bs * p.per, sq: bs }];
    if (p.skill >= 0.5) it.push({ img: src(skillImg(ctx.skillName, 16)), name: skillLabel(ctx.skillName), e: 0, q: 0, se: p.skill, sq: h.skill, u: "回" });
    const lab = `${ctx.berryName} ${fmtQ(h.berry)} 個` + (it[1] ? `、${it[1].name} ${fmtS(h.skill)} 回 ${fmtE(p.skill)} エナジー` : "");
    return pieSvg(it, [fmtE(p.own + p.skill), "エナジー"], lab, src(skillImg(ctx.skillName, 16)));
  }
  if (k === "i") {
    const ks = kinds.length ? kinds : Object.keys(h.byKind), sk = h.skKind ?? {};
    const it = ks.map((x) => { const sq = sk[x] ?? 0, q = (h.byKind[x] ?? 0) - sq; return { img: imgUrl(`ing/${x}.webp`), name: U.INGREDIENT_JA[x] || x, e: q * ingE(x), q, se: sq * ingE(x), sq }; });
    const E = it.reduce((t, x) => t + x.e + x.se, 0);
    return pieSvg(it, [fmtE(E), "エナジー"], it.map((x) => `${x.name} ${fmtQ(x.q + x.sq)} 個`).join("、"), src(skillImg(ctx.skillName, 16)));
  }
  return pieSkill(id, h, ind, src(skillImg(ctx.skillName, 28)));
}
// 枠を開け閉めする動き（回転木馬）：枠は上から見下ろした輪の上に等間隔に並び、開いた枠が手前に回ってきて大きくなる。
//  ほかの枠は輪の奥（左上と右上）に小さく下がる。閉じた形の並び（左から順）は、真ん中を手前に向けた輪とみる。枠はいつも 3 つ
//  面を丸ごと描き直すので、描き直す前の形（輪の真ん中の位置と幅、薄さ、輪の向き）を取っておき、輪に沿って今の形まで動かす。動きを減らす設定では動かさない
//  長さはデザインシステムの例外の 0.45 秒（YSPIN_MS。回る道筋を目で追えるように）
const YSPIN_MS = 450;
const YSPIN = { ax: 144, ay: 53 }; // 輪の横と縦の半径（px）。奥の枠は開いた枠の輪の真ん中から (±144, -80)。幅 360px の画面でも輪が端から 16px 空く。円グラフの左右の量の列の上の隅に置く
const YSTEP = 120, YSIDE = 66; // 枠どうしの間の角度と、閉じた並びの端の枠を手前の弧の上とみるときの角度（横の位置が閉じた並びの端とほぼ合う）
// 輪の上の i 番目の枠の角度（0 が手前）。open は開いている枠（無ければ -1）
//  閉じた並びでは、これから開く枠と閉じたばかりの枠（turn）を手前の弧の上、ほかの端の枠を奥の置き場と同じ角度とみる。どの枠も行き先と逆へ動かない
const yAngle = (i, open, turn) => (open >= 0 ? (i - open) * YSTEP : (i - 1) * (i === turn ? YSIDE : YSTEP));
// 輪の上の deg 度の点の、手前の点（0 度）から見た位置と手前らしさ（1 が手前、-1 が奥）
//  横は奥の置き場（±120 度）がいちばん外で、手前からそこまでと、そこから反対の置き場までを、どちらも一方向に進む（置き場より外へふくらんで画面の端に掛からない）
function yRingPos(deg) {
  const d = ((deg % 360) + 540) % 360 - 180, a = Math.abs(d), rad = (v) => v * Math.PI / 180, z = Math.cos(rad(d));
  const x = a <= YSTEP ? Math.sin(rad(a * 90 / YSTEP)) : Math.cos(rad((a - YSTEP) * 90 / (180 - YSTEP)));
  return [YSPIN.ax * x * Math.sign(d), YSPIN.ay * (z - 1), z];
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
const yBox = (r, gr) => ({ x: r.left + r.width / 2 - gr.left, y: r.top + r.height / 2 - gr.top, w: r.width });
// 枠の値と %ile（閉じた形は丸の下と上、開いた形は円グラフの真ん中と評価の 1 行）：真ん中の位置（面の左上から）と幅、薄さ
//  「○体に 1 体」（odd）は %ile と同じ比で並べたまま動かす。閉じた形では隠れているので、%ile の右に並べたと見なした位置を持ち、実際の置き場は at に持つ。閉じる動きの途中は見えているので、見えている位置をそのまま使う
function yTexts(b, gr) {
  const open = b.getAttribute("aria-expanded") === "true", out = {};
  for (const [k, sel] of [["val", open ? ".pc1" : ":scope > b"], ["pct", open ? ".yrt .yrp" : ".yrk"]]) {
    const el = b.querySelector(sel), r = el?.getBoundingClientRect();
    if (!r?.width) continue; // 順位が出る前の %ile は空
    // 円グラフの値は svg ごと動かす。svg の真ん中（動きの中心）から見た文字の真ん中のずれを c に持つ
    const svg = el.ownerSVGElement, q = svg?.getBoundingClientRect();
    out[k] = { ...yBox(r, gr), o: +getComputedStyle(svg ?? el).opacity, el: svg ?? el, c: q ? [r.left + r.width / 2 - q.left - q.width / 2, r.top + r.height / 2 - q.top - q.height / 2] : [0, 0] };
  }
  const el = b.querySelector(".yrt .yro"), p = out.pct;
  if (el && p) {
    const at = yBox(el.getBoundingClientRect(), gr), q = yBox(b.querySelector(".yrt .yrp").getBoundingClientRect(), gr), k = p.w / q.w;
    out.odd = { ...(getComputedStyle(el).visibility === "visible" ? at : { x: p.x + (at.x - q.x) * k, y: p.y + (at.y - q.y) * k, w: at.w * k }), o: +getComputedStyle(el).opacity, el, at, c: [0, 0] };
  }
  return out;
}
// 面の下に続く部品（面の外の入れ物の続きも）。開け閉めの間、前の位置から滑らせる
function yAfter(g) {
  const out = [];
  for (let e = g; e && e !== $("detail"); e = e.parentElement) for (let q = e.nextElementSibling; q; q = q.nextElementSibling) out.push(q);
  return out;
}
function yvalsSnap() {
  const g = $("detail").querySelector(".yvals");
  if (!g) return null;
  const gr = g.getBoundingClientRect(), nodes = {};
  for (const b of g.querySelectorAll(".yv")) {
    const ring = yRingOf(b);
    nodes[b.dataset.det] = { x: ring.cx - gr.left, y: ring.cy - gr.top, w: ring.d, o: +getComputedStyle(b).opacity, icons: yIcons(b, ring), texts: yTexts(b, gr) };
  }
  // 途中で押し直したときは、滑っている下の部品までの高さ
  const q = yAfter(g)[0], tf = q ? getComputedStyle(q).transform : "none";
  return { h: g.offsetHeight + (tf === "none" ? 0 : new DOMMatrix(tf).f), n: +g.dataset.n, open: g.querySelector('.yv[aria-expanded="true"]')?.dataset.det, nodes };
}
// 開け閉めの動きの決まり：
//  1. 拡大・縮小するのは枠（輪と絵）だけ。前の輪が今の輪にちょうど重なる倍率から始める
//  2. 値と %ile は消さずに、前の位置と大きさから今の位置と大きさへ動かす。値は枠と一緒に輪に沿って回り、%ile は枠の動きを打ち消してまっすぐ動く。
//     「○体に 1 体」は %ile と並んでまっすぐ動く。閉じた形と奥の枠では出さないので、動きながら薄く出し、薄く消す（奥の枠の値と %ile も同じ）
//  3. ほかの文字と飾り（入口、星、丸の地）は、動きの終わりに見えているものだけを、終わりの濃さまで薄く出す。
//     形が入れ替わる枠では、大きさの合わない飾り（星、丸の地）は動きの間は隠す
//  4. 薄さは、ここの Web Animations だけが受け持つ（CSS の transition を重ねない）
// 動きを付ける。transform と opacity は、ほかの値と同じ動きに混ぜると描画の専用の処理に任せられず、画面が重いとコマ落ちして
//  入れ子の動き（枠と中の文字）がずれるので、分けて付ける
const ySpinOpt = { duration: YSPIN_MS, easing: "linear" }; // 道筋は yvalsAnim で間引いて置く（ease は ease(u) で掛ける。ゆっくり動き出してゆっくり止まる）
function yMove(el, kf) {
  const rest = Object.keys(kf[0]).filter((k) => !["offset", "transform", "opacity"].includes(k));
  if (rest.length) el.animate(kf.map((f) => Object.fromEntries(["offset", ...rest].filter((k) => f[k] != null).map((k) => [k, f[k]]))), ySpinOpt);
  el.animate(kf.map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !rest.includes(k)))), ySpinOpt);
}
function yvalsAnim(s) {
  const g = $("detail").querySelector(".yvals");
  for (const a of g ? [g.getAnimations({ subtree: true }), yAfter(g).map((q) => q.getAnimations())].flat(2) : []) if (!a.animationName && !a.transitionProperty) a.cancel(); // 途中の動きは今の形（s）から引き継ぐ
  if (!s || !g || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (s.n !== +g.dataset.n) return;
  const yHeightOpt = { duration: YSPIN_MS, easing: "cubic-bezier(.37, 0, .63, 1)" }; // 面の高さは ease(u) と同じ曲線
  const ease = (u) => (1 - Math.cos(Math.PI * u)) / 2, N = 24, gr = g.getBoundingClientRect();
  const h = g.offsetHeight;
  // 面の高さは終わりの高さのまま変えず、下に続く部品（面の外の入れ物の続きも）を前の位置から滑らせる。高さを動かすと、下の全部の置き直しが 1 コマごとに走ってコマ落ちする
  //  中身が一瞬はみ出しても下の部品に重ねない。切るのは下の端だけ（上と左右は、輪の奥を通る枠がはみ出してよい）
  if (h !== s.h) {
    const yClip = (d) => `inset(-100vh -100vw ${d}px -100vw)`;
    g.animate({ clipPath: [yClip(h - s.h), yClip(0)] }, yHeightOpt);
    for (const q of yAfter(g)) q.animate({ transform: [`translateY(${s.h - h}px)`, "none"] }, yHeightOpt);
  }
  const now = [...g.querySelectorAll(".yv")].map((b, i) => {
    const r = b.querySelector(".yring"), ring = yRingOf(b), sc = r.getBoundingClientRect().width / (r.offsetWidth || 1);
    return { b, i, x: ring.cx - gr.left, y: ring.cy - gr.top, w: ring.d, sc, o: +getComputedStyle(b).opacity, icons: yIcons(b, ring), texts: yTexts(b, gr), was: s.nodes[b.dataset.det] };
  });
  // 輪の上の位置（手前の点を面の真ん中に置く）。手前の点の高さは今の形の枠の位置の平均から決め、ずれは端で打ち消す
  const openAt = now.findIndex((o) => o.b.getAttribute("aria-expanded") === "true"), wasAt = now.findIndex((o) => o.b.dataset.det === s.open);
  const to = (i) => yAngle(i, openAt, wasAt);
  // 開いた枠を替えるときは、輪を近い方へ回す
  const from = (i) => { const d = to(i) - yAngle(i, wasAt, openAt); return to(i) - (openAt >= 0 && wasAt >= 0 && Math.abs(d) > 180 ? d - Math.sign(d) * 360 : d); };
  const fy = now.reduce((t, o) => t + o.y - yRingPos(to(o.i))[1], 0) / now.length;
  const E = (deg) => { const [x, y, z] = yRingPos(deg); return [gr.width / 2 + x, fy + y, z]; };
  // 終わりの濃さまで、後半で薄く出す（終わりに見えないものは動かさない）
  const fadeTo = (el, from = 0.4) => { if (!el) return; const cs = getComputedStyle(el), o = +cs.opacity; if (cs.display === "none" || !o) return; el.animate([{ opacity: 0 }, { opacity: 0, offset: from }, { opacity: o }], ySpinOpt); };
  const hide = (el) => el?.animate([{ opacity: 0 }, { opacity: 0 }], ySpinOpt);
  for (const o of now) {
    if (!o.was) continue;
    const t0 = from(o.i), t1 = to(o.i), [ex0, ey0] = E(t0), [ex1, ey1] = E(t1);
    const kf = [], path = []; // path：枠の輪の真ん中と、今の形からの倍率
    for (let k = 0; k <= N; k++) {
      const u = k / N, e = ease(u), [ex, ey, z] = E(t0 + (t1 - t0) * e);
      const px = ex + (1 - e) * (o.was.x - ex0) + e * (o.x - ex1), py = ey + (1 - e) * (o.was.y - ey0) + e * (o.y - ey1);
      const w = Math.exp(Math.log(o.was.w) + (Math.log(o.w) - Math.log(o.was.w)) * e);
      path.push({ u, e, px, py, s: w / o.w });
      kf.push({ offset: u, transform: `translate(${(px - o.x) / o.sc}px, ${(py - o.y) / o.sc}px) scale(${w / o.w})`, opacity: o.was.o + (o.o - o.was.o) * e, zIndex: Math.round(3 + 2 * z) });
    }
    yMove(o.b, kf);
    for (const [k, t] of Object.entries(o.texts)) {
      const t0 = o.was.texts[k];
      if (!t0) { fadeTo(t.el); continue; }
      if (!t0.o && !t.o) continue;
      const at = t.at ?? t;
      yMove(t.el, path.map(({ u, e, px, py, s: q }) => {
        const L = (v0, v1) => v0 + (v1 - v0) * e;
        // 値は輪の真ん中からの離れ方を、%ile と「○体に 1 体」は面の上の位置をまっすぐつなぐ
        const x = k === "val" ? px + L(t0.x - o.was.x, t.x - o.x) : L(t0.x, t.x), y = k === "val" ? py + L(t0.y - o.was.y, t.y - o.y) : L(t0.y, t.y);
        const sc = L(t0.w, t.w) / at.w / q, m = (d, i) => (d + (1 - sc) * t.c[i]) / o.sc; // 動きの中心と文字の真ん中のずれの分を足す
        return { offset: u, transform: `translate(${m((x - px) / q - (at.x - o.x), 0)}px, ${m((y - py) / q - (at.y - o.y), 1)}px) scale(${sc})`, opacity: L(t0.o, t.o), ...(k === "odd" && { visibility: "visible" }) };
      }));
      if (k === "odd") t.el.closest(".yrt").animate({ overflow: ["visible", "visible"] }, ySpinOpt); // 閉じた形では枠の幅で切っている
    }
    // 開いた形と閉じた形が入れ替わる枠：絵は消さずに前の位置から今の位置へ動かし、輪は同じ大きさのまま薄く入れ替える
    const open = o.b.getAttribute("aria-expanded") === "true", wasOpen = s.open === o.b.dataset.det;
    if (open === wasOpen) continue;
    const dl = o.w / o.sc; // 輪の直径（枠の中の px）
    for (const [k, ic] of Object.entries(o.icons)) {
      const w0 = o.was.icons[k], pu = ic.u ? ic.u / o.sc : 1; // 円グラフの中は、図の座標の 1 が pu px（枠の中の px）
      if (!w0) { fadeTo(ic.el); continue; }
      const kf = [];
      for (let k2 = 0; k2 <= N; k2++) {
        const u = k2 / N, e = ease(u), L = (v0, v1) => v0 + (v1 - v0) * e;
        // 輪の真ん中からの離れ方を、画面の px でまっすぐつなぐ（輪の直径の比でつなぐと、いったん外へ飛び出す）
        const at = (a) => L(w0[a] * o.was.w, ic[a] * o.w) / (path[k2].s * o.w);
        kf.push({ offset: u, transform: `translate(${(at("x") - ic.x) * dl / pu}px, ${(at("y") - ic.y) * dl / pu}px) scale(${L(w0.w, ic.w) / ic.w})`, opacity: L(w0.o, ic.o) });
      }
      ic.el.animate(kf, ySpinOpt);
    }
    // 星（99 %ile 以上のきらめき）は形ごとに置き場が違うので、動きの間は隠し、終わりで出す
    const ring = o.b.querySelector(".yring");
    for (const pseudoElement of ["::before", "::after"]) ring.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], { duration: YSPIN_MS, easing: "linear", pseudoElement });
    for (const el of o.b.querySelectorAll(".yst i")) hide(el);
    const yi = o.b.querySelector(".yi"), rsvg = o.b.querySelector(".yring > svg");
    if (open) {
      for (const el of o.b.querySelectorAll(".yprg, .ypie .pb")) el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], ySpinOpt);
      // 閉じた形の輪は、円グラフの環と同じ直径に置いたまま薄くする（大きさは変えない）
      const sw = `${dl * 50 / (2 * RING_R)}px`; // 動きを付けた後は箱の大きさを測り直さない（測ると動きの中の大きさになる）
      if (rsvg) yMove(rsvg, [{ opacity: 1, width: sw }, { opacity: 0, width: sw, offset: 0.4 }, { opacity: 0, width: sw }]);
      yi?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.25 }, { opacity: 0 }], ySpinOpt); // 丸の白い地は早めに消す（円グラフの真ん中の値を隠さない）
    } else {
      // 閉じた枠の円グラフ（ふだんは隠れている）を出して薄くする。絵と真ん中の値は、閉じた形の絵と値が受け持つ
      //  円グラフは開いた形の大きさのまま、環が閉じた形の輪に重なるように置く（閉じた形の小さな箱に押し込まない）
      const pw = dl * PIE_VW / (2 * PIE_R), at = { visibility: "visible", opacity: 1, inset: "auto", left: "50%", top: "50%", width: `${pw}px`, height: `${pw * 200 / PIE_VW}px`, translate: "-50% -50%" };
      o.b.querySelector(".ypw")?.animate([at, at], ySpinOpt);
      for (const el of o.b.querySelectorAll(".yprg, .ypie .pb")) el.animate([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], ySpinOpt);
      for (const el of o.b.querySelectorAll(".ypie .pim, .ypv")) hide(el);
      rsvg?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], ySpinOpt);
      // 丸の白い地は小さくなってから出す。中の絵は上で動かすので、丸ごとは薄くしない
      if (yi) { const bg = getComputedStyle(yi).backgroundColor; yi.animate([{ backgroundColor: "transparent" }, { backgroundColor: "transparent", offset: 0.6 }, { backgroundColor: bg }], ySpinOpt); }
    }
  }
  // 開いた枠の入口（「食材活用 ›」「確率分布 ›」）と順位の「?」は、円グラフが手前に回りきってから薄く現す（開くときも、開いた枠を替えるときも）
  for (const el of g.querySelectorAll(".yside, .yrq")) el.animate([{ opacity: 0 }, { opacity: +getComputedStyle(el).opacity }], { duration: 200, delay: YSPIN_MS, easing: "ease-out", fill: "backwards" });
}
