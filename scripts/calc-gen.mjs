// 計算の基準値の場面を JS（calc/js）で動かす（scripts/calc-check.mjs が読む。2026-11-29 backlog 33 の段 4 で、基準値の照合と撮り直しを node にした）。
//
// 場面、キー、形は、基準値を撮った Python の版（scripts/calc_gen.py。凍結して外した。docs/archive.md）と同じ。エラーは {"error": 型名, "message": 文言}。
// 入力のデータは、照合のために凍結した写し（test/calc/fixture。旧版の data/legacy/data を写したもの）に固定する。個体の DB（data/db）を更新しても基準値は動かない。
// uc5 は、JS で作った個体の行（calc/js/uc5data.js の buildDS）を、UC5 の CLI（calc/js/uc5/cli.js の run）に渡す。料理は凍結した旧版の 81 品。
// uc5ds は、食材活用の個体の写し（buildDS の出力）そのもの（前は Python で作った写しと比べていた。calc:ds）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { uc1Report, loadIndividual, ingredientsPerHour } from "../calc/js/uc1.js";
import { expBetween, planCandy, planSleep, planNap, planNapPickup, planWeeks, levelByCandy } from "../calc/js/growth.js";
import { boostTable, BoostExit } from "../calc/js/boost.js";
import { buildDS } from "../calc/js/uc5data.js";
import { runCli, MEALS_LEGACY } from "./lib/uc5team.mjs";
import { build as buildDex, frozenDex } from "./uc5-dex.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const FIXTURE = join(ROOT, "test", "calc", "fixture");
const load = (f) => JSON.parse(readFileSync(join(FIXTURE, f), "utf-8"));
const data = { db: load("my-pokemon.json"), species: load("species.json"), evolution: load("evolution.json") };
const DEX = JSON.parse(readFileSync(join(ROOT, "calc", "js", "uc5-dex.json"), "utf-8"));

const err = (e) => ({ error: e.name, message: e.message });

function attempt(fn) {
  try {
    return fn();
  } catch (e) { // 止まる個体も、止まり方を基準値にする
    return err(e);
  }
}

function uc1() {
  const db = data.db.pokemon;
  const conds = [
    {},
    { campTicket: true },
    { tapMin: null, awakeMin: 240, sleepEnergy: 80 },
    { sleepMin: 300, showAwakeSneaky: true },
    { tapMin: 180, sleepEnergy: 150, sleepMin: 420 },
    { tapMin: 60 }, // 1 時間ごとに回収（2026-11-03 まで既定だった条件）
  ];
  const out = {};
  for (const p of db) {
    const pid = p.id;
    // 計算に使う値（derived）と、1 時間あたりの食材（UC5 の元）
    for (const camp of [false, true]) {
      out[`${pid}/derived/camp=${camp ? 1 : 0}`] = attempt(() => {
        const [ind] = loadIndividual(data, pid, { campTicket: camp });
        return { derived: ind.derived(), ingredients_per_hour: ingredientsPerHour(ind) };
      });
    }
    conds.forEach((c, i) => {
      out[`${pid}/report/${i}`] = attempt(() => uc1Report(data, pid, c));
    });
    // 想定 Lv の仮定（解決層）
    if (p.level && p.level < 70) {
      out[`${pid}/report/assumed70`] = attempt(() => uc1Report(data, pid, { assumedLevel: 70 }));
    }
  }
  return out;
}

function uc3() {
  const db = data.db.pokemon;
  const out = {};
  for (const p of db) {
    const lv = p.level, et = p.exp_type;
    let nat = p.nature;
    if (!lv || !et) continue;
    nat = nat || "無補正";
    let etn = p.exp_to_next;
    if (etn == null) etn = expBetween(lv, lv + 1, et); // UC3 の決まり：区切りちょうどにいる前提
    for (const t of [50, 60, 70]) {
      if (t <= lv) continue;
      const r = {};
      const cases = [
        ["candy", () => planCandy(lv, etn, t, et, nat)],
        ["candy_mini", () => planCandy(lv, etn, t, et, nat, { boost: "mini" })],
        ["candy_holiday2025", () => planCandy(lv, etn, t, et, nat, { boost: "holiday2025" })],
        ["candy_holiday2023", () => planCandy(lv, etn, t, et, nat, { boost: "holiday2023" })],
        ["sleep", () => planSleep(lv, etn, t, et, nat)],
        ["sleep_bonus2", () => planSleep(lv, etn, t, et, nat, { expBonusCount: 2 })],
        ["nap", () => planNap(lv, etn, t, et, nat)],
        ["nap_tickets3", () => planNap(lv, etn, t, et, nat, { tickets: 3 })],
        ["nap_pickup", () => planNapPickup(lv, etn, t, et, nat)],
        ["level_by_candy_300", () => levelByCandy(lv, etn, 300, et, nat)],
        // 睡眠と島を週で足したあとに残るアメ（2026-11-09 backlog 04）
        ["weeks_s4", () => planWeeks(lv, etn, t, et, nat, { sleepWeeks: 4 })],
        ["weeks_n4_pickup", () => planWeeks(lv, etn, t, et, nat, { napWeeks: 4, pickup: true })],
        ["weeks_s8_n6_b2_t3", () => planWeeks(lv, etn, t, et, nat, { sleepWeeks: 8, napWeeks: 6, expBonusCount: 2, tickets: 3 })],
        ["weeks_s30_n30_pickup", () => planWeeks(lv, etn, t, et, nat, { sleepWeeks: 30, napWeeks: 30, pickup: true })],
      ];
      for (const [name, fn] of cases) r[name] = attempt(fn);
      out[`${p.id}/${t}`] = r;
    }
  }
  return out;
}

function uc4() {
  const plan = load("boost-plan-2026.json");
  let table, stderr = "";
  try {
    table = boostTable({ plan, db: data.db, species: data.species });
  } catch (e) {
    if (!(e instanceof BoostExit)) throw e;
    table = e.partial; // 旧版は止まるまでの行を標準出力に、文言を標準エラーに出す
    stderr = e.message + "\n";
  }
  return { table, stderr, members: plan.members.length };
}

function uc5() {
  // UC5 のチームの計算（cli.js）。個体の写しは凍結した写しのデータから JS で作り直したもの
  // 図鑑は凍結した種族から旧版の作り方で作り、食材は凍結した種族が持つものだけにする（2026-11-21 モンメン・エルフーンとひとくちナッツを足したとき）
  const DS = buildDS({ ...data, dex: frozenDex(DEX, data.species.species, buildDex) });
  const db = data.db.pokemon;
  const box = DS.members.map((m) => m.id);
  const mealNames = ["とびはねるカレーうどん", "マメバーグカレー", "ワカクサコーンサラダ", "あまいミツのフレンチトースト"];
  const out = {};
  // チームは決まった並びで選ぶ（乱数を使わない）。1〜5 体、キャンチケあり・なし
  for (let i = 0; i < 24; i++) {
    const size = 1 + (i % 5);
    const team = [...new Set(Array.from({ length: size }, (_, j) => box[(i * 7 + j * 11) % box.length]))];
    for (const camp of [1, 0]) {
      const meal = mealNames[i % mealNames.length];
      const key = `${team.join(",")}/${meal}/camp=${camp}`;
      try {
        // cli.js は JSON.stringify で出し、Python の版はそれを読んでいた。同じく文字列を通して undefined と非有限を落とす
        out[key] = JSON.parse(JSON.stringify(runCli(DS, { camp: String(camp), team: team.join(","), meal }, { meals: MEALS_LEGACY })));
      } catch (e) {
        out[key] = { error: "cli", stdout: "", stderr: (String(e.message || e) + "\n").slice(-500) };
      }
    }
  }
  out._box = { size: box.length, db_rows: db.length };
  return out;
}

function uc5ds() {
  // 食材活用の個体の写し（window.DS）。図鑑は凍結した種族から今の作り方（scripts/uc5-dex.mjs の build）で作る。
  //  ページと build はラティオスとラティアスを一緒に編成した条件（TEAM_BOX.pair）で作るので、その helps も持つ（pair で変わるのは helps だけ。test/team-pair.test.mjs）
  const dex = { ...DEX, ...buildDex(data.species.species) };
  const ds = buildDS({ ...data, dex });
  return { ...ds, helps_pair: buildDS({ ...data, dex, pair: true }).helps };
}

// json.dumps(sort_keys=True) と同じく、キーを並べて出す
export function sortKeys(x) {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x && typeof x === "object") {
    const o = {};
    for (const k of Object.keys(x).sort()) o[k] = sortKeys(x[k]);
    return o;
  }
  return x;
}

export const UCS = ["uc1", "uc3", "uc4", "uc5", "uc5ds"];
const gens = { uc1, uc3, uc4, uc5, uc5ds };
/** 場面を動かして、キーを並べた結果を返す。cli.js の出力と同じく JSON を通して undefined と非有限を落とす */
export function generate(uc) {
  if (!gens[uc]) throw new Error(`${uc}: 動かせるのは ${UCS.join("、")}`);
  return JSON.parse(JSON.stringify(sortKeys(gens[uc]())));
}
