#!/usr/bin/env node
// ロジックの健全性（設計書「検証」の「テスト戦略」。2026-11-21 backlog 07 の 5）：正本の全個体で、計算と照合が止まらないかを確かめる。正解は持たない。
//   node scripts/health-calc.mjs [--data <dir>] [--json]      （npm run health:calc。既定のデータは正本 data/db）
// 個体ごとに、ページが開くときと同じ計算を回す：
//   - おてつだいの面：uc1Report（既定の条件）
//   - 育成計画：Lv70 までのアメ（growth.planResult）
//   - 確率分布：おてつだいで持ってくる食材の個数の分布（uc1.ingredientDistribution）
//   - 比較の面の既定の条件（35-cand.js の candDay と同じ：Lv70、銀種あり、いつも当たる、最終進化のそれぞれへ進化させて、起床中と睡眠中）
//   - 照合：その個体の値をそのまま読めたものとして、一括更新の照合（src/lib/intake/engine.js の judge）にボックスと照らす
// 止まり方を 2 つに分ける：
//   - 理由つきで止まる（データの欠け：せいかく、スキル Lv、枠が未登録など。ページも同じ理由で「計算できない」と出す）→ 一覧に出すだけ
//   - 想定していない止まり方（TypeError などの例外、数が NaN や無限、図鑑に無い種族）→ 失敗（終了コード 1）
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as U from "../calc/js/uc1.js";
import * as G from "../calc/js/growth.js";
import { PyError } from "../calc/js/py.js";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1] ?? true; };
const dataDir = resolve(opt("data") || join(ROOT, existsSync(join(ROOT, "user/my-pokemon.json")) ? "user" : "user.example"));
// ゲームのデータ（species、evolution など）は data/game/ にある。データの場所に同じ名前があればそちら（固定の控え）
const rd = (f) => JSON.parse(readFileSync(existsSync(join(dataDir, f)) ? join(dataDir, f) : join(ROOT, "data/game", f), "utf8"));
const data = { db: rd("my-pokemon.json"), species: rd("species.json"), evolution: rd("evolution.json") };
const dex = JSON.parse(readFileSync(join(ROOT, "src/lib/intake/dex.json"), "utf8"));
// engine.js はページにそのまま入る形（module ではない）なので、test/cut/ing-icons.mjs と同じく関数にして読む
const ENGINE = new Function(readFileSync(join(ROOT, "src/lib/intake/engine.js"), "utf8").replace(/\nif \(typeof module[^\n]*/, "") + "\nreturn ENGINE;")();

// ページが「計算できない」の理由として出すもの（35-cand.js の candDay、00-base.js の blocker と同じ言葉）。これに当たる止まり方はデータの欠け
const KNOWN = [[/Lvが未登録/, "スキル Lv 未登録"], [/せいかく/, "せいかく未登録"], [/枠が未登録/, "枠が未登録"], [/メインスキルが変わる/, "進化後のスキルが分からない"], [/未対応/, "スキルの効果が計算に未対応"]];
const known = (e) => { const m = String(e?.message || e); return KNOWN.find(([re]) => re.test(m))?.[1] ?? (e instanceof PyError ? "計算の前提が足りない" : null); };
// 数の中に NaN や無限が無いか（入れ子をたどる）
const badNum = (x, path = "", seen = new Set()) => {
  if (typeof x === "number") return Number.isFinite(x) ? null : `${path || "値"} が ${x}`;
  if (!x || typeof x !== "object" || seen.has(x)) return null;
  seen.add(x);
  for (const [k, v] of Object.entries(x)) { const b = badNum(v, `${path}.${k}`, seen); if (b) return b; }
  return null;
};

// 系統（evolution の family）ごとの最終進化（英名 → 日本語名）
const enJa = Object.fromEntries(data.species.species.map((s) => [s.name, s.name_ja]));
const evo = data.evolution.species, fams = {};
for (const [en, v] of Object.entries(evo)) (fams[v.family] ??= []).push([en, v.stage]);
const finalsOf = (key) => {
  const f = evo[key]?.family; if (f == null) return [null];
  const xs = fams[f], top = Math.max(...xs.map(([, s]) => s)), me = evo[key].stage;
  return me === top ? [null] : xs.filter(([, s]) => s === top).map(([en]) => enJa[en]).filter(Boolean);
};

// 照合の相手（47-bulk.js の buBox と同じ形）と、その個体をそのまま読めたものとした読み取り（engine の toRecords の 1 件の形）
const box = data.db.pokemon.map((p) => ({ id: p.id, verified: !!p.verified, nickname: p.nickname, species: p.species_ja, level: p.level, candy: p.candy ?? null, nature: p.nature,
  main_skill: p.main_skill?.name ?? null, skill_level: p.main_skill?.level ?? null, subskills: (p.subskills || []).map((s) => s.name ?? null),
  ingredients: (p.ingredients || []).map((i) => i.key ? [U.INGREDIENT_JA[i.key] || i.key, i.count] : null), exp: p.exp_to_next ?? null, sleep: p.sleep_together_minutes ?? null }));
const recOf = (b) => ({ species: b.species, nickname: b.nickname ?? null, level: b.level, candy: b.candy, skill_level: b.skill_level, main_skill: b.main_skill, nature: b.nature,
  subskills: b.subskills.map((name) => ({ name })), ingredients: b.ingredients.map((x) => (x ? [...x] : null)), ing_src: b.ingredients.map(() => "icon"), ing_locked: b.ingredients.map(() => false),
  sleep_min: b.sleep, flags: [], notes: [] });

const stops = [], fails = [], notes = [], specs = [];
let runs = 0;
const step = (p, what, f) => {
  runs++;
  try { const out = f(); const b = badNum(out); if (b) fails.push({ id: p.id, name: p.nickname || p.species_ja, what, why: `数が壊れている：${b}` }); return out; }
  catch (e) {
    const k = known(e);
    if (/に進化しない/.test(String(e?.message))) return null; // 同じ系統・同じ段の別の姿（ウパーとパルデアのウパーなど）。比較の面もその進化先を選び肢に出さない
    // 幻のポケモンの、ひらめきのたねでまだ決めていない枠は欠けではなく仕様どおり（2026-11-22 利用者。docs/spec/individual-stats.md「幻のポケモン」）。欠けと分けて出す
    if (/ひらめきのたねで決まる/.test(String(e?.message))) { specs.push({ id: p.id, name: p.nickname || p.species_ja, what, why: "たねで決まる枠" }); return null; }
    if (k) stops.push({ id: p.id, name: p.nickname || p.species_ja, what, why: k, msg: String(e?.message || e) });
    else fails.push({ id: p.id, name: p.nickname || p.species_ja, what, why: `${e?.constructor?.name || "Error"}: ${e?.message || e}` });
    return null;
  }
};

const dexNames = new Set(dex.species.map((s) => s.n));
for (const p of data.db.pokemon) {
  if (!dexNames.has(p.species_ja)) fails.push({ id: p.id, name: p.nickname || p.species_ja, what: "図鑑", why: `一括更新の図鑑（src/lib/intake/dex.json）に ${p.species_ja} が無い（npm run dex で作り直す）` });
  // 同じサブスキルが 2 つある個体は、ゲームではありえない（読み取りの誤り。2026-11-21 利用者「同じスキルが2つあるのはバグだな」）
  const subN = (p.subskills || []).map((s) => s.name).filter(Boolean);
  if (subN.some((n, i) => subN.indexOf(n) !== i)) fails.push({ id: p.id, name: p.nickname || p.species_ja, what: "データ", why: `同じサブスキルが 2 つある（${subN.join("・")}）` });
  step(p, "おてつだいの面", () => U.uc1Report(data, p.id));
  const ind = step(p, "個体の読み込み", () => U.loadIndividual(data, p.id)[0]);
  if (ind) {
    step(p, "確率分布", () => U.ingredientDistribution(ind, "awake", U.DEFAULTS.awake_min * 60, null));
    if (p.level < G.MAX_LEVEL && p.exp_to_next != null && p.exp_type != null) step(p, "育成計画", () => G.planResult(p.level, p.exp_to_next, G.MAX_LEVEL, p.exp_type, p.nature, { owned: p.candy ?? 0 }));
  }
  for (const to of finalsOf(p.species_key)) {
    step(p, `比較の面（${to ?? "進化させない"}）`, () => {
      const [ci] = U.loadIndividual(data, p.id, { assumedLevel: Math.max(70, p.level), evolveTo: to, seeds: { silver: true, gold: false, always: true } });
      const ms = ci.main_skill, vt = U.versatileTarget(ms);
      U.skillItems(vt ? `オールマイティー（${vt}）` : ms.name, ms.level);
      return [U.simulate(ci, "awake", U.DEFAULTS.awake_min * 60, null, undefined, { dist: false }), U.simulate(ci, "sleep", U.DEFAULTS.sleep_min * 60, null, U.DEFAULTS.sleep_energy, { dist: false })];
    });
  }
  const b = box.find((x) => x.id === p.id);
  const j = step(p, "照合", () => ENGINE.judge(dex, recOf(b), box));
  if (j && !(j.status === "既存" && j.db_id === p.id) && !(j.status === "要選択" && j.cands.some((c) => c.id === p.id)))
    notes.push({ id: p.id, name: p.nickname || p.species_ja, what: "照合", why: j.status === "既存" ? `値をそのまま読んでも別の個体（${j.db_id}）に当たる` : `値をそのまま読んでも${j.status}になる${j.issues?.length ? `（${j.issues.join("、")}）` : ""}` });
}

const group = (xs) => { const m = new Map(); for (const x of xs) { const k = `${x.what}：${x.why}`; m.set(k, [...(m.get(k) || []), `${x.name}（${x.id}）`]); } return m; };
if (opt("json")) console.log(JSON.stringify({ data: dataDir, individuals: data.db.pokemon.length, runs, stops, specs, notes, fails }, null, 1));
else {
  console.log(`ロジックの健全性：${data.db.pokemon.length} 体、計算と照合 ${runs} 回（データ：${dataDir.slice(ROOT.length + 1) || dataDir}）`);
  if (stops.length) { console.log(`理由つきで止まる（データの欠け。ページも「計算できない」と出す）：${stops.length} 回`); for (const [k, v] of group(stops)) console.log(`  ${k}：${v.length > 6 ? `${v.slice(0, 6).join("、")} ほか ${v.length - 6} 体` : v.join("、")}`); }
  if (specs.length) { console.log(`仕様どおり止まる（幻のポケモンの、ひらめきのたねでまだ決めていない枠。欠けではない）：${specs.length} 回`); for (const [k, v] of group(specs)) console.log(`  ${k}：${v.join("、")}`); }
  if (notes.length) { console.log(`照合が自分に当たらない（ボックスに値の同じ個体がいるなど。止まりはしない）：${notes.length} 体`); for (const [k, v] of group(notes)) console.log(`  ${k}：${v.join("、")}`); }
  if (fails.length) { console.log(`想定していない止まり方：${fails.length} 回`); for (const [k, v] of group(fails)) console.log(`  ✘ ${k}：${v.join("、")}`); }
  else console.log("想定していない止まり方：なし");
}
process.exit(fails.length ? 1 : 0);
