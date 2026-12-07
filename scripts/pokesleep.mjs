#!/usr/bin/env node
// チャットのセッションが動かす計算の入口（JS。設計書「基本設計」：チャットと Artifact が同じ JS を動かす、R21）。
// 計算の本体は calc/js（ブラウザでも動く純粋な関数）。データは data/db を読む。
// 入口と出力は前の scripts/legacy.py（版 1 の Python。2026-11-29 に凍結して外した。docs/archive.md）と同じにしてある。計算を直したら npm run calc で基準値と突き合わせる。
//
//   node scripts/pokesleep.mjs uc1 ふるた [--camp] [--awake 930] [--tap always|60] [--sleep 510] [--energy 100]
//                                    [--level 70] [--evolve サーナイト] [--sneaky]
//   node scripts/pokesleep.mjs uc1-dist ふるた [uc1 と同じ条件の引数]   # 分布を表で
//   node scripts/pokesleep.mjs screen <patch.json> [--camp]           # UC2 の照合（DB は書き換えない）
//   node scripts/pokesleep.mjs boost                                  # UC4 の表（アメの数は個体の DB から）
//   node scripts/pokesleep.mjs uc5-data --check|--write [--out <data.js>]  # 食材活用の個体の写し（window.DS）。チャットで確かめるとき
//   node scripts/pokesleep.mjs uc5 --camp 1 --team p081,p046 --meal とびはねるカレーうどん   # 料理は data/game/meals.json（ページと同じ 84 品）
// チームの条件（ラティオスとラティアスを一緒に編成する）はボックスのページと同じ（calc/js/uc1.js の TEAM_BOX）
//   node scripts/pokesleep.mjs js '<コード>'   # data, U(uc1), G(growth), R(resolver), B(boost), D(uc5data) を使える
// 共通: --data <dir> で読むデータの場所を変える（既定 user/、無ければ user.example/。ゲームのデータは data/game/）
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import * as U from "../calc/js/uc1.js";
import * as G from "../calc/js/growth.js";
import * as R from "../calc/js/resolver.js";
import * as B from "../calc/js/boost.js";
import * as D from "../calc/js/uc5data.js";
import { pyFixed, pyG } from "../calc/js/py.js";
import { runCli } from "./lib/uc5team.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const UC5_DATA_DEFAULT = join(ROOT, ".cache", "uc5", "kit", "data.js");

function parse(argv) {
  const pos = [], o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2), v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) o[k] = true; else { o[k] = v; i++; }
    } else pos.push(a);
  }
  return [pos, o];
}

const [[cmd, ...pos], o] = parse(process.argv.slice(2));
const dataDir = resolvePath(o.data || join(ROOT, existsSync(join(ROOT, "user/my-pokemon.json")) ? "user" : "user.example"));
const readJson = (f) => JSON.parse(readFileSync(existsSync(join(dataDir, f)) ? join(dataDir, f) : join(ROOT, "data/game", f), "utf-8")); // ゲームのデータは data/game/
const data = { db: readJson("my-pokemon.json"), species: readJson("species.json"), evolution: readJson("evolution.json") };

const conds = () => ({
  awake: (o.awake !== undefined ? +o.awake : 930) * 60,
  tap: o.tap === undefined || o.tap === "always" ? null : +o.tap * 60, // 既定は常時回収（2026-11-03）
  sleep: (o.sleep !== undefined ? +o.sleep : 510) * 60,
  energy: o.energy !== undefined ? +o.energy : 100,
});
// チームの条件はボックスのページと同じ（calc/js/uc1.js の TEAM_BOX。ラティオスとラティアスを一緒に編成する。2026-11-29）
const TEAM = U.TEAM_BOX;
const indOpts = () => ({ assumedLevel: o.level ? +o.level : null, evolveTo: o.evolve || null, campTicket: !!o.camp, pair: TEAM.pair });

function fail(e) {
  // Python と同じく、型名と文言を出して止まる
  process.stderr.write(`${e?.pyType || e?.constructor?.name || "Error"}: ${e?.message ?? e}\n`);
  process.exit(1);
}

function uc1() {
  const c = conds();
  process.stdout.write(U.uc1Report(data, pos[0], {
    awakeMin: c.awake / 60, tapMin: c.tap == null ? null : c.tap / 60, sleepMin: c.sleep / 60, sleepEnergy: c.energy,
    showAwakeSneaky: !!o.sneaky, ...indOpts(),
  }) + "\n");
}

function uc1Dist() {
  const c = conds();
  const [ind] = U.loadIndividual(data, pos[0], indOpts());
  const out = [];
  const table = (title, dist, unit = "個数") => {
    out.push(`\n${title}\n\n| ${unit} | 確率 | この${unit}以下にとどまる確率 |\n|---|---|---|`);
    let cum = 0;
    const keys = [...(dist instanceof Map ? dist.keys() : Object.keys(dist).map(Number))].sort((a, b) => a - b);
    for (const n of keys) {
      const p = dist instanceof Map ? dist.get(n) : dist[n];
      cum += p;
      if (p < 5e-5 && cum > 0.99995) break;
      out.push(`| ${n} | ${pyFixed(p * 100, 1)}% | ${pyFixed(Math.min(cum, 1) * 100, 1)}% |`);
    }
  };
  const aw = U.simulate(ind, "awake", c.awake, c.tap);
  const sl = U.simulate(ind, "sleep", c.sleep, null, c.energy);
  out.push(`条件: 非睡眠 ${pyG(c.awake / 60)}分・回収 ${c.tap == null ? "常時" : `${pyG(c.tap / 60)}分ごと`}／睡眠 ${pyG(c.sleep / 60)}分・開始時のげんき${pyG(c.energy)}` + (o.camp ? "・キャンチケあり" : ""));
  out.push(`スキル発動回数の平均: 非睡眠 ${pyFixed(aw.skill_count, 2)}回／睡眠 ${pyFixed(sl.skill_count, 2)}回`);
  table("スキル発動回数（非睡眠）", aw.skill_dist, "回数");
  table("スキル発動回数（睡眠）", sl.skill_dist, "回数");
  for (const [mode, label, args] of [["awake", "非睡眠", [c.awake, c.tap]], ["sleep", "睡眠", [c.sleep, null, c.energy]]]) {
    const d = U.ingredientDistribution(ind, mode, ...args);
    const kinds = d.per_kind instanceof Map ? [...d.per_kind.entries()] : Object.entries(d.per_kind);
    for (const [kind, dist] of kinds) table(`食材 ${U.INGREDIENT_JA[kind] ?? kind} の個数（${label}、おてつだい分）`, dist);
    if (kinds.length > 1) table(`食材の合計個数（${label}、おてつだい分）`, d.total);
  }
  out.push("\n※非睡眠はげんき常に最大。スキルは天井までの不発カウント0から始めた値。スキルで得る食材は分布に含めない");
  process.stdout.write(out.join("\n") + "\n");
}

function screen() {
  const patch = JSON.parse(readFileSync(pos[0], "utf-8"));
  const db = structuredClone(data.db);
  const rows = new Map(db.pokemon.map((p) => [p.id, p]));
  for (const [pid, ch] of Object.entries(patch)) {
    if (ch.__add_row__) { db.pokemon.push(structuredClone(ch.__add_row__)); continue; }
    const rec = rows.get(pid);
    for (const [key, v] of Object.entries(ch)) {
      const ks = key.split(".");
      let cur = rec;
      for (const x of ks.slice(0, -1)) cur = cur[x];
      if (v && typeof v === "object" && v.__delete__ === true) delete cur[ks.at(-1)]; else cur[ks.at(-1)] = v;
    }
  }
  const pd = { ...data, db };
  const out = [];
  for (const pid of Object.keys(patch)) {
    try {
      const [ind] = U.loadIndividual(pd, pid, { campTicket: !!o.camp, pair: TEAM.pair });
      const d = ind.derived(), s = d.display_sec;
      out.push(`${pid}: おてつだい時間 ${Math.floor(s / 60)}分${s % 60}秒、最大所持数 ${d.carry_display}、きのみの数 ${d.berry_count}個、食材確率 ${pyFixed(d.ing_rate * 100, 2)}%、スキル確率 ${pyFixed(d.skill_rate * 100, 2)}%、リボン段階 ${d.ribbon_stage}`);
    } catch (e) {
      out.push(`${pid}: 計算できない ${e?.pyType || e?.constructor?.name}: ${e?.message}`);
    }
  }
  process.stdout.write(out.join("\n") + "\n");
}

function boost() {
  const plan = B.withDbCandy(readJson("boost-plan-2026.json"), data.db);
  try {
    process.stdout.write(B.boostTable({ plan, db: data.db, species: data.species }));
  } catch (e) {
    if (e instanceof B.BoostExit) { process.stdout.write(e.partial ?? ""); fail(e); }
    throw e;
  }
}

function buildDS() {
  const dex = JSON.parse(readFileSync(join(ROOT, "calc", "js", "uc5-dex.json"), "utf-8"));
  return D.buildDS({ ...data, dex, builtAt: new Date().toISOString(), pair: TEAM.pair });
}

function uc5Data() {
  const out = resolvePath(o.out || UC5_DATA_DEFAULT);
  const DS = buildDS();
  if (o.write) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, D.dataJs(DS));
    process.stdout.write(`written ${out}（ボックス ${DS.meta.box} 体、除外 ${DS.meta.excluded.length} 体）\n`);
    return;
  }
  // --check: 書いてある写しが、今の DB から作るものと同じか（作った日時などの meta は比べない）
  if (!existsSync(out)) { process.stdout.write(`STALE: 写しが無い（${out}）\n`); process.exit(1); }
  const s = readFileSync(out, "utf-8");
  const cur = JSON.parse(s.slice(s.indexOf("=") + 1).trim().replace(/;$/, ""));
  const strip = (x) => { const { meta, ...rest } = x; return JSON.stringify(rest); };
  if (strip(cur) === strip(JSON.parse(JSON.stringify(DS)))) process.stdout.write("OK: 写しは今の DB から作るものと同じ\n");
  else { process.stdout.write("STALE: 写しが今の DB と違う。--write で作り直す\n"); process.exit(1); }
}

function uc5() {
  const r = runCli(buildDS(), { camp: o.camp ?? "1", team: o.team, meal: o.meal, src: o.src, top: o.top, filter: o.filter });
  process.stdout.write(JSON.stringify(r, null, 1) + "\n");
}

async function js() {
  const fn = new (Object.getPrototypeOf(async () => {}).constructor)("data", "U", "G", "R", "B", "D", pos.join(" "));
  const r = await fn(data, { ...U, ...U.withTeam(TEAM) }, G, R, B, { ...D, ...D.withTeam(TEAM) }); // U と D はチームの条件を既定にしたもの（ページと同じ）
  if (r !== undefined) process.stdout.write((typeof r === "string" ? r : JSON.stringify(r, null, 1)) + "\n");
}

const cmds = { uc1, "uc1-dist": uc1Dist, screen, boost, "uc5-data": uc5Data, uc5, js };
if (!cmds[cmd]) {
  process.stderr.write(`使い方: node scripts/pokesleep.mjs ${Object.keys(cmds).join("|")} ...（ファイルの先頭の説明を参照）\n`);
  process.exit(2);
}
try { await cmds[cmd](); } catch (e) { fail(e); }
