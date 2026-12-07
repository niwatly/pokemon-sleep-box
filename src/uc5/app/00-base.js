// 食材活用 00-base.js：土台（状態、データ、計算の呼び出し、色、キャンチケ）。
// build（scripts/build.mjs）が src/uc5/app/*.js を名前の順につなぎ、1 つの関数 window.UC5MOUNT（'use strict'）に包んで dist/box/uc5/app.js にする。
// ファイルをまたいで同じ関数の中の名前として見える（2026-11-05 区画ごとに分けた。docs/design.md「食材活用の区画」）。
// ボックスが食材活用を開くたびに UC5MOUNT(B) を呼び、1 回分の画面を作る（2026-11-06 iframe から取り込んだ。B はボックスから渡すもの。00-base.js）
// R10（2026-10-26）: チーム計算を code/uc5（uc5/*.js として同梱。team・meal・rank・chips・plans・world）に切り出し、ここは状態・描画・操作と、その呼び出しだけ。挙動は R9 と同じ
// R9（2026-10-26）: 料理チップを全料理（なべの容量以内・食材3種類以上）から指標順に。区分タブは絞り込みに。案 a/b/c は ?v= で切り替え
// R8: R5 の画面に、図だけ「個数の横棒（区切り＝必要数）＋時刻×個数の下の段（区切りから真下に1回分たまる時刻）」を入れた。余りは1日−1回分（2026-10-25）
// 1 面（2026-11-04 利用者「二面目と一面目の違いが料理部分だけ。一面に収めたい」）: 料理チップの段をやめ、図の見出しの料理名▾で料理の一覧を開く。
//  上から 図・チームの枠・選び方の段（ボックス・とくい▾／一括編成／余りで作る／一覧の単位）・一覧（2 列のカード）。2 面の行き来（右の面、パンくずへの通知）はなくした
// C 案（2026-11-04 利用者が承認。G1・G2・E1〜E3 を足した）: 上から 料理の枠・チームの枠・図・1 つの一覧（頭に貼り付く 44px の段）。
//  開くと料理の枠を選んだ状態で、一覧は料理。料理を選ぶと最初の空いたサポートの枠へ。選ぶ所（枠）と選ぶもの（一覧）を上下に分け、いま何を選んでいるかを枠の太い線で示すため
//  2026-11-05 利用者「先にあまりを消してから」: 余りで作る（余りの枠、図の一番下の「余りで作る ›」、余りの料理の一覧）はやめた
//
// ボックスから渡すもの（B。2026-11-06 iframe から取り込んだ。前は ?ace・?camp・?aw の URL と postMessage、親の window.UC5ACE で受け取っていた）:
//  root（入れ物の <section class="uc5">。中の #app などはボックスが置く）、DS（個体の写し。ボックスがエースの行を育成後に差し替えた写しで、開くたびに別のもの）、
//  ace（エースの個体の id）、camp（キャンチケ）、awake（起床中の稼働時間（分））、aceLv（エースを育成後の Lv で測るときの Lv。無ければ null）、
//  sli（stacked list item の html と attach）、ready()（描き終えた）、awakeChanged(分)（この中で稼働時間を変えた）、closePop()（ボックスの説明の吹き出しを閉じる）、pre(f)（計算の前提の中身を渡す）
//  返すもの（60-actions.js の終わり）: setCamp(on)、setAwake(分)（ボックスで変えた）、destroy()（入れ物を捨てる前に。window と document に付けた受け手を外す）
const ROOT = B.root, DS = B.DS, DSM = window.DSM;
// 候補の並び（個体 id の列）とメインスキルの名前・Lv・絵。ボックスが反映待ちを重ねた個体から作り直して渡す（B.order、B.sk。2026-11-29 backlog 33 の不具合 2）。
//  渡されなければ build のときのもの（kit/img.js の UC5ORDER、kit/sk.js の UC5SK）
const BOXORD = B.order || window.UC5ORDER || [];
const SK = B.sk || window.UC5SK || { box: {}, dex: {} };
const SLI = B.sli || null; // stacked list item（デザインシステムの部品。ボックスの 50-uc5.js が src/lib/stacked-item.js の stackedItemHtml と stackedItem を html と attach で渡す。図鑑の同じ食材の型の組。40-list.js、60-actions.js）
const IDENT = B.ident || null; // メンバーの行の頭（ボックスの個体の行のコンポーネント。40-list.js。memberList の中では B が割り当ての結果の名前になるので、ここで取る）
const byId = (id) => ROOT.querySelector('#' + id); // 同じ id はページに 1 つ（一覧は #uc5list。ボックスの #list とぶつからないように）。捨てた後の入れ物を見ても、ページの別の所を書き換えない
const OFF = new AbortController(); // window と document に付けた受け手は、destroy() でまとめて外す
const FIG = document.documentElement.dataset.fig === 'b' ? 'b' : 'a';
const AX = 4;
// 2026-11-05: 時間の幅は固定の 16h をやめ、ボックスのおてつだいの面の 起床中の稼働時間（S.T 分）にした（利用者「/日 が伝わりづらい」「画面をまたいで時間を 1 つに」）。
//  Th()＝今の幅（時間）。1 日の数・1 回分に届くか・料理の一覧・メンバーの値・おまかせ・図の時刻の軸の上限が、みなこの幅で測る。1 日 3 回分まで（CAP）は幅によらない
const Th = () => S.T / 60;
const TMIN = 60, TMAX = 1080, TSTEP = 30; // ボックスの起床中のスライダーと同じ範囲と刻み
const snapT = (v) => Math.max(TMIN, Math.min(TMAX, Math.round(v / TSTEP) * TSTEP));
// 稼働時間の書き方は「15.5h」に統一（2026-11-05 利用者。ボックスの hm と同じ）
const hmT = (min) => `${(min / 60).toFixed(1)}h`, hmS = hmT;
const fmtH = (h) => (Math.abs(h - Math.round(h)) < 1e-9 ? String(Math.round(h)) : h.toFixed(1)) + 'h';
// 見出しで幅を 1 回だけ言う（2026-11-05 利用者。数ごとの「/日」をやめた）
const winL = () => `起床中 ${hmT(S.T)}`;
const SHORT = {'ふといながねぎ':'ネギ','あじわいキノコ':'キノコ','とくせんエッグ':'エッグ','ほっこりポテト':'ポテト','とくせんリンゴ':'リンゴ','げきからハーブ':'ハーブ','マメミート':'ミート','モーモーミルク':'ミルク','あまいミツ':'ミツ','ピュアなオイル':'オイル','あったかジンジャー':'ジンジャー','あんみんトマト':'トマト','リラックスカカオ':'カカオ','おいしいシッポ':'シッポ','ワカクサ大豆':'大豆','ワカクサコーン':'コーン','めざましコーヒー':'コーヒー','ずっしりカボチャ':'カボチャ','つやつやアボカド':'アボカド','ひとくちナッツ':'ナッツ'};
const sh = (k) => SHORT[k] || k;
// 絵（ボックスの画像。build が kit/img.js に対応を書く）。?img=0 で旧版どおり文字だけ（2026-11-03。見比べ用）
const IMGON = !!window.UC5IMG && new URLSearchParams(location.search).get('img') !== '0';
const U5 = (u) => (u && B.img ? B.img(u) : u) || null; // 絵の URL はボックスが渡す B.img（絵のシートから切り分けた絵。2026-12-04）
const ingImg = (k) => (IMGON && U5(window.UC5IMG.ing[k])) || null;
const pkImg = (m) => (IMGON && ((B.pkShiny && B.pkShiny(m)) || U5(window.UC5IMG.pk[m.species]))) || null; // 色違いの個体はボックスが渡す B.pkShiny の絵（2026-12-04 backlog 21）
const mealImg = (name) => (IMGON && U5(window.UC5IMG.meal?.[name])) || null;
const mealIc = (name, cls = 'mi') => (mealImg(name) ? `<img class="${cls}" src="${mealImg(name)}" alt="">` : '');
const CATS = [['カレー・シチュー', 'カレー'], ['サラダ', 'サラダ'], ['デザート・ドリンク', 'デザート']];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// エナジーの数の書き方（3 桁ごとに「,」、小数なし、負の数は「−」（U+2212）、−0 は「0」）。前は d3.format(',.0f')（d3 はここだけに使っていたので、同じ書き方に替えて読み込みをやめた。2026-11-06）
const fmtE = (x) => { x = +x; if (isNaN(x)) return 'NaN'; const v = Math.abs(x).toFixed(0), neg = (x < 0 || 1 / x < 0) && +v !== 0; return (neg ? '−' : '') + v.replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
// 回分の表示は 1 日 3 回分（CAP）で丸める（3 を超える回分は作れないので。2026-11-05 利用者「3.61回分は丸めて」）
// サポート一覧の値: 料理1回分がそろう時刻（チームの個数/hで、一番遅い食材が必要数に届く時刻）。早い順（2026-10-25 ユーザー判断）
//  誰も持ってこない食材があれば そろわない（−）。そろわない候補どうしは1日の回分（カバー率）の多い順
const labT = (t) => (isFinite(t) ? t.toFixed(1) + 'h' : '−');
const htmT = (t) => (isFinite(t) && t > Th() + 1e-9 ? `<span style="color:var(--short)">${labT(t)}</span>` : labT(t));
const tcOf = (ids, m) => UC5.meal.tcOf(D(), ids, m);

// ---------- データ（camp ごと） ----------
// R10（2026-10-26）: 計算は code/uc5 の正本（uc5/*.js として同梱）を呼ぶだけ。キャンチケごとの世界は world.js で組み立てる
const W = UC5.world.buildAll(DS, DSM);

// ---------- 状態 ----------
// 料理は区分ごとに「料理の名前」で覚える（R5: キャンチケを替えても覚えておく。その版に無い料理なら選択なしで表示し、戻すと戻る）
// R9: 料理は1つだけ覚える（区分タブは絞り込みになったので、区分ごとには覚えない）。filter＝区分の絞り込み（all＝すべて）。sheet＝料理の一覧。（sortBy＝一覧の並びは 2026-11-04 になくした。料理の一覧は食材の値段で測るエースの貢献の順だけ）
// 2026-11-04（C 案）: focus＝選んでいる枠（'meal'＝料理の枠、1〜4＝サポートの枠。エースの枠は選べない）。
//  src＝メンバーの一覧の選ぶ先（box｜dex。頭の段の区切り）。一括編成の切り替え（tview）と「ボックス・食材▾」の段（spdd）、料理の面（sheet）はなくした
const S = { T: 960, spec: { '食材': true, 'きのみ': false, 'スキル': false, 'オール': false }, /* とくいは segmented chip で必ず 1 つ、初めは食材（2026-11-30 利用者「これは segmented にして。外せないようにして良い（初期値は食材で）」。前は 2026-11-04 の「初めはどれも選ばない（＝すべて）」） */ applied: null, camp: true, filter: 'all', meal: null, team: [null, null, null, null, null], color: {}, focus: 'meal', src: 'box', open: {}, scroll: {} };
const D = () => W[S.camp];
const M = () => D().M;
const mem = (key) => (key ? D().byKey.get(key) : null);
const idOf = (key) => { const m = mem(key); return m ? m.id : null; };
const keyOfId = (id) => D().keyOf.get(id);
// 料理の一覧に出さない料理（利用者が選んだ、よく作らない料理。build が data/db/meal-hidden.json から kit/img.js に書く。2026-11-04）
const HIDE = new Set(window.UC5HIDE || []);
const mealByName = (n) => (n == null ? null : M().meals.find((m) => m.name === n) || null);
const mealOf = () => mealByName(S.meal);
const nameOf = (m) => (m.virtual ? m.species : m.individual);
// 個体の見分け方（2026-10-26 ユーザー）: レベル → タイプ → ニックネーム → 食材配列 の順。場所に応じて先頭から何個使うかだけを変える（途中を飛ばさない）
//  頭文字の丸はやめた。チームの色は枠・行の色の線で出す
const TYPE_JA = { normal: 'ノーマル', fire: 'ほのお', water: 'みず', electric: 'でんき', grass: 'くさ', ice: 'こおり', fighting: 'かくとう', poison: 'どく', ground: 'じめん', flying: 'ひこう', psychic: 'エスパー', bug: 'むし', rock: 'いわ', ghost: 'ゴースト', dragon: 'ドラゴン', dark: 'あく', steel: 'はがね', fairy: 'フェアリー' };
const typeOf = (m) => { const h = M().HELP[m.id]; return h ? TYPE_JA[h.type] || h.type : ''; };
const slotsOf = (m) => (m.slots ? m.slots.split('・').map((x) => x.replace(/\d+$/, '')) : []);
const idParts = (m) => [`Lv${m.level}`, typeOf(m), nameOf(m), slotsOf(m)];
const mains = (m) => (m.main ? m.main.split('・') : []);
const colorVar = (key) => `var(--c${S.color[key] + 1})`;
const teamIds = (team) => team.map(idOf).filter(Boolean);
const hasAce = () => !!idOf(S.team[0]);

// ---------- 計算（code/uc5 の meal.js を今のキャンチケの世界で呼ぶ） ----------
const day = (ids) => UC5.meal.day(D(), ids, Th());
const servings = (m, A) => UC5.meal.servings(D(), m, A);
const aceE = (id, m) => UC5.meal.aceE(D(), id, m, Th());
const teamE = (ids) => UC5.meal.teamE(D(), ids, Th());
const st = (ids, m) => UC5.meal.st(D(), ids, m, Th());
const chokeOf = UC5.meal.chokeOf;
function teamChoke() {
  const meal = mealOf(); if (!meal || !hasAce()) return new Set();
  return UC5.meal.teamChoke(D(), teamIds(S.team), meal, Th());
}

// ---------- 色 ----------
function give(key) { if (S.color[key] != null) return; const used = new Set(S.team.filter((k) => k && k !== key).map((k) => S.color[k])); for (let i = 0; i < 5; i++) if (!used.has(i)) { S.color[key] = i; return; } }
function tidy() { for (const k of Object.keys(S.color)) if (!S.team.includes(k)) delete S.color[k]; S.team.forEach((k) => k && give(k)); }

// ---------- 1 区分の絞り込み（すべて｜カレー｜サラダ｜デザート）＋キャンチケ ----------
// R9: 区分タブは「今週の区分」を選ぶ必須の操作から、料理チップの絞り込み（任意）に変えた。既定は すべて
const FILTERS = [['all', 'すべて'], ...CATS];
// 2026-11-04: 区分の絞り込みは料理の一覧の中（renderSheet）に移した。ここはキャンチケ（ボックスから渡す。画面には出さない）だけ
function renderTop() {
  const cb = byId('camp'); cb.classList.toggle('is-on', S.camp); cb.setAttribute('aria-pressed', String(S.camp));
}
// 絵が差し替わるときに薄く現すのは、ボックスのページの 1 か所（src/box/app/00-base.js の MutationObserver）が、この中の絵にも行う（2026-11-06 取り込んで 1 つにした）
