// ボックス 00-base.js：土台（状態、面の滑らせ方、共通の部品（空の画面、絵、スキル名、時間の書き方）、個体の読み込み、欠けの判定、タイプ）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える（2026-11-05 面ごとに分けた。docs/design.md「ボックスの面の区画」）
// 状態は 4 つ：読み込み中、サインインしていない、読み込み失敗、一覧（空を含む）。描き終えたら html[data-state] に書く
// 状態の持ち主（2026-11-29 backlog 33 の段 6。2026-11-30 に持ち主の外の書き換えを 0 にした）。最上段の let は、宣言したファイル（持ち主）だけが名前に代入する。
//  ほかのファイルは持ち主の置いた関数を呼ぶ（読むのは名前のまま）。数えるのは scripts/state-owners.mjs、0 を確かめるのは test/state-owners.test.mjs（npm test）。
//  名前の先のプロパティ（data.db、candCond.lv、cond(id) の中身）を書くのは数えない。下は、外から書く口と、それを呼ぶ所（ファイルの番号）
//  U G P data IMG SP_BY（00）：setBase。70 の start（起動で 1 回）。data.db は反映待ちの重ね・取り消しで 70（overlayPending）、37（candRegular）、47（一括登録）、48（askRemove）が置き換える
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
import "./lib/app-surface.js";
const $ = (id) => document.getElementById(id);
const setState = (s) => { document.documentElement.dataset.state = s; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const panes = $("panes"), listPane = $("list-pane");
// 一覧の続きの面の並び。何から開いたか（html[data-flow]）で入れ替える（2026-11-07）。ind：個体
// cand：育成候補の系統のタイルから開く比較の面（35-cand.js。2026-11-11）
// 一括更新とバックアップは、横並びの面ではなく作業の画面（05-navstate.js の openWork。html[data-work]）で開く（2026-11-16 backlog 11）
// candd：レギュラー選抜の行の絵から開くおてつだい（ボックス → レギュラー選抜 → おてつだい → 掘り下げ。2026-11-22 backlog 23）
// 並び（FLOWS）と、見える面・パンくずの決まりは 03-path.js（DOM に触らない。node --test で試す）
const flowSeq = () => FLOWS[document.documentElement.dataset.flow] || FLOWS.ind;
// 見る面へ滑らせる。720〜1079px は 2 枚ずつ見えるので、育成計画はおてつだいと並べ、おてつだいは一覧と並べる
// 面の横の位置。2 枚ずつの幅では、見る面とその手前の面を並べる（3 枚目を見るなら 2 枚目から、2 枚目を見るなら一覧から）。
//  端の面では、それ以上滑れない所で止まる。読み込み直しの後に滑らせずに置くとき（05-navstate.js）も使う
const paneX = (name) => {
  const two = matchMedia("(min-width: 720px) and (max-width: 1079px), (horizontal-viewport-segments: 2)").matches, wide = !two && matchMedia("(min-width: 1080px)").matches;
  const seq = flowSeq(), i = Math.max(0, seq.indexOf(name));
  const el = $(`${seq[paneStart(seq, i, wide ? 3 : two ? 2 : 1)]}-pane`);
  return Math.min(el.offsetLeft, panes.scrollWidth - panes.clientWidth);
};
const showPane = (name) => {
  document.documentElement.dataset.pane = name;
  // 動かす先。滑らないときは false を返す（2026-11-04：滑り終えてから計算するため）
  const to = paneX(name);
  if (slide && Math.abs(slide.to - to) < 1) return true; // もうそこへ滑っている
  if (!slide && Math.abs(panes.scrollLeft - to) < 1) return false;
  slideTo(to);
  return true;
};
// 面を横に滑らせる（2026-11-06 利用者「全部直そうか」）。前は CSS の scroll-behavior: smooth でブラウザ任せ（約 300ms 以上）だった。
//  外側のスクロールは行き先へ一度に移し、面（.pane）を元の見えていた位置から transform で --duration（200ms）、ease-out で動かす（FLIP）。
//  scrollLeft を毎コマ書き換える形は、撮影で途中のコマの絵が崩れた（スクロールの位置と描いた絵がずれる）。動きを減らす設定では一度に移す。
let slide = null;
const durationMs = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--duration")) || 200;
function slideTo(to) {
  let from = panes.scrollLeft;
  if (slide) { from -= new DOMMatrixReadOnly(getComputedStyle(listPane).transform).m41; slide.anims.forEach((a) => a.cancel()); clearTimeout(slide.t); }
  slide = null;
  const end = () => { panes.style.scrollSnapType = ""; };
  panes.scrollLeft = to;
  const dx = panes.scrollLeft - from; // 端では行き先まで移れないことがあるので、実際に移った量で動かす
  if (reduceMotion() || Math.abs(dx) < 1) { end(); return; }
  const DUR = durationMs();
  panes.style.scrollSnapType = "none"; // 動かす間は吸い付きを止める（面を transform で動かすと、吸い付いた面を追ってスクロールが動いた）
  const anims = [...panes.children].map((el) => el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: DUR, easing: "ease-out" }));
  const s = slide = { to: panes.scrollLeft, anims, t: 0 };
  // 終わったら、吸い付きを戻す前に動きを外す（面が動いたまま吸い付きを戻すと、動いている面を追ってスクロールが戻ることがあった）
  const done = () => { if (slide !== s) return; slide = null; clearTimeout(s.t); anims.forEach((a) => a.cancel()); end(); };
  anims[0].finished.then(done, () => {});
  s.t = setTimeout(done, DUR); // 終わりの知らせが来ないとき（撮影で動きを止めたとき）のため
}
// 滑りを止めて、行き先に置いたままにする（読み込み直しで滑らせずに置くとき。05-navstate.js の navApply）
function stopSlide() { if (slide) { slide.anims.forEach((a) => a.cancel()); clearTimeout(slide.t); slide = null; panes.style.scrollSnapType = ""; } }
const empty = (title, body, err = false) => `<div class="empty${err ? " err" : ""}"><b>${esc(title)}</b><p>${esc(body)}</p></div>`;
// きのみは、その個体が集めるきのみ（タイプで決まる）の絵。タイプが分からなければ絵を出さない（2026-12-04 とくいの代わりの絵をやめた。
//  利用者「そのアイコン、ゲーム内にはなくて、raenonx オリジナルなんだよね。ゲーム内の表示に揃えたい」「代わりの絵としてのアイコンは削除して」）
const berryImg = (p, px) => { const t = SP_BY[p.species_ja]?.type; return t ? `<img src="${imgUrl(`berry/${t}.webp`)}" alt="" style="width:${px}px;height:${px}px">` : ""; };
// メインスキルの絵（系統ごとに 1 枚。scripts/assets.py）。「いやしのはどう (げんきエールS)」のような固有の名前は括弧の中の系統で引く。
// 「オールマイティー（げんきチャージS）」はオールマイティーの絵。引けなければ絵を出さない（2026-12-04 とくいの代わりの絵をやめた）
const skillImg = (name, px) => {
  const fam = (x) => String(x ?? "").trim().replace(/[SML]$/, "");
  const sk = IMG.skill || {}, raw = String(name ?? "");
  const inner = raw.match(/[（(]([^）)]+)[）)]/)?.[1];
  const key = [raw.startsWith("オールマイティー") ? "オールマイティー" : null, inner && inner !== "ランダム" ? fam(inner) : null, fam(raw.replace(/\s*[（(][^）)]*[）)]/, ""))].find((k) => k && sk[k]);
  return key ? `<img src="${iconSrc(sk[key])}" alt="" style="width:${px}px;height:${px}px;flex:none">` : "";
};
// スキル名の括弧書き（「りゅうせいぐん (きのみバースト)」の系統、「(ランダム)」）は長いので画面では省く。
// オールマイティーの括弧は、いま指している効果なので残す
const skillLabel = (name) => { const x = String(name ?? ""); return x.startsWith("オールマイティー") ? x : x.replace(/\s*[（(][^）)]*[）)]/g, ""); };
// スキル Lv の書き方。未登録は「—」ではなく言葉で書く（2026-11-04 点検：「Lv—」が読めない）
const skLv = (lv) => lv == null ? "Lv 未登録" : `Lv${lv}`;
// 稼働時間の書き方は「15.5h」（30 分刻みなので小数 1 桁。ちょうどの時間は「16h」）。アプリ全体でこの書き方（2026-11-05 利用者。design-system の作り方の注意）
const hm = (min) => `${(min / 60).toFixed(1)}h`; // 時間の長さはいつも小数 1 桁（「7.0h」。2026-11-08 利用者「スライダー動かすたびに動いて気持ち悪い」）

let third = "info"; // 3 枚目の掘り下げの種類：skill（確率分布）、uc5（食材活用）、info（個体情報。既定。2026-11-23 利用者「個体情報でいいんじゃない」。前の既定の育成計画はおてつだいの面に入れた）
let cumul = false; // 確率分布の見せ方：累積（その回数以上。「3回以上」と書く。2026-11-04 改め）か、ちょうどその回数か（2026-11-03 利用者。初期は累積でない） // 3 枚目の面に出すもの：growth（育成計画）か skill（スキルの確率分布）
let U, G, P, data, IMG, SP_BY, rows = [], current = null, tickets = 0, napCandy = false; // napCandy：おひるね島でものひろいのアメを使うか（初めは使わない。2026-12-04 利用者「ものひろいあめの初期値が変なことになってる」。toggle chip の中立はオフ。前は使う） // おひるねリラックスチケットの枚数（全個体で共通）
const st = {}; // 個体ごとの条件：キャンチケ、日中と睡眠の稼働時間（分）、計算レベル（null は今の Lv）
// いいキャンプチケットは、アプリ全体で値 1 つ（2026-11-22 利用者「Aで」。設計書「個体の面の構成」。前は個体ごとの cond(id).camp）。
//  効く面（おてつだい、確率分布、食材活用、育成計画）のどこで切り替えても、全部の面が変わる
let CAMP = false;
// いいキャンプチケット（アプリ全体で 1 つ）を変えるのはこれだけ。隠している食材活用にも渡す（uc5: false は食材活用から来た知らせ）
const setCampAll = (v, { uc5 = true } = {}) => { CAMP = v; if (uc5) uc5Api()?.setCamp(v); };
let SNEAKY = false; // 常時いつのまに育成（シミュレーションの「環境・イベント」。キャンチケと同じくアプリ全体で 1 つ。2026-11-28 利用者「シミュレーションの環境条件に「常時いつのまに育成」を追加したい」）
const cond = (id) => (st[id] ??= { awake: U.DEFAULTS.awake_min, sleep: U.DEFAULTS.sleep_min, lv: null, ...GROW_DEF });
// 育成の条件（25-premise.js の部品。2026-11-20 backlog 15）の既定：たねも進化ブーストもなし（計算レベルを上げても自動で入らない。2026-11-28 利用者「自動では上がらないようにして」。前は目標レベルで銀種と進化ブーストがオン）、進化は既定（evo: null。最終進化が 1 つならそれ、複数なら進化させない）、眠った時間は今の値。
//  一覧から個体を開き直すと既定に戻す（70-actions.js）
const GROW_DEF = { silver: false, gold: false, fevo: false, mint: false, evo: null, slept: "now" }; // fevo：進化ブースト（オンなら evo（無ければ最終進化）で計算する。2026-11-27 利用者「進化ブーストを追加してほしい。onなら最終進化で計算」）。たねと進化ブーストは計算レベルによらず 1 つの値（2026-12-04 周 9 の 1。前は今の Lv の値 silverNow・goldNow・fevoNow を別に持ち、Lv を替えると chip の値が替わった） // mint：真っ白ミント（せいかくの補正なし。2026-11-23 利用者「お手伝いの条件に真っ白ミントを追加したい」） // slept：一緒に眠った時間（sleep は睡眠の稼働時間（分）の鍵なので別の名前）
// 条件の中立（仮定の印 .chg の基準で、戻すアイコンが戻す値）：たね・進化・ミントなし、眠った時間は今の値、稼働時間は計算の既定。計算レベル（lv）は仮定に数えず戻さない
//  （2026-12-04 周 9。利用者「選抜やおてつだい、リセットしても銀種が有効なままだな」「コンポーネントの初期状態、各種ペインにおける初期状態、書くChip ごとの変更あり状態、がチグハグになってない？」。
//  前は戻すアイコンが開いたときの値（SIM_DEF。選抜から開けば選抜から引き継いだ値）に戻し、印は中立と比べていた）。開いたときの値は面が決め、中立と違えば開いたときから印が付く
const simNeutral = () => ({ awake: U.DEFAULTS.awake_min, sleep: U.DEFAULTS.sleep_min, lv: null, ...GROW_DEF }); // 計算レベルも戻す（同じ日、利用者「戻すアイコンで計算レベルも戻したい」）
// 前の版の保存の条件（今の Lv のたねと進化ブーストを silverNow・goldNow・fevoNow に別に持っていた。2026-12-04 まで）を、1 つの値に写す
function condMigrate(c) {
  if (!c || !("silverNow" in c || "goldNow" in c || "fevoNow" in c)) return c;
  const o = { ...c };
  if (o.lv == null) { o.silver = !!o.silverNow; o.gold = !!o.goldNow; o.fevo = !!o.fevoNow; }
  delete o.silverNow; delete o.goldNow; delete o.fevoNow;
  return o;
}
// 育成後の仮定の toggle chip（2026-11-05 利用者「銀種ブースト、トグルスイッチ式に」「金種ブーストも」「金タネは最大まで」）。計算レベルを選んだときだけ効く
const seedsOf = (id) => ({ silver: cond(id).silver, gold: cond(id).gold });
const seedKey = (id) => { const c = cond(id); return `${c.silver ? "s" : ""}${c.gold ? "g" : ""}${c.fevo ? "F" : ""}${c.mint ? "M" : ""}|${c.evo ?? ""}|${c.slept}`; };
// おてつだい結果の時間帯（1 日｜起床中｜睡眠中。2026-11-23 backlog 25）。見せ方の選びなので、個体によらず 1 つ
let LVSEC = "sim"; // おてつだいの面の計算レベルの道の下：sim（シミュレーション設定。最初）、lv（レベリング）。個体を開き直すと sim
let DET = null; // おてつだいの面の産量で開いている詳細：i（食材の内訳）、s（スキルの発動回数）、null（閉じている。最初。2026-11-28 利用者「最初は閉じておく」）
let BAND = "aw"; // 初期状態は起床中（2026-11-28 利用者「初期状態を起床中にして」）。もう一度押すと 1 日
// 持ち主（このファイル）の外から状態を書く口（2026-11-30 状態の持ち主。scripts/state-owners.mjs が数え、test/state-owners.test.mjs が 0 を確かめる）。読むのは名前のまま。
//  function で置く（つないだ module のどこから、いつ呼んでも引ける）
function setBase(o) { // 起動（70 の start）で置く計算の部品とデータ。渡した鍵だけを書く
  if ("U" in o) U = o.U;
  if ("G" in o) G = o.G;
  if ("P" in o) P = o.P;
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
// おてつだいスピードダウン（おてつだい時間を ×1.15 / ×1.35。アプリ全体で 1 つ、キャンチケと同じ形。2026-12-04 backlog 34 周 9。利用者「おｋ」）
let SPD = 1;
const SPDS = [1, 1.15, 1.35];
const spdL = (v) => v === 1 ? "なし" : `${Math.round((v - 1) * 100)}%`;
function setSpd(v) { SPD = SPDS.includes(v) ? v : 1; }
// アプリ全体で 1 つの条件（キャンチケ、常時いつのまに育成、スピードダウン）を外す：戻すアイコンと、一覧から個体や系統を開いたとき（2026-12-04 周 9。別の個体へ持ち越さない）
const envReset = () => { setCampAll(false); setSneaky(false); setSpd(1); };
// レベリングの設定を中立へ（週数 0、睡眠EXPボーナスは個体の値、チケット 0、ものひろいのアメなし）。戻すアイコン（レベリングを見ているとき）と、個体や系統を開いたとき
const lvReset = (id) => { const c = cond(id); c.lv = null; delete c.ws; delete c.wn; delete c.sb; setTickets(0); setNapCandy(false); };
function setLvsec(v) { LVSEC = v; }
function setDet(v) { DET = v; }
function setBand(v) { BAND = v; }
// 一覧の並び（SP 順、SP の無い個体は後ろに Lv 順）。書き込みや削除の後に作り直す（rows を書くのはこれだけ。2026-11-30 に 48-remove.js から移した）
const sortRows = () => {
  const spOf = (p) => p.screen?.sp ?? null;
  rows = data.db.pokemon.map((p) => ({ p, block: blocker(p) })).sort((a, b) => (spOf(a.p) == null) - (spOf(b.p) == null) || (spOf(b.p) ?? 0) - (spOf(a.p) ?? 0) || b.p.level - a.p.level);
};
const MINT_NATURE = "まじめ"; // 真っ白ミントで替えるせいかく（補正なし）
// 銀種・金種の toggle chip の値（計算レベルによらず 1 つ。育成計画と同じ値）
const seedOn = (id, k) => !!cond(id)[k];
// たねを使う余地があるか（2026-11-24 利用者のコメント「金銀のブースト、固体に使う余地がない時はグレーアウトさせたい」）：
//  今の条件（Lv、進化）で、たねを使う・使わないの 2 通りに個体を作り、銀種はサブスキルの並び、金種はメインスキルの Lv が変わるかで決める。作れなければ余地ありとする
function seedRoom(id, k) {
  const c = cond(id), key = k, save = c[key];
  try {
    c[key] = false; const [a] = loadInd(id);
    c[key] = true; const [b] = loadInd(id);
    return k === "silver" ? a.activeSubskills.join() !== b.activeSubskills.join() : k === "fevo" ? a.species_key !== b.species_key : a.main_skill.level !== b.main_skill.level; // 進化ブーストは、進化して種族が変わるか
  } catch (e) { return true; } finally { c[key] = save; }
}
// 個体を読む。前提の Lv を選んでいれば、解決層の仮定（最終進化、銀種フル。docs/uc/resolver.md）で作る。
// 育成の条件（2026-11-20 backlog 15）の進化（evo：進化先の種族。今の種族なら進化させない）と眠った時間も当てる。たねは Lv も進化も変えないとき（Lv70 の個体など）も当てる（seeds.always）。
// 進化先を選んでいない（既定）で 1 つに決まらない系統（イーブイなど）は進化させない
function loadInd(id, lv = cond(id).lv) {
  // 真っ白ミント：せいかくの補正なしのせいかく（まじめ）で計算する。どの Lv でも効く
  const camp = { campTicket: CAMP, speedDown: SPD, ...(cond(id).mint ? { nature: MINT_NATURE } : {}) };
  if (lv == null) {
    // 今の Lv でも、たね（銀種・金種）と眠った時間を当てる（どの Lv でも効かせる。今の Lv では既定オフ。2026-11-23 利用者「おすすめので」）。どれも既定なら今の個体のまま
    const c = cond(id);
    if (!c.silver && !c.gold && !c.fevo && c.slept === "now") return U.loadIndividual(data, id, camp);
    const p = rows.find((r) => r.p.id === id)?.p, o = { ...camp, seeds: { silver: c.silver, gold: c.gold, always: true }, sleepMinutes: pmSleepMin(c.slept) };
    // 進化ブースト（今の Lv）：オンなら最終進化（進化先が 1 つに決まらない系統は進化させない）、オフなら今の種族のまま
    if (!c.fevo) return U.loadIndividual(data, id, { ...o, evolveTo: p?.species_ja ?? null });
    try { return U.loadIndividual(data, id, { ...o, assumedLevel: p?.level ?? null, evolveTo: c.evo ?? null }); }
    catch (e) { if (!/進化先が1つに決まらない/.test(e?.message)) throw e; return U.loadIndividual(data, id, { ...o, evolveTo: p?.species_ja ?? null }); }
  }
  const c = cond(id), seeds = { ...seedsOf(id), always: true, beyond: lv > 70 }, sleepMinutes = pmSleepMin(c.slept); // beyond：Lv80（上限の外の仮定。2026-11-27）
  // 進化ブースト（目標レベル）：既定オンで最終進化（育成計画の前提）。オフなら今の種族のまま育てる
  if (!c.fevo) return U.loadIndividual(data, id, { ...camp, assumedLevel: lv, evolveTo: rows.find((r) => r.p.id === id).p.species_ja, seeds, sleepMinutes });
  try { return U.loadIndividual(data, id, { ...camp, assumedLevel: lv, evolveTo: c.evo ?? null, seeds, sleepMinutes }); }
  catch (e) {
    if (c.evo != null || !/進化先が1つに決まらない/.test(e?.message)) throw e;
    const p = rows.find((r) => r.p.id === id).p;
    const [ind, r] = U.loadIndividual(data, id, { ...camp, assumedLevel: lv, evolveTo: p.species_ja, seeds, sleepMinutes });
    r.assumptions = r.assumptions.map((a) => a === "進化なし" ? "進化なし（進化先が決まらない）" : a);
    return [ind, r];
  }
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
// 絵のシート：ポケモン、色違い、料理、食材、きのみの絵は、種類ごとに 64 枚を 1 枚にまとめたシート（img/sheet/。build が scripts/lib/img-sheets.mjs で作る）で届く
//  （2026-12-04 利用者「お願い」。1 つの Artifact は 512 ファイルまでで、1 枚ずつではポケモンだけで 265 になった）。起動のとき（70-actions.js の start）に
//  シートを読んで 1 枚ずつ切り分け、blob の URL にしておく（切り出しは拡大縮小せず PNG にする。シートは WebP の画質 90 なので、1 枚ずつの絵とは画素がわずかに違う）。
//  imgUrl は img/ からのパス（「pk/0001.webp」）から URL を返す。シートに無い絵（アイテム）と、シートを持たない build は 1 枚ずつのファイル
const SHEET_URL = new Map();
let IMG_LISTED;
const imgListed = () => IMG_LISTED ||= new Set(IMG.files.map((e) => (typeof e === "string" ? e : e.path)));
const imgUrl = (rel) => {
  const r = String(rel).replace(/^img\//, "").replace(/\?.*$/, "");
  // index.json の files（置いた絵の一覧。項目は文字列か { path }）がある build では、一覧に無い絵を取りに行かない（無い絵は空の src で、CSS が隠す）
  return SHEET_URL.get(r) || (IMG?.sheet?.[r] || (IMG?.files && !imgListed().has(r)) ? "" : `img/${r}?v=${IV}`);
};
const loadSheets = async (idx) => {
  const by = new Map();
  for (const [rel, [name, c, r, px]] of Object.entries(idx?.sheet || {})) { if (!by.has(name)) by.set(name, []); by.get(name).push({ rel, c, r, px }); }
  await Promise.all([...by].map(async ([name, items]) => {
    try {
      const res = await fetch(`img/sheet/${name}.webp?v=${IV}`); if (!res.ok) throw new Error(`img/sheet/${name}.webp: ${res.status}`);
      // 切り出しはいつも同じ画素にする：canvas はソフトウェアで描く（willReadFrequently。GPU で描くかをブラウザがその時々で決めると、
      //  半透明の縁の画素の丸めが替わり、撮影が 1 画素ずつ揺れた。2026-12-06）
      const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      await Promise.all(items.map(async ({ rel, c, r, px }) => {
        const cv = document.createElement("canvas"); cv.width = cv.height = px;
        cv.getContext("2d", { willReadFrequently: true }).drawImage(bmp, c * px, r * px, px, px, 0, 0, px, px);
        const b = await new Promise((ok) => cv.toBlob(ok, "image/png"));
        if (b) SHEET_URL.set(rel, URL.createObjectURL(b));
      }));
      bmp.close?.();
    } catch (e) { console.error(e); } // 読めないシートの絵は出さない（ページは止めない）
  }));
};
// 色の面だけの小さな絵（タイプ、メインスキル）は、img/index.json の svg に SVG で持ち、data URL で描く（絵ごとにファイルを取りに行かない。
//  2026-12-04 利用者「読み込み速度の改善を目標としてポケモンと料理以外のSVG化をして。見た目はなるべくそのままで」。SVG は配信の束の svg.json から build が入れる（scripts/fetch-img.mjs））。
//  rel は img/ からのパス（「type/fire.webp」。ファイルは無く、svg を引く名前）。タイプとスキルの webp は 2026-12-04 に外した（利用者「使ってない分は消して」）ので、SVG が無ければ絵を出さない
const svgUrl = new Map();
const iconSrc = (rel) => {
  const r = String(rel).replace(/^img\//, "").replace(/\?.*$/, ""), m = r.match(/^(type|skill)\/([^/]+)\.webp$/), s = m && IMG?.svg?.[m[1]]?.[m[2]];
  if (!s) return m ? "" : imgUrl(r);
  if (!svgUrl.has(s)) svgUrl.set(s, `data:image/svg+xml,${encodeURIComponent(s)}`);
  return svgUrl.get(s);
};
// 色違いの個体は色違いの絵（public/img/pk-shiny/。色違いの無い種族はふつうの絵。2026-12-04 backlog 21）
// 絵の無い種族（ゲームのファイルから取り出す前、外した後）は、種族の名前の頭 2 文字を丸に書いた印で代わりに描く（設計書 5.2）。色はトークンから読む（テーマごとに作り直す）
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

// 計算の前提（2026-11-06 利用者「計算の前提ははてなアイコンとダイアログに揃えよう」。デザインシステムの「計算の前提」と「説明の吹き出し」）。
//  前は面の一番下の畳める行（details.pre）だった。食材活用と同じ部品にし、各面の上の方に「?」を置いて、押すと吹き出しで出す。
//  中は、その面に固有の条件だけ。書くことが無い面には置かない。preQ は面を描くたびに中身を覚え、「?」のボタンを返す。
//  食材活用の「?」（data-pre="uc5"）も、この吹き出しで出す（2026-11-06 iframe から取り込んで 1 つにした）。中身は食材活用が PRE.uc5 に置く関数（開くたびの稼働時間で書く）
const PRE = {};
const preQ = (key, items) => { PRE[key] = items; return items.length ? `<button class="qb" type="button" data-pre="${key}" aria-haspopup="dialog" aria-expanded="false" aria-label="計算の前提"></button>` : ""; };
// counter chip（デザインシステム。2026-11-28 利用者「いまの chip 群ベースで新しく作ろうか」「案1かな」「睡眠expボーナスとリラチケも counter chip にしたい」）：
//  左端に −、右端に ＋、真ん中に名前と値。押せる範囲は chip 全体の左半分（−）と右半分（＋）。attr は − ＋ のボタンに付ける受け口の属性（data-wk="s" など）
const CC_MINUS = `<svg class="ci" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9"/></svg>`, CC_PLUS = `<svg class="ci" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9"/></svg>`;
// 値を替えても chip の幅を変えない入れ物（src/ds.css の .stk）：今の値と、ほかに取りうる値（隠す）を重ねる（2026-12-04 利用者「CHIP の変更により長さが変わると Flex が変化してCHIPのは位置が変わるのなんとかしたいな」）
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
  // 中身は計算の前提の箇条（前は { title, html } の口もあったが、渡す所が無くなったので消した。2026-12-03）
  const title = "計算の前提", inner = `<ul>${v.map((t) => `<li>${t}</li>`).join("")}</ul>`;
  const d = document.createElement("div");
  d.id = "pop"; d.className = "pop"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", title); d.tabIndex = -1;
  d.innerHTML = `<b>${title}</b>${inner}`;
  // 出ている間は、後ろを黒の 50% で覆い、押せないようにする（よくあるダイアログの後ろと同じ）
  const bg = document.createElement("div"); bg.id = "popbg"; bg.className = "popbg";
  document.body.append(bg, d);
  popOv = overlayOpen(() => closePop(true));
  const r = btn.getBoundingClientRect(), W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  const below = r.bottom + 6, h = d.offsetHeight, top = below + h <= H - 8 ? below : Math.max(8, r.top - 6 - h);
  // 横は「?」の右端にそろえ、画面の左右 16px からはみ出すときは内側へ寄せる（2026-11-23 利用者のコメント「ダイアログの位置がおかしい」：
  //  見出しの文字のすぐ右に置いた「?」（おてつだい結果、育成計画）では、右端にそろえると左にはみ出していた）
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
// 絵が差し替わるときは、新しい絵を --duration で薄く現す（2026-11-06 利用者「画像リソースが切り替わる時に何か入れられないかな。急に切り替わるのカッコ悪い」）。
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
      // 差し替わった絵に加え、まだ届いていない絵（初めて開いたときなど）も、届いてから薄く現す（2026-11-06 利用者「初回表示のローディングの切り替わりが主」）。
      //  一覧のタイルの絵は、灰色の丸からの入れ替えを自分で行う（10-list.js）。食材活用（#uc5box）の中の絵もここで現す（2026-11-06 取り込んで 1 つにした）
      for (const img of imgsOf(add)) if (!img.closest(".tile") && ((gone.size && !gone.has(img.getAttribute("src"))) || !img.complete)) show(img);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
}

// 通知（デザインシステムの部品「snackbar」。.toast は src/ds.css）。画面に 1 つだけ（出し直すと前のは消す）。
//  取り消せる操作には「取り消す」を添える（undo）。消えるまでの時間は ms（2026-11-22 backlog 27：レギュラー選抜とバックアップ設定が別々に作っていたのを 1 つに）
let toastT = 0;
function toast(text, { undo = null, ms = undo ? 6000 : 2400 } = {}) {
  $("ctoast")?.remove(); clearTimeout(toastT);
  const el = document.createElement("div");
  el.id = "ctoast"; el.className = undo ? "toast ctoast" : "toast"; el.setAttribute("role", "status");
  el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button type="button">取り消す</button>` : ""}`;
  if (undo) el.querySelector("button").addEventListener("click", async (e) => { e.currentTarget.disabled = true; try { await undo(); } finally { el.remove(); } });
  document.body.append(el);
  toastT = setTimeout(() => el.remove(), ms);
}
// toggle chip の ✓ の出入り（デザインシステムの toggle chip：縮んだ所から 160ms で現れ、100ms で消える）。押した後に面ごと描き直す所では、
//  要素が替わって CSS の transition が出ない（2026-12-01 利用者「アニメーションついてない？」）。押した chip を描き直した後の DOM から同じ chip を探し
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
