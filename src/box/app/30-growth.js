// ボックス 30-growth.js：3 枚目の育成計画（到達地点、アメと日数、1 日のおてつだい、育成計画の面）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える（2026-11-05 面ごとに分けた。docs/design.md「ボックスの面の区画」）

// 到達地点（目標 Lv、道の始まり）。サブスキルの枠が開く 10、50、食材の枠が開く 30、60、上限の 70。
// 道は、現在の Lv 以下で最も大きい到達地点から始まる（Lv49 は 30、Lv50〜59 は 50、Lv60〜69 は 60。2026-11-03 利用者）
const MILESTONES = [10, 30, 50, 60, 70];
// Lv80 はゲームの上限（70）の外の仮定（2026-11-27 利用者「lv80、育成計画にも適用したい。育成結果の行は計算不可としていいよ」）。
//  おてつだい結果は Lv80 で計算する（calc/js/resolver.js の LEVEL_MAX_BEYOND）が、アメと EXP は Lv71 から先の表が無いので出さない
const LV_BEYOND = 80, LV_CAP = 70;
const goalsOf = (p) => [...MILESTONES, LV_BEYOND].filter((t) => t > p.level);
function growthPlan(p, t) {
  const etn = p.exp_to_next ?? G.expBetween(p.level, p.level + 1, p.exp_type);
  const a = [p.level, etn, t, p.exp_type, p.nature];
  return { c: G.planCandy(...a), s: G.planSleep(...a, { expBonusCount: sleepBonus(p) }), nap: G.planNap(...a), k: G.planNapPickup(...a) };
}
// 睡眠EXPボーナスを持つチームの人数（0〜5）。既定は、本人が今の Lv で開いた枠に持っていれば 1、なければ 0（2026-11-03 利用者）
const ownSleepBonus = (p) => (p.subskills || []).some((x) => x && /睡眠EXPボーナス/.test(x.name) && x.unlock_level <= p.level) ? 1 : 0;
const sleepBonus = (p) => cond(p.id).sb ?? ownSleepBonus(p);

// スキルで得る食材の割り方。食材セレクトは候補の食材（英語の key）の配列（calc/js/uc5data.js の analyze と同じ決め方）、食材ゲットは { any: 食材の種類の数 }、ほかは null
function drawCands(id, lv) {
  if (!D5) return null;
  try { return drawCandsOf(loadInd(id, lv)[0]); } catch (e) { return null; }
}
// 個体（Individual）から引く形。育成候補の比較（35-cand.js）は、おてつだいの面の条件ではなく比較の面の前提で作った個体を渡す
function drawCandsOf(ind) {
  if (!D5) return null;
  try {
    const en = ind.base.skill;
    // 食材ゲット（プラス、プレゼント、ビルドアップも。ビルドアップは 2026-12-03 利用者「ビルドアップも足してほしいな 食材の判定は食材ゲットSと同じ」。量の表も同じ）：1 回で入手済みの食材から 3 種類が均等に出る。すべての食材を入手済みとみなし、1 種類あたり全体の 1/食材の種類の数。
    //  産量に出すのは個体の食材の並びにある食材だけ（並びにない食材は食材活用に使える印象を与えるので出さない）（2026-12-03 利用者「その個体が食材配列に持つ食材に関しては、食材ゲットによる期待値を込みで表示したい」
    //  「配列にない食材は一旦表示しなくて良い」、割り方に「全 20 種」。前は種類が決まらないので足していなかった。2026-11-05「これは対象外でいいよ」）
    if (/^Ingredient Magnet S|^Cooking Assist S \(Bulk Up\)/.test(en)) return { any: Object.keys(U.INGREDIENT_JA).length };
    if (D5.skillKind(en) !== "draw") return null;
    const spByName = Object.fromEntries(data.species.species.map((x) => [x.name, x]));
    const fam = en === "Ingredient Draw S (Super Luck)" ? 198 : en === "Ingredient Draw S (Hyper Cutter)" ? 303 : D5.familyRoot(data.evolution, spByName, ind.base.name);
    return D5.DRAW_CANDS[fam] ?? null;
  } catch (e) { return null; }
}
// おてつだいサポート・ブーストの 1 回の発動で、自分に当たるおてつだいの回数。どちらでもなければ 0（calc/js/uc5data.js の表）
function extraHelps(id, lv) {
  if (!D5) return 0;
  try { return extraHelpsOf(loadInd(id, lv)[0]); } catch (e) { return 0; }
}
function extraHelpsOf(ind) {
  if (!D5) return 0;
  try {
    const kind = D5.skillKind(ind.base.skill), sl = ind.main_skill?.level;
    if (!sl || (kind !== "support" && kind !== "boost")) return 0;
    // いやしのはどうは、5 体のうち 2 匹（本人も入る）に当たる。回数はボックスの前提（TEAM_BOX.pair。ラティオスと一緒の編成）で引く。
    //  D5 は起動時に withTeam(TEAM_BOX) を重ねてあるので、食材活用（uc5data.js の analyze の ind.pair）と同じ前提（2026-11-29 確かめた）
    if (ind.base.skill === "Energizing Cheer S (Heal Pulse)") return (D5.healPulse(sl, U.TEAM_BOX?.pair ?? true) ?? 0) * 2 / 5;
    const t = kind === "support" ? D5.EXTRA_HELPFUL : D5.HELPER_BOOST[3]; // ブーストはチームに同じタイプ 3 体の前提（2026-11-23 利用者「お手伝いブーストは同タイプ3体を前提に」。前は自分だけ）
    return kind === "support" ? t[Math.min(sl, t.length) - 1] / 5 : t[Math.min(sl, t.length) - 1];
  } catch (e) { return 0; }
}
// 1 日のおてつだいの足し合わせ（起床中 a と睡眠中 z の simulate の結果から）。育成計画（helpBands）と育成候補の比較（35-cand.js の candDay）が同じものを使う
// gb：スキルの大成功の上乗せのきのみ（ばけのかわ。1 日に 1 回まで。calc/js/uc1.js の greatBerry）。既定は a と z の 1 日の分。時間帯ごとの分は helpBand が渡す
function helpSum(a, z, cands, per, gb = U.greatBerry(a, z).day) {
  const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);
  const byKind = {};
  for (const o of [a.ing_from_help, z.ing_from_help]) for (const [k, v] of Object.entries(o)) byKind[k] = (byKind[k] ?? 0) + v;
  // 食材セレクトで得る食材は、候補の食材に均等に割って足す（食材活用と同じ。2026-11-05 利用者「食材セレクトは対象に入れて」）
  //  食材ゲットは、個体の食材の並びにある食材（その時間帯におてつだいで持ってくる食材）にだけ、1 種類あたり 1/食材の種類の数 を足す（drawFor。並びにない食材の分は足さない）
  const pool = (a.ing_from_skill_total ?? 0) + (z.ing_from_skill_total ?? 0), ks = Array.isArray(cands) ? cands : cands?.any ? Object.keys(byKind) : [];
  const each = Array.isArray(cands) ? pool / cands.length : cands?.any ? pool / cands.any : 0, drawn = each * ks.length;
  if (each > 0) for (const k of ks) byKind[k] = (byKind[k] ?? 0) + each;
  // おてつだいサポートとブーストは、自分に当たる分のおてつだいを足す。1 回あたりは、その日のおてつだいの平均（いつのまに育成で持ってこない回も含めて割る）。足したおてつだいでスキルの抽選はしない（食材活用と同じ）
  // サポートはチームが 5 体いる前提で自分に当たる 1/5、ブーストはチームに同じタイプ 3 体の数（2026-11-05 利用者「おてつだいサポートとブーストも」。3 体の前提は 2026-11-23）
  const xh = per * (a.skill_count + z.skill_count), nh = a.helps + z.helps;
  let xberry = 0;
  if (xh > 0 && nh > 0) {
    xberry = xh * (a.berry_from_help + z.berry_from_help) / nh;
    for (const o of [a.ing_from_help, z.ing_from_help]) for (const [k, v] of Object.entries(o)) byKind[k] += xh * v / nh;
  }
  const xing = xh > 0 && nh > 0 ? xh * (sum(a.ing_from_help) + sum(z.ing_from_help)) / nh : 0;
  // きのみはスキル（きのみバーストなど、自分が得る分）も足す
  return { berry: a.berry_from_help + z.berry_from_help + (a.berry_from_skill ?? 0) + (z.berry_from_skill ?? 0) + gb + xberry, ing: sum(a.ing_from_help) + sum(z.ing_from_help) + drawn + xing, skill: a.skill_count + z.skill_count, byKind };
}

// 時間帯ごとの足し合わせ（2026-11-20 backlog 02・15）：1 日（day）、起床中だけ（aw）、睡眠中だけ（sl）。もう片方の時間帯を空の結果にして helpSum に通す。
//  おてつだいサポート・ブーストの自分に当たる分は、その時間帯の発動回数とおてつだいの平均で足すので、aw と sl の和は day とわずかに違うことがある
const SIM0 = { ing_from_help: {}, berry_from_help: 0, berry_from_skill: 0, skill_count: 0, helps: 0, ing_from_skill_total: 0 };
//  大成功の上乗せ（greatBerry）は 1 日の分を時間帯の確率の比で割って渡す（aw と sl の和が day と同じで、1 日に 1 回までの上限を超えない）
const helpBand = (a, z, cands, per) => { const g = U.greatBerry(a, z); return { day: helpSum(a, z, cands, per, g.day), aw: helpSum(a, SIM0, cands, per, g.aw), sl: helpSum(SIM0, z, cands, per, g.sl) }; };
const bandMemo = new Map();
function helpBands(id, lv) {
  const c = cond(id), key = `${id}|${lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${c.awake}|${c.sleep}`;
  if (!bandMemo.has(key)) bandMemo.set(key, helpBand(sim(id, lv, "awake", c.awake), sim(id, lv, "sleep", c.sleep), drawCands(id, lv), extraHelps(id, lv)));
  return bandMemo.get(key);
}
// 産量の値を 1 つ引く。k：b（きのみ）、s（スキル）、ほかは食材の key
const bandVal = (h, k) => (k === "b" ? h.berry : k === "s" ? h.skill : h.byKind[k] ?? 0);
// 育成計画の面：道（グラフ）で計算レベルを選び、選んだ Lv の中身（アメ、日数、育成後のおてつだい）を 1 枚で見せる。
// 点を選ぶと、おてつだいの面がその Lv の育成後（最終進化、銀種フル）で計算し直す。計算できない Lv は中身だけ見せる
// 計算の前提（2026-11-05 利用者「どの画面にもおける見た目に」。デザインシステムの部品）。中は、その画面に固有の条件だけ。
//  どの画面にも共通の決まり（スキルの分を含む、起床中はすぐ回収・げんき常に最大、睡眠中はげんき 100 から、キャンチケと計算レベルはおてつだいの面のまま、確率は計算の値）は書かない。
//  2026-11-06 面の一番下の畳める行をやめ、「?」と説明の吹き出しにした（00-base.js の preQ）。育成計画は見出しの行が無いので、道の面のカードの右上に置く
// レベルの道（2026-11-28 から部品。育成計画と、おてつだいの面の計算レベルの行で使う）。長さはアメの数、塗りは手持ちのアメ。
//  pick：点を押して計算レベルを選ぶ（data-clv）。lite：点の下のアメの数と「手持ちのアメ N」を出さない（2026-11-28 見本で比べる 2 案の片方）
function levelRoad(p, { view = null, pick = false, lite = false } = {}) {
  if (cond(p.id).mint || p.mint_used) p = { ...p, nature: MINT_NATURE };
  const gs = goalsOf(p), n = P.pyIntComma;
  const capped = p.level >= LV_CAP; // Lv70 の個体は、EXP の表の外なので道の長さを 0 から（目標は Lv80 の仮定だけ）
  const etn = capped ? 0 : p.exp_to_next ?? G.expBetween(p.level, p.level + 1, p.exp_type);
  const xs = gs.map((t) => (t > LV_CAP ? null : growthPlan(p, t))), top = xs.filter(Boolean).at(-1) ?? null; // Lv80（仮定）はアメを出せないので null
  const has = p.candy != null, total = top ? top.c.candy : 0;
  // view：選んでいる Lv（null は今）。 目標は、おてつだいの面の計算レベル（2026-11-28 利用者「育成計画側のレベル変更機構はお手伝い側に置きたい。選んだレベルに応じた産量の変化はここで見る、育成計画は別で見る」）。道は見せるだけ
  // 道の始まりは、到達地点のうち現在の Lv 以下で最も大きいもの（無ければ現在の Lv）。長さはそこからのアメの数で、
  // 現在の点は始まりから現在の Lv までのアメの分だけ右に置く（2026-11-03 利用者）
  const start = Math.max(...MILESTONES.filter((t) => t <= p.level), 0) || p.level;
  const candyFrom = (a, b) => a < b ? G.planCandy(a, G.expBetween(a, a + 1, p.exp_type), b, p.exp_type, p.nature).candy : 0;
  const offset = capped ? 0 : candyFrom(start, p.level) + (G.expBetween(p.level, p.level + 1, p.exp_type) - etn) / G.candyExp(p.level, p.nature);
  const span = offset + total;
  const posRaw = (k) => (span ? Math.min(100, (offset + k) / span * 100) : 0); // 長さが 0（Lv70 の個体）なら、現在の点は左の端
  // 点どうしの間を 18% 以上あける（2026-11-06 利用者「例外ケースのために全体の高さが広くなるのは避けたい」）。
  //  前は近い点の文字を下の段にずらし、道の面が 1 段分高くなった。アメの数の比は崩れるが、点の並びの順と、点のあいだの塗り（手持ちのアメ）の位置は保つ
  //  （元の位置から詰めた位置へ、点のあいだを折れ線でうつす）
  const GAP = 18, raw = [posRaw(0), ...gs.map((t, i) => (xs[i] ? posRaw(xs[i].c.candy) : 100))], adj = raw.slice(); // Lv80（仮定）は道の右の端
  for (let i = 1; i < adj.length; i++) adj[i] = Math.max(adj[i], adj[i - 1] + GAP);
  for (let i = adj.length - 1; i >= 0; i--) adj[i] = Math.min(adj[i], 100 - GAP * (adj.length - 1 - i));
  for (let i = 1; i < adj.length; i++) adj[i] = Math.max(adj[i], adj[i - 1] + Math.min(GAP, (100 - adj[0]) / Math.max(1, adj.length - 1)));
  const warp = (x) => { if (x <= raw[0]) return adj[0] * (raw[0] ? x / raw[0] : 1); for (let i = 1; i < raw.length; i++) if (x <= raw[i]) return adj[i - 1] + (raw[i] - raw[i - 1] ? (x - raw[i - 1]) / (raw[i] - raw[i - 1]) : 1) * (adj[i] - adj[i - 1]); return adj[adj.length - 1]; };
  const pos = (k) => warp(posRaw(k));
  const x0 = pos(0), fillEnd = has ? pos(p.candy) : x0;
  const errOf = (t) => { try { loadInd(p.id, t); return null; } catch (e) { return e?.message || String(e); } };
  const xsAll = adj;
  // i：xsAll の何番目か。押せる範囲を左右の隣との真ん中で分ける（2026-11-04 点検）
  const pt = (t, i, label, sub) => { const x = xsAll[i], ml = i > 0 ? (xsAll[i - 1] + x) / 2 : -1000, mr = i < xsAll.length - 1 ? (x + xsAll[i + 1]) / 2 : 1000, er = t != null && errOf(t);
    const st = `style="--x:${x};--ml:${ml};--mr:${mr}"`, pl = `<span class="pl${x > 90 ? " end" : x < 10 && t != null ? " start" : ""}">${label}${lite ? "" : `<small>${sub}</small>`}</span>`;
    return pick ? `<button class="pt${er ? " err" : ""}" type="button" role="radio" data-clv="${t ?? ""}" aria-checked="${view === t}" data-on="${view === t}"${er ? " disabled" : ""} ${st} aria-label="${t == null ? "今" : `Lv${t}`}">${pl}</button>`
      : `<span class="pt${er ? " err" : ""}" data-lv="${t ?? ""}" data-on="${view === t}" ${st}>${pl}</span>`; };
  const graph = `<div class="graph"><div class="road${has ? "" : " none"}${lite ? " lite" : ""}" ${pick ? `role="radiogroup" aria-label="計算レベル"` : `role="img" aria-label="目標レベル：${view == null ? "選んでいない（おてつだいの計算レベルで選ぶ）" : `Lv${view}`}"`}>
    ${x0 > 0 ? `<i class="done" style="width:${x0}%"></i>${x0 >= 14 ? `<span class="lb0">Lv${start}</span>` : ""}` : ""}
    ${has ? `<i class="fill" style="left:${x0}%;width:${fillEnd - x0}%"></i>${lite ? "" : `<span class="own${fillEnd > 80 ? " end" : fillEnd < 20 ? " start" : ""}" style="--x:${fillEnd}">手持ちのアメ <b>${n(p.candy)}</b></span>`}` : lite ? "" : `<span class="own start" style="--x:0">手持ちのアメ <b>未登録</b></span>`}
    ${pt(null, 0, pick ? "今" : `現在`, `Lv${p.level}`)}${gs.map((t, i) => pt(t, i + 1, `Lv${t}`, xs[i] ? `${n(xs[i].c.candy)}個` : "仮定")).join("")}</div></div>`;
  return { graph, gs, xs, top, has, etn, capped };
}
function growthView(p) {
  if (cond(p.id).mint || p.mint_used) p = { ...p, nature: MINT_NATURE }; // 真っ白ミント：せいかくは EXP にも効く（アメの数も補正なしで）
  const gs = goalsOf(p), c = cond(p.id), n = P.pyIntComma;
  if (!gs.length) return ""; // Lv の上限（70）に届いた個体は、育成計画の section を出さない（レビュー。たねと眠った時間はおてつだい結果の条件で変えられる）
  if (!p.nature) return `${sech("育成計画")}<p class="note">せいかくが未登録です。せいかくは EXP に効くので、登録してから計算します</p>`;
  const view = c.lv; // 目標は、おてつだいの面の計算レベル（2026-11-28 利用者「育成計画側のレベル変更機構はお手伝い側に置きたい。選んだレベルに応じた産量の変化はここで見る、育成計画は別で見る」）。道は見せるだけ
  const { xs, top, has, etn, capped } = levelRoad(p, { view }); // 道はおてつだいの面の計算レベルの行に置き、ここには出さない（2026-11-28 利用者「レベルを選ぶUI、育成計画の方に統一したいんだよな」、見本の 2 案に「アメの数もありで」）
  // 計算の前提（「?」）の中身は、UI に出ない前提だけを書き、数を固定しているものはその値も書く（2026-11-28 利用者「基本的には、UIに現れない前提を書く、数値を固定してる場合はその値も書く」）
  // 計算の前提（「?」）は書かない（2026-11-28 利用者「アメ似関する前提、ヘルプじゃなくui で工夫しない？」「これだけなんとかなればあとは消せる気がする」
  //  「数えた日はなしでいい。必要なら個体情報の方に最終更新を出す」「未登録 おけ」「アメ全部なしでいいよ。流れ的に伝わるはず」「アメブースト経の言及も不要」）。
  //  手持ちのアメが未登録のときは、道に「手持ちのアメ 未登録」と出す（0 個とみなして計算する）
  const pre = [];
  // 2026-11-23 backlog 25：おてつだいの面の「育成計画」の section（前は 3 枚目の育成計画の面）。値（育成結果）→ 条件（目標レベルの道、週の増減、計算の設定）→ 最後に必要なもの（小さく）
  //  （利用者「目標レベル、パラメータにしようか」「睡眠ボーナス、チケット、ものひろいの設定も含めこっちに移そうか」「これは最後の行で。数字の主張ももっと控えめにしたい」）
  //  高さは目標レベルを選ぶ前と後で変えない（2026-11-23 利用者のコメント「レベル変更前後で高さが変わるのなんとかしたい」）：選ぶ前も同じ形で、値を「—」、週の操作は押せない
  //  計算の設定は、睡眠のものとおひるね島のものを組の見出しで分け、左右 2 列に置く（利用者「それぞれ睡眠のものとおひるねのものであるとわかるように」。
//  縦に並べたら「ちょっとごちゃついちゃったなぁ もとの2列構成は維持したい」）。増減は名前を中に持つ札（前の週の増減と同じ形）
  const t = view, idx = t == null ? -1 : gs.indexOf(t), x = idx < 0 ? null : xs[idx];
  const ws = c.ws ?? 0, wn = c.wn ?? 0, dv = (days) => `${(+days.toFixed(1)).toLocaleString("en-US")}d`;
  let shards = "—", full = true;
  if (x) {
    const w = G.planWeeks(p.level, etn, t, p.exp_type, p.nature, { sleepWeeks: ws, napWeeks: wn, expBonusCount: sleepBonus(p), tickets, pickup: napCandy });
    full = w.candy_all === 0;
    shards = n(w.shards);
  }
  let res, need;
  // 見本（レベリングの section。2026-11-28 利用者「見出しが横に並んでる、他にはない区切り線がある、フォントサイズに統一感がないなどだいぶ浮いてるから、育成結果の行を0ベースで見直したい」）：
  //  ほかの組と同じ形にする。組の見出し「育成結果」の下に、結果を 1 行（--text-m）と、使うゆめのかけらを 1 行（--text-s、--ink2）。区切りの線と大きな数はやめる
  {
    // 値の並び（2026-11-28 利用者「育成結果→到達レベル」「散文で解決するのは最終手段にしたい」）：名前（--text-xs）の下に値。説明の文は出さず、決まらない値は「—」
    const cell = (k, v, cls = "") => `<span class="val"><small>${k}</small><b class="${cls}">${v}</b></span>`; // 値の並び（src/ds.css の .vals）
    let reach = cell("到達レベル", "—", "res") + cell("アメの不足", "—", "res") + cell("使うゆめのかけら", "—", "res"); // 結果の値（b.res）
    let to = cell("アメだけ", "—") + cell("睡眠だけ", "—") + cell("おひるね島だけ", "—"); // 組の見出しは「必要なリソース」（2026-12-02 利用者のコメント。前は「Lv○ まで」と「アメ」「睡眠だけで」「おひるね島だけで」）
    if (x && !(t > LV_CAP)) {
      const wo = { sleepWeeks: ws, napWeeks: wn, expBonusCount: sleepBonus(p), tickets, pickup: napCandy }, r = G.planResult(p.level, etn, t, p.exp_type, p.nature, { ...wo, owned: has ? p.candy : 0 });
      const nap = G.planNap(p.level, etn, t, p.exp_type, p.nature, { tickets }), pk = G.planNapPickup(p.level, etn, t, p.exp_type, p.nature, { tickets });
      reach = cell("到達レベル", `Lv${r.level}`, r.reached ? "res ok" : "res") + (r.reached ? cell("アメの残り", n(r.left), "res ok") : cell("アメの不足", n(r.short), "res warn")) + cell("使うゆめのかけら", shards, "res");
      to = cell("アメだけ", n(x.c.candy)) + cell("睡眠だけ", dv(x.s.days)) + cell("おひるね島だけ", napCandy ? (pk ? dv(pk.days) : "—") : dv(Math.max(7, Math.ceil(nap.days * 10 - 1e-9) / 10)));
    }
    res = `<div class="vrow vals" role="group" aria-label="到達レベル" data-v="res">${reach}</div>`; // 組の見出しは付けない（2026-11-28 利用者「到達→到達レベルで、見出しとしての到達レベルは削除してみて」）
    need = `<div class="ggrp" role="group" aria-label="必要なリソース"><h4 class="gh">必要なリソース</h4><div class="vrow vals sub" data-v="need">${to}</div></div>`;
  }
  const off = !x;
  // 計算の設定（2026-11-24 利用者のコメント「睡眠時間と睡眠ボーナスとパラメータって同格じゃないよね。前者が優先（おひるねも同様）。ゆうさんの見た目は修正前に戻す、
  //  サブの方はお手伝い結果のパラメータの見た目と合わせる」）：週数（優先）は −／＋ の札（名前と値を中に持つ。前の形）。サブ（睡眠EXPボーナス、チケット、ものひろいのアメ）は
  //  おてつだい結果の条件と同じ大きさの札（数は「眠った時間」と同じく札の中から選ぶ）
  // 進化の欄は出さない（2026-11-23 利用者のコメント「ここの進化って必要なんだっけ？選抜専用かと思ってた」、2026-11-24「消していいよ」）。目標レベルの育成後は既定の姿（最終進化が 1 つならそれ）。姿を選んで比べるのはレギュラー選抜の「比べる姿」
  // 設定は chip の組（2026-11-28 利用者「左右で高さがずれちゃったね」「ここの設定UI、0ベースで見直した見本がほしい」、見本 docs/mock/28-counter/ の案 1、
  //  「睡眠expボーナスとリラチケも counter chip にしたい」）：条件の組（.cgrid）の左の列に「睡眠」「おひるね島」、右に週数と設定の chip（2026-12-04 周 9。利用者「レベリングの方の対応忘れてない？」。
  //  前は組の見出し .gh の行の下に chip。その前は 2 列の −／＋ の札と小さな選ぶ札）
  const sb = sleepBonus(p);
  return `${sech(`育成計画${preQ("growth", pre)}`)}<div class="rcard pcard">
    ${res}
    <div class="gset cgrid">
      <span class="cl">睡眠</span><span class="tchips" role="group" aria-label="睡眠">${counterChip(`data-wk="s"`, "週数", ws, { max: full ? ws : WK_MAX, wide: WK_MAX, unit: "週", off, chg: ws > 0 })}${counterChip(`data-gs="sb"`, "睡眠EXPボーナス", sb, { max: 5, unit: "人", chg: sb !== ownSleepBonus(p) })}</span>
      <span class="cl">おひ<br>るね</span><span class="tchips" role="group" aria-label="おひるね島">${counterChip(`data-wk="n"`, "週数", wn, { max: full ? wn : WK_MAX, wide: WK_MAX, unit: "週", off, chg: wn > 0 })}${counterChip(`data-gs="tk"`, "リラックスチケット", tickets, { max: 20, unit: "枚", chg: tickets > 0 })}<button type="button" class="tchip${napCandy ? " chg" : ""}" data-gs="nap" aria-pressed="${napCandy}">ものひろいのアメ</button></span>
    </div>
    ${need}</div>`; // 「Lv○ まで」（アメ、睡眠だけで、おひるね島だけで）の行：2026-11-29 に一度やめ（利用者「ここの行なくてもいいな 全然見ない」）、同じ日に戻した（利用者「雨だけ、睡眠だけ、お昼寝だけの行やっぱ戻したい」）
}

// 週の札の上限（3 年）
const WK_MAX = 9; // 週数の上限（2026-12-04 利用者「最大9までにしてもいいよ」。前は 156）
// 計算の設定の札（おてつだいの面の育成計画）。値を変えたら、おてつだいの面を描き直す。選ぶ札は change、ものひろいのアメは click
const growthSet = (el, v) => {
  const row = rows.find((r) => r.p.id === current); if (!row) return;
  const p = row.p, c = cond(p.id);
  if (el.dataset.wk) c[el.dataset.wk === "s" ? "ws" : "wn"] = Math.max(0, Math.min(WK_MAX, v));
  else if (el.dataset.gs === "sb") c.sb = Math.max(0, Math.min(5, v));
  else if (el.dataset.gs === "tk") setTickets(Math.max(0, Math.min(20, v)));
  else if (el.dataset.gs === "nap") setNapCandy(!napCandy);
  const sel = (el.dataset.wk ? `[data-wk="${el.dataset.wk}"]` : `[data-gs="${el.dataset.gs}"]`) + (el.dataset.d ? `[data-d="${el.dataset.d}"]` : ""), refocus = document.activeElement === el && el.tagName !== "SELECT"; // 選ぶ札には焦点を戻さない（スマホでは選ぶ画面が開き直す。2026-11-24 利用者「値を変えると即座にポップアップが開きなおされる。バグ？」）
  renderDetail(); // レベリング（おてつだいの面。2026-11-28 backlog 28。前は 3 枚目の育成計画）
  if (refocus) { const nb = $("detail").querySelector(sel); if (nb && !nb.disabled) nb.focus({ preventScroll: true }); } // 描き直しで替わるので、同じ役の札に焦点を戻す
};
$("detail").addEventListener("change", (e) => { const s = e.target.closest("select[data-wk], select[data-gs]"); if (s) growthSet(s, +s.value); });
$("detail").addEventListener("click", (e) => {
  const b = e.target.closest('button[data-gs], button[data-wk]'); if (!b || b.disabled) return;
  const c = cond(current), p = rows.find((r) => r.p.id === current)?.p;
  if (b.dataset.wk) { const k = b.dataset.wk === "s" ? "ws" : "wn"; growthSet(b, (c[k] ?? 0) + +b.dataset.d); }
  else if (b.dataset.gs === "sb" && b.dataset.d) growthSet(b, (p ? sleepBonus(p) : 0) + +b.dataset.d); // counter chip（2026-11-28）
  else if (b.dataset.gs === "tk" && b.dataset.d) growthSet(b, tickets + +b.dataset.d);
  else growthSet(b);
});
