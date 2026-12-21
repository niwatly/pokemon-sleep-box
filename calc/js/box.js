// ボックスの画面と同じ数を出す計算（ページとチャットの両方が使う。純粋な関数で、DOM に触らない）。
// 個体 1 体の計算は calc/js/uc1.js の simulate で、ここはその上に画面が足す分（スキルで得る食材の割り方、おてつだいサポート・ブーストの自分の分、
// 大成功の上乗せ、ゆめのかけらの量）と、比較の条件で個体を作る決まりを持つ。
// 計算の部品は引数の ctx で受け取る：{ U（uc1.js に withTeam(TEAM_BOX) を重ねたもの）, D5（uc5data.js に withTeam(TEAM_BOX) を重ねたもの。無ければ null）, data（{ db, species, evolution }）}。
// ページは 70-actions.js の start が読み、チャットは scripts/pokesleep.mjs が読む（boxCtx）

/** チャットの入口が、ページと同じ前提（TEAM_BOX。ラティオスとラティアスを一緒に編成する）の部品をそろえる */
export function boxCtx(U, D, data) {
  return { U: { ...U, ...U.withTeam(U.TEAM_BOX) }, D5: D ? { ...D, ...D.withTeam(U.TEAM_BOX) } : null, data };
}

// ゆめのかけらを持ってくるスキル：
//  スキル Lv ごとの 1 回の量（出典：nitoyon/pokesleep-tool の src/util/MainSkill.ts。getSkillValue と getSkillSubValue）。
//  ランダムは期待値。きょううんは、かけらが ×1 で出る確率 0.112 と ×5 で出る確率 0.028 を掛けた期待値（0.112 + 0.028 × 5 = 0.252）
export const DS_PER = {
  "Dream Shard Magnet S": [240, 340, 480, 670, 920, 1260, 1800, 2500],
  "Dream Shard Magnet S (Aura Sphere)": [240, 340, 480, 670, 920, 1260, 1800, 2500],
  "Dream Shard Magnet S (Random)": [300, 425, 600, 837.5, 1150, 1575, 2250, 2875],
  "Ingredient Draw S (Super Luck)": [500, 720, 1030, 1440, 2000, 2800, 4000].map((x) => x * 0.252),
};
/** スキル（英名）とスキル Lv から、1 回の発動で得るゆめのかけら。持ってこないスキルは null */
export const dsPer = (skillEn, lv) => DS_PER[skillEn]?.[Math.max(1, lv ?? 1) - 1] ?? null;

/** 個体自身のおてつだいボーナスの数（計算する Lv とたねで開いたサブスキルにあれば 1） */
export const ownHelpBonus = (ind) => (ind.activeSubskills.includes("おてつだいボーナス") ? 1 : 0);

/** 眠った時間の仮定の下限：個体の今の値（sleep_together_minutes）より少ない時間は「今」（"now"）にする。v は時間（h）か "now" */
export function sleptFloor(v, p) { return v !== "now" && p?.sleep_together_minutes != null && v * 60 < p.sleep_together_minutes ? "now" : v; }

/** スキルで得る食材の割り方。食材セレクトは候補の食材（英語の key）の配列（calc/js/uc5data.js の analyze と同じ決め方）、食材ゲットは { any: 食材の種類の数 }、ほかは null */
export function drawCandsOf({ U, D5, data }, ind) {
  if (!D5) return null;
  try {
    const en = ind.base.skill;
    // 食材ゲット：1 回で入手済みの食材から 3 種類が均等に出る。すべての食材を入手済みとみなし、1 種類あたり全体の 1/食材の種類の数。
    //  産量に出すのは個体の食材の並びにある食材だけ（並びにない食材は食材活用に使える印象を与えるので出さない）
    if (/^Ingredient Magnet S|^Cooking Assist S \(Bulk Up\)/.test(en)) return { any: Object.keys(U.INGREDIENT_JA).length };
    if (D5.skillKind(en) !== "draw") return null;
    const spByName = Object.fromEntries(data.species.species.map((x) => [x.name, x]));
    const fam = en === "Ingredient Draw S (Super Luck)" ? 198 : en === "Ingredient Draw S (Hyper Cutter)" ? 303 : D5.familyRoot(data.evolution, spByName, ind.base.name);
    return D5.DRAW_CANDS[fam] ?? null;
  } catch (e) { return null; }
}

/** おてつだいサポート・ブーストの 1 回の発動で、自分に当たるおてつだいの回数。どちらでもなければ 0（calc/js/uc5data.js の表） */
export function extraHelpsOf({ U, D5 }, ind) {
  if (!D5) return 0;
  try {
    const kind = D5.skillKind(ind.base.skill), sl = ind.main_skill?.level;
    if (!sl || (kind !== "support" && kind !== "boost")) return 0;
    // いやしのはどうは、5 体のうち 2 匹（本人も入る）に当たる。回数はボックスの前提（TEAM_BOX.pair。ラティオスと一緒の編成）で引く。
    //  D5 は withTeam(TEAM_BOX) を重ねてあるので、食材活用（uc5data.js の analyze の ind.pair）と同じ前提
    if (ind.base.skill === "Energizing Cheer S (Heal Pulse)") return (D5.healPulse(sl, U.TEAM_BOX?.pair ?? true) ?? 0) * 2 / 5;
    const t = kind === "support" ? D5.supportTable(ind.base.skill) : D5.HELPER_BOOST[3]; // ブーストはチームに同じタイプ 3 体の前提
    return kind === "support" ? t[Math.min(sl, t.length) - 1] / 5 : t[Math.min(sl, t.length) - 1];
  } catch (e) { return 0; }
}

/** 1 日のおてつだいの足し合わせ（起床中 a と睡眠中 z の simulate の結果から）。
 *  gb：スキルの大成功の上乗せのきのみ（ばけのかわ。1 日に 1 回まで。calc/js/uc1.js の greatBerry）。既定は a と z の 1 日の分。時間帯ごとの分は helpBand が渡す */
export function helpSum({ U }, a, z, cands, per, gb = U.greatBerry(a, z).day) {
  const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);
  const byKind = {};
  for (const o of [a.ing_from_help, z.ing_from_help]) for (const [k, v] of Object.entries(o)) byKind[k] = (byKind[k] ?? 0) + v;
  // 食材セレクトで得る食材は、候補の食材に均等に割って足す
  //  食材ゲットは、個体の食材の並びにある食材（その時間帯におてつだいで持ってくる食材）にだけ、1 種類あたり 1/食材の種類の数 を足す（drawFor。並びにない食材の分は足さない）
  const pool = (a.ing_from_skill_total ?? 0) + (z.ing_from_skill_total ?? 0), ks = Array.isArray(cands) ? cands : cands?.any ? Object.keys(byKind) : [];
  const each = Array.isArray(cands) ? pool / cands.length : cands?.any ? pool / cands.any : 0, drawn = each * ks.length;
  const skKind = {}; // byKind のうちスキルで得た分（食材ゲット・セレクト、おてつだいサポート・ブーストで自分に当たった分）
  if (each > 0) for (const k of ks) { byKind[k] = (byKind[k] ?? 0) + each; skKind[k] = (skKind[k] ?? 0) + each; }
  // おてつだいサポートとブーストは、自分に当たる分のおてつだいを足す。1 回あたりは、その日のおてつだいの平均（いつのまに育成で持ってこない回も含めて割る）。足したおてつだいでスキルの抽選はしない（食材活用と同じ）
  // サポートはチームが 5 体いる前提で自分に当たる 1/5、ブーストはチームに同じタイプ 3 体の数
  const xh = per * (a.skill_count + z.skill_count), nh = a.helps + z.helps;
  let xberry = 0;
  if (xh > 0 && nh > 0) {
    xberry = xh * (a.berry_from_help + z.berry_from_help) / nh;
    for (const o of [a.ing_from_help, z.ing_from_help]) for (const [k, v] of Object.entries(o)) { byKind[k] += xh * v / nh; skKind[k] = (skKind[k] ?? 0) + xh * v / nh; }
  }
  const xing = xh > 0 && nh > 0 ? xh * (sum(a.ing_from_help) + sum(z.ing_from_help)) / nh : 0;
  // きのみはスキル（きのみバーストなど、自分が得る分）も足す
  // berrySkill：berry のうちスキルで得た分（きのみバーストなどで自分が得る分、大成功の上乗せ、おてつだいサポート・ブーストで自分に当たった分）
  // skKind：byKind のうちスキルで得た分（種類ごと）
  // other：食材ゲットで並びにない食材の個数（byKind と ing には入れず、エナジーにもしない。スキルの内訳に個数で出す）
  return { berry: a.berry_from_help + z.berry_from_help + (a.berry_from_skill ?? 0) + (z.berry_from_skill ?? 0) + gb + xberry, ing: sum(a.ing_from_help) + sum(z.ing_from_help) + drawn + xing, skill: a.skill_count + z.skill_count, byKind, skKind, berrySkill: (a.berry_from_skill ?? 0) + (z.berry_from_skill ?? 0) + gb + xberry, other: cands?.any ? pool - drawn : 0 };
}

// 時間帯ごとの足し合わせ：1 日（day）、起床中だけ（aw）、睡眠中だけ（sl）。もう片方の時間帯を空の結果にして helpSum に通す。
//  おてつだいサポート・ブーストの自分に当たる分は、その時間帯の発動回数とおてつだいの平均で足すので、aw と sl の和は day とわずかに違うことがある
export const SIM0 = Object.freeze({ ing_from_help: {}, berry_from_help: 0, berry_from_skill: 0, skill_count: 0, helps: 0, ing_from_skill_total: 0 });
//  大成功の上乗せ（greatBerry）は 1 日の分を時間帯の確率の比で割って渡す（aw と sl の和が day と同じで、1 日に 1 回までの上限を超えない）
export function helpBand(ctx, a, z, cands, per) {
  const g = ctx.U.greatBerry(a, z);
  return { day: helpSum(ctx, a, z, cands, per, g.day), aw: helpSum(ctx, a, SIM0, cands, per, g.aw), sl: helpSum(ctx, SIM0, z, cands, per, g.sl) };
}
/** 産量の値を 1 つ引く。k：b（きのみ）、s（スキル）、i（食材の合計）、ほかは食材の key */
export const bandVal = (h, k) => (k === "b" ? h.berry : k === "s" ? h.skill : k === "i" ? h.ing : h.byKind[k] ?? 0);

/** 計算できないときの文を、比較の表の行に出す短い理由にする
 *  「想定Lv60で開く食材Lv30枠・サブスキルLv50枠が未登録」→「食材とサブスキルの枠が未登録」 */
export function shortWhy(e) {
  const m = String(e?.message || e);
  if (/Lvが未登録/.test(m)) return "スキル Lv 未登録";
  if (/せいかく/.test(m)) return "せいかく未登録";
  if (/枠が未登録/.test(m)) {
    const ks = new Set([...(m.match(/開く(.+?)が未登録/)?.[1] ?? "").matchAll(/(食材|サブスキル)Lv\d+枠/g)].map((x) => x[1]));
    return ks.size ? `${["食材", "サブスキル"].filter((k) => ks.has(k)).join("と")}の枠が未登録` : "枠が未登録";
  }
  if (/メインスキルが変わる/.test(m)) return "進化後のスキルが分からない";
  if (/未対応/.test(m)) return "スキルの効果が計算に未対応";
  return "計算できない";
}

/** レギュラー選抜の 1 体の産量。比較の条件 c（lv、silver、gold、sleep（"now" か時間）、aw、sl（分。null は既定）、hb）と、
 *  アプリ全体の条件 env（camp、sneaky、spd）で個体を作り、起床中と睡眠中を simulate して helpBand で足す。
 *  今の Lv の方が高い子は今の Lv のまま（下げない）。計算が止まるときは { why }（行に出す短い理由）と { error }（元の文）を返す */
export function candDay(ctx, p, evolveTo, c, env) {
  const { U, D5, data } = ctx;
  const lv = Math.max(c.lv, p.level);
  try {
    const sl = sleptFloor(c.sleep, p);
    const [ind] = U.loadIndividual(data, p.id, { assumedLevel: lv, evolveTo, seeds: { silver: c.silver, gold: c.gold, always: true, beyond: lv > 70 }, sleepMinutes: sl === "now" ? null : sl * 60, campTicket: env.camp, speedDown: env.spd });
    // おてつだいボーナス：chip の数と、この個体自身の開放分（計算する Lv とたねで開いていれば 1）の大きい方。chip が 0 でも自分の分は効く（おてつだいの面と同じ値）
    ind.help_bonus = Math.min(U.HELP_BONUS_MAX, Math.max(c.hb ?? 0, ownHelpBonus(ind)));
    const ms = ind.main_skill, vt = U.versatileTarget(ms);
    U.skillItems(vt ? `オールマイティー（${vt}）` : ms.name, ms.level); // スキル Lv が分からなければ止める（一覧の欠けの判定 blocker と同じ）
    // おてつだいサポート・ブースト（サンダース、エルレイドなど）は自分の産出に入らないが、1 日の数に自分に当たる分を足す（extraHelpsOf）。その量は Lv で決まるので、Lv が分からなければ止める
    if (ms.level == null && D5 && ["support", "boost"].includes(D5.skillKind(ind.base.skill))) throw new Error(`メインスキル（${ms.name}）のLvが未登録。おてつだいの回数に効くので、Lvを確認してから計算する`);
    const MEAN = { dist: false }; // 比較の面は回数の平均しか使わないので、simulate を平均だけの形で呼ぶ
    const a = U.simulate(ind, "awake", (c.aw ?? U.DEFAULTS.awake_min) * 60, null, undefined, { ...MEAN, sneaky: env.sneaky });
    const z = U.simulate(ind, "sleep", (c.sl ?? U.DEFAULTS.sleep_min) * 60, null, U.DEFAULTS.sleep_energy, { ...MEAN, sneaky: env.sneaky });
    return { h: helpBand(ctx, a, z, drawCandsOf(ctx, ind), extraHelpsOf(ctx, ind)), ind, lv };
  } catch (e) {
    return { why: shortWhy(e), error: String(e?.message || e) };
  }
}

// ── おてつだいの面 ──

export const MINT_NATURE = "まじめ"; // 真っ白ミントで替えるせいかく（補正なし）
/** おてつだいの面の条件の中立（シミュレーションの「育成ブースト」の組。hb はおてつだいボーナスの数で、null は個体自身の開放分） */
export const DETAIL_NEUTRAL = Object.freeze({ silver: false, gold: false, fevo: false, mint: false, evo: null, slept: "now", hb: null });

/** おてつだいの面の個体を作る。p：個体の行、lv：計算レベル（null は今）、c：DETAIL_NEUTRAL の形の条件、env：{ camp, spd }。
 *  前提の Lv を選んでいれば解決層の仮定で作る。進化（fevo と evo：進化先の種族。null は最終進化）と眠った時間も当てる。
 *  たねは Lv も進化も変えないとき（Lv70 の個体など）も当てる（seeds.always）。進化先を選んでいない（既定）で 1 つに決まらない系統（イーブイなど）は進化させない。
 *  おてつだいボーナスの数は、c.hb と個体自身の開放分の大きい方（上限 5）。返り値は U.loadIndividual と同じ [ind, r] */
export function detailIndividual(ctx, p, lv, c = DETAIL_NEUTRAL, env = {}) {
  const out = detailIndividualBase(ctx, p, lv, c, env);
  out[0].help_bonus = Math.min(ctx.U.HELP_BONUS_MAX, Math.max(ownHelpBonus(out[0]), c.hb ?? 0));
  return out;
}
/** detailIndividual の、おてつだいボーナスを当てる前の個体 */
export function detailIndividualBase({ U, data }, p, lv, c = DETAIL_NEUTRAL, env = {}) {
  const id = p.id, sleepMinutes = c.slept === "now" || c.slept == null ? null : c.slept * 60;
  // 真っ白ミント：せいかくの補正なしのせいかく（まじめ）で計算する。どの Lv でも効く
  const camp = { campTicket: !!env.camp, speedDown: env.spd ?? 1, ...(c.mint ? { nature: MINT_NATURE } : {}) };
  if (lv == null) {
    // 今の Lv でも、たね（銀種・金種）と眠った時間を当てる。どれも既定なら今の個体のまま
    if (!c.silver && !c.gold && !c.fevo && sleepMinutes == null) return U.loadIndividual(data, id, camp);
    const o = { ...camp, seeds: { silver: !!c.silver, gold: !!c.gold, always: true }, sleepMinutes };
    // 進化ブースト（今の Lv）：オンなら最終進化（進化先が 1 つに決まらない系統は進化させない）、オフなら今の種族のまま
    if (!c.fevo) return U.loadIndividual(data, id, { ...o, evolveTo: p.species_ja ?? null });
    try { return U.loadIndividual(data, id, { ...o, assumedLevel: p.level ?? null, evolveTo: c.evo ?? null }); }
    catch (e) { if (!/進化先が1つに決まらない/.test(e?.message)) throw e; return U.loadIndividual(data, id, { ...o, evolveTo: p.species_ja ?? null }); }
  }
  const seeds = { silver: !!c.silver, gold: !!c.gold, always: true, beyond: lv > 70 }; // beyond：Lv80
  // 進化ブースト（目標レベル）：オンで最終進化。オフなら今の種族のまま育てる
  if (!c.fevo) return U.loadIndividual(data, id, { ...camp, assumedLevel: lv, evolveTo: p.species_ja, seeds, sleepMinutes });
  try { return U.loadIndividual(data, id, { ...camp, assumedLevel: lv, evolveTo: c.evo ?? null, seeds, sleepMinutes }); }
  catch (e) {
    if (c.evo != null || !/進化先が1つに決まらない/.test(e?.message)) throw e;
    const [ind, r] = U.loadIndividual(data, id, { ...camp, assumedLevel: lv, evolveTo: p.species_ja, seeds, sleepMinutes });
    r.assumptions = r.assumptions.map((a) => a === "進化なし" ? "進化なし（進化先が決まらない）" : a);
    return [ind, r];
  }
}

/** おてつだいの面の数：個体を作り、起床中（awakeMin 分）と睡眠中（sleepMin 分）を simulate して、産量（helpBand）とゆめのかけらを出す。
 *  返り値：{ ind, r（解決層の結果）, d（ステータスの値 derived）, a, z（simulate の結果）, H（{ day, aw, sl }）, ds（1 回のかけら。持ってこないスキルは null）, skillName } */
export function detailDay(ctx, p, lv, c, env, { awakeMin, sleepMin }) {
  const { U } = ctx;
  const [ind, r] = detailIndividual(ctx, p, lv, c, env);
  const a = U.simulate(ind, "awake", awakeMin * 60, null, undefined, { sneaky: !!env.sneaky });
  const z = U.simulate(ind, "sleep", sleepMin * 60, null, U.DEFAULTS.sleep_energy, { sneaky: !!env.sneaky });
  const ms = ind.main_skill, vt = U.versatileTarget(ms);
  const skillName = vt ? `オールマイティー（${vt}）` : ms.name;
  return { ind, r, d: ind.derived(), a, z, H: helpBand(ctx, a, z, drawCandsOf(ctx, ind), extraHelpsOf(ctx, ind)), ds: dsPer(ind.base.skill, ms.level), skillName };
}

// ── レベリング（おてつだいの面の「レベリング」） ──

export const MILESTONES = [10, 30, 50, 60, 70]; // 到達地点（サブスキルの枠が開く 10、50、食材の枠が開く 30、60、上限の 70）
export const LV_CAP = 70, LV_BEYOND = 80; // Lv80 はゲームの上限の外の仮定で、アメと EXP は出さない
/** 個体の今の Lv より上の到達地点（Lv80 の仮定を含む） */
export const goalsOf = (p) => [...MILESTONES, LV_BEYOND].filter((t) => t > p.level);
/** 睡眠EXPボーナスを持つチームの人数の既定：本人が今の Lv で開いた枠に持っていれば 1、なければ 0 */
export const ownSleepBonus = (p) => (p.subskills || []).some((x) => x && /睡眠EXPボーナス/.test(x.name) && x.unlock_level <= p.level) ? 1 : 0;
/** 真っ白ミント（使った個体と、条件で選んだとき）はせいかくを補正なしにする。せいかくは EXP にも効く */
export const levelingRecord = (p, mint = false) => (mint || p.mint_used ? { ...p, nature: MINT_NATURE } : p);

/** 目標 t までの 4 つの道（アメだけ c、睡眠だけ s、おひるね島だけ nap、おひるね島＋ものひろい k）。sb：睡眠EXPボーナスの人数 */
export function growthPlan(G, p, t, sb = ownSleepBonus(p)) {
  const etn = p.exp_to_next ?? G.expBetween(p.level, p.level + 1, p.exp_type);
  const a = [p.level, etn, t, p.exp_type, p.nature];
  return { c: G.planCandy(...a), s: G.planSleep(...a, { expBonusCount: sb }), nap: G.planNap(...a), k: G.planNapPickup(...a) };
}

/** レベリングの結果。p：個体の行（せいかくは levelingRecord を通したもの）、t：目標 Lv（70 まで）、
 *  o：{ ws（睡眠の週数）, wn（おひるね島の週数）, sb（睡眠EXPボーナスの人数）, tickets（リラックスチケット）, pickup（ものひろいのアメ） }。
 *  返り値：{ level（到達 Lv）, reached, left（アメの残り）, short（アメの不足）, shards（使うゆめのかけら）, candyOnly（アメだけで要る数）, sleepDays, napDays, owned（手持ちのアメ。未登録は null） } */
export function levelingResult(G, p, t, { ws = 0, wn = 0, sb = ownSleepBonus(p), tickets = 0, pickup = false } = {}) {
  if (!p.nature) throw new Error("せいかくが未登録。せいかくは EXP に効くので、登録してから計算する");
  if (t > LV_CAP) throw new Error(`目標 Lv${t} はゲームの上限（Lv${LV_CAP}）の外で、アメと EXP の表が無い`);
  const etn = p.level >= LV_CAP ? 0 : p.exp_to_next ?? G.expBetween(p.level, p.level + 1, p.exp_type);
  const x = growthPlan(G, p, t, sb), wo = { sleepWeeks: ws, napWeeks: wn, expBonusCount: sb, tickets, pickup };
  const w = G.planWeeks(p.level, etn, t, p.exp_type, p.nature, wo);
  const r = G.planResult(p.level, etn, t, p.exp_type, p.nature, { ...wo, owned: p.candy ?? 0 });
  const nap = G.planNap(p.level, etn, t, p.exp_type, p.nature, { tickets }), pk = G.planNapPickup(p.level, etn, t, p.exp_type, p.nature, { tickets });
  return { level: r.level, reached: r.reached, left: r.left, short: r.short, shards: w.shards, full: w.candy_all === 0,
    candyOnly: x.c.candy, sleepDays: x.s.days, napDays: pickup ? (pk ? pk.days : null) : Math.max(7, Math.ceil(nap.days * 10 - 1e-9) / 10), owned: p.candy ?? null };
}

// ── 個体のデータ（画面とチャットで同じ扱い） ──

/** 反映待ちの束の当て先（writeback.json の正本のファイル） */
export const WB_FILE = "user/my-pokemon.json";
/** 正本の個体のデータ json に、DB の反映待ちの束を重ねる。wb は src/lib/writeback.js、applied は当てた束の id（user/applied-changes.json の ids）。
 *  画面は起動で DB の collection `changes` を読んで重ね、チャットは同じ束をファイルに書き出して重ねる（scripts/pokesleep.mjs の --pending）。
 *  返り値：{ db（重ねた個体のデータ）, pending（重ねた束）, failed（当てられない束）, changed（変わった個体の id）, removed（id → 外す前の行と束） } */
export function overlayDb(wb, json, bundles, applied = []) {
  const r = wb.overlay({ [WB_FILE]: json }, bundles.filter((b) => b.file === WB_FILE), applied);
  const changed = new Set(), removed = new Map();
  for (const b of r.pending) for (const o of b.ops) {
    const id = o.op === "add" ? o.value?.id : o.at?.[1]?.id;
    if (!id) continue;
    if (o.op !== "remove") changed.add(id);
    else if (o.from) { removed.set(id, { p: o.from, bundle: b }); }
  }
  return { db: r.data[WB_FILE], pending: r.pending, failed: r.failed, changed, removed };
}

/** 手持ちの指紋：個体の数と、個体の並び（pokemon）をキーの順をそろえた JSON にした sha256（"sha256:<16 進>"）。
 *  画面は重ねた後の手持ちの指紋を DB の meta/state に書き、バックアップと自分専用モードへの移行は、束を当てた後の user/my-pokemon.json の指紋（scripts/user.mjs state）が
 *  それと合うときだけ束を消す（写し間違いを、戻せない削除の前に見つける）。キーの順は DB に保存すると入れ替わるので見ない。
 *  個体の並びの順も見ない（id の順に並べ替えて取る。画面は削除の取り消しで個体を末尾に戻すが、束を当てた正本では元の場所のまま） */
export async function stateSum(db) {
  const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
  const list = (Array.isArray(db?.pokemon) ? [...db.pokemon] : []).sort((a, b) => String(a?.id ?? "").localeCompare(String(b?.id ?? "")));
  const h = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(canon(list)))));
  return { count: list.length, hash: `sha256:${[...h].map((x) => x.toString(16).padStart(2, "0")).join("")}` };
}

// ── 系統（図鑑、レギュラー選抜、進化のたどり） ──
// 系統：evolution.json の family（載っていない種族は種族そのもの）を、姿の系統に分けたもの（lineOf）。進化前は stage 0 の種族

const FAM = new WeakMap(); // data.species → 系統の部品（species と evolution は読み直さない限り同じ）
/** 系統の部品。data：{ species, evolution }、U：evoReachKeys を持つもの（calc/js/resolver.js） */
export function familyModel(data, U) {
  const memo = FAM.get(data.species);
  if (memo && memo.evolution === data.evolution) return memo.m;
  const ev = data.evolution.species;
  const spk = Object.fromEntries(data.species.species.map((s) => [s.name, s])); // 英語名 → 種族
  const byJa = Object.fromEntries(data.species.species.map((s) => [s.name_ja, s])); // 日本語名 → 種族
  const keyOf = (p) => p.species_key ?? byJa[p.species_ja]?.name;
  // 姿の系統：同じ family の中で、進化の行き先（to）が互いにつながらない姿違い（ロコンとアローラのロコン、ガーディとヒスイのガーディ、
  //  ウパーとパルデアのウパー）は、別の系統にする。図鑑のタイル、手持ちの数、レギュラー選抜はこの系統で分ける。
  //  鍵は、元の姿（evolution.json で先に載る姿）の道が family の番号のまま、ほかの姿の道が「<family>:<道の進化前の英名>」。
  //  進化でタイプが変わるだけの系統（ミズゴロウ→ラグラージ）と、行き先が分かれる系統（イーブイ）は道がつながるので 1 つのまま。
  //  姿の間でタイプもメインスキルも同じもの（バケッチャの大きさ）も 1 つのまま。アメは元の系統で共通（candyRoot）
  const LINE = {}; // 英名 → 姿の系統の鍵（元の姿の道でないものだけ）
  {
    const fams = new Map();
    for (const k of Object.keys(ev)) fams.set(ev[k].family, [...(fams.get(ev[k].family) ?? []), k]);
    for (const [f, ks] of fams) {
      if (!ks.some((k) => ev[k].to)) continue;
      const up = new Map(ks.map((k) => [k, k])), top = (k) => { while (up.get(k) !== k) k = up.get(k); return k; };
      for (const k of ks) for (const t of ev[k].to ?? []) if (up.has(t)) up.set(top(t), top(k));
      const roads = [...new Set(ks.map(top))].map((r) => ks.filter((k) => top(k) === r)); // 載っている順（元の姿の道が先）
      if (roads.length < 2) continue;
      const head = (road) => spk[road.reduce((a, b) => ((ev[b].stage ?? 0) < (ev[a].stage ?? 0) ? b : a))];
      const h0 = head(roads[0]);
      if (roads.every((road) => { const h = head(road); return h?.type === h0?.type && h?.skill === h0?.skill; })) continue;
      for (const road of roads.slice(1)) { const key = `${f}:${head(road)?.name}`; for (const k of road) LINE[k] = key; }
    }
  }
  const famOfKey = (k) => { const e = ev[k]; return e ? LINE[k] ?? String(e.family) : `s:${k}`; };
  const famOf = (p) => famOfKey(keyOf(p));
  // アメの名前の種族：姿の系統でなく元の系統（family）の進化前。アローラのロコンも「ロコンのアメ」
  function candyRoot(p) {
    const k = keyOf(p), e = ev[k];
    if (!e) return spk[k];
    const ks = Object.keys(ev).filter((x) => ev[x].family === e.family);
    return spk[ks.find((x) => (ev[x].stage ?? 0) === 0) ?? ks[0]];
  }
  function famInfo(fam) {
    const keys = fam.startsWith("s:") ? [fam.slice(2)] : Object.keys(ev).filter((k) => famOfKey(k) === fam);
    const st = (k) => ev[k]?.stage ?? 0, max = Math.max(...keys.map(st));
    const root = spk[keys.find((k) => st(k) === 0) ?? keys[0]];
    return { root, keys, finals: keys.filter((k) => st(k) === max).map((k) => spk[k]).filter(Boolean) };
  }
  // 進化の行き先（解決層と同じたどり方。calc/js/resolver.js の evoReachKeys）。
  //  個体の種族から進化でたどれる種族を、最終の段（finals）と途中の段（mids）に分けて返す（日本語名）。進化しない・もう最終なら両方空
  function evoReach(p) {
    const k = keyOf(p);
    if (!ev[k]) return { finals: [], mids: [], known: false };
    const { reach: all, nexts } = U.evoReachKeys(ev, k);
    // 性別で決まる進化先（evolution.json の sex。エルレイドは ♂ だけ）：性別が分かっていて違う個体には出さない。分からない個体は今までどおり出す
    const reach = all.filter((x) => !ev[x].sex || !p.gender || ev[x].sex === p.gender);
    const ja = (x) => spk[x]?.name_ja;
    return { finals: reach.filter((x) => !nexts(x).length).map(ja).filter(Boolean), mids: reach.filter((x) => nexts(x).length).map(ja).filter(Boolean), known: true };
  }
  // 比べる姿（レギュラー選抜の比較の条件の「進化」）。list：系統の個体の行。値 v は種族の日本語名か EVO_NOW（今の姿で比べる）。
  //  種族 T を選ぶと、T の子と T へ進化できる子だけを比べ（fits）、ほかの子は「ほかの種族」。既定（def）は、最終の段が 1 つならそれ。
  //  分かれる系統は、レギュラーがもう進化した最終の種族、いなければ進化前
  function candEvo(fi, list) {
    const rs = new Map(list.map((p) => [p.id, evoReach(p)]));
    const stOf = (ja) => ev[byJa[ja]?.name]?.stage ?? 0;
    const names = new Set(list.flatMap((p) => [p.species_ja, ...rs.get(p.id).mids, ...rs.get(p.id).finals]));
    const sp = fi.keys.map((k) => spk[k]?.name_ja).filter((n) => names.has(n)); // 系統の種族の順（段の順）
    const fits = (p, v) => v === EVO_NOW || p.species_ja === v || rs.get(p.id).finals.includes(v) || rs.get(p.id).mids.includes(v);
    const to = (p, v) => (v !== EVO_NOW && fits(p, v) ? v : p.species_ja);
    if (sp.length <= 1) return { sp, def: sp[0] ?? fi.root?.name_ja, to, fits: () => true };
    const maxSt = Math.max(...sp.map(stOf)), finals = sp.filter((n) => stOf(n) === maxSt);
    const regFinal = list.filter((p) => p.status !== "candidate").map((p) => p.species_ja).find((n) => finals.includes(n));
    const def = finals.length === 1 ? finals[0] : regFinal ?? sp.find((n) => stOf(n) === 0) ?? sp[0];
    return { sp, def, to, fits };
  }
  const m = { spk, byJa, keyOf, famOfKey, famOf, candyRoot, famInfo, evoReach, candEvo };
  FAM.set(data.species, { evolution: data.evolution, m });
  return m;
}
/** 比べる姿の「なし」（全員を今の姿のまま比べる）の値 */
export const EVO_NOW = "now";
/** レギュラー選抜の比較の条件の既定（開いたとき）と中立（戻すアイコンが戻す値）。evo の "final" は系統の既定の姿（candEvo の def） */
export const CAND_DEF = Object.freeze({ lv: 70, silver: true, gold: false, evo: "final", sleep: "now", band: "aw", aw: null, sl: null, hb: 0 });
export const CAND_NEUTRAL = Object.freeze({ lv: 70, silver: false, gold: false, evo: EVO_NOW, sleep: "now", aw: null, sl: null, hb: 0 });
