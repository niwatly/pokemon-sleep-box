// ボックス 35-cand.js：育成候補の管理（docs/backlog/02-candidates.md）と、図鑑から開く比較の面。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  系統を押すと、2 枚目の比較の面（html[data-flow="cand"]、#cand-pane。パンくずは「図鑑 › コリンクの比較」）。形は視点の表（2026-11-20 利用者が
//  見本 docs/mock/02-forms/ の i を「おもろいな。使ってみたいからボックスに入れて」。前は得意の形（レーダー））。この面は結論を出す所ではなく
//  「考えるための作業台」：役割は決めず、判断の材料（全員の 5 つの数と、各産量での位置）をいつも見せ、どの産量に目を向けるか（視点）の切り替えだけを安くする。
//   面そのものは送らず、上に 1 行の「比較の条件」（25-premise.js）と時間帯「1 日｜起床中｜睡眠中」、下に個体の表（縦に送るのはこの表だけ）。
//   表の頭（5 つの産量の絵。系統に無い食材の列は出さない）は表の上に貼り付き、押したものが視点。視点の列だけが広がり（2.8fr と 1fr）、数を太字で大きく、
//   その下に列ごとにそろえた棒（系統の一番を列いっぱい）。ほかの列は数と薄い濃淡（系統の一番に対する割合）。表は視点の産量の多い順
//   （レギュラー、育成候補、計算できない子、ほかの種族の組に分けたまま、組の中を並べる）。視点の既定はとくいなもの（食材がとくいな系統は食材 A）。
//   視点の絵をもう一度押すと既定に戻す。視点を替えると、列の幅と棒を 300ms で動かし、行の並び替えを見せる（FLIP。動きを減らす設定では止める）。
//   行は上の段に絵、名前、Lv の段、右に「◯◯ 3位」（系統の計算できる全員の中の順位）と「⋮」、下の段に 5 つの数。絵と名前、Lv の段を押すとおてつだい（2026-12-02）。行のほかの所（順位、数の段の外）は押せない。
//   数は育成計画と同じ足し合わせ（30-growth.js の helpBand）。
let candFam = null, candTo = null; // 比較の面で開いている系統（famOf の鍵）と、図鑑のどのタイルから開いたか（別のタイプの段のタイルの比べる姿。2026-11-21）
// 比較の条件の既定（2026-11-20 backlog 15）：Lv60、銀種あり、金種なし、進化は最終進化（行き先が複数に分かれる系統は進化させない）、眠った時間は今の値。
//  値はこの面だけで持ち、系統を開き直すと既定に戻す（読み込み直しでは残す。05-navstate.js）
const CAND_DEF = { lv: 70, silver: true, gold: false, evo: "final", sleep: "now", band: "aw", aw: null, sl: null }; // aw、sl：稼働時間（分）。null は計算の既定（U.DEFAULTS。読み込みの後で決まるので、ここでは引かない） // Lv の既定は 70（2026-11-20 利用者「デフォは 70 にして」）。時間帯も比較の条件に入れた（band）。時間帯の既定は起床中（2026-12-02 利用者「ここもデフォも起床中にして」。おてつだいの BAND と同じ。前は 1 日）
const candCond = { ...CAND_DEF };
const PM_LVS = [30, 50, 60, 70];
const CAND_LVS = [...PM_LVS, 80]; // Lv80 はゲームの上限（70）の外の仮定（2026-11-27 利用者「レベル80もほしい」「仮定って意味で合ってる」。サブスキルは Lv80 の枠まで開く。利用者「すきる開放は75 じゃなく80だね」）
// 時間帯（day、aw、sl）、視点（null は既定。b、食材の key、s）
let candLens = null;
// 読み込み直しの復元（05-navstate.js の navApply）が開いていた系統と視点を戻す口（2026-11-30 状態の持ち主）
function setCandOpen(fam, to) { candFam = fam; candTo = to; }
function setCandLens(v) { candLens = v; }
const candMemo = new Map();
const isCand = (p) => p.status === "candidate";


// 比較の面の列（視点）：比べる種族 T（比較の条件の「進化」）のきのみ（b）、食材 A・B・C、メインスキル（s）。系統に無い食材の列は出さない。
//  T が分からなければ系統の進化前
let SKJ = null; // メインスキルの英名 → 日本語名（calc/skill-ja.js。70-actions.js の start が setSKJ で置く）
function setSKJ(v) { SKJ = v; }
function candAxes(fi, list, T) {
  const r = SP_BY[T] ?? fi.root ?? {}, ings = ["ing1", "ing2", "ing3"].map((k) => r[k]?.name).filter((n) => n && n !== "unknown");
  const sk = (r.skill && SKJ?.(r.skill)) || list.find((p) => p.species_ja === T)?.main_skill?.name || list[0]?.main_skill?.name;
  return [{ k: "b", im: r.type ? `<img src="${imgUrl(`berry/${r.type}.webp`)}" alt="">` : "", nm: "きのみ", u: "個" },
    ...ings.map((k, i) => ({ k, im: `<img src="${imgUrl(`ing/${k}.webp`)}" alt="">`, nm: U.INGREDIENT_JA[k] || k, u: "個", ab: `食材 ${"ABC"[i]}` })),
    { k: "s", im: skillImg(sk, 22), nm: "スキル", u: "回" }];
}
// 系統のとくいなもの：きのみ＝b、食材＝i（食材の合計）、スキル＝s
const candSpec = (fi, T) => { const sp = SP_BY[T]?.specialty ?? fi.finals[0]?.specialty ?? fi.root?.specialty; return sp === "Berries" ? "b" : sp === "Skills" ? "s" : "i"; };
// 視点の既定：とくいなもの。食材がとくいな系統は列に「食材の合計」が無いので、食材 A
const candLensDef = (AX, spec) => (spec === "i" ? AX.find((a) => a.ab)?.k ?? "b" : spec);

// 比べる姿（比較の条件の「進化」）。比べる子は、比較の条件で決まる 1 つの種族（姿）にそろえる（2026-11-20 利用者「問題は一般化してほしい。イーブイだけの話じゃないよね」）。
//  姿がそろっていないと、きのみの種類、メインスキル、とくいなもの、おてつだいの速さが違う子を同じ物差しで並べることになる。混ざるのは、
//  行き先が分かれる系統（イーブイ、ラルトス、エレズンなど）、フォーム違い（ウパーとパルデアのウパー、ロコンとアローラのロコンなど）、
//  途中の段や「進化させない」を選んだときにもう先へ進んだ子（レントラーにルクシオを選ぶ）。
//  選び肢は系統の種族を段の順に（手持ちの子が今いるか、進化でたどり着ける種族だけ）。種族 T を選ぶと、T の子と T へ進化できる子だけを比べ、
//  ほかの子（T にたどり着けない子）は「ほかの種族」の組に形と数なしで置く（押すとその子の種族で比べ直す）。下げる（退化）仮定はしない。
//  既定は、最終の段が 1 つならそれ。分かれる系統は、レギュラーがもう進化した最終の種族（一覧の先）、いなければ進化前
// 進化の「なし」（中立。全員を今の姿のまま比べる）：値（種族の名前と重ならない）、選ぶ画面の行の名前、chip に出す値（2026-12-04 周 9。おてつだいとそろえた。前は「そのまま」）
const EVO_NOW = "now", EVO_NOW_L = "なし（今の姿で比べる）", EVO_NOW_V = "なし";
// 比較の条件の中立（仮定の印の基準で、戻すアイコンが戻す値）。計算レベルと時間帯は仮定に数えず戻さない（2026-12-04 周 9。前は戻すアイコンが開いたときの値 CAND_DEF（銀種あり、最終進化）に戻した）
const CAND_NEUTRAL = { lv: 70, silver: false, gold: false, evo: EVO_NOW, sleep: "now", aw: null, sl: null };
function candEvo(fi, list) {
  const rs = new Map(list.map((p) => [p.id, evoReach(p)]));
  const ev = data.evolution.species, stOf = (ja) => ev[SP_BY[ja]?.name]?.stage ?? 0;
  const names = new Set(list.flatMap((p) => [p.species_ja, ...rs.get(p.id).mids, ...rs.get(p.id).finals]));
  const sp = fi.keys.map((k) => spk()[k]?.name_ja).filter((n) => names.has(n)); // 系統の種族の順（段の順）
  const fits = (p, v) => v === EVO_NOW || p.species_ja === v || rs.get(p.id).finals.includes(v) || rs.get(p.id).mids.includes(v);
  const to = (p, v) => (v !== EVO_NOW && fits(p, v) ? v : p.species_ja);
  if (sp.length <= 1) return { opts: null, def: sp[0] ?? fi.root?.name_ja, to, fits: () => true };
  const maxSt = Math.max(...sp.map(stOf)), finals = sp.filter((n) => stOf(n) === maxSt);
  const regFinal = list.filter((p) => !isCand(p)).map((p) => p.species_ja).find((n) => finals.includes(n));
  const def = finals.length === 1 ? finals[0] : regFinal ?? sp.find((n) => stOf(n) === 0) ?? sp[0];
  // 名前だけ（進化前を選ぶ＝進化させない。区切りのボタンが 1 行に収まるように）。先頭に「そのまま」（全員を今の姿のまま比べる。2026-12-02 利用者「もしかしたら進化のchip はそのままっていう選択肢必要かも」「足そうか」）
  const opts = [[EVO_NOW, EVO_NOW_L], ...sp.map((n) => [n, n])];
  return { opts, def, to, fits };
}

// 1 体の産量。比較の条件（Lv、進化先、銀種・金種、眠った時間）で個体を作り、起床中と睡眠中を simulate して、育成計画と同じ helpBand で足す。
//  今の Lv の方が高い子は今の Lv のまま（下げない）。計算が止まるときは { why }（行に出す短い理由）を返す（長い計算の文はおてつだいの面の注意書きに出る）
// 「想定Lv60で開く食材Lv30枠・サブスキルLv50枠が未登録」→「食材とサブスキルの枠が未登録」（種類だけ。2026-12-04 周 9 の 5。前は「食材 Lv30・サブスキル Lv50 の枠が未登録」で、行に収まらなかった）
function blankWhy(m) {
  const ks = new Set([...(m.match(/開く(.+?)が未登録/)?.[1] ?? "").matchAll(/(食材|サブスキル)Lv\d+枠/g)].map((x) => x[1]));
  return ks.size ? `${["食材", "サブスキル"].filter((k) => ks.has(k)).join("と")}の枠が未登録` : "枠が未登録";
}
// 比較の面は回数の平均しか使わないので、simulate を平均だけの形で呼ぶ（2026-11-21。分布まで出す形の 10 分の 1 ほどの重さ。calc/js/uc1.js の dist）
const MEAN = { dist: false };
const candKey = (p, evolveTo, c = candCond) => `${p.id}|${Math.max(c.lv, p.level)}|${evolveTo}|${c.silver}|${c.gold}|${c.sleep}|${CAMP}|${c.aw}|${c.sl}|${SNEAKY}|${SPD}`;
// 眠った時間の仮定の下限：個体の今の値（sleep_together_minutes）より少ない時間は「今」にする（減らす計算はしない。設計書「今より少ない時間は選べない」）。
//  比較の計算（candDay）、選抜からおてつだいへ写すとき（openDetailFromCand）、おてつだいの面の押せない選び肢（20-detail.js の condView）が使う
//  （2026-11-29 backlog 33 段 10 の指摘 5。前は比較と写すときに下限を見ず、リボンの段が下がった値で計算した）
function sleptFloor(v, p) { return v !== "now" && p?.sleep_together_minutes != null && v * 60 < p.sleep_together_minutes ? "now" : v; }
function candDay(p, evolveTo, c = candCond) {
  const lv = Math.max(c.lv, p.level), key = candKey(p, evolveTo, c);
  if (candMemo.has(key)) return candMemo.get(key);
  let out;
  try {
    const [ind] = U.loadIndividual(data, p.id, { assumedLevel: lv, evolveTo, seeds: { silver: c.silver, gold: c.gold, always: true, beyond: lv > 70 }, sleepMinutes: pmSleepMin(sleptFloor(c.sleep, p)), campTicket: CAMP, speedDown: SPD });
    const ms = ind.main_skill, vt = U.versatileTarget(ms);
    U.skillItems(vt ? `オールマイティー（${vt}）` : ms.name, ms.level); // スキル Lv が分からなければ止める（一覧の欠けの判定 blocker と同じ）
    // おてつだいサポート・ブースト（サンダース、エルレイドなど）は自分の産出に入らないが、1 日の数に自分に当たる分を足す（extraHelpsOf）。その量は Lv で決まるので、Lv が分からなければ止める（2026-11-15）
    if (ms.level == null && D5 && ["support", "boost"].includes(D5.skillKind(ind.base.skill))) throw new Error(`メインスキル（${ms.name}）のLvが未登録。おてつだいの回数に効くので、Lvを確認してから計算する`);
    const a = U.simulate(ind, "awake", (c.aw ?? U.DEFAULTS.awake_min) * 60, null, undefined, { ...MEAN, sneaky: SNEAKY }), z = U.simulate(ind, "sleep", (c.sl ?? U.DEFAULTS.sleep_min) * 60, null, U.DEFAULTS.sleep_energy, { ...MEAN, sneaky: SNEAKY });
    out = { h: helpBand(a, z, drawCandsOf(ind), extraHelpsOf(ind)) };
  } catch (e) {
    const m = String(e?.message || e);
    out = { why: /ひらめきのたねで決まる/.test(m) ? "たねで決まる枠（幻）" : /Lvが未登録/.test(m) ? "スキル Lv 未登録" : /せいかく/.test(m) ? "せいかく未登録" : /枠が未登録/.test(m) ? blankWhy(m) : /メインスキルが変わる/.test(m) ? "進化後のスキルが分からない" : /未対応/.test(m) ? "スキルの効果が計算に未対応" : "計算できない" };
  }
  candMemo.set(key, out);
  return out;
}

// 比較の面
// 開いている行（絵から開いたおてつだいの個体）を強調する（2026-11-22 backlog 23）
const candOpen = (id) => document.documentElement.dataset.flow === "candd" && id === current;
const candName = () => `${(candFam ? famInfo(candFam).root?.name_ja : null) ?? "系統"}のレギュラー選抜`; // 2026-11-22 利用者「レギュラー選抜で」
// 視点を替えたときに列の幅、棒、行の並びを動かす長さ（2026-11-20 見本 02-forms の i。--duration の例外。docs/design.md「決めたこと」）。
//  列の幅と棒は CSS の transition（src/box/cand.css の .cvc、.cvv i）で、ここと同じ値。動きを減らす設定では止める
const CAND_MOVE = 200; // 動きは 2 段：先に列の幅と棒をその場で（--duration）、止まってから行を並び替える（同じ長さ）。同時に動かすと酔う（2026-11-20 利用者「並びかえとグラフが伸びるアニメーションが同時に動いて気持ち悪い」）
let candLensNow = null, candDefNow = null; // いま描いている視点と、その系統の視点の既定（押したときに使う）
let candColsNow = ""; // いま描いている列の幅（次に描くときに、前の幅から動かす）
const candVal = (h, k) => (k === "i" ? h.ing : bandVal(h, k)); // i：食材の合計
const candF = (k, v) => (v < 0.005 ? "—" : P.pyFixed(v, k === "s" ? 2 : 1));
const candNm = (p) => p.nickname || p.species_ja;

// 比較の条件（おてつだいのシミュレーションと同じ部品。renderCand の注）：見出し「シミュレーション」、1 枚の card に、計算レベルの区切り、組「育成」、組「環境・イベント」
function candSimView(ev) {
  const C = { ...candCond, aw: candCond.aw ?? U.DEFAULTS.awake_min, sl: candCond.sl ?? U.DEFAULTS.sleep_min };
  // 計算レベルはデザインシステムの segmented button（.seg2。2026-11-28 利用者「レベルの選択部分、ds 通りじゃなくない？」。前はおてつだいの道の代わりの四角い区切り .lvseg）
  const lv = `<div class="lvrow"><span class="seg2" role="radiogroup" aria-label="計算レベル">${CAND_LVS.map((t) => `<button type="button" role="radio" class="${C.lv === t ? "on" : ""}" data-pm="cand:lv" data-v="${t}" aria-checked="${C.lv === t}">Lv${t}</button>`).join("")}</span></div>`;
  // 仮定の印（.chg。デザインシステムの「条件の組」）：中立（オフ、なし）と違う値。開いたときの銀種と最終進化も仮定なので、開いたときから印が付く（2026-12-04 周 9。利用者「一旦これ 採用で」）
  const chip = (k, l) => `<button type="button" class="tchip${C[k] ? " chg" : ""}" data-pm="cand:${k}" aria-pressed="${!!C[k]}">${l}</button>`;
  const evShown = C.evo === EVO_NOW ? EVO_NOW_V : (ev.opts?.find(([v]) => v === C.evo)?.[1] ?? C.evo);
  // 種族が 1 つの系統（最終進化だけがいる系統など）も、押せない形で今の種族を出す（おてつだいと同じ形。2026-12-04 周 9。前は chip を出さず、利用者のコメント「サンドで開くと進化の chip が消える」）
  const evo = ev.opts ? simEvo('data-pmsel="cand:evo"', ev.opts, C.evo, evShown, C.evo !== EVO_NOW) : simEvoNone("選べる進化が無い");
  const slept = simSlept('data-pmsel="cand:sleep"', C.sleep, null, null);
  const work = simWork(C.band, C.aw, C.sl, "data-cwk");
  // 見出しは置かない（2026-11-28 利用者「選抜、シミュレーションっていう見出しはなくて良さそう」「姿→進化」）。既定に戻すは card の右下（利用者「リセットの動線はほしいな」）
  // collapsing toolbar（2026-11-28 利用者「スクロールに応じてヘッダーがたたまれるUI」、2026-11-29「Collapsing toolbar 、UI要件が全然違うな」「やってみて」）：
  const evL = ev.opts ? (C.evo === EVO_NOW ? EVO_NOW_V : (ev.opts.find(([v]) => v === C.evo)?.[1] ?? C.evo)) : null;
  // 閉じた頭の行の要約：Lv と、仮定の印が付いた条件だけ（2026-12-04 周 9。13px で 2 行まで。デザインシステムの collapsing tile）
  const sum = [`Lv${C.lv}`, C.evo !== EVO_NOW && evL, C.silver && "銀種", C.gold && "金種", C.sleep !== "now" && `眠った時間 ${pmSleepL(C.sleep)}`, CAMP && "いいキャンプチケット", SNEAKY && "常時いつのまに育成", SPD !== 1 && `スピードダウン ${spdL(SPD)}`,
    C.aw !== U.DEFAULTS.awake_min && `起床中 ${hm(C.aw)}`, C.sl !== U.DEFAULTS.sleep_min && `睡眠中 ${hm(C.sl)}`].filter(Boolean).join(" / ");
  // collapsing tile（12-collapse.js）：頭の行は、開いた形では名前「比較の条件」と閉じる印、閉じた形では本体の要約（既定と違う条件だけ）と開く印。
  //  前後でタイトルをつなげない（2026-11-29 利用者「前後でタイトルの維持を持つか、こちらでは要件から外していいだろう」）
  return collapsingTileHtml({ open: "比較の条件", shut: sum, label: `比較の条件（${sum}）`, cls: "cnd", body: `<div class="ccard">${lv}
    ${simCond({ grow: `${evo}${chip("silver", "銀種")}${chip("gold", "金種")}${slept}`, camp: "data-ccamp", sneaky: "data-csneaky", spd: "data-cspd", work, reset: 'data-pmdef="cand"', def: candIsDef() })}</div>` });
}
function renderCand(keep = false) { // keep：描き直した後、いま見ている行が見えなくなっていたら送る（視点を替えて並びが変わったときだけ。条件を変えたときは送らない：2026-12-04 周 9）
  closeCMenu();
  candGen++; busyOff("cand"); // 途中の 1 体ずつの計算は止める（描き直す方が、要れば計算し直して印を付け直す）
  const el = $("cand");
  if (!candFam) { el.innerHTML = ""; candColsNow = ""; return; }
  const fi = famInfo(candFam), list = rows.filter(({ p }) => famOf(p) === candFam).map(({ p }) => p);
  const ev = candEvo(fi, list);
  if (ev.opts ? !ev.opts.some(([v]) => v === candCond.evo) : candCond.evo !== ev.def) candCond.evo = ev.def;
  const T = candCond.evo === EVO_NOW ? ev.def : candCond.evo; // 比べる種族（姿）。「そのまま」は列（きのみ、食材、スキル）とそれの既定を既定の姿から引く
  const AX = candAxes(fi, list, T), def = candLensDef(AX, candSpec(fi, T));
  if (candLens != null && (candLens === def || !AX.some((a) => a.k === candLens))) candLens = null;
  const LK = candLens ?? def, LA = AX.find((a) => a.k === LK);
  candLensNow = LK; candDefNow = def;
  // 比較の条件は、おてつだいのシミュレーション（20-detail.js の condView）の部品をそのまま当てはめる（2026-11-28 利用者「比較条件、基本的には今あるuiを捨てて
  //  お手伝いに用意したものをあてはめて。おそらく過不足が出るだろうから、それを一つずつ潰していきたい」）。前は pmView（区切りのボタンと switch、畳める card、「?」、注記）。
  //  受け口は前と同じ data-pm="cand:<鍵>"（25-premise.js の pmEvent）。計算の前提の「?」は置かない（稼働時間は行に出す）
  const pm = candSimView(ev);
  const band0 = `<div class="ybands cbands" role="group" aria-label="時間帯">${[["aw", "起床中"], ["sl", "睡眠中"]].map(([b, l]) => `<button type="button" class="chc" data-pm="cand:band" data-v="${b}" data-b="${b}" aria-pressed="${candCond.band === b}">${b === "aw" ? SUN : MOON}${l}</button>`).join("")}</div>`;
  const fit = (p) => ev.fits(p, candCond.evo), others = list.filter((p) => !fit(p));
  // 計算の重さ（1 体あたり数十〜数百 ms。端末ではさらに重い）で、条件を押してから画面が止まって見えた（2026-11-20 利用者「比較条件押してから反映にラグがある」）。
  //  まだ計算していない子がいれば、条件の行だけを先に描き直し（押した値がすぐ見える）、表は薄くして、1 体ずつ間を空けて計算してから描き直す
  const need = list.filter(fit).map((p) => [p, ev.to(p, candCond.evo)]).filter(([p, to]) => !candMemo.has(candKey(p, to)));
  if (need.length) { candCalc(el, pm + band0, need); return; }
  const items = list.filter(fit).map((p) => { const to = ev.to(p, candCond.evo); return { p, to, r: candDay(p, to) }; });
  const ok = (x) => !!x.r.h, v = (x, k) => candVal(x.r.h[candCond.band], k);
  const okI = items.filter(ok).sort((a, b) => v(b, LK) - v(a, LK)), bad = items.filter((x) => !ok(x));
  const mx = Object.fromEntries(AX.map((a) => [a.k, Math.max(0, ...okI.map((x) => v(x, a.k)))]));
  const rank = (x) => 1 + okI.filter((y) => v(y, LK) > v(x, LK) + 1e-9).length; // 同じ数は同じ順位
  const cols = AX.map((a) => (a.k === LK ? "minmax(0, 2.8fr)" : "minmax(0, 1fr)")).join(" ");
  // 列の頭：押したものが視点。視点の絵には名前を添える。もう一度押すと既定に戻す
  // 列の頭のボタンはやめ、各個体の升目（産量の絵と数）を押して視点を替える（2026-11-20 利用者「上部の産量切り替えボタンはなくして各個体の産量タップで切り替え、各種アイコンもそっちに」）
  const lv = candCond.lv;
  // 行の頭は個体の行のコンポーネント（15-ident.js。設計書「個体の識別」）。食材と金のサブスキルは、比較の Lv で開く枠を開いているとみなす
  const kebab = (p) => `<button type="button" class="kebab" data-cmenu="${esc(p.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(candNm(p))}の操作">${KEBAB}</button>`;
  const img = (p) => `<img class="cpk${p.verified ? "" : " unv"}" src="${pkImg(p)}" alt="">`;
  // 絵と個体の情報（名前、Lv、せいかく、食材の並び）を押すとおてつだい（2026-11-22 画面遷移の見直し。backlog 23。前は個体情報：2026-11-20 利用者「アイコンタップで直接個体情報開きたい」。個体情報は「⋮」から）。
  //  押せる範囲は絵と個体の情報の全体（2026-12-02 利用者「遷移する領域、画像だけじゃなくステータスも含めた領域にしたい」。前は絵の 44px だけ）。順位と「⋮」は外
  const openB = (p, lvL) => `<button type="button" class="cvp" data-iopen="${esc(p.id)}" aria-label="${esc(candNm(p))}${isCand(p) ? "" : "（レギュラー）"}のおてつだい">${identPic(p)}${identText(p, lvL)}</button>`;
  // 行：上の段に絵と名前と Lv の段（押すとおてつだい）、視点での順位、「⋮」。下の段に 5 つの数（視点の列だけ棒）
  const row = (x) => {
    const p = x.p, id = esc(p.id), nm = esc(candNm(p));
    const cells = AX.map((a) => {
      const val = v(x, a.k), t = mx[a.k] > 0 ? val / mx[a.k] : 0, on = a.k === LK;
      const al = on ? `${a.nm} ${candF(a.k, val)}、いまの視点${candLens ? "。押すととくいなものに戻す" : ""}` : `${a.nm} ${candF(a.k, val)}。押すと${a.nm}の多い順に`;
      return `<button type="button" class="cvv${on ? " on" : ""}${val < 0.005 ? " z" : ""}" data-lens="${esc(a.k)}" aria-pressed="${on}" aria-label="${esc(al)}" ><span class="ci">${a.im}</span><b>${candF(a.k, val)}</b><i data-w="${id}|${esc(a.k)}" style="width:${on ? (t * 100).toFixed(1) : 0}%"></i></button>`;
    }).join("");
    return `<div class="cvr" data-id="${id}" role="group" aria-label="${nm}"${candOpen(p.id) ? ` aria-current="true"` : ""}><div class="cvn">${openB(p, Math.max(lv, p.level))}<span class="rk" aria-label="${esc(LA.nm)}で ${rank(x)} 位">${rank(x)}位</span>${kebab(p)}</div><div class="cvc" style="grid-template-columns:${cols}">${cells}</div></div>`;
  };
  // 計算できない行も、絵と文を押すとおてつだい（2026-12-04 周 9。利用者のコメント「計算できない行も押して遷移したい」。おてつだいは「計算できません」の注意書きを出す）
  const naRow = (x) => { const p = x.p; return `<div class="cvr na" data-id="${esc(p.id)}"><div class="cvn"><button type="button" class="cvp" data-iopen="${esc(p.id)}" aria-label="${esc(candNm(p))}のおてつだい">${img(p)}<span class="tx"><b>${esc(candNm(p))}</b><small class="why">${esc(x.r.why)}</small></span></button>${kebab(p)}</div></div>`; };
  // ほかの種族の子（選んだ姿にたどり着けない子）：数を出さず、押すとその子の種族で比べ直す（比べる姿を替える）。
  //  その子がたどり着ける最終の姿が 1 つなら、その姿にそろえる（♀ のラルトスはエルレイドに進化できないので「サーナイトで比べる」。2026-12-04 backlog 21）
  const formOf = (p) => { const has = (n) => ev.opts?.some(([v]) => v === n), fin = evoReach(p).finals.filter(has); return fin.length === 1 ? fin[0] : has(p.species_ja) ? p.species_ja : null; };
  const othRow = (p) => { const f = formOf(p), nm = esc(candNm(p)); return `<div class="cvr oth" data-id="${esc(p.id)}"><div class="cvn"><button type="button" class="cvo" data-cevo="${esc(f ?? "")}"${f ? "" : " disabled"} aria-label="${nm}、${esc(p.species_ja)}。押すと${esc(f ?? "")}にそろえて比べる">${img(p)}<span class="tx"><b>${nm}</b><small>${esc(p.species_ja)}</small></span>${f ? `<span class="drill sm">${esc(f)}で比べる</span>` : ""}</button></div></div>`; }; // 「⋮」は出さない（2026-11-21 利用者「このときの他の個体の行のメニューボタンなしにしたい」。押すとその種族で比べる行なので、操作はそちらで）
  const grp = (l, xs, fn) => (xs.length ? `<p class="gh">${l}<small>${xs.length} 体</small></p><div class="cvt rowset">${xs.map(fn).join("")}</div>` : "");
  const sortN = `${esc(LA.nm)}の多い順（${LA.u}）`;
  // レギュラーと育成候補は分けず、1 つの一覧に視点の多い順で並べ、レギュラーに印（2026-11-20 利用者）。並びの注釈は出さない（見ればわかる）
  const groups = (okI.length ? `<div class="cvt rowset">${okI.map(row).join("")}</div>` : "")
    + grp("計算できない", bad, naRow) + grp("ほかの種族", others, othRow);
  // 前の位置（行の上端、棒の幅、列の幅）を控えてから描き直す
  const prevTops = new Map([...el.querySelectorAll(".cvr[data-id]")].map((e) => [e.dataset.id, e.getBoundingClientRect().top]));
  const prevW = new Map([...el.querySelectorAll("[data-w]")].map((e) => [e.dataset.w, e.style.width]));
  const prevCols = candColsNow;
  el.innerHTML = `<div class="cw">${pm}${band0}<div class="clst">${groups || `<div class="empty"><b>データなし</b><p>この系統の個体は、ボックスにいません。</p></div>`}</div></div>`;
  candCt.attach(el.querySelector(".cw"));
  candColsNow = okI.length ? cols : "";
  if (keep) candKeepOpen();
  if (reduceMotion() || !prevTops.size) return;
  // 列の幅と棒：前の値に置いてから今の値へ（CSS の transition で動く）
  const moved = [];
  if (prevCols && prevCols !== cols && prevCols.split(" ").length === cols.split(" ").length) for (const e of el.querySelectorAll(".cvc")) moved.push([e, "gridTemplateColumns", prevCols]);
  for (const e of el.querySelectorAll("[data-w]")) { const w = prevW.get(e.dataset.w); if (w != null && w !== e.style.width) moved.push([e, "width", w]); }
  if (moved.length) {
    const to = moved.map(([e, k]) => e.style[k]);
    for (const [e, k, from] of moved) { e.style.transition = "none"; e.style[k] = from; }
    void el.offsetWidth;
    moved.forEach(([e, k], i) => { e.style.transition = ""; e.style[k] = to[i]; });
  }
  // 行の並び替え（FLIP）
  for (const e of el.querySelectorAll(".cvr[data-id]")) { const t0 = prevTops.get(e.dataset.id); if (t0 == null) continue; const dy = t0 - e.getBoundingClientRect().top; if (Math.abs(dy) > 0.5) e.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: CAND_MOVE, delay: CAND_MOVE, easing: "ease-out", fill: "backwards" }); }
}
// to：図鑑の別のタイプの段のタイルから開いたときの比べる姿（2026-11-21）。系統の選び肢に無ければ既定に戻る（renderCand）
function openCand(fam, to = null) {
  Object.assign(candCond, CAND_DEF); envReset(); candLens = null; candColsNow = ""; if (to) candCond.evo = to; // 開くといつも初めの値（2026-12-04 周 9。利用者「このキャッシュはペインを閉じたらリセットするようにしたい」。前は同じ系統を開き直すと前の条件が残った）
  candFam = fam; candTo = to;
  document.documentElement.dataset.flow = "cand";
  for (const el of $("list").querySelectorAll(".ftile")) el.setAttribute("aria-current", String(el.dataset.fam === fam && (el.dataset.fto ?? null) === to));
  setCrumb();
  afterSlide(showPane("cand"), () => { renderCand(); $("cand-pane").scrollTop = 0; candCt.reset(); }, ["cand"]);
}
// 比較の面の操作：比較の条件（25-premise.js）、「⋮」、ほかの種族の行（その種族で比べ直す）、列の頭の絵（視点。いまの視点をもう一度押すと既定に戻す）、時間帯。
//  行のほかの所（順位など）は押しても何も起きない。絵と個体の情報（.cvp）はおてつだいへ
// まだ計算していない子を 1 体ずつ計算する（間に描く機会を挟む）。終わったら描き直し、次に押しそうな条件（ほかの Lv）を先回りで計算する
//  candGen は描き直すたび（renderCand）に進め、途中の計算を止める。押しただけ（描き直さない押下）では進めない：
//  前は candEvent がどの押下でも進めたので、条件の畳みや「⋮」を押すと計算が止まり、表が薄いまま data-busy="cand" が残った（2026-11-29 backlog 33 不具合 4）
//  candWarmGen は先回りの計算だけを止める（押下のたびに進める）
let candGen = 0, candWarmGen = 0;
function candCalc(el, pm, need) {
  const gen = ++candGen;
  // 読み込みの表示：表の上に重ねる札（「計算しています 3／7 体」と進みの棒。150ms 待ってから出る）。表は薄くして押せなくする。条件の行は押した値ですぐ描き直す
  const lst0 = el.querySelector(".cw > .clst");
  if (lst0) { el.querySelectorAll(".cw > .ct-mark, .cw > .ct-head, .cw > .ct-body, .cw > .cbands").forEach((x) => x.remove()); lst0.insertAdjacentHTML("beforebegin", pm); candCt.attach(el.querySelector(".cw")); }
  else el.innerHTML = `<div class="cw">${pm}<div class="clst"></div></div>`;
  const lst = el.querySelector(".clst");
  lst.classList.add("calc"); lst.setAttribute("aria-busy", "true");
  let ov = el.querySelector(".ccov");
  if (!ov) { ov = document.createElement("div"); ov.className = "ccov"; ov.setAttribute("role", "status"); lst.after(ov); }
  // 札は、表の見えている部分の真ん中に置く（面が長く、条件を開いていると表が画面の下にはみ出すため。画面に対して固定）
  { const pr = (el.closest(".pane") ?? el).getBoundingClientRect(), lr = lst.getBoundingClientRect(), top = Math.max(lr.top, pr.top), bot = Math.min(lr.bottom, pr.bottom, innerHeight);
    ov.style.left = `${pr.left + pr.width / 2}px`; ov.style.top = `${bot - top > 80 ? (top + bot) / 2 : Math.min(innerHeight - 60, top + 40)}px`; }
  const prog = (n) => { ov.innerHTML = `<span>計算しています <b>${n}</b>／${need.length} 体</span><div class="pbar"><i style="width:${(n / need.length * 100).toFixed(0)}%"></i></div>`; };
  prog(0);
  busyOn("cand"); // 撮影は、計算が済んで描き直すまで待つ
  let i = 0;
  const step = () => {
    if (gen !== candGen) return;
    const t0 = performance.now();
    while (i < need.length && performance.now() - t0 < 12) { const [p, to] = need[i++]; candDay(p, to); }
    prog(i);
    if (i < need.length) { setTimeout(step, 0); return; }
    busyOff("cand");
    renderCand(); candWarm();
  };
  requestAnimationFrame(() => setTimeout(step, 0));
}
// 先回り：今の系統と条件のまま、ほかの Lv（30、50、60、70）を、手が空いている間に 1 体ずつ計算しておく。何か押されたり描き直したら（candWarmGen か candGen が変われば）止める
function candWarm() {
  const gen = candGen, wg = candWarmGen;
  if (!candFam) return;
  const fi = famInfo(candFam), list = rows.filter(({ p }) => famOf(p) === candFam).map(({ p }) => p), ev = candEvo(fi, list);
  const jobs = [];
  for (const lv of CAND_LVS) { const c = { ...candCond, lv }; for (const p of list.filter((p) => ev.fits(p, candCond.evo))) { const to = ev.to(p, candCond.evo); if (!candMemo.has(candKey(p, to, c))) jobs.push([p, to, c]); } }
  const idle = window.requestIdleCallback ?? ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 50));
  const step = (dl) => { if (gen !== candGen || wg !== candWarmGen || !jobs.length) return; do { const [p, to, c] = jobs.shift(); candDay(p, to, c); } while (jobs.length && dl.timeRemaining() > 4); if (jobs.length) idle(step); };
  if (jobs.length) idle(step);
}
// 比較の条件の押す・選ぶ操作（受け口は data-pm="cand:<鍵>"、data-pmsel、data-pmdef。前は 25-premise.js に置いた条件の部品の受け手）
// 押す・選ぶ操作を受ける。値を変えたら "set"、既定に戻したら "def"（受け手が描き直す）
function pmEvent(e, scope, st, def) {
  const t = e.target;
  if (e.type === "click" && t.closest?.(`[data-pmdef="${CSS.escape(scope)}"]`)) { Object.assign(st, def); return "def"; }
  const b = e.type === "click" ? t.closest?.("[data-pm]") : t.closest?.("[data-pmsel]");
  if (!b) return null;
  const [s, k] = (b.dataset.pm ?? b.dataset.pmsel).split(":");
  if (s !== scope) return null;
  if (k === "silver" || k === "gold") st[k] = !st[k];
  else if (b.dataset.pmsel) st[k] = k === "sleep" ? (b.value === "now" ? "now" : +b.value) : b.value;
  else { const v = b.dataset.v; st[k] = k === "lv" ? +v : k === "sleep" ? (v === "now" ? "now" : +v) : k === "band" && st.band === v ? "day" : v; } // 時間帯は、選んでいるものをもう一度押すと 1 日（おてつだいの切り替えと同じ）
  return "set";
}
// 描き直した後、押したものと同じ役の要素に焦点を戻す（キーボードで続けて操作できるように）
function pmRefocus(root, e) {
  const b = e.target.closest?.("[data-pm], [data-pmdef]"); if (!b) return; // select（dropdown chip）には戻さない：焦点を戻すと端末の選ぶ画面が開く（2026-12-04 利用者「選抜の進化CHIPだけ、なしを選ぶとOSの標準ダイアログが余分に開く」）。キーボードで開いたときは部品（src/lib/dropdown.js）が戻す
  const sel = b.dataset.pmsel ? `[data-pmsel="${b.dataset.pmsel}"]` : b.dataset.pmdef ? `[data-pmfold="${b.dataset.pmdef}"]` : `[data-pm="${b.dataset.pm}"]${b.dataset.v != null ? `[data-v="${CSS.escape(b.dataset.v)}"]` : ""}`;
  root.querySelector(sel)?.focus({ preventScroll: true });
}
function candEvent(e) {
  if (e.type === "click" || e.type === "change") candWarmGen++; // 先回りの計算を止める（押した方を先に）。1 体ずつの計算（candGen）は描き直すときだけ止める
  if (e.type === "click" && e.target.closest?.("#cand [data-ct-toggle]")) { candCt.toggle(); return; } // 頭の行：閉じていれば開き、開いていれば閉じる（表の途中でも）
  const cw = e.target.closest?.("[data-cwk]");
  if (cw) { // 稼働時間のスライダー：動かす間は時間の文字だけ、離したら計算し直す
    candCond[cw.dataset.cwk] = +cw.value; wkOut(cw.parentElement.querySelector("output"), +cw.value, cw.dataset.cwk === "sl" ? U.DEFAULTS.sleep_min : U.DEFAULTS.awake_min); // 印は計算の既定の時間と比べる
    if (e.type === "change") { renderCand(); $("cand").querySelector("[data-cwk]")?.focus({ preventScroll: true }); }
    return;
  }
  if (e.type === "click" && e.target.closest?.("[data-csneaky]")) { setSneaky(!SNEAKY); renderCand(); envOthers("cand"); $("cand").querySelector("[data-csneaky]")?.focus({ preventScroll: true }); return; }
  if (e.type === "click" && e.target.closest?.("[data-ccamp]")) { setCampAll(!CAMP); renderCand(); envOthers("cand"); $("cand").querySelector("[data-ccamp]")?.focus({ preventScroll: true }); return; } // アプリ全体で 1 つ
  const r = pmEvent(e, "cand", candCond, CAND_NEUTRAL);
  if (e.type === "change" && e.target.closest?.("[data-cspd]")) { setSpd(+e.target.value); renderCand(); envOthers("cand"); return; } // おてつだいスピードダウン（アプリ全体で 1 つ）
  if (r === "def") envReset(); // 仮定をすべて外す：アプリ全体で 1 つの条件も中立へ
  if (r) { renderCand(); if (r === "def") envOthers("cand"); pmRefocus($("cand"), e); return; }
  if (e.type !== "click") return;
  const t = e.target, again = (sel) => $("cand").querySelector(sel)?.focus({ preventScroll: true });
  const k = t.closest("[data-cmenu]");
  if (k) {
    openCMenu(k, indMenuItems(k.dataset.cmenu, { info: true }));
    return;
  }
  const io = t.closest("[data-iopen]");
  if (io) { openDetailFromCand(io.dataset.iopen); return; }
  const ce = t.closest("[data-cevo]");
  if (ce) { candCond.evo = ce.dataset.cevo; renderCand(); $("cand-pane").scrollTop = 0; candCt.reset(); return; } // 比べる姿を替えたら一番上へ（面全体のスクロール。条件も開いた形）
  const l = t.closest("[data-lens]");
  if (l) { const k2 = l.dataset.lens, rid = l.closest("[data-id]")?.dataset.id; candLens = k2 === candLensNow || k2 === candDefNow ? null : k2; renderCand(true); again(`[data-id="${CSS.escape(rid ?? "")}"] [data-lens="${CSS.escape(k2)}"]`); return; }
  const b = t.closest("[data-band]");
  if (b) { candCond.band = b.dataset.band; renderCand(); again(`[data-band="${b.dataset.band}"]`); }
}
// 比較の条件に仮定が無いか（中立のままか。戻すアイコンを押せない形にする）。稼働時間は null（計算の既定）と同じ数も中立
function candIsDef() {
  const W = { aw: U.DEFAULTS.awake_min, sl: U.DEFAULTS.sleep_min };
  return !CAMP && !SNEAKY && SPD === 1 && Object.entries(CAND_NEUTRAL).every(([k, v]) => (W[k] != null ? (candCond[k] ?? W[k]) === (v ?? W[k]) : candCond[k] === v));
}
// 進化の既定（系統で変わる。行き先が複数に分かれる系統は進化させない）
function candEvoDef() {
  if (!candFam) return CAND_DEF.evo;
  return candEvo(famInfo(candFam), rows.filter(({ p }) => famOf(p) === candFam).map(({ p }) => p)).def;
}
// 行の絵の長押し（500ms）で個体情報へ。押してすぐ離せばおてつだい（click）。長押しした後の click は捨てる。指が 10px 以上動いたら長押しにしない（スクロール）
let candLp = null;
$("cand").addEventListener("pointerdown", (e) => {
  const b = e.target.closest?.("[data-iopen]"); if (!b || e.button > 0) return;
  const x = e.clientX, y = e.clientY, id = b.dataset.iopen;
  candLp = { x, y, done: false, t: setTimeout(() => { candLp.done = true; navigator.vibrate?.(10); openDetailFromCand(id, { info: true }); }, 500) };
});
const candLpCancel = () => { if (candLp && !candLp.done) { clearTimeout(candLp.t); candLp = null; } };
$("cand").addEventListener("pointermove", (e) => { if (candLp && !candLp.done && Math.hypot(e.clientX - candLp.x, e.clientY - candLp.y) > 10) candLpCancel(); });
for (const ev of ["pointerup", "pointercancel", "pointerleave"]) $("cand").addEventListener(ev, candLpCancel);
$("cand").addEventListener("click", (e) => { if (candLp?.done && e.target.closest?.("[data-iopen]")) { e.stopImmediatePropagation(); e.preventDefault(); candLp = null; } }, true);
$("cand").addEventListener("click", candEvent);
$("cand").addEventListener("change", candEvent);
// 比較の条件の collapsing tile（enterAlways は入れない。2026-11-29 利用者「enter は一旦入れないが、コンポーネント側はオプションとして指定できるようにしておきたい」）
const candCt = collapsingTile($("cand-pane"), { enterAlways: false, snap: false }); // snap は外す（2026-11-29 利用者「あとスナップは外してほしい」。部品の選択肢としては残す）
$("cand").addEventListener("input", (e) => { if (e.target.closest?.("[data-cwk]")) candEvent(e); });

// レギュラー選抜の行の絵から開くおてつだい（flow candd：ボックス → レギュラー選抜 → おてつだい → 掘り下げ。2026-11-22 backlog 23）。
//  一覧のタイル（70-actions.js）と同じく、育成の条件は既定に戻す。掘り下げの種類（third）は保つ
// info：おてつだいを通って個体情報まで進めた状態にする（行の絵の長押しと、行の「⋮」の「個体情報を見る」。2026-11-29 利用者「長押しで個体情報、今やっちゃわない？」
//  「おてつだい→個体情報と遷移した状態に飛び帯ができるかな」「できたらメニューの方も揃えたい」）。パンくずは 4 段、「戻る」はおてつだい → 選抜の順に 1 段ずつ
// 選抜から引き継ぐおてつだいの条件（cond の形。GROW_DEF に重ねる）：計算レベル（今の Lv 以下なら「今」）、たね、進化（この子の行き先。「そのまま」なら進化させない）、眠った時間、稼働時間
function candInherit(p) {
  const C = candCond, lv = C.lv > p.level ? C.lv : null;
  let to = p.species_ja; try { to = candEvo(famInfo(candFam), rows.filter(({ p: q }) => famOf(q) === candFam).map(({ p: q }) => q)).to(p, C.evo) ?? p.species_ja; } catch (err) { /* 行き先が引けなければ今の種族 */ }
  const evo = to !== p.species_ja;
  return { ...GROW_DEF, lv, silver: C.silver, gold: C.gold, fevo: evo, evo: evo ? to : null, slept: sleptFloor(C.sleep, p),
    awake: C.aw ?? U.DEFAULTS.awake_min, sleep: C.sl ?? U.DEFAULTS.sleep_min };
}
function openDetailFromCand(id, { info = false } = {}) {
  if (!rows.some((r) => r.p.id === id)) return;
  setCurrent(id);
  // 選抜の条件を引き継ぐ（その時の値を写すだけで、後で同期はしない。2026-11-28 利用者「選抜からお手伝いにいったら、選抜の条件を引き継いでほしい。動悸する必要はない」）：
  //  計算レベル（今の Lv 以下なら「今」）、たね、進化（この子の行き先）、眠った時間、稼働時間、時間帯。キャンチケと常時いつのまに育成はもともとアプリ全体で 1 つ
  const p = rows.find((r) => r.p.id === id).p, C = candCond;
  delete st[current]; lvReset(current); Object.assign(cond(current), candInherit(p)); // 前に開いたときの値（週数など）は残さない（2026-12-04 周 9）
  setBand(C.band);
  if (cond(current).lv != null) { try { loadInd(current); } catch (err) { cond(current).lv = null; } }
  if (info) { setThird("info"); uc5Show(false); } else if (!(third === "uc5" && uc5Frame())) { setGrowth(""); uc5Show(false); }
  document.documentElement.dataset.flow = "candd";
  setCrumb();
  for (const el of $("cand").querySelectorAll(".cvr[data-id]")) el.dataset.id === current ? el.setAttribute("aria-current", "true") : el.removeAttribute("aria-current");
  if (info) { prep3(); renderDetail(); afterSlide(showPane("growth"), () => { renderGrowth(); }, ["growth"]); return; }
  afterSlide(showPane("detail"), () => { renderDetail(); renderGrowth(); }, ["detail"]);
}
// 並びが変わって開いている行が見えなくなったら、見える位置へ送る（一覧の中だけを動かす。2026-11-22 backlog 23）
function candKeepOpen() {
  const l = $("cand-pane"), r = $("cand").querySelector('.cvr[aria-current="true"]'); if (!r) return; // 面全体のスクロール（2026-11-29）。上に貼り付く要約・時間帯・列の頭の分（約 130px）を除いた所に見せる
  const lb = l.getBoundingClientRect(), rb = r.getBoundingClientRect(), top = lb.top + 130;
  if (rb.top < top) l.scrollTop += rb.top - top; else if (rb.bottom > lb.bottom) l.scrollTop += Math.min(rb.top - top, rb.bottom - lb.bottom);
}
