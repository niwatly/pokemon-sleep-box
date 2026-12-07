// 食材活用の図鑑（calc/js/uc5-dex.json の vmembers・vrates・helps）を、種族データと計算（calc/js/uc1.js）から作り直す。UC6
//   node scripts/uc5-dex.mjs            今の図鑑と比べる（直さない）
//   node scripts/uc5-dex.mjs --write    作り直して書く
// 想定個体の決まり（docs/uc/uc5-ingredient-usage.md の「図鑑」。2026-10-23 利用者）：
//   食材がとくいな最終進化の種族を、食材の並び（A=ing1、B=ing2、C=ing3。Lv1 の枠は A だけ、Lv30 は A か B、Lv60 は A か B か C）の 6 通りに展開する。
//   Lv60・無補正・サブスキルは食材確率アップM だけ・一緒に眠った時間 0・スキルの上乗せなし。キャンプチケットなし／ありの 2 行ずつ
//   大きさの違う種族（パンプジン）は、大きさごとに載せる（おてつだい時間が違う）。旧版はおおだましゅ 1 つを「パンプジン」として載せていたが、
//   その名前では絵とスキルの表を引けなかった（2026-11-08 利用者「案 1」で、とくいが食材の最終進化をすべて載せる形にした）
// ing_energy は種族によらない。正本の data/game/ingredients.json から作る（2026-11-29 backlog 33 の段 4。前は旧版の data.js の写しのままだった。値は同じ）
import fs from "node:fs";
import { Individual, INGREDIENT_JA as JA, ingredientsPerHour } from "../calc/js/uc1.js";
import { SPEC_JA } from "../calc/js/uc5data.js";

const root = new URL("../", import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, root), "utf8"));
const DEX_PATH = "calc/js/uc5-dex.json";
const dex = read(DEX_PATH);
const species = read("data/game/species.json").species;
/** data/game/ingredients.json → ing_energy（uc5-dex.json と window.DS の形） */
export const ingEnergy = (j) => j.ingredients.map((e) => ({ id: e.id, key: e.key, ingredient: e.name_ja, energy: e.energy }));

const PATTERNS = ["AAA", "AAB", "AAC", "ABA", "ABB", "ABC"];
const SLOT_LV = [1, 30, 60];

// legacy：旧版と同じ作り方（パンプジンはおおだましゅ 1 つを「パンプジン」の名前で）。凍結した種族で撮った基準値（test/calc/uc5.json。scripts/calc-gen.mjs の uc5）だけに使う
const nameOf = (s, legacy) => !legacy || !s.name.startsWith("Gourgeist") ? s.name_ja : s.name === "Gourgeist (Large)" ? "パンプジン" : null;

export function targets(sp, legacy = false) {
  return sp.filter((s) => s.specialty === "Ingredients" && s.evolutionLeft === 0 && nameOf(s, legacy)).sort((a, b) => a.id - b.id);
}

export function build(sp, { legacy = false } = {}) {
  const members = [], rates = [], helps = [];
  for (const camp of [false, true]) {
    let n = 0;
    for (const b of targets(sp, legacy)) {
      const name = nameOf(b, legacy);
      for (const pat of PATTERNS) {
        const gs = [...pat].map((c) => b[`ing${"ABC".indexOf(c) + 1}`]);
        if (gs.some((g) => !g || g.name === "unknown")) continue; // その枠の候補が無い並び（ドクロッグの C など）は作らない
        const id = `v${String(n++).padStart(3, "0")}`;
        const ings = gs.map((g, i) => ({ slot_level: SLOT_LV[i], key: g.name, count: g[`c${i + 1}`] }));
        const ind = new Individual(b.name, 60, "無補正", [{ unlock_level: 10, name: "食材確率アップM" }], ings, { name: "x", level: 1 }, 0, b, camp);
        const main = [];
        for (const g of ings.slice(1)) if (!main.includes(JA[g.key])) main.push(JA[g.key]);
        members.push({ id, individual: name, species: name, level: 60, camp, slots: ings.map((g) => `${JA[g.key]}${g.count}`).join("・"),
          main: main.join("・"), verified: true, virtual: true, pattern: pat, specialty: SPEC_JA[b.specialty] });
        for (const [k, v] of Object.entries(ingredientsPerHour(ind))) rates.push({ id, camp, ingredient: JA[k], per_hour: v });
        helps.push({ id, camp, hph: 3600 / ind.derived().interval_sec, type: b.type, species: b.name });
      }
    }
  }
  return { vmembers: members, vrates: rates, helps };
}

// 比べる：行の数と、行ごとの全項目（数は相対 1e-9 まで同じとみなす）
function diff(a, b) {
  const out = [];
  for (const k of ["vmembers", "vrates", "helps", "ing_energy"]) {
    if (a[k].length !== b[k].length) out.push(`${k}：行の数 ${a[k].length} → ${b[k].length}`);
    const n = Math.min(a[k].length, b[k].length);
    for (let i = 0; i < n; i++) {
      for (const f of new Set([...Object.keys(a[k][i]), ...Object.keys(b[k][i])])) {
        const x = a[k][i][f], y = b[k][i][f];
        const same = typeof x === "number" && typeof y === "number" ? Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x)) : x === y;
        if (!same) out.push(`${k}[${i}] ${a[k][i].id}${a[k][i].camp ? "（キャンプ）" : ""} ${a.vmembers.find((m) => m.id === a[k][i].id)?.species ?? ""} ${f}：${JSON.stringify(x)} → ${JSON.stringify(y)}`);
      }
    }
  }
  return out;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const next = { ...build(species), ing_energy: ingEnergy(read("data/game/ingredients.json")) };
  const d = diff(dex, next);
  console.log(`図鑑 ${dex.vmembers.length / 2} 体 → 作り直し ${next.vmembers.length / 2} 体、違い ${d.length} 件`);
  for (const l of d.slice(0, 40)) console.log("  " + l);
  if (d.length > 40) console.log(`  ほか ${d.length - 40} 件`);
  if (process.argv.includes("--write")) {
    const out = { ...dex, ...next, _source: "scripts/uc5-dex.mjs が data/game/species.json と calc/js/uc1.js から作ったもの（vmembers・vrates・helps）。ing_energy は data/game/ingredients.json から" };
    fs.writeFileSync(new URL(DEX_PATH, root), JSON.stringify(out));
    console.log(`${DEX_PATH} を書きました`);
  }
}

// 凍結した種族（test/calc/fixture。旧版の data/legacy/data の写し）と比べるときの図鑑：図鑑の行を旧版の作り方で作り直し、食材のエナジーは種族が持つ食材だけにする
// （2026-11-21。uc5-dex.json に新しい食材ひとくちナッツを足したので、凍結した写しと長さがそろわなくなった）
export function frozenDex(dex, species, build_ = build) {
  const has = new Set(species.flatMap((s) => [s.ing1, s.ing2, s.ing3].filter(Boolean).map((g) => g.name)));
  return { ...dex, ...build_(species, { legacy: true }), ing_energy: dex.ing_energy.filter((e) => has.has(e.key)) };
}
