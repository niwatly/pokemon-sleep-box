// 食材活用 20-fig.js：図の区画（横棒、カギ線、時刻の軸、ほかの食材の行、変化の動き）。
// build（scripts/build.mjs）が src/uc5/app/*.js を名前の順につなぎ、1 つの関数 window.UC5MOUNT（'use strict'）に包んで dist/box/uc5/app.js にする。
// ファイルをまたいで同じ関数の中の名前として見える（2026-11-05 区画ごとに分けた。docs/design.md「食材活用の区画」）。
// ボックスが食材活用を開くたびに UC5MOUNT(B) を呼び、1 回分の画面を作る（2026-11-06 iframe から取り込んだ。B はボックスから渡すもの。00-base.js）
// ---------- 3 図 ----------
let ctx2d = null;
function textW(s, px, wt) { ctx2d = ctx2d || document.createElement('canvas').getContext('2d'); ctx2d.font = `${wt || 400} ${px}px "Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",system-ui,sans-serif`; return ctx2d.measureText(s).width; }
window.__fig = null;
// ---------- 図の変化のアニメーション ----------
// 前の図と新しい図の要素を「種類＋役割（data-k）＋食材（data-bar）＋個体（data-m）＋濃さ＋同じ鍵の中の順番」で対応させる。
// 3つの段階に分けて動かす（合計 360ms）:
//   出る 0〜120ms: 消える要素はその場で薄れる（棒は左端を保って縮む）
//   動く 60〜320ms: 対応した要素は位置と大きさを前の値から新しい値へ。数字（個数・時刻・見出しの回分）は数えながら変わる
//   入る 140〜360ms: 新しい要素はその場で現れる（棒は左端から伸びる、点線は区切りから下へ落ちる）。中身の替わった文字は、古い文字が出る段階で薄れ、新しい文字が入る段階で現れる
// 前の動きの途中で次の操作が来たら、段階を分けずに 160ms で動かす
const MORPH_ATTRS = ['x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r'];
let morphRaf = 0, morphBusy = false;
function morphKeys(svgEl) {
  const cnt = new Map(), out = new Map();
  for (const e of svgEl.querySelectorAll(':scope > rect, :scope > line, :scope > circle, :scope > text, :scope > image')) { // 絵（食材の絵）も対応させて動かす（2026-11-06）
    const base = [e.tagName, e.getAttribute('data-k'), e.getAttribute('data-bar'), e.getAttribute('data-m'), e.getAttribute('fill-opacity')].map((x) => x || '').join('|');
    const n = cnt.get(base) || 0; cnt.set(base, n + 1); out.set(base + '|' + n, e);
  }
  return out;
}
const NUM_RE = /^([+]?)(-?[\d,]*\d(?:\.\d+)?)(h?)$/;
function numParts(str) { const m = NUM_RE.exec(String(str).trim()); if (!m) return null; const d = m[2].split('.')[1]; return { pre: m[1], v: +m[2].replace(/,/g, ''), suf: m[3], dec: d ? d.length : 0, comma: m[2].includes(',') }; }
function numFmt(p, v) { let s = v.toFixed(p.dec); if (p.comma) s = Number(s).toLocaleString('en-US', { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }); return p.pre + s + p.suf; }
function morph(el, mo, html) {
  const then = () => { if (mo.then) mo.then(); };
  const oldSvg = el.querySelector('svg');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const old = oldSvg && !reduce && !mo.instant ? morphKeys(oldSvg) : null; // instant＝動かさずに差し替える（書体が届いた後の測り直し。2026-11-04）
  const oldVals = old ? new Map([...old].map(([k, e]) => [k, { a: Object.fromEntries(MORPH_ATTRS.filter((x) => e.hasAttribute(x)).map((x) => [x, +e.getAttribute(x)])), text: e.tagName === 'text' ? e.textContent : null, nums: e.tagName === 'text' ? [...e.querySelectorAll('tspan[data-num]')].map((t) => t.textContent) : [], plain: e.tagName === 'text' && !e.children.length }])) : null;
  const quick = morphBusy;
  cancelAnimationFrame(morphRaf);
  el.innerHTML = html;
  if (!old) { morphBusy = false; return then(); }
  // 段取り: 抜ける → 動く → 入る。下の段の新しい要素と棒の中の白い数字は、上の段が落ち着いてから
  const P = mo.stage2 ? { out: [0, 200], move: [0, 300], in: [120, 200], xout: [0, 100], xin: [60, 200], late: [160, 160], low: [160, 200] } : quick ? { out: [0, 160], move: [0, 160], in: [0, 160], xout: [0, 100], xin: [40, 140], late: [60, 140], low: [60, 140] }
    : { out: [0, 120], move: [60, 260], in: [100, 240], xout: [0, 100], xin: [60, 220], late: [200, 140], low: [220, 200] };
  // 動きの長さはデザインシステムの --duration（200ms）に収める（2026-11-05 利用者「ds 準拠でなおそう」。前は最長 420ms）。
  //  目盛りの上限が変わる 2 段の切り替え（xm → stage2）は、2 段で 200ms（1 段 100ms）
  { const budget = mo.xm || mo.stage2 ? 100 : 200, end = Math.max(...Object.values(P).map(([d, l]) => d + l)), k = Math.min(1, budget / end); for (const v of Object.values(P)) { v[0] *= k; v[1] *= k; }
    // 同じ場所で文字が替わるとき（数でない文字、数の形が違う）は、古い文字が消え終えてから新しい文字を出す（重ねない。2026-11-06 利用者「全部直そうか」。M13 で 50〜200ms 読めなかった）
    const xe = P.xout[0] + P.xout[1]; P.xseq = [xe, Math.max(40, Math.min(budget, end * k) - xe)]; }
  const LOW = new Set(['pt', 'ring', 'proj', 'guide', 'lead', 'ytick', 'miss', 't', 'tc-word', 'tc-line', 'tc-amt', 'yaxis', 'tc-v', 'g16', 'el0', 'el1', 'el2']);
  const svgNew = el.querySelector('svg');
  const tracks = svgNew.querySelectorAll(':scope > [data-k="track"]');
  // 消える要素の写しは、背景の帯（行の地）より上、ほかの要素より下に置く
  const anchor = tracks.length ? tracks[tracks.length - 1].nextSibling : (svgNew.querySelector(':scope > defs') ? svgNew.querySelector(':scope > defs').nextSibling : svgNew.firstChild);
  const tw = [], seen = new Set();
  const isLow = (e) => LOW.has(e.getAttribute('data-k') || '');
  const isOnC = (e) => (e.getAttribute('style') || '').includes('--onC') || (e.getAttribute('fill') || '').includes('--onC');
  // 要素に opacity の属性があれば、そこまで現れ、そこから消える（ほかの食材の絵の .7 は 2026-12-04 周 8 でやめた。今は持つ要素が無い）
  const baseOp = (e) => (e.hasAttribute('opacity') ? +e.getAttribute('opacity') : 1);
  const fadeIn = (e, ph) => { e.style.opacity = '0'; tw.push({ e, ph: ph || (isLow(e) ? 'low' : isOnC(e) ? 'late' : 'in'), op: [0, baseOp(e)] }); };
  const bandKey = (e) => [e.getAttribute('data-bar'), e.getAttribute('data-k'), e.getAttribute('fill-opacity')].join('|');
  const enterRects = [], exitRects = [];
  const grow = (e) => {
    if (e.tagName === 'rect' && e.hasAttribute('data-m')) {
      // 棒は区間の起点（data-x0）を中心に伸びる
      const w = +e.getAttribute('width'), x = +e.getAttribute('x'), x0 = e.hasAttribute('data-x0') ? +e.getAttribute('data-x0') : x;
      e.setAttribute('width', 0); e.setAttribute('x', x0);
      const t = { e, ph: 'in', pairs: [['width', 0, w], ['x', x0, x]] }; tw.push(t); enterRects.push(t); return;
    }
    if (e.tagName === 'line' && e.getAttribute('data-k') === 'proj') { const y1 = +e.getAttribute('y1'), y2 = +e.getAttribute('y2'); e.setAttribute('y2', y1); tw.push({ e, ph: 'low', pairs: [['y2', y1, y2]] }); return; }
    fadeIn(e, isLow(e) ? 'low' : isOnC(e) ? 'late' : e.tagName === 'text' ? 'xin' : 'in');
  };
  const swapText = (k, e) => { const c = old.get(k).cloneNode(true); svgNew.insertBefore(c, anchor); tw.push({ e: c, ph: 'xout', op: [1, 0], rm: true, easeIn: true }); fadeIn(e, 'xseq'); };
  // 数えながら替えられるのは、前と後が同じ形の数（前後の記号、単位、小数の桁、桁区切り）のときだけ
  // ほかの食材の行は、消える食材が消え終えてから残る食材を詰める（詰める絵が消える絵と数の上を通り、重なって読めなかった。2026-11-06）
  const mph = (e) => (e.getAttribute('data-k') === 'oic' || e.getAttribute('data-k') === 'other' ? 'xseq' : 'move');
  const sameForm = (a, b) => a && b && a.pre === b.pre && a.suf === b.suf && a.dec === b.dec && a.comma === b.comma;
  for (const [k, e] of morphKeys(svgNew)) {
    const ov = oldVals.get(k);
    if (!ov) { grow(e); continue; }
    seen.add(k);
    if (e.tagName === 'text') {
      const nn = [...e.querySelectorAll('tspan[data-num]')];
      const strip = (t, nums) => nums.reduce((acc, n) => acc.replace(n, '#'), t);
      const newText = e.textContent;
      if (ov.plain && !e.children.length) {
        if (ov.text !== newText) {
          const pa = numParts(ov.text), pb = numParts(newText);
          if (sameForm(pa, pb)) { tw.push({ e, ph: mph(e), count: [pa.v, pb.v, pb] }); e.textContent = numFmt(pb, pa.v); }
          else { swapText(k, e); continue; }
        }
      } else if (ov.text !== newText) {
        if (nn.length === ov.nums.length && strip(ov.text, ov.nums) === strip(newText, nn.map((t) => t.textContent))) {
          nn.forEach((t, i) => { const pa = numParts(ov.nums[i]), pb = numParts(t.textContent); if (sameForm(pa, pb)) { tw.push({ e: t, ph: 'move', count: [pa.v, pb.v, pb] }); t.textContent = numFmt(pb, pa.v); } });
        } else { swapText(k, e); continue; }
      }
    }
    if (e.getAttribute('data-k') === 'track') continue; // 背景の帯は動かさない
    const pairs = [];
    for (const x of MORPH_ATTRS) if (x in ov.a && e.hasAttribute(x)) { const to = +e.getAttribute(x); if (Math.abs(to - ov.a[x]) > 0.05) { pairs.push([x, ov.a[x], to]); e.setAttribute(x, ov.a[x]); } }
    if (pairs.length) tw.push({ e, ph: mph(e), pairs });
  }
  // 消える要素: 前の図から写して置き、その場で薄れる（棒は起点へ縮む、背景の帯は薄れるだけ）
  for (const [k, e] of old) if (!seen.has(k)) {
    const c = e.cloneNode(true); svgNew.insertBefore(c, anchor);
    if (c.tagName === 'rect' && c.hasAttribute('data-m')) {
      const w = +c.getAttribute('width'), x = +c.getAttribute('x'), x0 = c.hasAttribute('data-x0') ? +c.getAttribute('data-x0') : x;
      const t = { e: c, ph: 'out', pairs: [['width', w, 0], ['x', x, x0]], rm: true }; tw.push(t); exitRects.push(t);
    } else if (c.tagName === 'text') tw.push({ e: c, ph: 'xout', op: [1, 0], rm: true, easeIn: true });
    else tw.push({ e: c, ph: 'out', op: [baseOp(c), 0], rm: true });
  }
  // 同じ個体・同じ食材の区間が、濃さだけ替わるとき（例: 料理を替えて区切りが動き、余り→料理に使う分）は、抜けて入り直さず、その場で位置と濃さを動かす
  const mb = (e) => e.getAttribute('data-m') + '|' + e.getAttribute('data-bar');
  for (const t of [...enterRects]) {
    const cands = exitRects.filter((x) => mb(x.e) === mb(t.e)); if (!cands.length) continue;
    const [, , x1] = t.pairs.find((p) => p[0] === 'x'), [, , w1] = t.pairs.find((p) => p[0] === 'width');
    const x = cands.sort((p, q) => Math.abs(+p.e.getAttribute('x') - x1) - Math.abs(+q.e.getAttribute('x') - x1))[0];
    const hadFo = t.e.hasAttribute('fill-opacity'), ox = +x.e.getAttribute('x'), ow = +x.e.getAttribute('width'), of = x.e.hasAttribute('fill-opacity') ? +x.e.getAttribute('fill-opacity') : 1, nf = t.e.hasAttribute('fill-opacity') ? +t.e.getAttribute('fill-opacity') : 1;
    t.e.setAttribute('x', ox); t.e.setAttribute('width', ow); t.e.setAttribute('fill-opacity', of);
    t.pairs = [['x', ox, x1], ['width', ow, w1], ['fill-opacity', of, nf]]; t.ph = 'move'; t.clearFo = !hadFo;
    x.e.remove(); tw.splice(tw.indexOf(x), 1); exitRects.splice(exitRects.indexOf(x), 1); enterRects.splice(enterRects.indexOf(t), 1);
  }
  // 同じ行・同じ濃さで抜ける区間と入る区間があれば（サポートの置き換え）、同時に動かす
  const exitKeys = new Set(exitRects.map((t) => bandKey(t.e))), enterKeys = new Set(enterRects.map((t) => bandKey(t.e)));
  const fin = (t) => { for (const [x, , to] of t.pairs) t.e.setAttribute(x, to); };
  for (const t of enterRects) if (exitKeys.has(bandKey(t.e))) { fin(t); t.e.style.opacity = '0'; t.ph = 'move'; t.pairs = null; t.op = [0, 1]; }
  for (const t of exitRects) if (enterKeys.has(bandKey(t.e))) { t.pairs = null; t.ph = 'move'; t.op = [1, 0]; t.easeIn = true; }
  // 4: 目盛りは前の尺度の位置から動く（入る目盛りは前の尺度での位置から、抜ける目盛りは新しい尺度の位置へ）
  const tickMap = (svgEl) => { const m = new Map(); for (const t of svgEl.querySelectorAll(':scope > text[data-k="xtick"]')) m.set(+t.textContent, +t.getAttribute('x')); return m; };
  const fit = (m) => { const v = [...m.keys()].sort((a, b) => a - b); if (v.length < 2) return null; const a = v[0], b = v[v.length - 1]; const k = (m.get(b) - m.get(a)) / (b - a); return (n) => m.get(a) + (n - a) * k; };
  const fo = fit(tickMap(oldSvg)), fn = fit(tickMap(svgNew));
  if (fo && fn) for (const w of tw) {
    if (w.e.getAttribute('data-k') !== 'xtick') continue;
    const n = +w.e.textContent;
    if (!w.rm && w.op) { const to = +w.e.getAttribute('x'), from = fo(n); w.e.setAttribute('x', from.toFixed(1)); w.pairs = [['x', from, to]]; w.ph = 'move'; w.easeIn = false; }
    else if (w.rm && w.op) { const from = +w.e.getAttribute('x'); w.pairs = [['x', from, fn(n)]]; w.ph = 'xout'; w.op = [1, 0]; w.easeIn = false; } // 抜ける目盛りは動き出してすぐ消える（重ならない）
  }
  if (!tw.length) { morphBusy = false; return then(); }
  // 動きの始まりは最初のコマの時刻（performance.now と requestAnimationFrame の時刻の元がずれても、毎回同じ動きになるように。2026-11-05 コマ撮りで揺れた）
  let t0 = null; const easeOut = (t) => 1 - Math.pow(1 - t, 3), easeIn = (t) => t * t;
  const END = Math.max(...tw.map((w) => P[w.ph][0] + P[w.ph][1]));
  morphBusy = true;
  const step = (now) => {
    if (t0 == null) t0 = now;
    const el2 = now - t0;
    for (const w of tw) {
      const [d, l] = P[w.ph], r = Math.min(1, Math.max(0, (el2 - d) / l)), k = w.easeIn ? easeIn(r) : easeOut(r);
      if (w.op) w.e.style.opacity = String(w.op[0] + (w.op[1] - w.op[0]) * k);
      if (w.pairs) for (const [x, f, to] of w.pairs) w.e.setAttribute(x, (f + (to - f) * k).toFixed(2));
      if (w.count) w.e.textContent = numFmt(w.count[2], w.count[0] + (w.count[1] - w.count[0]) * k);
    }
    if (el2 < END) morphRaf = requestAnimationFrame(step);
    else { morphBusy = false; for (const w of tw) { if (w.clearFo) w.e.removeAttribute('fill-opacity'); if (w.rm) w.e.remove(); else if (w.op) w.e.style.opacity = ''; if (w.count) w.e.textContent = numFmt(w.count[2], w.count[1]); } then(); }
  };
  morphRaf = requestAnimationFrame(step);
}

let lastXM = 0;
function renderFig(o = {}) {
  if (typeof o !== 'object') o = {};
  // R8（2026-10-25 ユーザー案C）
  //  上: 横＝個数。食材ごとの横棒＝1日（16h）に持ってくる数。区切り＝その食材の1回分の必要数（行ごとにずれる）
  //      区切りの左の中央＝1回分の必要数、右の中央＝余り
  //  下: 縦＝時刻（上が0h、下が16h）、横＝個数（上と同じ）。区切りから真下に落とした所に、1回分たまる時刻の点と時刻
  const el = byId('fig');
  const Wd = el.clientWidth;
  if (!Wd) return; // 料理を選ぶ間は図を出さない（#app.mealpick。2026-11-04 C 案）。幅 0 で描くと負の幅になる
  // 2026-11-04（点検）: 文字は design-system の大きさ（見出しの値 22px、食材名・料理名 15px、ほか 13px）にそろえた。前は図の高さで 10〜13px に縮めていた
  //  図の高さは中身に合わせる（前は 200px 固定で、料理を選ぶ前は半分以上が空いていた）。各場合の高さ Hc を決めて done() が #fig に書く
  const F1 = 22, FM = 15, FS = 13;
  const LW = 112 + (IMGON ? 18 : 0); // 絵を出すときは食材名の前に 16px の絵の分を足す
  const pad = 10, x0 = pad, xb0 = x0 + LW, xb1 = Wd - pad - 6, xr1 = Wd - pad;
  // 見出しの段は料理の絵（22px）が入る高さに。上と目盛りの数字との間を少し空ける（2026-11-04 利用者。375×509 で見出しが目盛りの数字に付きそうだった）
  const P = { top: 2, hdr: 0, tick: 24, row: 22, bot: 6 };
  const yH = P.top + P.hdr / 2, yK = P.top + P.hdr + P.tick / 2, yR = P.top + P.hdr + P.tick;
  // 時刻の段（基準の料理のときだけ）: 行の下から。yTop と yBot は行の数が決まってから置く
  let yTop = 0, yBot = 0, Hc = P.top + P.hdr + P.bot;
  // 縦の範囲: 0h〜一番遅い点（16hで頭打ち）。定点の目盛りを置かないので、点の散らばりに合わせて広げる
  let tMax = Th();
  const sy = (t) => yTop + Math.min(Math.max(t, 0), tMax) / tMax * (yBot - yTop);
  const bh = 14;
  const meal = mealOf(), ace = hasAce(), ids = teamIds(S.team);
  const order = S.team.filter((k) => idOf(k));
  const svg = [];
  const T = (tx, ty, s, o = {}) => svg.push(`<text x="${(+tx).toFixed(1)}" y="${(+ty).toFixed(1)}" font-size="${o.fs || FM}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.w ? ` font-weight="${o.w}"` : ''} class="num" style="fill:var(${o.c || '--ink'})${o.halo ? ';stroke:var(--surface);stroke-width:3px;paint-order:stroke' : ''}" dominant-baseline="central"${o.id ? ` data-k="${o.id}"` : ''}${o.bar ? ` data-bar="${o.bar}"` : ''}>${s}</text>`);
  const R = (x, y, w, h, fill, o = {}) => { if (w <= 0.05) return; svg.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" style="fill:${fill}"${o.fo != null ? ` fill-opacity="${o.fo}"` : o.op ? ` class="sur"` : ''}${o.rx ? ` rx="${o.rx}"` : ''}${o.clip ? ` clip-path="url(#${o.clip})"` : ''}${o.k ? ` data-k="${o.k}"` : ''}${o.bar ? ` data-bar="${o.bar}"` : ''}${o.data ? ` ${o.data}` : ''}/>`); };
  const L = (x1, y1, x2, y2, c, o = {}) => svg.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" style="stroke:var(${c})" stroke-width="${o.w || 1}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}${o.bar ? ` data-bar="${o.bar}"` : ''}${o.data ? ` ${o.data}` : ''}/>`);
  const info = { fig: 'r8', mode: 'none', head: null, rows: [], reached: null };
  // 料理の一覧を開いている間は、図を見出しの段だけにする（一覧は図の下に並べ、図に重ねない。2026-11-04）
  const done = () => { figSlider(el, false); /* 2026-11-05 利用者: 図をなぞって稼働時間を変える操作はやめた（同期は残す） */ window.__fig = info; el.dataset.w = Wd; el.dataset.eq = info.eq === false ? 'ng' : 'ok'; const Hd = Math.ceil(Hc); el.style.height = Hd + 'px'; morph(el, o, `<svg viewBox="0 0 ${Wd} ${Hd}" aria-hidden="true"><defs><clipPath id="barclip"><rect x="${xb0}" y="0" width="${xb1 - xb0}" height="${Hd}"/></clipPath></defs>${svg.join('')}</svg>`); };
  // C 案: 料理名は上の料理の枠に出すので、図の見出しの段はなくし、値は目盛りの段の左（食材名の列の上）に置く
  const head = (v, u) => {
    if (v) T(x0, yK, v, { fs: FM, w: 700, id: 'head-v', bar: u || 'none' });
    if (u) T(x0 + (v ? textW(v, FM, 700) + 3 : 0), yK, u, { fs: FS, c: '--ink2', id: 'head-u', bar: u });
    return Infinity;
  };
  // ほかの食材（料理に使わない食材）: 図の一番下に、入らなければ折り返して全部書く（2026-11-04 点検。前は見出しの右に入る分だけ書き、残りを「…」で切っていた）
  const LH = FS + 6;
  // ほかの食材（料理に使わない食材）: 「ほかの食材」のあとに食材の絵と数を並べる（2026-11-05 利用者「アイコンにしようか。控えめ具合は今のままで」）。絵は薄めない（2026-12-04 backlog 34 周 8。控えめに見せるのは --ink3 の数の文字に任せる）。
  //  文字は --ink3、絵は少し薄く。入らなければ折り返す。y0 が null なら描かずに行の数だけ返す
  const drawOther = (pairs, y0) => {
    if (!pairs.length) return 0;
    const lab = 'ほかの食材', IC = 16, GAP = 10;
    let x = x0 + textW(lab, FS) + 8, line = 0;
    if (y0 != null) T(x0, y0 + LH * 0.5, lab, { fs: FS, c: '--ink3', id: 'other' });
    for (const [k, n] of pairs) {
      const w = (ingImg(k) ? IC + 3 : textW(sh(k), FS) + 3) + textW(String(n), FS);
      if (x + w > xr1) { line++; x = x0; }
      if (y0 != null) {
        const yc = y0 + LH * (line + 0.5);
        // 食材ごとに対応させる（data-bar）。食材が減って並びが詰まると、残る食材の絵と数が新しい位置へ動き、消える食材は薄れる（2026-11-06。前は並びの順で対応させ、別の食材の数どうしが数え替わっていた）
        if (ingImg(k)) svg.push(`<image href="${ingImg(k)}" x="${x}" y="${(yc - IC / 2).toFixed(1)}" width="${IC}" height="${IC}" data-k="oic" data-bar="${esc(sh(k))}" />`);
        T(x + (ingImg(k) ? IC + 3 : 0), yc, (ingImg(k) ? '' : esc(sh(k)) + ' ') + n, { fs: FS, c: '--ink3', id: 'other', bar: esc(sh(k)) });
      }
      x += w + GAP;
    }
    return line + 1;
  };

  // 覚えている料理がキャンチケの切り替えでなべに入らなくなったときは、見出しにそう書く（料理チップの「入らない」の代わり。戻すと戻る）
  const outM = !meal && S.meal ? W[!S.camp].M.meals.find((m) => m.name === S.meal) : null;
  const pickL = outM ? `${outM.label}は入らない` : '料理を選ぶ';
  if (!ace && !meal) { head('', '', pickL, true); return done(); } // 高さは見出しの段だけ
  const noAce = !ace;
  const parts = M().partsOf(ids), rate = M().rateOf(ids);
  const shares = (k) => UC5.meal.sharesOf(parts, rate, k, order.map((key) => [key, idOf(key)]));

  if (!meal) {
    info.mode = 'day';
    const A = day(ids);
    const ks = Object.keys(A).filter((k) => A[k] >= 0.5).sort((a, b) => M().ORDER[a] - M().ORDER[b]);
    head(fmtE(teamE(ids)), '食材エナジー', pickL, true); info.head = teamE(ids); // 料理を選ぶ前は幅の中の食材（右の列の頭が幅。2026-11-05 前は 16h）
    T(xr1, yK, fmtH(Th()), { fs: FS, c: '--ink3', anchor: 'end' });
    Hc = yR + P.row * Math.min(4, ks.length) + P.bot;
    ks.slice(0, 4).forEach((k, r) => { const yc = yR + P.row * (r + 0.5); if (ingImg(k)) svg.push(`<image href="${ingImg(k)}" x="${x0}" y="${(yc - 8).toFixed(1)}" width="16" height="16" data-k="icon" data-bar="${esc(sh(k))}"/>`); T(x0 + (ingImg(k) ? 19 : 0), yc, esc(sh(k)), { fs: FM, id: 'name', bar: esc(sh(k)) }); T(xr1, yc, Math.round(A[k]), { fs: FM, anchor: 'end', id: 'day', bar: esc(sh(k)) }); });
    return done();
  }

  const base = st(ids, meal);
  const amt = base.A;
  const rows = Object.keys(meal.need).sort((a, b) => M().ORDER[a] - M().ORDER[b]);
  const ycOf = (r) => yR + P.row * (r + 0.5);
  const ratios = {}; for (const k of rows) ratios[k] = (amt[k] || 0) / meal.need[k];
  const v = servings(meal, amt);
  const reached = rows.every((k) => ratios[k] >= 1 - 1e-9);
  const choke = noAce ? new Set() : chokeOf(ratios, reached);
  info.mode = 'base'; info.head = v; info.reached = reached;

  // 見出し: 値（料理名は上の料理の枠に）。2026-11-05 利用者: 回分の数は図の左上から、上の料理の枠（絵の右上の「×1.6」）へ移した
  const oth = noAce ? [] : Object.entries(base.sur).filter(([k]) => !(k in meal.need)).map(([k, x]) => [k, Math.round(x)]).filter(([, x]) => x >= 1).sort((a, b) => M().ORDER[a[0]] - M().ORDER[b[0]]);
  // 区画の決まり（docs/design.md「食材活用の区画」。2026-11-05 利用者「まだ縦幅に無駄が多くない？割合で指定してたりするの？」で改め）:
  //  メンバー選びの間の図の高さは、行の間隔 24px・食材 4 行分・ほかの食材 1 行分で決まる一定の px（面の高さによらない）。食材が 3 行の料理は下が 1 行分空く。
  //  料理を替えても図の高さが変わらず、一覧が動かない。固定の分＝目盛りの段、行（24px×4）、時刻の段（2＋46px）、ほかの食材の行（4px 空けて 1 行 LH）、下の余白
  const OG = 4, MAXR = 4;
  if (!noAce) {
    P.row = 24;
    const othRows = drawOther(oth, null); // 行の数だけ数える（折り返すときだけ伸びる）
    const figH = yR + P.row * MAXR + 2 + 46 + OG + LH * Math.max(1, othRows) + P.bot;
    // 基準の料理: 行の下に時刻の段（46px）、その下に ほかの食材の文。基準の料理の「作れない」は出さない（下の時刻の段の「16hでそろわない」と同じことを言うため。2026-11-04）
    yTop = yR + P.row * rows.length + 2; yBot = yTop + 46;
    drawOther(oth, yBot + OG);
    Hc = figH;
  } else Hc = yR + P.row * rows.length + P.bot;

  // 個数の目盛り: 料理だけで決める（チームを替えても区切りの位置が動かない）。一番多い必要数の3倍まで。はみ出す棒は端で止めて ›
  const raw = Math.max(...rows.map((k) => meal.need[k])) * 3;
  const stepOf = (r) => (r > 240 ? 80 : r > 120 ? 40 : 20), roundX = (r) => Math.ceil(r / stepOf(r)) * stepOf(r);
  const XMc = roundX(raw), step0 = stepOf(XMc);
  // 目盛りの上限が変わる切り替えは2段で見せる: ①前の目盛りのまま中身（行・区切り・棒の色分け）を変える ②目盛りを伸び縮みさせる
  if (!o.xm && !o.stage2 && lastXM && lastXM !== XMc && el.querySelector('svg') && !morphBusy) return renderFig({ xm: lastXM, then: () => renderFig({ stage2: true }) });
  const XM = o.xm || XMc, step = o.xm ? (XM > 240 ? 80 : XM > 120 ? 40 : 20) : step0;
  if (!o.xm) lastXM = XM;
  const sx = (n) => xb0 + Math.min(Math.max(n, 0), XM) / XM * (xb1 - xb0);
  for (let n = 0; n <= XM; n += step) T(sx(n), yK, n, { fs: FS, c: '--ink3', anchor: n === 0 ? 'start' : n === XM ? 'end' : 'middle', id: 'xtick', bar: 'v' + n });

  // 上: 食材の行
  const pts = [];
  const arr = UC5.meal.arrivalTimes(rate, meal);
  rows.forEach((k, r) => {
    const bar = esc(sh(k));
    const yc = ycOf(r), n = meal.need[k], a = noAce ? 0 : (amt[k] || 0), bold = choke.has(k);
    if (ingImg(k)) svg.push(`<image href="${ingImg(k)}" x="${x0}" y="${(yc - 8).toFixed(1)}" width="16" height="16" data-k="icon" data-bar="${bar}"/>`);
    T(x0 + (ingImg(k) ? 19 : 0), yc, esc(sh(k)), { fs: FM, w: bold ? 700 : null, id: 'name', bar });
    R(xb0, yc - bh / 2, xb1 - xb0, bh, 'var(--track)', { rx: 2, bar: 'slot' + r, data: 'data-k="track"' });
    const sh_ = shares(k), xn = sx(n);
    // 棒の濃さ: 区切りまで（料理に使う分）＝濃い／区切り〜そろう時刻の量（そろったときの余り）＝中／そろう時刻〜16h＝ごく淡い
    const aT = Math.min(a, (rate[k] || 0) * base.ts);
    const band = (v0, v1, o) => { if (v1 <= v0 + 1e-9) return; let off = 0; const x = sx(v0), w = sx(v1) - x; for (const [key, p] of sh_) { R(x + off, yc - bh / 2, w * p + 0.15, bh, colorVar(key), { bar, clip: 'barclip', data: `data-m="${esc(key)}" data-x0="${x.toFixed(2)}"`, ...o }); off += w * p; } };
    // 棒はそろう時刻の量で止める（そろわなければ16h）。区切りの外＝そろったときの余り
    if (aT > 0) { band(0, Math.min(aT, n), { k: 'used' }); band(n, aT, { fo: 0.55 }); }
    // 区切り（1回分の必要数）
    L(xn, yc - bh / 2 - 2, xn, yc + bh / 2 + 2, '--ink', { w: 1.6, bar, data: 'data-k="cut"' });
    // 数: 区切りの左の中央＝必要数、右の中央＝余り。足りなければ区切りの右に不足
    // 1回分の必要数は食材名のすぐ右（図の外）
    T(x0 + LW - 6, yc, n, { fs: FS, c: '--ink3', anchor: 'end', id: 'need', bar });
    if (!noAce) {
      if (aT > XM) T(xb1 + 1, yc, '›', { fs: FM, c: '--ink3' });
      // 区切りに届かない行は、集まる数を棒の中（狭ければ棒の右）に。届く行は余りだけ（集まる数＝必要数＋余り）
      if (aT < n - 1e-9 && aT >= 0.5) {
        const cTxt = String(Math.round(aT)), xa = sx(aT), wIn = xa - xb0;
        if (wIn > textW(cTxt, FS) + 6) T((xb0 + xa) / 2, yc, cTxt, { fs: FS, w: 700, anchor: 'middle', c: '--onC', id: 'cnt', bar });
        else T(xa + 3, yc, cTxt, { fs: FS, w: 700, c: '--ink2', halo: true, id: 'cnt', bar });
      }
      if (aT >= n - 1e-9) {
        const sur = Math.round(aT - n), sTxt = String(sur), xa = sx(aT), wOut = xa - xn;
        if (wOut > textW(sTxt, FS) + 6) T((xn + xa) / 2, yc, sTxt, { fs: FS, w: 700, anchor: 'middle', c: '--ink', id: 'r', bar });
        else T(xa + 3, yc, sTxt, { fs: FS, w: 700, c: sur >= 1 ? '--ink' : '--ink3', id: 'r', bar });
      }
    }
    // 1回分たまる時刻
    const Tk = arr[k];
    pts.push({ k, Tk, xn, yc, bold, xT: sx(aT) });
    info.rows.push({ k: sh(k), need: n, amt: Math.round(a), right: aT < n - 1e-9 ? '不足' : String(Math.round(aT - n)), T: Tk });
  });

  // 下（2026-10-26 ユーザー案）: 時刻を横にした1本の線。0h〜16h（固定）の上に、食材ごとに1回分たまる時刻の点と「食材名 時刻」の札。
  //  対応づけは札の食材名。変化は点が横に動く量で見える。一番遅い点（そろう）は輪で囲み、左の列に「そろう ○h」
  if (!noAce) {
    // 2026-11-05: 軸の右端は固定の 16h をやめ、幅（ボックスの起床中の稼働時間）。この段を横になぞると幅が変わる（info.drag。下の「図を横になぞって幅を選ぶ」）
    const TH = Th(), xt0 = xb0, xt1 = xb1, sxT = (t) => xt0 + Math.min(Math.max(t, 0), TH) / TH * (xt1 - xt0);
    const yA = Math.round((yTop + yBot) / 2), rr = 4.5;
    info.drag = true;
    L(xt0, yA, xt1, yA, '--line', { w: 1, data: 'data-k="yaxis"' });
    const gStep = TH > 6 ? 4 : TH > 3 ? 2 : 1;
    for (let t = 0; t < TH - 1e-9; t += gStep) L(sxT(t), yA - 2.5, sxT(t), yA + 2.5, '--line', { w: 1, bar: 'g' + t, data: 'data-k="ytick"' });
    // 右端の目盛り（幅の値。2026-11-05 なぞる操作をやめたので、ほかの目盛りと同じ見た目に）
    L(xt1, yA - 4, xt1, yA + 4, '--line', { w: 1, data: 'data-k="tend"' });
    const T2r = reached ? base.TC : null;
    // 左の列: そろう時刻（そろわなければ何が足りないか）
    if (T2r != null) { T(x0, yA, 'そろう', { fs: FS, c: '--ink2', id: 'tc-word' }); T(x0 + textW('そろう', FS) + 4, yA, T2r.toFixed(1) + 'h', { fs: FM, w: 700, c: '--ink', id: 'tc-v' }); }
    // 誰も持ってこない食材があるときは、時間を延ばしてもそろわないので「チームでそろわない」（2026-11-04 点検。下に「× 食材」）
    // 2026-11-04（G2）: 16h でそろわないときも、誰も持ってこない食材があるときも「1回分に届かない」（見出しの数と同じ言い方）。持ってこない食材は下に「× 食材」
    // 2026-11-05 利用者: そろわないときの「1回分に届かない」と「× 食材」は出さない（図を見れば分かる）
    // 札の置き場: 点の上と下の1段ずつ（画面を伸ばさない）。重なる札は、その段の中で横に押し分け、点から細い引き出し線
    const fin = pts.filter((q) => isFinite(q.Tk)).sort((p, q) => p.Tk - q.Tk);
    const endL = fmtH(TH);
    T(xt1, yA + FS + 3, endL, { fs: FS, w: 700, c: '--ink3', anchor: 'end', id: 'g16' });
    const L0 = xt0 - LW + 4;
    const items = fin.map((q) => {
      const over = q.Tk > TH + 1e-9, choke = T2r != null && Math.abs(q.Tk - T2r) < 1e-9;
      const x = over ? xt1 : sxT(q.Tk), txt = `${q.Tk.toFixed(1)}h`; // 札は時刻だけ（食材はかぎ線で対応。2026-10-26 ユーザー）
      return { q, over, choke, x, txt, w: textW(txt, FS, choke ? 700 : 400) };
    });
    // 段: 食材の行で固定（上の棒の1・3行目＝線の上、2・4行目＝線の下）。チームを替えても札が段を跳ばない。下の段は右端の「16h」を避ける
    const up = items.filter((it) => rows.indexOf(it.q.k) % 2 === 0), dn = items.filter((it) => rows.indexOf(it.q.k) % 2 === 1);
    const place = (arr, extra, R0 = xt1) => {
      const bs = arr.map((it) => ({ it, c: Math.min(R0 - it.w / 2, Math.max(L0 + it.w / 2, it.x)) })).concat(extra).sort((p, q) => p.c - q.c);
      for (let k = 0; k < 60; k++) {
        for (let i = 1; i < bs.length; i++) { const a = bs[i - 1], b = bs[i], need = (a.w || a.it.w) / 2 + (b.w || b.it.w) / 2 + 6; if (b.c - a.c < need) { const m = (a.c + b.c) / 2; if (!a.fix) a.c = m - need / 2; if (!b.fix) b.c = m + need / 2; if (a.fix) b.c = a.c + need; if (b.fix) a.c = b.c - need; } }
        for (const p of bs) if (!p.fix) p.c = Math.min(R0 - p.it.w / 2, Math.max(L0 + p.it.w / 2, p.c));
      }
      for (const p of bs) if (p.it) p.it.lx = p.c;
    };
    place(up, []);
    // 集まらない食材（だれも持ってこない）: 左の列の「16hでそろわない」の真下に「×食材」（2026-10-26 右下だと小さい画面で「16h」と重なったため移した）
    //  下の段の札はこの文字も避ける
    //  2026-11-06: 下の段の右の端は「16h」の左（6px あけて）にする。前は「16h」を動かない札として並べたが、右の端（軸の右端）に寄った札（幅を超える時刻）が
    //  「16h」より右に並ぶと、右の端に押し戻されて「16h」に重なっていた（M13）
    place(dn, [], xt1 - textW(endL, FS, 700) - 6);
    const dyU = -(FS / 2 + rr + 3), dyD = FS / 2 + rr + 3;
    for (const [arr, d] of [[up, dyU], [dn, dyD]]) for (const it of arr) {
      const { q, x, lx, over, choke, txt } = it, qb = esc(sh(q.k)), ly = yA + d;
      if (Math.abs(lx - x) > Math.min(it.w / 2 - 2, 6)) L(x, yA + Math.sign(d) * (rr + 1), Math.min(Math.max(x, lx - it.w / 2), lx + it.w / 2), ly - Math.sign(d) * (FS / 2), '--line', { w: 0.8, bar: qb, data: 'data-k="lead"' });
      T(lx, ly, `${q.Tk.toFixed(1)}h`, { fs: FS, anchor: 'middle', w: choke ? 700 : null, c: over ? '--short' : choke ? '--ink' : '--ink2', halo: true, id: 't', bar: qb }); // 時刻は数えながら変わる。かぎ線の上に乗るので縁取り
      svg.push(over ? `<circle cx="${x.toFixed(2)}" cy="${yA}" r="${rr - 0.5}" style="fill:var(--surface);stroke:var(--short);stroke-width:1.5" data-k="pt" data-bar="${qb}"/>`
        : `<circle cx="${x.toFixed(2)}" cy="${yA}" r="${rr}" style="fill:var(--ink2);stroke:var(--surface);stroke-width:1.2" data-k="pt" data-bar="${qb}"/>`);
      if (choke) svg.push(`<circle cx="${x.toFixed(2)}" cy="${yA}" r="${rr + 2.2}" style="fill:none;stroke:var(--ink);stroke-width:1.2" data-k="ring"/>`);
    }
    // 区切りから時刻の点へのかぎ線（2026-10-26 ユーザー）: 区切りの中心から行に沿って横へ進み、点の真上で1回だけ折れて垂直に落ちる。
    //  背景の帯より上・棒より下に描く（棒の上には線を重ねない。棒のない所だけ見える）。点が区切りより左なら左へ進む
    const under = [];
    for (const it of items) {
      const q = it.q, qb = esc(sh(q.k)), x = it.x;
      under.push(`<line x1="${q.xn.toFixed(2)}" y1="${q.yc.toFixed(2)}" x2="${x.toFixed(2)}" y2="${q.yc.toFixed(2)}" style="stroke:var(--ink3)" stroke-width="0.9" stroke-dasharray="1.5 2" data-bar="${qb}" data-k="el1"/>`);
      under.push(`<line x1="${x.toFixed(2)}" y1="${q.yc.toFixed(2)}" x2="${x.toFixed(2)}" y2="${(yA - rr - 1).toFixed(2)}" style="stroke:var(--ink3)" stroke-width="0.9" stroke-dasharray="1.5 2" data-bar="${qb}" data-k="el2"/>`);
    }
    { const tr = svg.filter((x) => x.includes('data-k="track"')), ot = svg.filter((x) => !x.includes('data-k="track"')); svg.length = 0; svg.push(...tr, ...under, ...ot); }
  }
  if (reached) { const mn = Math.min(...rows.map((k) => ratios[k])); info.eq = Math.abs(mn - v) < 1e-9; }
  done();
}

// ---------- 図を横になぞって幅を選ぶ（2026-11-05 利用者「時間グラフは縦に短いから（横の戻る操作の）問題にならないはず」） ----------
// 時刻の段がある図（基準の料理を選び、エースがいる）だけ、図全体が幅のスライダー（role=slider。左右の矢印で 30 分ずつ）。
//  右へなぞると長く、左へなぞると短く（ボックスのスライダーと同じ向き）。10px で 30 分。60〜1080 分
//  なぞっている間は図（と軸の右端の値）だけを描き直す。離したら（キーボードは最後の操作から 150ms 後に）メンバーの値・一覧を測り直し、ボックスへ知らせる（B.awakeChanged）
//  料理の一覧は見えている間だけ測る（見えていなければ、次に料理の枠を開いたとき。引き算: 見えない物を測らない）
//  縦になぞった操作は縦のスクロールに任せる（touch-action: pan-y）。横の動きはボックスの面の切り替えに渡らない
const figEl = byId('fig');
function figSlider(el, on) {
  if (on) {
    el.dataset.drag = '1'; el.setAttribute('role', 'slider'); el.tabIndex = 0;
    el.setAttribute('aria-label', '起床中の稼働時間（図を横になぞる）'); el.setAttribute('aria-valuemin', TMIN); el.setAttribute('aria-valuemax', TMAX); el.setAttribute('aria-valuenow', S.T); el.setAttribute('aria-valuetext', hmT(S.T));
  } else if (el.dataset.drag) {
    delete el.dataset.drag; el.removeAttribute('role'); el.removeAttribute('tabindex'); el.setAttribute('aria-label', '食材の届き具合');
    for (const a of ['aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']) el.removeAttribute(a);
  }
}
let tDeb = 0, figDrag = null;
// 幅を測り直す（離したとき・ボックスから届いたとき）。fromBox ならボックスへは送り返さない
function commitT(fromBox) {
  clearTimeout(tDeb);
  if (!fromBox && B.awakeChanged) B.awakeChanged(S.T); // ボックスのおてつだいの面のスライダーと値をそろえる（前は postMessage の { uc5awake }）
  const t0 = performance.now();
  if (S.focus === 'meal') window.__mealT0 = t0;
  render();
  window.__tMs = performance.now() - t0; // 試験用: 離してからメンバーの値が描き終わるまで
}
const liveT = (v) => { v = snapT(v); if (v === S.T) return false; S.T = v; renderFig({ instant: true }); return true; };
figEl.addEventListener('pointerdown', (e) => {
  if (figEl.dataset.drag !== '1' || !e.isPrimary || e.button > 0) return;
  figDrag = { x: e.clientX, y: e.clientY, T0: S.T, id: e.pointerId, on: false };
});
figEl.addEventListener('pointermove', (e) => {
  const d = figDrag; if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (!d.on) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
    if (Math.abs(dy) > Math.abs(dx)) { figDrag = null; return; }
    d.on = true; try { figEl.setPointerCapture(d.id); } catch (err) {} figEl.classList.add('dragging');
  }
  liveT(d.T0 + Math.round(dx / 10) * TSTEP);
});
const figEnd = (e) => {
  const d = figDrag; if (!d || (e && e.pointerId !== d.id)) return;
  figDrag = null; figEl.classList.remove('dragging');
  if (d.on && S.T !== d.T0) commitT(false);
};
figEl.addEventListener('pointerup', figEnd);
figEl.addEventListener('pointercancel', figEnd);
figEl.addEventListener('keydown', (e) => {
  if (figEl.dataset.drag !== '1') return;
  const k = e.key, dv = k === 'ArrowRight' || k === 'ArrowUp' ? TSTEP : k === 'ArrowLeft' || k === 'ArrowDown' ? -TSTEP : k === 'PageUp' ? 120 : k === 'PageDown' ? -120 : null;
  const v = k === 'Home' ? TMIN : k === 'End' ? TMAX : dv != null ? S.T + dv : null;
  if (v == null) return;
  e.preventDefault();
  if (liveT(v)) { clearTimeout(tDeb); tDeb = setTimeout(() => commitT(false), 150); }
});
