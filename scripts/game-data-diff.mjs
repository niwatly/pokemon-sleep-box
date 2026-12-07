// UC6 ゲームのデータの更新：出典の最新と、このアプリのデータ（data/game/）の違いを出す。直さない。
//   node scripts/game-data-diff.mjs            種族（nitoyon と RaenonX）、新しいメインスキルの効果量と食材のエナジー（nitoyon）、食材、メインスキル、とくいの名前（RaenonX）
//   node scripts/game-data-diff.mjs --meals    ＋料理（RaenonX の料理のページを 1 品ずつ読む。80 ページほど、1 分ほど）
//   node scripts/game-data-diff.mjs --rates    ＋基礎確率（RaenonX の種族のページを 1 体ずつ読む。250 ページほど、3 分ほど）
//   node scripts/game-data-diff.mjs --all      全部
// 出典
//   N1：nitoyon/pokesleep-tool（MIT）。種族、進化、日本語名、メインスキルの効果量、食材のエナジーの正本
//     src/data/pokemon.json、src/i18n/ja/pokemons.json   種族の値と日本語名（species.json の元）
//     src/i18n/ja/skills.json                            メインスキルの日本語名
//     src/util/MainSkill.ts                              メインスキルの最大 Lv、効果量、追加の効果量（関数の中の if の並びを読む）
//     src/util/PokemonRp.ts                              食材のエナジー（ingredientStrength）
//   R：RaenonX（https://pks.raenonx.cc）。ページの HTML に埋め込まれた値を読む
//     /ja/pokedex          全種族のおてつだい時間、最大所持数、とくい、タイプ、食材、メインスキル、進化の段と、日本語の名前の辞書（種族、食材と料理、メインスキル、とくい）
//     /ja/pokedex/<ID>     基礎確率（ingredientSplit、skillPercent）
//     /ja/meal/<ID>        料理のレシピ（食材と数）、エナジー（料理 Lv1）
// RaenonX は料理と姿の名前の正本、種族の値と基礎確率は確かめ。食材のエナジーとメインスキルの効果量は RaenonX のページの HTML に無いので N1 から取る
// 出典のファイルやページの作りが変わって読めないものは「読めない」と出す（直さず、読める形を探す）
import fs from "node:fs";
import { skillJa } from "../src/lib/intake/skill-ja.mjs";
import { INGREDIENT_JA } from "../calc/js/uc1.js";

const args = new Set(process.argv.slice(2));
const MEALS = args.has("--meals") || args.has("--all"), RATES = args.has("--rates") || args.has("--all");
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../${p}`, import.meta.url)));
const ours = read("data/game/species.json").species, meals = read("data/game/meals.json").meals;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const nfc = (s) => s.normalize("NFC");
const out = [];
const head = (s) => out.push(`\n${s}`), line = (s) => out.push(`  ${s}`);

// ---- N1（nitoyon）の種族 ----
{
  const RAW = "https://raw.githubusercontent.com/nitoyon/pokesleep-tool/main/src";
  const get = async (p) => { const r = await fetch(`${RAW}/${p}`); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  const [up, jaFile] = await Promise.all([get("data/pokemon.json"), get("i18n/ja/pokemons.json").catch(() => ({}))]);
  const ja = jaFile.pokemons ?? jaFile;
  const KEYS = ["type", "specialty", "skill", "frequency", "ingRate", "skillRate", "carryLimit", "evolutionCount", "evolutionLeft", "exp", "ing1", "ing2", "ing3"];
  const byName = new Map(ours.map((s) => [s.name, s]));
  const upNames = new Set(up.map((s) => s.name));
  const added = up.filter((s) => !byName.has(s.name)), removed = ours.filter((s) => !upNames.has(s.name));
  const changed = [];
  for (const u of up) { const s = byName.get(u.name); if (!s) continue; for (const k of KEYS) if (!same(s[k], u[k])) changed.push({ name: s.name_ja, key: k, ours: s[k] ?? null, nitoyon: u[k] ?? null }); }
  const jaOf = (n) => ja[n] ?? (ja[n.replace(/ \(.*\)$/, "")] ? `${ja[n.replace(/ \(.*\)$/, "")]} の姿違い（日本語名は手で決める）` : "（日本語名なし）");
  head(`【N1 種族】nitoyon ${up.length} 種族、species.json ${ours.length} 種族`);
  head(`増えた種族 ${added.length}`); for (const s of added) line(`${s.name}（${jaOf(s.name)}）：${s.specialty}、${s.skill}、残りの進化 ${s.evolutionLeft}`);
  head(`無くなった種族 ${removed.length}`); for (const s of removed) line(s.name_ja);
  head(`値が変わった所 ${changed.length}`); for (const c of changed) line(`${c.name} ${c.key}：${JSON.stringify(c.ours)} → ${JSON.stringify(c.nitoyon)}`);
}

// ---- N1（nitoyon）のメインスキルと食材のエナジー ----
{
  const RAW = "https://raw.githubusercontent.com/nitoyon/pokesleep-tool/main/src";
  const text = async (p) => { const r = await fetch(`${RAW}/${p}`); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.text(); };
  const [up, skillsJa, ms, rp] = await Promise.all([
    text("data/pokemon.json").then(JSON.parse), text("i18n/ja/skills.json").then(JSON.parse).catch(() => ({})),
    text("util/MainSkill.ts").catch(() => ""), text("util/PokemonRp.ts").catch(() => ""),
  ]);
  // 関数 name の中身（引数の括弧を閉じた後の最初の { から対応する } まで。引数が何行でも、戻り値の型が付いても読む）
  const fn = (name) => {
    const s = ms.indexOf(`function ${name}(`); if (s < 0) return "";
    let i = s + `function ${name}`.length, p = 0;
    for (; i < ms.length; i++) { if (ms[i] === "(") p++; else if (ms[i] === ")" && !--p) break; }
    i = ms.indexOf("{", i); if (i < 0) return "";
    for (let e = i, d = 0; e < ms.length; e++) { if (ms[e] === "{") d++; else if (ms[e] === "}" && !--d) return ms.slice(i, e + 1); }
    return "";
  };
  // if (skill === "A" || skill === "B") { return X; } の X（スキルの名前が条件に入る最初の if）
  const ret = (body, en) => {
    for (const m of body.matchAll(/if\s*\(([^{]*?)\)\s*\{\s*return\s+([^;]+);/g)) if (m[1].includes(`"${en}"`)) return m[2].trim();
    return null;
  };
  const arr = (x) => { const m = x?.match(/^\[([\d.,\s]+)\]\[skillLevel - 1\]$/); return m ? m[1].split(",").map(Number) : null; };
  const maxB = fn("getMaxSkillLevel"), valB = fn("getSkillValue"), subB = fn("getSkillSubValue");
  const maxOf = (en) => { const x = ret(maxB, en); if (x) return Number(x); const d = maxB.match(/return\s+(\d+);\s*\}\s*$/); return d ? Number(d[1]) : null; };
  const jaSkills = skillsJa.skills ?? skillsJa;
  const known = (en) => { try { return skillJa(en); } catch { return null; } };
  const fresh = [...new Set(up.map((s) => s.skill))].filter((en) => en && en !== "unknown" && !known(en));
  head(`【N1 メインスキル】種族が持つ ${new Set(up.map((s) => s.skill)).size}、calc/js/skill-ja.js が名前を知らないもの ${fresh.length}`);
  for (const en of fresh) {
    const who = up.filter((s) => s.skill === en).map((s) => s.name).join("、");
    const v = arr(ret(valB, en)), sv = arr(ret(subB, en)), mx = maxOf(en);
    line(`${en}（${jaSkills[en]?.name ?? "日本語名が読めない"}）：${who}`);
    line(`  最大 Lv ${mx ?? "読めない"}、効果量 ${v ? JSON.stringify(v) : "読めない"}、追加の効果量 ${sv ? JSON.stringify(sv) : "なし"}${v && mx && v.length !== mx ? "（効果量の数が最大 Lv と合わない）" : ""}`);
    if (jaSkills[en]?.desc) line(`  説明：${jaSkills[en].desc.replace(/\$t\(skills\.([^.]+)\.desc\)/g, (_, k) => jaSkills[k]?.desc ?? "")}`);
  }
  const ingTable = rp.match(/ingredientStrength[^=]*=\s*\{([^}]*)\}/);
  const ourIngs = read("data/game/ingredients.json").ingredients;
  if (!ingTable) head("【N1 食材のエナジー】読めない（PokemonRp.ts の ingredientStrength）");
  else {
    const n1 = Object.fromEntries([...ingTable[1].matchAll(/(\w+):\s*([\d.]+)/g)].filter(([, k]) => !k.startsWith("unknown")).map(([, k, v]) => [k, Number(v)]));
    const ourE = Object.fromEntries(ourIngs.map((i) => [i.key, i.energy]));
    head(`【N1 食材のエナジー】nitoyon ${Object.keys(n1).length}、ingredients.json ${ourIngs.length}`);
    line(`増えた食材：${Object.entries(n1).filter(([k]) => !(k in ourE)).map(([k, v]) => `${k} ${v}`).join("、") || "なし"}`);
    line(`値が変わった食材：${Object.entries(n1).filter(([k, v]) => k in ourE && ourE[k] !== v).map(([k, v]) => `${k} ${ourE[k]} → ${v}`).join("、") || "なし"}`);
  }
}

// ---- R（RaenonX） ----
const SITE = "https://pks.raenonx.cc";
const page = async (p) => {
  for (let i = 0; ; i++) {
    const r = await fetch(SITE + p, { headers: { "user-agent": "Mozilla/5.0" } }).catch((e) => ({ ok: false, status: e.cause?.code ?? e.message }));
    if (r.ok) return (await r.text()).replaceAll('\\"', '"');
    if (i >= 3 || r.status === 404) throw new Error(`${p}: ${r.status}`);
    await new Promise((f) => setTimeout(f, 2000 * 2 ** i));
  }
};
// pattern（{ や [ の直前まで）に続く JSON を、括弧の対応で切り出す
const cut = (t, pattern) => {
  const m = t.match(pattern); if (!m) throw new Error(`RaenonX のページに ${pattern} が無い（ページの作りが変わった）`);
  const s = m.index + m[0].length, open = t[s], close = open === "{" ? "}" : "]";
  for (let e = s, d = 0; e < t.length; e++) { if (t[e] === open) d++; else if (t[e] === close && !--d) return JSON.parse(t.slice(s, e + 1)); }
  throw new Error(`${pattern} が閉じない`);
};
const dex = await page("/ja/pokedex");
const D = (k) => cut(dex, new RegExp(`"${k}":(?=\\{"\\d+")`));
const NAME = D("PokemonName"), PATTERN = D("PokemonPattern"), SPECIALTY = D("Specialty");
const FOOD = cut(dex, /"Food":\{"Name":(?=\{)/), SKILL = cut(dex, /"MainSkill":\{"Name":(?=\{)/);
const PD = cut(dex, /"pokedexData":(?=\[)/);
const TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const SPEC = { berry: "Berries", ingredient: "Ingredients", skill: "Skills", all: "All" };
const ING_KEY = Object.fromEntries(Object.entries(INGREDIENT_JA).map(([k, v]) => [v, k]));
const ingKey = (id) => ING_KEY[FOOD[id]] ?? `?${FOOD[id] ?? id}`;
// 名前の書き方をそろえる：空白を除き、フォルムの略称（species.json の「ロコン (アローラ)」）を RaenonX の書き方（「ロコン(アローラのすがた)」）に
//  姿の名前の後ろの「のすがた」「なすがた」を両方から外してそろえる（姿が増えても表を足さずに済む）
const norm = (n) => nfc(n).replace(/\s+/g, "").replace(/\((.+?)(?:のすがた|なすがた)?\)$/, "($1)");
// スキルの名前：R は「マジカルフレイム(料理アドバンスS)」「エナジーチャージS (#1 ~ #2)」、ここは「マジカルフレイム (料理アドバンスS)」「エナジーチャージS (ランダム)」
const skillNorm = (n) => nfc(n).replace(/\s*\((#.*|ランダム)\)$/, "").replace(/\s+/g, "");
const rName = (p) => {
  const base = NAME[String(p.pokedexId)] ?? `?${p.pokedexId}`, pat = p.currentPattern?.i18nId;
  return pat && pat !== "1" && (p.currentPattern.patternId > 1 || /^10\d$/.test(pat)) ? `${base.replace(/\(.*\)$/, "")}(${PATTERN[pat]})` : base;
};
// 食材：Lv（1、30、60）→ { 食材のキー: 数 }
const rIngs = (sd) => Object.fromEntries(Object.entries(sd?.ingredients ?? {}).map(([lv, xs]) => [lv, Object.fromEntries(xs.map((x) => [ingKey(x.id), x.qty]).sort())]));
const oIngs = (s) => {
  const r = { 1: {}, 30: {}, 60: {} };
  for (const [slot, lvs] of [["ing1", [1, 30, 60]], ["ing2", [30, 60]], ["ing3", [60]]]) for (const lv of lvs) { const x = s[slot], c = x?.[`c${[1, 30, 60].indexOf(lv) + 1}`]; if (x && c) r[lv][x.name] = c; }
  for (const lv in r) r[lv] = Object.fromEntries(Object.entries(r[lv]).sort());
  return r;
};

{
  const byName = new Map(ours.map((s) => [norm(s.name_ja), s]));
  const seen = new Set(), added = [], changed = [];
  // メインスキル：種族の mainSkillId は、名前の辞書（MainSkill.Name）の番号と別物で、対応の表がページに無い。
  // 番号ごとに、ここの種族のスキル名が 1 つにそろうかを見る。2 つ以上に分かれたら、どちらかの種族のスキルが変わった
  const skillIds = {};
  for (const p of PD) {
    const n = norm(rName(p)), s = byName.get(n), sd = p.serverSideData;
    if (!s) { added.push([p, sd]); continue; }
    seen.add(n);
    const r = {
      type: TYPES[p.type - 1], specialty: SPEC[sd?.specialty] ?? sd?.specialty, frequency: sd?.helpFrequencyBaseSec, carryLimit: p.stats?.maxCarry,
      // 進化しない種族は、N1 の書き方で evolutionCount を -1 にする
      evolutionCount: p.evolution.previous == null && !p.evolution.next?.length ? -1 : p.evolution.stage - 1, evolutionLeft: p.evolution.stageToFinal,
      ingredients: rIngs(sd),
    };
    const o = { type: s.type, specialty: s.specialty, frequency: s.frequency, carryLimit: s.carryLimit, evolutionCount: s.evolutionCount, evolutionLeft: s.evolutionLeft, ingredients: oIngs(s) };
    const sk = skillNorm(skillJa(s.skill) ?? "");
    (skillIds[sd?.mainSkillId] ??= {})[sk] = [...(skillIds[sd?.mainSkillId]?.[sk] ?? []), s.name_ja];
    for (const k of Object.keys(r)) if (!same(o[k], r[k])) changed.push(`${s.name_ja} ${k}：${JSON.stringify(o[k])} → ${JSON.stringify(r[k])}`);
    s._rid = p.id;
  }
  const removed = ours.filter((s) => !seen.has(norm(s.name_ja))).map((s) => s.name_ja);
  head(`【R 種族】RaenonX ${PD.length}（姿違いを含む）、species.json ${ours.length}`);
  head(`増えた種族 ${added.length}（スキルは、同じ番号のここの種族のスキル名）`);
  for (const [p, sd] of added) line(`${rName(p)}（R ${p.id}）：${SPEC[sd?.specialty] ?? sd?.specialty}、スキルの番号 ${sd?.mainSkillId}（${Object.keys(skillIds[sd?.mainSkillId] ?? {}).join("、") || "ここの種族に無い。新しいスキル"}）`);
  head(`RaenonX に見当たらない種族 ${removed.length}`); removed.forEach(line);
  head(`値が変わった所 ${changed.length}（左がここ、右が RaenonX）`); changed.forEach(line);
  const split = Object.entries(skillIds).filter(([, v]) => Object.keys(v).length > 1);
  head(`メインスキルが食い違う所 ${split.length}（RaenonX で同じスキルの番号なのに、ここでは名前が分かれる）`);
  for (const [id, v] of split) line(`番号 ${id}：${Object.entries(v).map(([n, xs]) => `${n}（${xs.join("、")}）`).join(" ／ ")}`);
}

{
  const ings = Object.entries(FOOD).filter(([k]) => +k < 1000).map(([, v]) => v), known = new Set(Object.values(INGREDIENT_JA));
  head(`【R 食材】RaenonX ${ings.length}、calc/js/uc1.js の INGREDIENT_JA ${known.size}`);
  line(`増えた食材：${ings.filter((v) => !known.has(v)).join("、") || "なし"}（エナジーは比べられない）`);
  line(`RaenonX に無い食材：${[...known].filter((v) => !ings.includes(v)).join("、") || "なし"}`);
  const names = Object.values(SKILL).map(skillNorm), used = new Set(ours.map((s) => skillNorm(skillJa(s.skill) ?? "")));
  head(`【R メインスキル】RaenonX の名前の辞書 ${names.length}、species.json の種族が持つ ${used.size}`);
  line(`ここの種族のスキルで、RaenonX の名前の辞書に無いもの（名前が変わったかも）：${[...used].filter((n) => !names.includes(n)).join("、") || "なし"}`);
  line(`RaenonX の名前の辞書にあり、ここの種族のどれも持たないもの（新しいスキルか、まだ使われないもの）：${[...new Set(names)].filter((n) => !used.has(n)).join("、") || "なし"}`);
  line("効果量は比べられない");
  head(`【R とくい】${Object.entries(SPECIALTY).map(([k, v]) => `${k} ${v}`).join("、")}（ここで扱うのは きのみ、食材、スキル、オール）`);
}

if (MEALS) {
  const CAT = { 1: "curry", 2: "salad", 3: "dessert" };
  const ids = Object.keys(FOOD).filter((k) => +k >= 1000), byId = new Map(meals.map((m) => [String(m.id), m]));
  const added = [], changed = [];
  for (const id of ids) {
    const t = await page(`/ja/meal/${id}`), m = cut(t, /"meal":(?=\{"id":)/);
    const r = { name: FOOD[id], category: CAT[m.type] ?? m.type, total: m.ingredientCount, energy_lv1: m.baseStrength, ingredients: Object.fromEntries(m.ingredients.map((x) => [ingKey(x.id), x.quantity]).sort()) };
    const o = byId.get(id);
    if (!o) {
      // レシピボーナス：エナジー ÷（食材のエナジー × 数の和）− 1。食材のエナジーは ingredients.json（新しい食材は N1 の値を先に入れる）
      const E = Object.fromEntries(read("data/game/ingredients.json").ingredients.map((i) => [i.key, i.energy]));
      const s = Object.entries(r.ingredients).reduce((a, [k, c]) => a + (E[k] ?? NaN) * c, 0);
      const bonus = s > 0 ? `+${Math.round((r.energy_lv1 / s - 1) * 100)}%` : "出せない（エナジーの分からない食材がある）";
      added.push(`${id} ${r.name}：${r.category}、食材 ${r.total}、エナジー ${r.energy_lv1}、レシピボーナス ${bonus}、${JSON.stringify(r.ingredients)}`); continue;
    }
    const oo = { name: o.name, category: o.category, total: o.total, energy_lv1: o.energy_lv1, ingredients: Object.fromEntries(o.ingredients.map((x) => [x.key, x.count]).sort()) };
    for (const k of Object.keys(r)) if (!same(oo[k], r[k])) changed.push(`${id} ${o.name} ${k}：${JSON.stringify(oo[k])} → ${JSON.stringify(r[k])}`);
    await new Promise((f) => setTimeout(f, 200));
  }
  const removed = meals.filter((m) => !ids.includes(String(m.id))).map((m) => `${m.id} ${m.name}`);
  head(`【R 料理】RaenonX ${ids.length}、meals.json ${meals.length}`);
  head(`増えた料理 ${added.length}`); added.forEach(line);
  head(`RaenonX に無い料理 ${removed.length}`); removed.forEach(line);
  head(`値が変わった所 ${changed.length}（左がここ、右が RaenonX）`); changed.forEach(line);
}

if (RATES) {
  const changed = [], missing = [];
  for (const s of ours) {
    if (!s._rid) { missing.push(s.name_ja); continue; }
    const t = await page(`/ja/pokedex/${s._rid}`), p = cut(t, /"pokemonProducingParams":(?=\{)/);
    const r = { ingRate: Math.round(p.ingredientSplit * 1000) / 10, skillRate: p.skillPercent };
    for (const k of ["ingRate", "skillRate"]) if (!same(s[k], r[k])) changed.push(`${s.name_ja} ${k}：${s[k]} → ${r[k]}（R のデータ数 ${p.dataCount}${p.settled ? "" : "、まだ定まっていない"}）`);
    await new Promise((f) => setTimeout(f, 200));
  }
  head(`【R 基礎確率】${ours.length - missing.length} 種族を比べた${missing.length ? `（RaenonX に見当たらず比べられない：${missing.join("、")}）` : ""}`);
  head(`値が変わった所 ${changed.length}（左がここ、右が RaenonX）`); changed.forEach(line);
}

console.log(out.join("\n").replace(/^\n/, ""));
