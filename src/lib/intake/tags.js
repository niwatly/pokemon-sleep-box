// 上の画面の食材の個数の札（「×3」など）を、LLM を使わずに読む（2026-11-08 利用者「出力精度をあげつつ、速く、一括登録一回あたりの token を少なく」）。
// 端末の default の段の LLM が、この小さな札をときどき読み違え、照合で決まらない個体が出た。札はゲームの字体で決まった位置にあるので、見本の形と比べて読む。
//
// 位置：左の緑の札（きのみ、食材、おてつだい時間）を目印にする。上から 2 つ目の緑の札（食材）の高さに、3 つの食材の札が並ぶ。横の位置は幅に比例する
// 読み方：札の中の濃い画素を列の塊に分け、最初の塊（×）を除いた数字の塊を 1 字ずつ、8×12 にそろえて見本（tag-templates.json）と比べる
// 自信が無いとき（見本に無い字、近い見本が 2 つある、札が見つからない）は null を返し、呼ぶ側は LLM の読みを使う
//
//   readTags(canvas, templates) → { counts: [n|null ×3], glyphs, icon_d: [差 ×3], same: [1-2 枠, 1-3 枠, 2-3 枠 が同じ絵か], pk: 大きな絵の色（pkHist） } | null（上の画面でない）
export const TAG = { GW: 8, GH: 12, DARK: 140, MARGIN: 0.25, SAME: 15.4 };
// 食材の絵どうしが同じか：札の左上の絵を 16×16 に縮め、色の差の平均で比べる。同じ画面の同じ食材は同じ絵なので差が小さい。
//  試験の動画の上の画面（ページの中の絵。test/cut/tags-train.mjs）で、同じ食材どうしの差は最大 11.7、違う食材どうしは最小 19.1。境目 SAME はその真ん中（2026-11-08）。
//  LLM が似た絵を取り違えた（Android、iPhone の らるり：めざましコーヒーをあじわいキノコと読んだ）ので、名前を読まずに、種族の候補と絵の同じ・違うで決める

const green = (d, i) => d[i + 1] > 170 && d[i] < 150 && d[i + 2] < 150 && d[i + 1] - d[i] > 60;

// 左の緑の札の行（y の範囲）を上から探す。画面の幅いっぱいの緑の帯（「おてつだい能力」の見出し）は札ではないので除く
function pills(img) {
  const { width: W, height: H, data: d } = img;
  const x0 = Math.round(W * 0.09), x1 = Math.round(W * 0.35), xr = Math.round(W * 0.62);
  const rows = [];
  for (let y = Math.round(H * 0.45); y < H; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) if (green(d, (y * W + x) * 4)) n++;
    const pill = n > (x1 - x0) * 0.6 && !green(d, (y * W + xr) * 4);
    rows.push(pill ? y : -1);
  }
  const runs = [];
  for (const y of rows) {
    if (y < 0) continue;
    const r = runs[runs.length - 1];
    if (r && y - r[1] <= 6) r[1] = y; else runs.push([y, y]); // 札の中の白い文字の行で緑が途切れても、同じ札としてつなぐ
  }
  return runs.filter(([a, b]) => b - a >= W * 0.03); // 札の高さ（幅 600 で 30 画素ほど）に満たない細い線は除く
}

// 札の中の数字の塊を、8×12 の明るさの並び（0〜1）にする
function glyphsOf(img, cx, cy) {
  const { width: W, data: d } = img;
  // 窓は札の中だけにする（上下を広げると、札の左上に重なる食材の絵の縁を拾い、余分な塊になった）
  const hw = Math.round(W * 0.03), hh = Math.round(W * 0.01);
  const xs = cx - Math.round(W * 0.027), xe = cx + hw, ys = cy - hh, ye = cy + hh;
  const dark = (x, y) => { const i = (y * W + x) * 4; return (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10 < TAG.DARK; };
  const cols = [];
  for (let x = xs; x <= xe; x++) { let any = false; for (let y = ys; y <= ye; y++) if (dark(x, y)) { any = true; break; } cols.push(any); }
  const groups = []; let s = -1;
  cols.forEach((c, i) => { if (c && s < 0) s = i; if (!c && s >= 0) { groups.push([s, i - 1]); s = -1; } });
  if (s >= 0) groups.push([s, cols.length - 1]);
  if (groups.length < 2) return null;
  return groups.slice(1).map(([a, b]) => {
    let top = ye, bot = ys;
    for (let x = xs + a; x <= xs + b; x++) for (let y = ys; y <= ye; y++) if (dark(x, y)) { top = Math.min(top, y); bot = Math.max(bot, y); }
    const w = b - a + 1, h = bot - top + 1, g = [];
    for (let j = 0; j < TAG.GH; j++) for (let i = 0; i < TAG.GW; i++) {
      // 塊の中の対応する所の濃さ（近い画素で取る）
      const x = xs + a + Math.min(w - 1, Math.floor((i + 0.5) * w / TAG.GW)), y = top + Math.min(h - 1, Math.floor((j + 0.5) * h / TAG.GH));
      g.push(dark(x, y) ? 1 : 0);
    }
    return g;
  });
}

// 1 字を見本と比べる。いちばん近い見本と 2 番目の差が小さければ null
function digitOf(g, templates) {
  const ds = Object.entries(templates).map(([k, t]) => [k, t.reduce((s, v, i) => s + (v - g[i]) ** 2, 0) / t.length]).sort((a, b) => a[1] - b[1]);
  if (!ds.length) return null;
  const [best, second] = ds;
  if (second && second[1] - best[1] < TAG.MARGIN * (second[1] + 1e-6)) return null;
  return best[0];
}

function iconOf(img, cx, cy) {
  const { width: W, data: d } = img, x0 = cx - Math.round(W * 0.1167), x1 = cx - Math.round(W * 0.0083), y0 = cy - Math.round(W * 0.125), y1 = cy - Math.round(W * 0.0167);
  const out = [];
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const xa = x0 + Math.floor(i * (x1 - x0) / 16), xb = x0 + Math.floor((i + 1) * (x1 - x0) / 16), ya = y0 + Math.floor(j * (y1 - y0) / 16), yb = y0 + Math.floor((j + 1) * (y1 - y0) / 16);
    const s = [0, 0, 0]; let n = 0;
    for (let y = ya; y < Math.max(yb, ya + 1); y++) for (let x = xa; x < Math.max(xb, xa + 1); x++) { const k = (y * W + x) * 4; s[0] += d[k]; s[1] += d[k + 1]; s[2] += d[k + 2]; n++; }
    out.push(s[0] / n, s[1] / n, s[2] / n);
  }
  return out;
}
const dist = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

// 食材の絵を、食材の絵の見本（img/ing/*.webp）と照らす（2026-11-21 利用者「読み取りの精度を上げる、苦手を潰す」）。
//  鍵の枠の絵は薄く（元の絵を枠の地の色で薄めたもの）、LLM は名前を当てずっぽうで返す（クレセリアの Lv30 の枠をそろって「ワカクサ大豆」）。
//  薄めは色ごとの「a × 絵 ＋ 地」なので、色ごとに平均を引いた相関で比べれば薄さに左右されない。見本は枠の地の色の上に置き、大きさと位置を少しずつ変えて一番合う所を取る。
//  試し（test/cut/locked-icons.py、iPhone のスクリーンショット 8 枚の鍵の枠 15 個）で 15／15、2 番目との差は 0.12〜0.37。
//  位置は個数の札の中心から：絵の中心は (-0.049, -0.066)×幅、窓の半径 0.041×幅、絵の大きさは窓の 0.93〜1.13 倍
export const ING = { DX: -0.049, DY: -0.066, R: 0.041, N: 24, SIZES: [0.93, 1.0, 1.07, 1.13], SHIFT: 0.0053, KEEP: 4, MARGIN: 0.12 };
// 見本の絵を読む：[[名前, URL]] → { 名前: 絵 }。読めない絵は飛ばす
export async function ingRefs(list) {
  const out = {};
  await Promise.all(list.map(([name, url]) => new Promise((ok) => { const im = new Image(); im.onload = () => { out[name] = im; ok(); }; im.onerror = () => ok(); im.src = url; })));
  return out;
}
const ingMask = (() => { const N = ING.N, m = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) m.push((i + 0.5 - N / 2) ** 2 + (j + 0.5 - N / 2) ** 2 <= (N / 2) ** 2); return m; })();
// 窓（中心 cx, cy、半径 r）を N×N の色の並びにする（面積の平均）
function patch(img, cx, cy, r) {
  const { width: W, height: H, data: d } = img, N = ING.N, out = new Float32Array(N * N * 3), x0 = cx - r, y0 = cy - r, step = (2 * r) / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const xa = Math.max(0, Math.floor(x0 + i * step)), xb = Math.min(W, Math.max(xa + 1, Math.floor(x0 + (i + 1) * step))), ya = Math.max(0, Math.floor(y0 + j * step)), yb = Math.min(H, Math.max(ya + 1, Math.floor(y0 + (j + 1) * step)));
    let a = 0, b = 0, c = 0, n = 0;
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const k = (y * W + x) * 4; a += d[k]; b += d[k + 1]; c += d[k + 2]; n++; }
    const o = (j * N + i) * 3; out[o] = a / (n || 1); out[o + 1] = b / (n || 1); out[o + 2] = c / (n || 1);
  }
  return out;
}
// 色ごとに平均を引いた相関（窓の中の丸の内側だけ）
function corr(a, b) {
  const m = [0, 0, 0, 0, 0, 0]; let n = 0;
  for (let k = 0; k < ingMask.length; k++) if (ingMask[k]) { n++; for (let c = 0; c < 3; c++) { m[c] += a[k * 3 + c]; m[3 + c] += b[k * 3 + c]; } }
  let sab = 0, saa = 0, sbb = 0;
  for (let k = 0; k < ingMask.length; k++) if (ingMask[k]) for (let c = 0; c < 3; c++) { const x = a[k * 3 + c] - m[c] / n, y = b[k * 3 + c] - m[3 + c] / n; sab += x * y; saa += x * x; sbb += y * y; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}
const refCache = new Map();
function refPatch(im, name, size, bg) {
  const key = `${name}|${size}|${bg.map((v) => v >> 3).join(",")}`;
  if (refCache.has(key)) return refCache.get(key);
  const N = ING.N, c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(N, N) : Object.assign(document.createElement("canvas"), { width: N, height: N });
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = `rgb(${bg.map(Math.round).join(",")})`; g.fillRect(0, 0, N, N);
  const s = N * size; g.drawImage(im, (N - s) / 2, (N - s) / 2, s, s);
  const d = g.getImageData(0, 0, N, N).data, out = new Float32Array(N * N * 3);
  for (let k = 0; k < N * N; k++) { out[k * 3] = d[k * 4]; out[k * 3 + 1] = d[k * 4 + 1]; out[k * 3 + 2] = d[k * 4 + 2]; }
  if (refCache.size > 2000) refCache.clear();
  refCache.set(key, out);
  return out;
}
// 1 枠の絵を全部の見本と照らし、よく合う順に KEEP 個を { 名前: 相関 } で返す
export function ingScores(img, tx, ty, refs) {
  const W = img.width, cx = tx + ING.DX * W, cy = ty + ING.DY * W, r = ING.R * W, sh = ING.SHIFT * W, d = img.data;
  const k = (Math.round(cy - 0.9 * r) * W + Math.round(cx - 0.9 * r)) * 4, bg = [d[k], d[k + 1], d[k + 2]];
  const ps = []; for (const dy of [-sh, 0, sh]) for (const dx of [-sh, 0, sh]) ps.push(patch(img, cx + dx, cy + dy, r));
  const sc = Object.entries(refs).map(([name, im]) => { let best = -1; for (const size of ING.SIZES) { const rp = refPatch(im, name, size, bg); for (const p of ps) best = Math.max(best, corr(p, rp)); } return [name, +best.toFixed(3)]; });
  return Object.fromEntries(sc.sort((a, b) => b[1] - a[1]).slice(0, ING.KEEP));
}
// 候補（名前の並び）の中から、照らした相関で 1 つ選ぶ。2 番目との差が MARGIN に満たなければ null。見本に残っていない候補は、残った一番下の値とみなす
export function pickByScores(sc, cands) {
  if (!sc || !cands?.length) return null;
  const vals = Object.values(sc), floor = vals.length ? Math.min(...vals) : 0;
  const r = cands.map((n) => [n, sc[n] ?? floor]).sort((a, b) => b[1] - a[1]);
  if (!(r[0][0] in sc)) return null;
  return r.length === 1 || r[0][1] - r[1][1] >= ING.MARGIN ? r[0][0] : null;
}

// 鍵の枠か：枠の左上の「🔒 Lv.30」の札（橙の文字）の画素の割合。スクリーンショット 8 枚で、鍵の枠 0.19〜0.23、開いた枠 0.01 以下（2026-11-21）
export const LOCK = { Y0: -0.128, Y1: -0.110, X0: -0.106, MIN: 0.08 };
function lockedAt(img, tx, ty) {
  const { width: W, data: d } = img; let n = 0, all = 0;
  for (let y = Math.round(ty + LOCK.Y0 * W); y < Math.round(ty + LOCK.Y1 * W); y++) for (let x = Math.round(tx + LOCK.X0 * W); x < tx; x++) {
    const k = (y * W + x) * 4; all++; if (d[k] > 150 && d[k + 1] > 80 && d[k + 1] < 190 && d[k + 2] < 120 && d[k] - d[k + 2] > 80) n++;
  }
  return all ? n / all >= LOCK.MIN : false;
}

// 色違いを読むための、上の画面の大きなポケモンの絵の色（2026-12-04 backlog 21。決め方は lib/engine.js の shinyScore）。
//  絵の場所：画面の幅いっぱいの緑の地の帯（行の半分以上がその緑）の上 0.21W から帯の下の端まで、横は 0.12W〜0.88W。帯の左下のげんきの札（白い札と緑の顔）は除く。
//  地の色（白、緑の地、その影）を除き、縦横 2 画素ごとに見た画素の色を 16 段に丸めて数える。3 画素に満たない色は捨てる（記録を小さくする）。
//  地の色の決まりは scripts/assets.py の bg_mask（見本の色の代表を作る）と同じ。戻り値は [色, 数, 色, 数…]（色は r>>4<<8 | g>>4<<4 | b>>4）。帯が無ければ null
export const PK = { UP: 0.21, X0: 0.12, X1: 0.88, STEP: 2, MIN: 3 };
const bgGreen = (r, g, b) => g > 235 && r < 175 && b < 135;
const bgPx = (r, g, b) => (r > 225 && g > 225 && b > 225) || bgGreen(r, g, b) || (g > 60 && r * 100 < g * 45 && r * 100 > g * 20 && b * 100 < g * 70 && b * 100 > g * 40);
export function pkHist(img) {
  const { width: W, height: H, data: d } = img;
  const rowG = (y) => { let n = 0; for (let x = 0; x < W; x += 2) { const k = (y * W + x) * 4; if (bgGreen(d[k], d[k + 1], d[k + 2])) n++; } return n / Math.ceil(W / 2); };
  let tb = -1;
  for (let y = 0; y < H * 0.6; y++) if (rowG(y) > 0.5) { tb = y; break; }
  if (tb < 0) return null;
  let bot = tb;
  for (let y = tb; y < Math.min(H, tb + W * 0.5); y++) if (rowG(y) > 0.5) bot = y;
  const y0 = Math.max(0, Math.round(tb - PK.UP * W)), x0 = Math.round(PK.X0 * W), x1 = Math.round(PK.X1 * W), m = new Map();
  for (let y = y0; y < bot; y += PK.STEP) for (let x = x0; x < x1; x += PK.STEP) {
    if (x < 0.3 * W && y > tb + 0.15 * W) continue; // げんきの札
    const k = (y * W + x) * 4, r = d[k], g = d[k + 1], b = d[k + 2];
    if (bgPx(r, g, b)) continue;
    const q = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    m.set(q, (m.get(q) || 0) + 1);
  }
  const out = [];
  for (const [q, n] of [...m].sort((a, b) => a[0] - b[0])) if (n >= PK.MIN) out.push(q, n);
  return out;
}

// refs（ingRefs の戻り値）を渡すと、鍵の枠の食材の絵を見本と照らす（ing_sc）。照らすのは鍵の枠だけ（1 枚 20ms ほどかかるため。all で全部の枠：試験用）
export function readTags(canvas, templates, refs = null, { all = false } = {}) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const p = pills(img);
  // 上の画面でない：緑の札が 2 つ無い、または間隔が狭い（下の画面にも出会った日などの緑の札が並ぶ。間隔は上の画面で幅の 17%、下の画面で 12%。2026-11-08 試験の動画）
  if (p.length < 2 || p[1][0] - p[0][0] < canvas.width * 0.15) return null;
  const cy = Math.round((p[1][0] + p[1][1]) / 2 + canvas.width * 0.063); // 食材の札の行から、個数の札の行へ
  const W = canvas.width;
  const glyphs = [0.5417, 0.7083, 0.875].map((r) => glyphsOf(img, Math.round(W * r), cy));
  const counts = glyphs.map((gs) => {
    if (!gs || !templates) return null;
    const ds = gs.map((g) => digitOf(g, templates));
    return ds.every((x) => x != null) ? Number(ds.join("")) : null;
  });
  // 絵の同じ・違う：[1 枠目と 2 枠目, 1 枠目と 3 枠目, 2 枠目と 3 枠目]
  const ic = [0.5417, 0.7083, 0.875].map((r) => iconOf(img, Math.round(W * r), cy));
  const icon_d = [dist(ic[0], ic[1]), dist(ic[0], ic[2]), dist(ic[1], ic[2])].map((v) => +v.toFixed(1));
  // 食材の絵の名前の見立て（見本を渡されたときだけ）：枠ごとに { 名前: 相関 }（よく合う順に ING.KEEP 個）
  const locked = [0.5417, 0.7083, 0.875].map((r) => lockedAt(img, Math.round(W * r), cy));
  const ing_sc = refs && Object.keys(refs).length && (all || locked.some(Boolean)) ? [0.5417, 0.7083, 0.875].map((r, i) => (all || locked[i] ? ingScores(img, Math.round(W * r), cy, refs) : null)) : null;
  return { counts, glyphs, icon_d, same: icon_d.map((v) => v < TAG.SAME), locked, ...(ing_sc ? { ing_sc } : {}), pk: pkHist(img) };
}
