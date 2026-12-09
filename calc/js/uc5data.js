// UC5: ボックスの個体の行（旧 UC5 ページの kit/data.js の window.DS と同じ中身）を作る。
// calc/py/uc5_build_data.py の compute・除く決まり・pattern・表示名・並べ方・spec_of と、
// calc/py/uc5_skills_poc.py の効果量の表・skill_kind・family_root・opened・analyze を移したもの
//
// - 個数/h は ingredientsPerHour、おてつだい回数/h は derived().interval_sec、スキル発動回数/h は simulate（16h 常時回収）÷16
// - 個体は解決層（resolveFrom、進化の仮定なし）を通して受け取る
// - 計算できない個体は除き、理由を meta.excluded に残す（推定で埋めない）
// - 図鑑（vmembers・vrates・helps の v 行）と ing_energy は DB に依存しないので、
//   凍結した data.jsから取り出した静的な JSON（uc5-dex.json）を引数 dex で受け取る。
//   vmembers の specialty は Python と同じく種族データから引き直す
// - ファイルは読まない。データ（個体の DB、種族、進化、図鑑）は引数で受け取る
//
// Python と違う点:
// - meta は box と excluded と DB の updated_at だけ（DB の指紋 db_sha256・records と --check は移さない。
//   build で正本の DB を毎回同梱するので要らない。docs/migration.md「fingerprint() と check()」）。built_at は引数で渡す
// - analyze の浅い写し（copy.copy）は、同じプロトタイプのオブジェクトにフィールドを写して作る
import { get, item, at, ValueError, cmpStr } from "./py.js";
import { resolveFrom } from "./resolver.js";
import { Individual, INGREDIENT_JA, ingredientsPerHour, simulate, skillItems } from "./uc1.js";
export { TEAM_BOX } from "./uc1.js"; // build が uc1.js を読まずに同じ条件を渡せるように

// N1 MainSkill.ts。Lv1〜。nitoyon（660dcbd）と RaenonX（mainskill/info/9、14）で照らし直した。
// おてつだいサポートS は最大 Lv7（7 段）、おてつだいブーストは最大 Lv6（6 段）。最大 Lv（resolver.js の SKILL_MAX_LEVEL）と長さがそろうことを test/skill-max.test.mjs が確かめる
export const EXTRA_HELPFUL = [6, 7, 8, 9, 10, 11, 12];
// おてつだいカバーS（ヒスイのガーディ、ウインディ）：チームの 1 匹（本人も入る）のおてつだいを、すぐに完了させる回数（Lv1〜7）。
//  出典：nitoyon の MainSkill.ts の getSkillValue。当たった個体が運よくメインスキル発動可能ボーナスを得る分（getSkillSubValue）は数えない
export const SKILLFUL_HELP = [3, 3, 4, 4, 5, 6, 7];
/** サポートの 1 回の発動で、チームに配るおてつだいの回数の表（種族のスキル名。おてつだいサポートS とおてつだいカバーS） */
export const supportTable = (en) => en === "Skillful Help S" ? SKILLFUL_HELP : EXTRA_HELPFUL;
export const HELPER_BOOST = {
  1: [2, 3, 3, 4, 4, 5], 2: [2, 3, 3, 4, 5, 6], 3: [3, 4, 5, 6, 7, 8], 4: [4, 5, 6, 7, 8, 9], 5: [6, 7, 8, 9, 10, 11],
};
export const DRAW = [5, 6, 8, 11, 13, 16, 18];
export const DRAW_CANDS = {
  27: ["potato", "corn", "pumpkin"], 198: ["mushroom", "sausage", "soy", "coffee"], 303: ["potato", "oil", "tomato", "corn"],
  557: ["potato", "oil", "avocado"], 701: ["herb", "ginger", "sausage"], 742: ["honey", "oil", "corn"],
};
// いやしのはどう（げんきエールS）：ランダムなチームの 2 匹（本人も入る）のおてつだいを、すぐに完了させる回数（ラティオスなし。Lv1〜6）。
//  出典：nitoyon の MainSkill.ts の getSkillSubValue [1,2,2,3,4,4]、RaenonX の mainskill/info/35 の helpsExclSkill。Lv6=4 は 利用者がゲーム画面で確かめた。
//  Lv6 だけ持っていて、Lv1〜5 は 0 回になっていた
export const HEAL_PULSE = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 4, 6: 4 };
// ラティオスを一緒に編成したとき（チームの条件 pair。uc1.js の TEAM_BOX）の回数
export const HEAL_PULSE_PAIR = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 7 };
export const healPulse = (lv, pair = false) => (pair ? HEAL_PULSE_PAIR : HEAL_PULSE)[lv];
export const SUPER_LUCK_ING = 0.86; // N1 superLuckIngRate（RaenonX 個別ページ由来）
export const HYPER_CUTTER = 0.1668; // N1 hyperCutterSuccess（追加分は同じ個数）

export const SPEC_JA = { Ingredients: "食材", Berries: "きのみ", Skills: "スキル", All: "オール" };
const EVO0 = { species: {} };
const JA = INGREDIENT_JA;

/** スキルの上乗せの種類（skill_kind）。種族のスキル名（英語） */
export function skillKind(en) {
  if (en === "Extra Helpful S" || en === "Skillful Help S") return "support";
  if (en === "Helper Boost") return "boost";
  if (en === "Energizing Cheer S (Heal Pulse)") return "support"; // 2 匹に当たるサポートとして扱う（n＝回数×2）
  if (en.startsWith("Ingredient Draw S")) return "draw";
  if (isMagnet(en)) return "draw"; // 食材ゲットは、食材セレクトと同じ「自分が食材を得る」形で上乗せする（analyze）
  return null;
}
/** 食材ゲット（プレゼント、プラスを含む）とビルドアップ。種族のスキル名（英語）。
 *  おてつだいの面の産量（src/box/app/30-growth.js の drawCandsOf）と同じスキルの範囲 */
export const isMagnet = (en) => /^Ingredient Magnet S|^Cooking Assist S \(Bulk Up\)/.test(en);

/** 系統の根（family_root）。evolution.json の family（図鑑番号）、無ければ種族の id */
export function familyRoot(evolution, spByName, name) {
  const ev = evolution.species;
  return Object.prototype.hasOwnProperty.call(ev, name) ? ev[name].family : item(spByName, name).id;
}

/** 開いた枠の [食材, 個数]（opened） */
export function opened(ind) {
  return ind.ingredients.filter((i) => i.key && ind.level >= i.slot_level).map((i) => [i.key, i.count]);
}

/** おてつだい回数/h（げんき常に最大）・食材の個数/h・スキル発動回数/h（16h 常時回収、UC1 の simulate）（analyze） */
export function analyze(ind, camp, lvAssumed, { evolution, spByName }) {
  ind = Object.assign(Object.create(Object.getPrototypeOf(ind)), ind); // copy.copy
  ind.camp_ticket = camp;
  const d = ind.derived();
  const hph = 3600 / d.interval_sec;
  const rate = ingredientsPerHour(ind);
  const base = ind.base;
  const kind = skillKind(base.skill);
  let sk = null;
  if (kind) {
    const cntInd = Object.assign(Object.create(Object.getPrototypeOf(ind)), ind);
    // 発動回数だけ数える。スキルの種類は回数に効かないので、産出なしのスキル名で simulate を通す（UC1 のコードは変えない）
    cntInd.main_skill = { name: "おてつだいサポートS", level: 1 };
    const acts = simulate(cntInd, "awake", 16 * 3600, null, undefined, { dist: false }).skill_count / 16; // 16h 常時回収・げんき常に最大
    const lv = get(ind.main_skill, "level") || lvAssumed;
    sk = { kind, acts, lv, lv_assumed: get(ind.main_skill, "level") == null };
    if (kind === "support") {
      sk.n = base.skill === "Energizing Cheer S (Heal Pulse)" ? (healPulse(lv, !!ind.pair) ?? 0) * 2 : at(supportTable(base.skill), lv - 1);
    } else if (kind === "boost") {
      sk.table = [1, 2, 3, 4, 5].map((c) => at(HELPER_BOOST[c], lv - 1));
    } else {
      if (isMagnet(base.skill)) {
        // 食材ゲット：1 回で入手済みの食材から 3 種類が均等に出る。おてつだいの面の産量と同じく、すべての食材を入手済みとみなして
        //  1 種類あたり 1 回の量 ÷ 食材の種類の数 を、個体の食材の並びにある食材（開いた枠。最大 3 種）にだけ足す。
        //  使う側の式（発動回数 × 個数 × food × mult ÷ 候補の数）に合わせ、food を 候補の数 ÷ 食材の種類の数 にする
        const cands = [...new Set(opened(ind).map(([k]) => item(JA, k)))];
        Object.assign(sk, { amount: skillItems(get(ind.main_skill, "name") ?? "", lv)[1], food: cands.length / Object.keys(JA).length, mult: 1, cands });
        return { hph, rate, skill: sk, type: base.type, species: base.name };
      }
      let fam = familyRoot(evolution, spByName, base.name);
      let food, mult;
      if (base.skill === "Ingredient Draw S (Super Luck)") [fam, food, mult] = [198, SUPER_LUCK_ING, 1];
      else if (base.skill === "Ingredient Draw S (Hyper Cutter)") [fam, food, mult] = [303, 1, 1 + HYPER_CUTTER];
      else [food, mult] = [1, 1];
      Object.assign(sk, { amount: at(DRAW, lv - 1), food, mult, cands: item(DRAW_CANDS, fam).map((c) => item(JA, c)) });
    }
  }
  return { hph, rate, skill: sk, type: base.type, species: base.name };
}

/** 食材の型（pattern）: 開いた枠の食材が、種族の食材候補（ing1/ing2/ing3）のどれか（A/B/C）。図鑑と同じ書き方 */
export function pattern(p, spByName) {
  const b = item(spByName, p.species_key);
  const names = ["ing1", "ing2", "ing3"].map((k) => (get(b, k) || {}).name ?? null);
  return p.ingredients.filter((i) => i.key && p.level >= i.slot_level).map((i) => {
    const j = names.indexOf(i.key);
    if (j < 0) throw new ValueError(`'${i.key}' is not in list`); // Python の names.index と同じく止める
    return "ABC"[j];
  }).join("");
}

/** 除く理由（compute の前半）。除かないなら null。最初に当たった理由を 1 つだけ返す */
export function excludeReason(p, spByName) {
  const b = item(spByName, p.species_key);
  if (get(p, "status") === "candidate") return "育成検討中（status=candidate）";
  if (item(p, "nature") == null) return "せいかくが未登録";
  if (skillKind(b.skill) && get(p.main_skill, "level") == null) return `メインスキルLvが未登録（${b.skill} の上乗せに要る）`;
  // 種族データで候補が unknown の枠（幻のポケモンの、ゲームが決めていない枠）は欠けではない。解決層（resolver.js の unknownSlot）と同じく数えない
  const unknown = (lv) => (get(b, { 1: "ing1", 30: "ing2", 60: "ing3" }[lv]) || {}).name === "unknown";
  if (p.ingredients.some((i) => p.level >= i.slot_level && !(i.key == null && unknown(i.slot_level)) && (i.key == null || i.count == null))) return "開いている食材の枠が未登録";
  return null;
}

/** 1 体分の members・rates・helps（キャンチケなし／ありの 2 行ずつ）。除くなら {why}（compute） */
export function compute(p, ctx) {
  const why = excludeReason(p, ctx.spByName);
  if (why) return { why };
  const r = resolveFrom({ pokemon: [structuredClone(p)] }, ctx.species, EVO0, p.id);
  const rec = r.record;
  const ind = new Individual(rec.species_key, rec.level, rec.mint_used ? "まじめ" : rec.nature, rec.subskills, rec.ingredients, // mint_used：真っ白ミントを使った個体は補正なし
    { ...rec.main_skill }, r.sleep_minutes, r.base, false, !!ctx.pair);
  const mem = [], rates = [], helps = [];
  for (const camp of [false, true]) {
    const a = analyze(ind, camp, null, ctx);
    const row = { id: p.id, camp, hph: a.hph, type: a.type, species: a.species };
    if (a.skill) row.skill = a.skill;
    helps.push(row);
    const main = [];
    for (const i of ind.ingredients) {
      if (i.key && i.slot_level > 1 && ind.level >= i.slot_level && !main.includes(item(JA, i.key))) main.push(item(JA, i.key));
    }
    mem.push({
      id: p.id, individual: null, species: p.species_ja, level: p.level, camp,
      slots: opened(ind).map(([k, c]) => `${item(JA, k)}${c}`).join("・"), main: main.join("・"),
      verified: item(p, "verified"), pattern: pattern(p, ctx.spByName), specialty: item(p, "specialty"),
    });
    for (const [k, v] of Object.entries(a.rate)) rates.push({ id: p.id, camp, ingredient: item(JA, k), per_hour: v });
  }
  return { out: [mem, rates, helps] };
}

/** 図鑑のとくい（spec_of）。フォルム違いは「名前 (」で始まる種族に当てる */
export function specOf(species, ja) {
  const byJa = new Map();
  for (const x of species.species) byJa.set(x.name_ja, x.specialty); // dict と同じく、同じ名前は後の行が勝ち、並びは最初の位置
  let s = byJa.get(ja);
  if (!s) s = [...byJa].find(([k]) => k.startsWith(ja + " ("))?.[1];
  if (!s) throw new Error(`AssertionError: ${ja}`);
  return item(SPEC_JA, s);
}

/** window.DS と同じ中身を作る（uc5_build_data.py の作り直し）。
 *  db: my-pokemon.json、species: species.json、evolution: evolution.json、dex: uc5-dex.json
 *  builtAt は meta に書く作成日時（任意）。
 *  pair はチームの条件（uc1.js の TEAM_BOX。ボックスと build とチャットは true、基準値は false） */
export function buildDS({ db, species, evolution, dex, builtAt = null, pair = false }) {
  const spByName = {};
  for (const x of species.species) spByName[x.name] = x;
  const ctx = { species, evolution, spByName, pair };

  const results = new Map(), excluded = [];
  for (const p of db.pokemon) {
    const { out, why } = compute(p, ctx);
    if (out == null) excluded.push({ id: p.id, name: p.nickname || p.species_ja, reason: why });
    else results.set(p.id, out);
  }

  // 表示名: ニックネーム → 種族名。重なれば「名前（id）」（重なりはボックスに入る個体どうしだけで数える）
  const base = new Map(db.pokemon.map((p) => [p.id, p.nickname || p.species_ja]));
  const cnt = new Map();
  for (const i of results.keys()) cnt.set(base.get(i), (cnt.get(base.get(i)) || 0) + 1);
  const name = new Map([...results.keys()].map((i) => [i, cnt.get(base.get(i)) === 1 ? base.get(i) : `${base.get(i)}（${i}）`]));
  if (new Set(name.values()).size !== name.size) throw new Error("AssertionError: 表示名が重なる");

  // 並べ方: キャンチケなしの全個体（id の文字列順）→ ありの全個体
  const ids = [...results.keys()].sort(cmpStr);
  const nm = [], nr = [], nh = [];
  for (const camp of [false, true]) {
    for (const i of ids) {
      const [mem, rates, helps] = results.get(i);
      for (const m of mem) m.individual = name.get(i);
      nm.push(...mem.filter((m) => m.camp === camp));
      nr.push(...rates.filter((r) => r.camp === camp));
      nh.push(...helps.filter((h) => h.camp === camp));
    }
  }

  const vmembers = dex.vmembers.map((m) => ({ ...m, specialty: specOf(species, m.species) }));
  // helps には図鑑の想定個体（id が v で始まる）の行が先に入る。手持ちの行（p で始まる）は作り直したものに替える
  const keepH = dex.helps.filter((h) => !h.id.startsWith("p"));
  if (!vmembers.every((m) => m.id.startsWith("v"))) throw new Error("AssertionError: 図鑑の id が v で始まらない");
  return {
    members: nm, rates: nr, ing_energy: structuredClone(dex.ing_energy),
    vmembers, vrates: structuredClone(dex.vrates), helps: [...structuredClone(keepH), ...nh],
    meta: { built_at: builtAt, script: "calc/js/uc5data.js", box: ids.length, excluded, db_updated_at: get(db, "updated_at") ?? null },
  };
}

/** window.DS = …; の文（kit/data.js の書き方。code/uc5/cli.js の --data に渡せる） */
export function dataJs(DS) {
  return "window.DS = " + JSON.stringify(DS) + ";\n";
}

/** 食材活用の候補の並び（kit/img.js の UC5ORDER）：ボックスの並び（SP の多い順、SP の無い個体は後ろに Lv の高い順。src/box/app/70-actions.js の start と同じ）の個体 id。
 *  build と、反映待ちを重ねた個体で作り直すページ（src/box/app/50-uc5.js の uc5Open）が同じこれを使う */
export function boxOrder(db) {
  const spOf = (p) => p.screen?.sp ?? null;
  return db.pokemon.slice().sort((a, b) => (spOf(a) == null) - (spOf(b) == null) || (spOf(b) ?? 0) - (spOf(a) ?? 0) || b.level - a.level).map((p) => p.id);
}

const SKILL_EN_JA = { "Ingredient Magnet": "食材ゲット", "Charge Energy": "げんきチャージ", "Charge Strength": "エナジーチャージ", "Dream Shard Magnet": "ゆめのかけらゲット", "Ingredient Draw": "食材セレクト", Metronome: "ゆびをふる", "Energizing Cheer": "げんきエール", "Extra Helpful": "おてつだいサポート", "Skillful Help": "おてつだいカバー", "Energy for Everyone": "げんきオール", "Cooking Power-Up": "料理パワーアップ", "Skill Copy": "スキルコピー", "Berry Zone": "きのみゾーン", Versatile: "オールマイティー", "Cooking Assist": "料理アシスト", "Tasty Chance": "料理チャンス", "Cooking Advance": "料理アドバンス", "Helper Boost": "おてつだいブースト", "Berry Burst": "きのみバースト" };

/** メインスキルの名前・Lv・絵。
 *  box＝個体の id → { n, lv, img }、dex＝種族の日本語名 → { n, img }（図鑑の型はスキルの Lv を持たない）。絵は img/index.json の skill（系統の名前で引く）。
 *  db: my-pokemon.json、species: species.json、skIdx: img/index.json の skill、v: 絵の版（?v=）。build と、反映待ちを重ねたページが同じこれを使う */
export function skillKit({ db, species, skIdx = {}, v }) {
  const fam = (x) => String(x ?? "").trim().replace(/[SML]$/, "");
  const inner = (raw) => raw.match(/[（(]([^）)]+)[）)]/)?.[1];
  const imgOf = (raw) => { const i = inner(raw), key = [raw.startsWith("オールマイティー") ? "オールマイティー" : null, i && i !== "ランダム" ? fam(i) : null, fam(raw.replace(/\s*[（(][^）)]*[）)]/, ""))].find((k) => k && skIdx[k]); return key ? `img/${skIdx[key]}?v=${v}` : null; };
  // 画面の名前: 括弧の中が系統ならそれ（例「プラス (食材ゲットS)」→「食材ゲットS」）。オールマイティーは括弧ごと
  const label = (raw) => { if (raw.startsWith("オールマイティー")) return raw; const i = inner(raw); return i && i !== "ランダム" ? i : raw.replace(/\s*[（(][^）)]*[）)]/g, ""); };
  const box = {}; for (const p of db.pokemon) if (p.main_skill?.name) box[p.id] = { n: label(p.main_skill.name), lv: p.main_skill.level ?? null, img: imgOf(p.main_skill.name) };
  const dex = {}; for (const s of species.species) { const m = String(s.skill).match(/^(.*?)( [SML])?( \(.*\))?$/), f = m && SKILL_EN_JA[m[1]]; if (!f) continue; const n = f + (m[2] ? m[2].trim() : ""); dex[s.name_ja] = { n, img: imgOf(n) }; }
  return { box, dex };
}

/** チームの条件を既定にした buildDS と healPulse（uc1.js の withTeam と同じ使い方。ページが起動時に 1 回作る） */
export function withTeam(team) {
  return {
    buildDS: (o) => buildDS({ ...team, ...o }),
    healPulse: (lv, pair = team.pair) => healPulse(lv, pair),
  };
}
