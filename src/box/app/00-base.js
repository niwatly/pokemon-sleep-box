// ボックス 00-base.js：土台（状態、面の滑らせ方、共通の部品（空の画面、絵、スキル名、時間の書き方）、個体の読み込み、欠けの判定、タイプ）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える
// 状態は 4 つ：読み込み中、サインインしていない、読み込み失敗、一覧（空を含む）。描き終えたら html[data-state] に書く
// 状態の持ち主。最上段の let は、宣言したファイル（持ち主）だけが名前に代入する。
//  ほかのファイルは持ち主の置いた関数を呼ぶ（読むのは名前のまま）。数えるのは scripts/state-owners.mjs、0 を確かめるのは test/state-owners.test.mjs（npm test）。
//  名前の先のプロパティ（data.db、candCond.lv、cond(id) の中身）を書くのは数えない。下は、外から書く口と、それを呼ぶ所（ファイルの番号）
//  U G P BX data IMG SP_BY（00）：setBase。70 の start（起動で 1 回）。data.db は反映待ちの重ね・取り消しで 70（overlayPending）、37（candRegular）、47（一括登録）、48（askRemove）が置き換える
//  rows（00）：sortRows（00。47 48 70 が呼ぶ）
//  current（00）：setCurrent。05 の navApply、35 の openDetailFromCand、70 の一覧のタイルの click
//  third（00）：setThird。05、35 の openDetailFromCand、70 の data-act の skill・uc5・info
//  CAMP（00）：setCampAll（食材活用にも渡す。05 の復元は uc5: false）。05、35 の candEvent、50 の campChanged、70 の data-act（camp、sim-reset、camp3）
//  SNEAKY（00）：setSneaky。05、35 の candEvent、70 の data-act（sneaky、sim-reset）
//  SPD（00）：setSpd。05、35 の candEvent、70 の data-act（sim-reset）と change（data-spd）。3 つを一度に外すのは envReset（00。35 の openCand と戻す、70 の一覧から個体を開くときと戻す）
//  BAND LVSEC DET（00）：setBand（35 の openDetailFromCand、70 の data-band）、setLvsec・setDet（70）
//  tickets napCandy cumul（00）：setTickets・setNapCandy（05、30 の growthSet）、setCumul（05、70 の data-act="cumul"）
//  slide（00）：slideTo、stopSlide（05 の navApply が滑りを止める）
//  candFam candTo candLens SKJ（35）：setCandOpen・setCandLens（05 の navApply）、setSKJ（70 の start）。ふだんは 35 の openCand・candEvent が書く
//  UC5 D5 DS5（50）：setUc5（70 の start、uc5DataLoad、uc5Pending）
//  PENDING BULKS BASE_DB WB（70。const の Map と、起動で置く WB）：70 が書く。PENDING は 37 47 48 も足し引きする（Map の中身なので数えない）。REMOVED（48）、bu（47）は持ち主だけが書く
// ブラウザのメニューと文字の選択を止める（テンプレートの src/lib/app-surface.js と src/ds.css。決まりは design-system.md の「ブラウザのメニューと文字の選択」）
import { appRoot } from "./lib/app-surface.js"; // 重なる面は document.body でなく根に足す（design-system.md の「外枠と送れる箱」）
const $ = (id) => document.getElementById(id);
const setState = (s) => { document.documentElement.dataset.state = s; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const panes = $("panes"), listPane = $("list-pane");
// 一覧の続きの面の並び。何から開いたか（html[data-flow]）で入れ替える。ind：個体
// cand：育成候補の系統のタイルから開く比較の面
// 一括更新とバックアップは、横並びの面ではなく作業の画面（05-navstate.js の openWork。html[data-work]）で開く
// candd：レギュラー選抜の行の絵から開くおてつだい
// 並び（FLOWS）と、見える面・パンくずの決まりは 03-path.js（DOM に触らない。node --test で試す）
const flowSeq = () => FLOWS[document.documentElement.dataset.flow] || FLOWS.ind;
// 見る面へ滑らせる。720〜1079px は 2 枚ずつ見えるので、育成計画はおてつだいと並べ、おてつだいは一覧と並べる
// 面の横の位置。2 枚ずつの幅では、見る面とその手前の面を並べる（3 枚目を見るなら 2 枚目から、2 枚目を見るなら一覧から）。
//  端の面では、それ以上滑れない所で止まる。読み込み直しの後に滑らせずに置くとき（05-navstate.js）も使う
const paneX = (name) => {
  const two = matchMedia("(min-width: 720px) and (max-width: 1079px), (horizontal-viewport-segments: 2)").matches, wide = !two && matchMedia("(min-width: 1080px)").matches;
  const seq = flowSeq(), i = Math.max(0, seq.indexOf(name));
  const el = $(`${seq[paneStart(seq, i, wide ? 3 : two ? 2 : 1)]}-pane`);
  return Math.min(el.offsetLeft, stripMax());
};
// ── 1 枚ずつの幅（720px 未満）：文書で縦に送る（試作。設計は「ボックスを文書で縦に送る形にする設計案」）──
//  html.docscroll のとき、面の並び（.panes）は送れる箱にせず（overflow-x: clip）、横の位置は --sx（面を translate で動かす）で決める。
//  今の面（.pane.pane-cur）だけが高さを持ち、文書（window）が縦に送る。隣の面は画面 1 枚分の窓（overflow: hidden で、scrollTop が控えた位置）にし、
//  top: --oy（文書の今の送りの量）で画面の上端にそろえる。面を移すときは docSwap が「離れる面へ文書の位置を写し、着いた面の控えへ文書を送る」を 1 コマで行う
// 1 枚ずつの幅か。「not (horizontal-viewport-segments: 2)」を 1 つの式に入れると、その特徴を知らないブラウザでは式全体が偽になる（Muse の WebView で文書の形に入らなかった）ので、分けて調べる
const DOC_NARROW = matchMedia("(max-width: 719.98px)"), DOC_SEG2 = matchMedia("(horizontal-viewport-segments: 2)");
const docWanted = () => DOC_NARROW.matches && !DOC_SEG2.matches;
const docMode = () => { const c = document.documentElement.classList; return c.contains("docscroll") && !c.contains("shoot"); }; // 撮るときは面を 1 本に並べ直すので外す
let stripPos = 0;
const stripX = () => (docMode() ? stripPos : panes.scrollLeft);
function setStripX(x) {
  if (!docMode()) { panes.scrollLeft = x; return; }
  stripPos = Math.max(0, Math.min(x, stripMax()));
  panes.style.setProperty("--sx", `${stripPos}px`); paneVar("--sx", `${stripPos}px`);
}
// 横の位置の上限（右端の面の左端）。送れる箱でないときは scrollWidth を使えないので、見えている面の左端の一番右
function stripMax() {
  if (!docMode()) return panes.scrollWidth - panes.clientWidth;
  let m = 0; // paneX と同じく offsetLeft（transform を含まない）で測る
  for (const el of panes.children) if (getComputedStyle(el).display !== "none") m = Math.max(m, el.offsetLeft);
  return m;
}
// 面の縦の位置を読む・書く。今の面は文書、隣の面と広い幅は面の scrollTop
const paneTop = (el) => (docMode() && el.classList.contains("pane-cur") ? (document.scrollingElement?.scrollTop ?? scrollY) : el.scrollTop);
function setPaneTop(el, y) { if (docMode() && el.classList.contains("pane-cur")) scrollTo(0, y); else el.scrollTop = y; }
// 1 枚ずつの幅で別の個体を開くとき：おてつだいと 3 枚目の面は一番上から出す（前の個体の位置を引き継ぐと、頭が帯の下に隠れたまま開く）
function docFresh(prev, id) { if (docMode() && prev !== id) for (const n of ["detail", "growth"]) setPaneTop($(`${n}-pane`), 0); }
// 隣の面を画面の上端にそろえる量（文書の今の送りの量）
// 毎コマ変わる値（--oy、--dx）は面ごとに書く（並びに書くと面の中の全部の要素の形を計算し直し、送りと指の動きがカクついた。base.css の @property で受け継がない）
function paneVar(n, v) { for (const el of panes.children) if (v == null) el.style.removeProperty(n); else el.style.setProperty(n, v); }
let oyNow = "";
const docOffs = () => { if (!docMode()) return; const v = `${Math.round(scrollY)}px`; if (v !== oyNow) { oyNow = v; paneVar("--oy", v); } };
addEventListener("scroll", docOffs, { passive: true });
// 今の面を替える。離れる面には文書の位置を写し、着いた面の控えへ文書を送る（同じコマなので見た目は動かない）
function docSwap(el) {
  if (!docMode() || !el) return;
  const old = panes.querySelector(":scope > .pane.pane-cur");
  if (old === el) return;
  const y = Math.round(scrollY), yNew = el.scrollTop;
  if (old) { old.classList.remove("pane-cur"); old.scrollTop = y; }
  el.classList.add("pane-cur");
  scrollTo(0, yNew);
  docOffs();
}
// 幅が変わって 1 枚ずつの形に出入りしたとき：位置を写し替えて、今の面に置き直す
function docSet(on) {
  const h = document.documentElement;
  if (on === docMode()) return;
  const name = h.dataset.pane || "list", el = $(`${name}-pane`);
  if (on) {
    const y = el ? el.scrollTop : 0;
    h.classList.add("docscroll");
    for (const p of panes.children) p.classList.remove("pane-cur");
    if (el) { el.classList.add("pane-cur"); }
    stopSlide();
    setStripX(paneX(name));
    scrollTo(0, y); docOffs();
  } else {
    const y = Math.round(scrollY);
    h.classList.remove("docscroll");
    for (const p of panes.children) p.classList.remove("pane-cur");
    panes.style.removeProperty("--sx"); paneVar("--sx", null); paneVar("--oy", null); oyNow = "";
    if (el) el.scrollTop = y;
    panes.scrollLeft = paneX(name);
  }
}

const showPane = (name) => {
  document.documentElement.dataset.pane = name;
  // 動かす先。滑らないときは false を返す
  const to = paneX(name);
  docSwap($(`${name}-pane`)); // 1 枚ずつの幅：今の面を替え、文書をその面の控えへ
  if (slide && Math.abs(slide.to - to) < 1) return true; // もうそこへ滑っている
  if (!slide && Math.abs(stripX() - to) < 1) return false;
  slideTo(to);
  return true;
};
// 面を横に滑らせる。前は CSS の scroll-behavior: smooth でブラウザ任せ（約 300ms 以上）だった。
//  外側のスクロールは行き先へ一度に移し、面（.pane）を元の見えていた位置から transform で --duration（200ms）、ease-out で動かす（FLIP）。
//  scrollLeft を毎コマ書き換える形は、撮影で途中のコマの絵が崩れた（スクロールの位置と描いた絵がずれる）。動きを減らす設定では一度に移す。
let slide = null;
const durationMs = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--duration")) || 200;
function slideTo(to) {
  let from = stripX();
  if (slide) { from -= new DOMMatrixReadOnly(getComputedStyle(listPane).transform).m41; slide.anims.forEach((a) => a.cancel()); clearTimeout(slide.t); }
  slide = null;
  const end = () => { panes.style.scrollSnapType = ""; panes.classList.remove("swiping"); };
  setStripX(to);
  const dx = stripX() - from; // 端では行き先まで移れないことがあるので、実際に移った量で動かす
  if (reduceMotion() || Math.abs(dx) < 1) { end(); return; }
  const DUR = durationMs();
  panes.style.scrollSnapType = "none"; // 動かす間は吸い付きを止める（面を transform で動かすと、吸い付いた面を追ってスクロールが動いた）
  panes.classList.add("swiping");
  const anims = [...panes.children].map((el) => el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: DUR, easing: "ease-out" }));
  const s = slide = { to: stripX(), anims, t: 0 };
  // 終わったら、吸い付きを戻す前に動きを外す（面が動いたまま吸い付きを戻すと、動いている面を追ってスクロールが戻ることがあった）
  const done = () => { if (slide !== s) return; slide = null; clearTimeout(s.t); anims.forEach((a) => a.cancel()); end(); };
  anims[0].finished.then(done, () => {});
  s.t = setTimeout(done, DUR); // 終わりの知らせが来ないとき（撮影で動きを止めたとき）のため
}
// 滑りを止めて、行き先に置いたままにする（読み込み直しで滑らせずに置くとき。05-navstate.js の navApply）
function stopSlide() { if (slide) { slide.anims.forEach((a) => a.cancel()); clearTimeout(slide.t); slide = null; panes.style.scrollSnapType = ""; } panes.classList.remove("swiping"); }
// 横の指（1 枚ずつの幅。試作）：面の並びは touch-action: pan-y なので、縦の指はブラウザが送り、横の指はページに届く。
//  10px を越えて横が縦より大きくなったら、指に合わせて面を動かす（--dx）。離したとき、幅の 3 分の 1 を越えたか、その向きに速く払ったら隣の面へ、
//  そうでなければ今の面へ、ボタンと同じ滑り（slideTo）で送る。面を替えるのは showPane（履歴は navHist が html[data-pane] を見て合わせる）。
//  中に横に送れる箱（chip の並びなど）や slider がある所から始めた指は、その部品に任せる
const SW = { id: null, x0: 0, y0: 0, on: false, dx: 0, lx: 0, lt: 0, v: 0, prev: null, next: null, at: -1e9, w: 0, raf: 0 };
// 指の動きはコマに 1 回だけ書く（pointermove はコマに何回も来る）。動かす間は面を別の層にする（.swiping、base.css）。
//  動きの最中に大きさを読まない（書いた直後に読むと、コマごとに形の計算をやり直す）
const swDraw = () => { SW.raf = 0; paneVar("--dx", `${SW.dx}px`); };
const swHas = (name) => name === "list" ? true : name === "detail" ? current != null && $("detail").childElementCount > 0 : name === "growth" ? current != null && ($("growth").childElementCount > 0 || !$("uc5box").hidden) : name === "cand" ? $("cand").childElementCount > 0 : false;
const swInner = (t) => {
  for (let el = t; el && el !== panes; el = el.parentElement) {
    if (el.matches?.("input[type=range], [data-drag]")) return true; // 指で値を動かす部品（slider、食材活用の図の横のドラッグ）
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
};
panes.addEventListener("pointerdown", (e) => {
  SW.id = null;
  if (!docMode() || e.pointerType !== "touch" || !e.isPrimary || slide || document.documentElement.dataset.work || swInner(e.target)) return;
  const seq = flowSeq(), i = seq.indexOf(document.documentElement.dataset.pane || "list");
  if (i < 0) return;
  Object.assign(SW, { id: e.pointerId, x0: e.clientX, y0: e.clientY, on: false, dx: 0, lx: e.clientX, lt: e.timeStamp, v: 0, prev: i > 0 ? seq[i - 1] : null, next: i < seq.length - 1 && swHas(seq[i + 1]) ? seq[i + 1] : null });
});
panes.addEventListener("pointermove", (e) => {
  if (e.pointerId !== SW.id) return;
  const dx = e.clientX - SW.x0, dy = e.clientY - SW.y0;
  if (!SW.on) {
    if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy)) return;
    SW.on = true; SW.w = panes.clientWidth;
    try { panes.setPointerCapture(e.pointerId); } catch (err) { /* 取れなくても動かせる */ }
    docOffs(); panes.classList.add("swiping");
  }
  const w = SW.w;
  let d = dx; if ((d > 0 && !SW.prev) || (d < 0 && !SW.next)) d /= 4; // 隣が無い向きは重く
  d = Math.max(-w, Math.min(w, d));
  SW.dx = d; if (!SW.raf) SW.raf = requestAnimationFrame(swDraw);
  const dt = e.timeStamp - SW.lt; if (dt > 0) SW.v = 0.7 * ((e.clientX - SW.lx) / dt) + 0.3 * SW.v;
  SW.lx = e.clientX; SW.lt = e.timeStamp;
});
function swEnd(e, cancel) {
  if (e.pointerId !== SW.id) return;
  SW.id = null;
  if (!SW.on) return;
  SW.on = false; SW.at = performance.now();
  cancelAnimationFrame(SW.raf); SW.raf = 0;
  const w = SW.w, d = SW.dx, v = e.timeStamp - SW.lt > 100 ? 0 : SW.v;
  let go = null;
  if (!cancel && d > 0 && SW.prev && (d > w / 3 || v > 0.5)) go = SW.prev;
  else if (!cancel && d < 0 && SW.next && (-d > w / 3 || v < -0.5)) go = SW.next;
  // 指の分を帯の位置に畳み込んでから滑らせる（slideTo は今の見た目の位置から動かす）
  stripPos -= d; panes.style.setProperty("--sx", `${stripPos}px`); paneVar("--sx", `${stripPos}px`); paneVar("--dx", null); SW.dx = 0;
  if (go) showPane(go); else slideTo(paneX(document.documentElement.dataset.pane || "list"));
}
panes.addEventListener("pointerup", (e) => swEnd(e, false));
panes.addEventListener("pointercancel", (e) => swEnd(e, true));
// 滑らせた指の後に来る click は捨てる（離した所のタイルやボタンを押さない）
panes.addEventListener("click", (e) => { if (performance.now() - SW.at < 400) { e.preventDefault(); e.stopPropagation(); } }, true);
const empty = (title, body, err = false) => `<div class="empty${err ? " err" : ""}"><b>${esc(title)}</b><p>${esc(body)}</p></div>`;
// きのみは、その個体が集めるきのみ（タイプで決まる）の絵。タイプが分からなければ絵を出さない
const berryImg = (p, px) => { const t = SP_BY[p.species_ja]?.type; return t ? `<img src="${imgUrl(`berry/${t}.webp`)}" alt="" style="width:${px}px;height:${px}px">` : ""; };
// メインスキルの絵（系統ごとに 1 枚）。「いやしのはどう (げんきエールS)」のような固有の名前は括弧の中の系統で引く。
// 「オールマイティー（げんきチャージS）」はオールマイティーの絵。引けなければ絵を出さない
const skillImg = (name, px) => {
  const fam = (x) => String(x ?? "").trim().replace(/[SML]$/, "");
  const sk = IMG.skill || {}, raw = String(name ?? "");
  const inner = raw.match(/[（(]([^）)]+)[）)]/)?.[1];
  const key = [raw.startsWith("オールマイティー") ? "オールマイティー" : null, inner && inner !== "ランダム" ? fam(inner) : null, fam(raw.replace(/\s*[（(][^）)]*[）)]/, ""))].find((k) => k && sk[k]);
  return key ? `<img src="${imgUrl(sk[key])}" alt="" style="width:${px}px;height:${px}px;flex:none">` : "";
};
// スキル名の括弧書き（「りゅうせいぐん (きのみバースト)」の系統、「(ランダム)」）は長いので画面では省く。
// オールマイティーの括弧は、いま指している効果なので残す
const skillLabel = (name) => { const x = String(name ?? ""); return x.startsWith("オールマイティー") ? x : x.replace(/\s*[（(][^）)]*[）)]/g, ""); };
// スキル Lv の書き方。未登録は「—」ではなく言葉で書く
const skLv = (lv) => lv == null ? "Lv 未登録" : `Lv${lv}`;
// 稼働時間の書き方は「15.5h」（30 分刻みなので小数 1 桁。ちょうどの時間は「16h」）。アプリ全体でこの書き方
const hm = (min) => `${(min / 60).toFixed(1)}h`; // 時間の長さはいつも小数 1 桁

let third = "info"; // 3 枚目の掘り下げの種類：skill（確率分布）、uc5（食材活用）、info
let cumul = false; // 確率分布の見せ方：累積か、ちょうどその回数か // 3 枚目の面に出すもの：growth（育成計画）か skill（スキルの確率分布）
let U, G, P, BX, data, IMG, SP_BY, rows = [], current = null, tickets = 0, napCandy = false; // napCandy：おひるね島でものひろいのアメを使うか // おひるねリラックスチケットの枚数（全個体で共通）
const st = {}; // 個体ごとの条件：キャンチケ、日中と睡眠の稼働時間（分）、計算レベル（null は今の Lv）
// いいキャンプチケットは、アプリ全体で値 1 つ。
//  効く面（おてつだい、確率分布、食材活用、育成計画）のどこで切り替えても、全部の面が変わる
let CAMP = false;
// いいキャンプチケット（アプリ全体で 1 つ）を変えるのはこれだけ。隠している食材活用にも渡す（uc5: false は食材活用から来た知らせ）
const setCampAll = (v, { uc5 = true } = {}) => { CAMP = v; if (uc5) uc5Api()?.setCamp(v); };
let SNEAKY = false; // 常時いつのまに育成
const cond = (id) => (st[id] ??= { awake: U.DEFAULTS.awake_min, sleep: U.DEFAULTS.sleep_min, lv: null, ...GROW_DEF });
// 育成の条件の既定：たねも進化ブーストもなし、進化は既定（evo: null。最終進化が 1 つならそれ、複数なら進化させない）、眠った時間は今の値。
//  一覧から個体を開き直すと既定に戻す（70-actions.js）
const GROW_DEF = { silver: false, gold: false, fevo: false, mint: false, evo: null, slept: "now" }; // fevo：進化ブースト。たねと進化ブーストは計算レベルによらず 1 つの値 // mint：真っ白ミント // slept：一緒に眠った時間（sleep は睡眠の稼働時間（分）の鍵なので別の名前）
// 条件の中立（仮定の印 .chg の基準で、戻すアイコンが戻す値）：たね・進化・ミントなし、眠った時間は今の値、稼働時間は計算の既定。計算レベル（lv）は仮定に数えず戻さない
//  開いたときの値は面が決め、中立と違えば開いたときから印が付く
const simNeutral = () => ({ awake: U.DEFAULTS.awake_min, sleep: U.DEFAULTS.sleep_min, lv: null, hb: undefined, ...GROW_DEF }); // 計算レベルも戻す。hb（おてつだいボーナスの数）は無いとき個体の開放分
// 前の版の保存の条件を、1 つの値に写す
function condMigrate(c) {
  if (!c || !("silverNow" in c || "goldNow" in c || "fevoNow" in c)) return c;
  const o = { ...c };
  if (o.lv == null) { o.silver = !!o.silverNow; o.gold = !!o.goldNow; o.fevo = !!o.fevoNow; }
  delete o.silverNow; delete o.goldNow; delete o.fevoNow;
  return o;
}
const seedKey = (id) => { const c = cond(id); return `${c.silver ? "s" : ""}${c.gold ? "g" : ""}${c.fevo ? "F" : ""}${c.mint ? "M" : ""}|${c.evo ?? ""}|${c.slept}|${c.hb ?? ""}`; };
// おてつだい結果の時間帯。見せ方の選びなので、個体によらず 1 つ
let LVSEC = "sim"; // おてつだいの面の計算レベルの道の下：sim（シミュレーション設定。最初）、lv（レベリング）。個体を開き直すと sim
let DET = null; // おてつだいの面の産量で開いている詳細：i（食材の内訳）、s（スキルの発動回数）、null
let BAND = "aw"; // 初期状態は起床中。もう一度押すと 1 日
// 持ち主（このファイル）の外から状態を書く口。読むのは名前のまま。
//  function で置く（つないだ module のどこから、いつ呼んでも引ける）
function setBase(o) { // 起動（70 の start）で置く計算の部品とデータ。渡した鍵だけを書く
  if ("U" in o) U = o.U;
  if ("G" in o) G = o.G;
  if ("P" in o) P = o.P;
  if ("BX" in o) BX = o.BX; // 画面と同じ数を出す計算（calc/js/box.js）。チャットの scripts/pokesleep.mjs も同じものを使う
  if ("data" in o) data = o.data;
  if ("IMG" in o) { IMG = o.IMG; IMG_LISTED = undefined; }
  if ("SP_BY" in o) SP_BY = o.SP_BY;
}
function setCurrent(id) { current = id; }
function setThird(v) { third = v; }
function setCumul(v) { cumul = v; }
function setTickets(v) { tickets = v; }
function setNapCandy(v) { napCandy = v; }
// レベリングの設定が中立か（戻すアイコンを押せない形に）
const lvIsDef = (id) => { const c = cond(id); return c.lv == null && !c.ws && !c.wn && c.sb == null && tickets === 0 && !napCandy; };
function setSneaky(v) { SNEAKY = v; }
// おてつだいスピードダウン
let SPD = 1;
const SPDS = [1, 1.15, 1.35];
const spdL = (v) => v === 1 ? "なし" : `${Math.round((v - 1) * 100)}%`;
function setSpd(v) { SPD = SPDS.includes(v) ? v : 1; }
// アプリ全体で 1 つの条件（キャンチケ、常時いつのまに育成、スピードダウン）を外す：戻すアイコンと、一覧から個体や系統を開いたとき
const envReset = () => { setCampAll(false); setSneaky(false); setSpd(1); };
// レベリングの設定を中立へ（週数 0、睡眠EXPボーナスは個体の値、チケット 0、ものひろいのアメなし）。戻すアイコン（レベリングを見ているとき）と、個体や系統を開いたとき
const lvReset = (id) => { const c = cond(id); c.lv = null; delete c.ws; delete c.wn; delete c.sb; setTickets(0); setNapCandy(false); };
function setLvsec(v) { LVSEC = v; }
function setDet(v) { DET = v; }
function setBand(v) { BAND = v; }
// 一覧の並び（SP 順、SP の無い個体は後ろに Lv 順）。書き込みや削除の後に作り直す
const sortRows = () => {
  const spOf = (p) => p.screen?.sp ?? null;
  rows = data.db.pokemon.map((p) => ({ p, block: blocker(p) })).sort((a, b) => (spOf(a.p) == null) - (spOf(b.p) == null) || (spOf(b.p) ?? 0) - (spOf(a.p) ?? 0) || b.p.level - a.p.level);
};
const MINT_NATURE = "まじめ"; // 真っ白ミントで替えるせいかく（補正なし。calc/js/box.js の MINT_NATURE と同じ）
// 銀種・金種の toggle chip の値（計算レベルによらず 1 つ。育成計画と同じ値）
const seedOn = (id, k) => !!cond(id)[k];
// たねを使う余地があるか：
//  今の条件（Lv、進化）で、たねを使う・使わないの 2 通りに個体を作り、銀種はサブスキルの並び、金種はメインスキルの Lv が変わるかで決める。作れなければ余地ありとする
function seedRoom(id, k) {
  const c = cond(id), key = k, save = c[key];
  try {
    c[key] = false; const [a] = loadInd(id);
    c[key] = true; const [b] = loadInd(id);
    return k === "silver" ? a.activeSubskills.join() !== b.activeSubskills.join() : k === "fevo" ? a.species_key !== b.species_key : a.main_skill.level !== b.main_skill.level; // 進化ブーストは、進化して種族が変わるか
  } catch (e) { return true; } finally { c[key] = save; }
}
// おてつだいボーナスの数（チームの数。自分の分を含む）：
//  中立は個体自身の開放分（計算する Lv とたねで開いているサブスキルにおてつだいボーナスがあれば 1、なければ 0）。cond の hb は中立と違う数を選んだときだけ持つ。
//  自分の分より少なくはできない（自分はチームにいる）。上限はチームの 5 体
const ownHelpBonus = (ind) => BX.ownHelpBonus(ind);
const helpBonusOf = (id, ind) => Math.min(U.HELP_BONUS_MAX, Math.max(ownHelpBonus(ind), cond(id).hb ?? 0));
// 個体を読み、おてつだいボーナスの数を当てる（おてつだいの面の条件。食材活用はチームを自分で組むので 50-uc5.js が 0 に戻す）
function loadInd(id, lv = cond(id).lv) {
  const out = loadIndBase(id, lv);
  out[0].help_bonus = helpBonusOf(id, out[0]);
  return out;
}
// 個体を読む。前提の Lv を選んでいれば、解決層の仮定で作る。
// 育成の条件の進化（evo：進化先の種族。今の種族なら進化させない）と眠った時間も当てる。たねは Lv も進化も変えないとき（Lv70 の個体など）も当てる（seeds.always）。
// 進化先を選んでいない（既定）で 1 つに決まらない系統（イーブイなど）は進化させない
function loadIndBase(id, lv = cond(id).lv) {
  // 中身は calc/js/box.js の detailIndividualBase（チャットの uc1 のコマンドも同じものを使う）
  const p = rows.find((r) => r.p.id === id)?.p ?? data.db.pokemon.find((x) => x.id === id) ?? { id };
  return BX.detailIndividualBase({ U, data }, p, lv, cond(id), { camp: CAMP, spd: SPD });
}

// 一覧の欠けの判定：解決層と、メインスキルの効果量が引けるかだけを見る（重い計算はしない）
function blocker(p) {
  try {
    const [ind] = U.loadIndividual(data, p.id);
    const ms = ind.main_skill, vt = U.versatileTarget(ms);
    U.skillItems(vt ? `オールマイティー（${vt}）` : ms.name, ms.level);
    return null;
  } catch (e) {
    const m = String(e?.message || e);
    return { short: /Lvが未登録/.test(m) ? "スキル Lv 未登録" : /せいかく/.test(m) ? "せいかく未登録" : "計算できない", message: m };
  }
}
// 画像を入れ替えても同じパスで公開するので、端末に残った前の画像を使わないよう、版の印（build が画像の中身から作る）を付ける
const IV = "__IMG_V__";
// 絵の束：ポケモン、色違い、料理、食材、きのみ、メインスキル、アイテムの絵は、1 つの JSON（img/sheet/pack-<ハッシュ>.json。build が scripts/lib/img-pack.mjs で作る）に
//  WebP の中身を base64 で並べて届く。起動のとき（70-actions.js の start）に束を読むだけにし、絵は imgUrl で初めて要ったときに 1 枚ずつ blob の URL にする
//  （前はシートを canvas で切り出して PNG にしていて、スマホの起動で約 5 秒かかった。全部を先に URL にしても 0.5 秒ほどかかる）。
//  imgUrl は img/ からのパス（「pk/0001.webp」）から URL を返す。束を持たない build は 1 枚ずつのファイル
let PACK = null;
const PACK_URL = new Map();
let IMG_LISTED, IMG_PACKED;
const imgListed = () => IMG_LISTED ||= new Set(IMG.files.map((e) => (typeof e === "string" ? e : e.path)));
const imgPacked = () => IMG_PACKED ||= new Set(IMG?.packed || []);
const b64bytes = (s) => {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const t = atob(s), u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
};
const imgUrl = (rel) => {
  const r = String(rel).replace(/^img\//, "").replace(/\?.*$/, "");
  let u = PACK_URL.get(r);
  if (u) return u;
  if (PACK?.[r]) {
    try { u = URL.createObjectURL(new Blob([b64bytes(PACK[r])], { type: "image/webp" })); } catch (e) { u = ""; }
    PACK_URL.set(r, u);
    return u;
  }
  // 束にあるはずの絵（束を読めなかった）と、index.json の files（置いた絵の一覧。項目は文字列か { path }）に無い絵は取りに行かない（無い絵は空の src で、CSS が隠す）
  return imgPacked().has(r) || (IMG?.files && !imgListed().has(r)) ? "" : `img/${r}?v=${IV}`;
};
const loadPack = async (idx) => {
  if (!idx?.pack) return;
  try {
    const res = await fetch(`img/${idx.pack}`); if (!res.ok) throw new Error(`img/${idx.pack}: ${res.status}`);
    PACK = await res.json();
  } catch (e) { console.error(e); } // 読めない束の絵は出さない（ページは止めない）
};
// 色違いの個体は色違いの絵
// 絵の無い種族は、種族の名前の頭 2 文字を丸に書いた印で代わりに描く。色はトークンから読む（テーマごとに作り直す）
const FACE = new Map();
const pkFace = (name) => {
  const cs = getComputedStyle(document.documentElement), bg = cs.getPropertyValue("--tint").trim(), fg = cs.getPropertyValue("--ink2").trim(), k = `${name}|${bg}|${fg}`;
  if (!FACE.has(k)) {
    const t = [...String(name || "?").replace(/\s*\(.*$/, "")].slice(0, 2).join("").replace(/[<&>"]/g, "");
    FACE.set(k, `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="${bg}"/><text x="32" y="40" text-anchor="middle" font-size="20" font-family="sans-serif" font-weight="700" fill="${fg}">${t}</text></svg>`)}`);
  }
  return FACE.get(k);
};
const pkImg = (p) => { const f = (p.shiny === true && IMG.shiny?.[p.species_ja]) || IMG.pokemon[p.species_ja]; const u = f ? imgUrl(f) : ""; return u || pkFace(p.species_ja); };
const typeOf = (p) => SP_BY[p.species_ja]?.type;
const TYPE_JA = { normal: "ノーマル", fire: "ほのお", water: "みず", electric: "でんき", grass: "くさ", ice: "こおり", fighting: "かくとう", poison: "どく", ground: "じめん", flying: "ひこう", psychic: "エスパー", bug: "むし", rock: "いわ", ghost: "ゴースト", dragon: "ドラゴン", dark: "あく", steel: "はがね", fairy: "フェアリー" };

// 計算の前提。
//  前は面の一番下の畳める行（details.pre）だった。食材活用と同じ部品にし、各面の上の方に「?」を置いて、押すと吹き出しで出す。
//  中は、その面に固有の条件だけ。書くことが無い面には置かない。preQ は面を描くたびに中身を覚え、「?」のボタンを返す。
//  食材活用の「?」（data-pre="uc5"）も、この吹き出しで出す。中身は食材活用が PRE.uc5 に置く関数（開くたびの稼働時間で書く）
const PRE = {};
const preQ = (key, items) => { PRE[key] = items; return items.length ? `<button class="qb" type="button" data-pre="${key}" aria-haspopup="dialog" aria-expanded="false" aria-label="計算の前提"></button>` : ""; };
// counter chip：
//  左端に −、右端に ＋、真ん中に名前と値。押せる範囲は chip 全体の左半分（−）と右半分（＋）。attr は − ＋ のボタンに付ける受け口の属性（data-wk="s" など）
const CC_MINUS = `<svg class="ci" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9"/></svg>`, CC_PLUS = `<svg class="ci" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9"/></svg>`;
// 値を替えても chip の幅を変えない入れ物（src/ds.css の .stk）：今の値と、ほかに取りうる値（隠す）を重ねる
const stk = (cls, cur, all) => `<b class="${cls ? `${cls} ` : ""}stk"><span>${esc(cur)}</span>${[...new Set(all.map(String))].filter((x) => x !== String(cur)).map((x) => `<span aria-hidden="true">${esc(x)}</span>`).join("")}</b>`;
const counterChip = (attr, label, v, { min = 0, max, wide = max, unit = "", off = false, lead = "", chg = false } = {}) => { // chg：仮定の印（中立と違う値）。wide：幅を取る値（上限が条件で変わるときも幅を変えない）
  const b = (d, ic) => `<button type="button" ${attr} data-d="${d}" aria-label="${label}を${d < 0 ? "減らす" : "増やす"}"${off || (d < 0 ? v <= min : v >= max) ? " disabled" : ""}>${ic}</button>`;
  return `<span class="cchip${chg ? " chg" : ""}" role="group" aria-label="${label}">${b(-1, CC_MINUS)}<span class="nm">${lead}${label} ${stk("", `${v}${unit}`, wide != null ? [`${wide}${unit}`] : [])}</span>${b(1, CC_PLUS)}</span>`;
};
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// 消える要素は --duration で薄く消してから外す（動きを減らす設定ではすぐ外す）。消えている間の押す操作は後ろに届く（待たせない）
const fadeOutRemove = (el) => {
  if (!el) return;
  el.removeAttribute("id");
  if (reduceMotion()) { el.remove(); return; }
  el.classList.add("out");
  el.addEventListener("animationend", () => el.remove(), { once: true });
};
import { overlayOpen, overlayClosed } from "./lib/overlay-back.js"; // 重なりと戻る（テンプレートの部品。ページの popstate の受け手（05-navstate.js）より先に据わる）
// 端末の「戻る」は、面を動かさずに吹き出しだけを閉じる（デザインシステムの「重なりと戻る」。src/lib/overlay-back.js。byBack は「戻る」で閉じたとき）
let popOv = null;
function closePop(byBack = false) {
  const d = $("pop"); fadeOutRemove($("popbg"));
  if (!d) return;
  fadeOutRemove(d);
  if (!byBack) overlayClosed(popOv);
  popOv = null;
  document.querySelectorAll('[data-pre][aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
}
function openPop(btn) {
  closePop();
  const pre = PRE[btn.dataset.pre], v = (typeof pre === "function" ? pre() : pre) || [];
  // 中身は計算の前提の箇条
  const title = "計算の前提", inner = `<ul>${v.map((t) => `<li>${t}</li>`).join("")}</ul>`;
  const d = document.createElement("div");
  d.id = "pop"; d.className = "pop"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", title); d.tabIndex = -1;
  d.innerHTML = `<b>${title}</b>${inner}`;
  // 出ている間は、後ろを黒の 50% で覆い、押せないようにする（よくあるダイアログの後ろと同じ）
  const bg = document.createElement("div"); bg.id = "popbg"; bg.className = "popbg";
  appRoot().append(bg, d);
  popOv = overlayOpen(() => closePop(true));
  const r = btn.getBoundingClientRect(), W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  const below = r.bottom + 6, h = d.offsetHeight, top = below + h <= H - 8 ? below : Math.max(8, r.top - 6 - h);
  // 横は「?」の右端にそろえ、画面の左右 16px からはみ出すときは内側へ寄せる
  const w = d.offsetWidth, left = Math.min(Math.max(16, r.right - w), W - 16 - w);
  d.style.top = top + "px"; d.style.left = left + "px"; d.style.right = "auto";
  btn.setAttribute("aria-expanded", "true"); d.focus({ preventScroll: true });
}
// 出ている間は、画面のどこを押しても閉じる（吹き出しの上でも。後ろには渡さない）。Esc でも閉じる
document.addEventListener("click", (e) => {
  if ($("pop")) { e.stopPropagation(); e.preventDefault(); closePop(); return; }
  const b = e.target.closest?.("[data-pre]");
  if (b) { e.stopPropagation(); openPop(b); }
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
// 絵が差し替わるときは、新しい絵を --duration で薄く現す。
//  同じ所（1 回の描き直し）で消えた絵と違う絵が入ったときと、まだ届いていない絵。届いている同じ絵の描き直しは動かさない。
//  絵が届いていなければ、届いてから現す。動きを減らす設定では動かさない
{
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const imgsOf = (nodes) => { const out = []; for (const n of nodes) { if (n.nodeType !== 1) continue; if (n.tagName === "IMG") out.push(n); else out.push(...n.querySelectorAll("img")); } return out; };
  const show = (img) => { const go = () => img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--duration")) || 200, easing: "ease-out" }); if (img.complete) go(); else { img.style.opacity = "0"; img.addEventListener("load", () => { img.style.opacity = ""; go(); }, { once: true }); img.addEventListener("error", () => { img.style.opacity = ""; }, { once: true }); } };
  new MutationObserver((ms) => {
    if (reduce()) return;
    const byTarget = new Map();
    for (const m of ms) { const e = byTarget.get(m.target) || { rm: [], add: [] }; e.rm.push(...m.removedNodes); e.add.push(...m.addedNodes); byTarget.set(m.target, e); }
    for (const { rm, add } of byTarget.values()) {
      const gone = new Set(imgsOf(rm).map((i) => i.getAttribute("src")));
      // 差し替わった絵に加え、まだ届いていない絵（初めて開いたときなど）も、届いてから薄く現す。
      //  一覧のタイルの絵は、灰色の丸からの入れ替えを自分で行う（10-list.js）。食材活用（#uc5box）の中の絵もここで現す
      for (const img of imgsOf(add)) if (!img.closest(".tile") && ((gone.size && !gone.has(img.getAttribute("src"))) || !img.complete)) show(img);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
}

// 通知（デザインシステムの部品「snackbar」。.toast は src/ds.css）。画面に 1 つだけ（出し直すと前のは消す）。
//  取り消せる操作には「取り消す」を添える（undo）。消えるまでの時間は ms
let toastT = 0;
// link：{ href, label } なら、ほかのページ（会話）を開くリンクを添える（デザインシステムの「通知」）
function toast(text, { undo = null, link = null, ms = undo || link ? 6000 : 2400 } = {}) {
  $("ctoast")?.remove(); clearTimeout(toastT);
  const el = document.createElement("div");
  el.id = "ctoast"; el.className = undo || link ? "toast ctoast" : "toast"; el.setAttribute("role", "status");
  el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button type="button">取り消す</button>` : link ? `<a href="${esc(link.href)}" target="_blank" rel="noopener">${esc(link.label)}</a>` : ""}`;
  if (link) el.querySelector("a").addEventListener("click", () => setTimeout(() => el.remove()));
  if (undo) el.querySelector("button").addEventListener("click", async (e) => { e.currentTarget.disabled = true; try { await undo(); } finally { el.remove(); } });
  appRoot().append(el);
  toastT = setTimeout(() => el.remove(), ms);
}
// toggle chip の ✓ の出入り（デザインシステムの toggle chip：縮んだ所から 160ms で現れ、100ms で消える）。押した後に面ごと描き直す所では、
//  要素が替わって CSS の transition が出ない。押した chip を描き直した後の DOM から同じ chip を探し
//  （aria-pressed 以外の属性と文字で見分ける）、オンとオフが替わっていれば ✓ の箱（::after）を同じ長さと曲線で動かす。描き直さない所は transition に任せる
const chipKey = (b) => [...b.attributes].filter((a) => !["aria-pressed", "class", "style", "tabindex"].includes(a.name)).map((a) => `${a.name}=${a.value}`).join("&") + "|" + b.textContent;
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("button.tchip[aria-pressed]");
  if (!b || b.disabled || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const key = chipKey(b), was = b.getAttribute("aria-pressed");
  let n = 0;
  const look = () => {
    if (b.isConnected) { if (++n < 20) requestAnimationFrame(look); return; } // まだ描き直していない（計算を待つ所もある）。20 コマで諦める
    const nb = [...document.querySelectorAll("button.tchip[aria-pressed]")].find((x) => chipKey(x) === key);
    if (!nb || nb.getAttribute("aria-pressed") === was) return;
    const on = nb.getAttribute("aria-pressed") === "true";
    const k = on
      ? [{ maskSize: "0px 0px, auto", webkitMaskSize: "0px 0px, auto" }, { maskSize: "16px 16px, auto", webkitMaskSize: "16px 16px, auto" }]
      : [{ backgroundColor: "var(--act)", boxShadow: "none", maskSize: "16px 16px, auto", webkitMaskSize: "16px 16px, auto" }, {}];
    if (on) nb.animate(k, { pseudoElement: "::after", duration: 160, easing: "cubic-bezier(.2, 0, 0, 1)" });
    else nb.animate(k, { pseudoElement: "::after", duration: 100, easing: "cubic-bezier(.3, 0, 1, 1)" });
  };
  requestAnimationFrame(look);
}, true);
