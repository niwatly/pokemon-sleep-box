#!/usr/bin/env node
// チャットのセッションが動かす計算の入口。
// 計算の本体は calc/js（ブラウザでも動く純粋な関数）。データは data/db を読む。
// 入口と出力は前の scripts/legacy.pyと同じにしてある。計算を直したら npm run calc で基準値と突き合わせる。
//
//   node scripts/pokesleep.mjs uc1 ふるた [--camp] [--awake 930] [--tap always|60] [--sleep 510] [--energy 100]
//                                    [--level 70] [--evolve サーナイト] [--sneaky]
//   node scripts/pokesleep.mjs uc1-dist ふるた [uc1 と同じ条件の引数]   # 分布を表で
//   node scripts/pokesleep.mjs screen <patch.json> [--camp]           # UC2 の照合（DB は書き換えない）
//   node scripts/pokesleep.mjs boost                                  # UC4 の表（計画は <data>/boost-plan.json、アメの数は個体の DB から）
//   node scripts/pokesleep.mjs uc5-data --check|--write [--out <data.js>]  # 食材活用の個体の写し（window.DS）。チャットで確かめるとき
//   node scripts/pokesleep.mjs uc5 --camp 1 --team p081,p046 --meal とびはねるカレーうどん   # 料理は data/game/meals.json（ページと同じ 84 品）
// チームの条件（ラティオスとラティアスを一緒に編成する）はボックスのページと同じ（calc/js/uc1.js の TEAM_BOX）
//   node scripts/pokesleep.mjs uc1-box ふるた [--lv 70] [--evolve final|サーナイト] [--silver] [--gold] [--mint] [--slept 500|1000|2000]
//                                    [--camp] [--sneaky] [--fav] [--spd 15|35] [--hb 2] [--awake 930] [--sleep 510]   # ボックスのおてつだいの面と同じ数
//   node scripts/pokesleep.mjs uc3 ふるた [--to 70] [--sleep-weeks 2] [--nap-weeks 1] [--sb 1] [--tickets 3] [--pickup] [--mint]   # レベリング
//   node scripts/pokesleep.mjs uc7 コリンク [--lv 70] [--evolve final|now|レントラー] [--no-silver] [--gold] [--slept 2000] [--camp] [--sneaky]
//                                    [--spd 15|35] [--hb 2] [--awake 930] [--sleep 510] [--band aw|sl|day] [--lens b|s|i|<食材名>]   # レギュラー選抜
// uc1-box と uc7 は --cond <file> で、相談の文書の conditions（JSON）を引数の代わりに渡せる（書いた引数が勝つ）
//   node scripts/pokesleep.mjs js '<コード>'   # data, U(uc1), G(growth), R(resolver), B(boost), D(uc5data), X(box) を使える
// 共通: --data <dir> で読むデータの場所を変える（既定 user/、無ければ user.example/。ゲームのデータは data/game/）
// 共通: --pending <dir> で、ボックスの Artifact の DB の反映待ちの束（collection changes の文書を <id>.json に書き出したもの）を個体に重ねる。
//   画面と同じ重ね方（calc/js/box.js の overlayDb）で、当てた束（<data>/applied-changes.json）は重ねない。手順は docs/uc/README.md
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import * as U from "../calc/js/uc1.js";
import * as G from "../calc/js/growth.js";
import * as R from "../calc/js/resolver.js";
import * as B from "../calc/js/boost.js";
import * as D from "../calc/js/uc5data.js";
import { pyFixed, pyG, pyIntComma } from "../calc/js/py.js";
import * as X from "../calc/js/box.js";
import * as EN from "../calc/js/energy.js";
import * as FX from "../calc/js/effects.js";
import * as WBL from "../src/lib/writeback.js";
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
// --cond <file>：相談の文書の conditions（JSON）を、uc1-box と uc7 の引数に読み替える。コマンドに書いた引数が勝つ
if (o.cond) Object.assign(o, { ...condArgs(JSON.parse(readFileSync(resolvePath(o.cond), "utf-8")), cmd), ...o });
const dataDir = resolvePath(o.data || join(ROOT, existsSync(join(ROOT, "user/my-pokemon.json")) ? "user" : "user.example"));
const readJson = (f) => JSON.parse(readFileSync(existsSync(join(dataDir, f)) ? join(dataDir, f) : join(ROOT, "data/game", f), "utf-8")); // ゲームのデータは data/game/
const data = { db: readJson("my-pokemon.json"), species: readJson("species.json"), evolution: readJson("evolution.json") };
// 反映待ちの束を重ねる（画面と同じ個体で計算する）
if (o.pending) {
  const dir = resolvePath(o.pending), files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const bundles = files.map((f) => JSON.parse(readFileSync(join(dir, f), "utf-8")));
  const appliedF = join(dataDir, "applied-changes.json"), applied = existsSync(appliedF) ? JSON.parse(readFileSync(appliedF, "utf-8")).ids ?? [] : [];
  const r = X.overlayDb(WBL, data.db, bundles, applied);
  data.db = r.db;
  process.stderr.write(`反映待ちの束 ${r.pending.length} 個を重ねた（変わった個体 ${r.changed.size}、外す個体 ${r.removed.size}${r.failed.length ? `、当てられない束 ${r.failed.length}` : ""}）\n`);
}
const ctx = () => X.boxCtx(U, D, data);

const conds = () => ({
  awake: (o.awake !== undefined ? +o.awake : 930) * 60,
  tap: o.tap === undefined || o.tap === "always" ? null : +o.tap * 60, // 既定は常時回収
  sleep: (o.sleep !== undefined ? +o.sleep : 510) * 60,
  energy: o.energy !== undefined ? +o.energy : 100,
});
// チームの条件はボックスのページと同じ
const TEAM = U.TEAM_BOX;
const indOpts = () => ({ assumedLevel: o.level ? +o.level : null, evolveTo: o.evolve || null, campTicket: !!o.camp, pair: TEAM.pair });

/** 相談の文書の conditions を引数に読み替える。おてつだい（uc1-box）は進化を evoBoost と evolve で、レギュラー選抜（uc7）は evolve だけで持つ */
function condArgs(c, cmd) {
  if (!c) return {};
  const a = {};
  if (c.calcLevel != null) a.lv = String(c.calcLevel);
  if (cmd === "uc7") {
    if (c.evolve) a.evolve = c.evolve;
    if (c.silverSeed === false) a["no-silver"] = true;
    if (c.band) a.band = c.band;
  } else {
    if (c.evoBoost) a.evolve = c.evolve || "final";
    if (c.silverSeed) a.silver = true;
    if (c.mint) a.mint = true;
  }
  if (c.goldSeed) a.gold = true;
  if (c.slept != null && c.slept !== "now") a.slept = String(c.slept);
  if (c.helpBonus != null) a.hb = String(c.helpBonus);
  if (c.camp) a.camp = true;
  if (c.sneaky) a.sneaky = true;
  if (c.favBerry && cmd !== "uc7") a.fav = true; // 選抜のきのみは個数なので効かない
  if (c.speedDown && c.speedDown !== 1) a.spd = String(Math.round((c.speedDown - 1) * 100));
  if (c.work?.awakeMin != null) a.awake = String(c.work.awakeMin);
  if (c.work?.sleepMin != null) a.sleep = String(c.work.sleepMin);
  return a;
}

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
  // 計画は利用者のデータの場所の boost-plan.json（前の名前の boost-plan-2026.json も読む）。無ければ作り方を案内して止める
  const f = ["boost-plan.json", "boost-plan-2026.json"].map((n) => join(dataDir, n)).find(existsSync);
  if (!f) { console.error(`アメブーストの計画が無い：${join(dataDir, "boost-plan.json")} を docs/uc/uc4-boost-plan.md の形で作る`); process.exit(2); }
  const plan = B.withDbCandy(JSON.parse(readFileSync(f, "utf-8")), data.db);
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

// ── ボックスの画面と同じ数（calc/js/box.js） ──
const num = (v, d = 1) => (v == null ? "—" : pyFixed(v, d));
const hmOf = (min) => `${Math.floor(min / 60)}時間${min % 60 ? `${Math.round(min % 60)}分` : ""}`;
const spdOf = () => (o.spd ? 1 + +o.spd / 100 : 1);
const sleptOf = () => (o.slept ? +o.slept : "now");
const env = () => ({ camp: !!o.camp, sneaky: !!o.sneaky, spd: spdOf() });
// きのみの枠のエナジー（きのみとスキル。画面のきのみの枠と同じ数。--fav は好きなきのみ）
const berryE = (ind, h) => { const p = EN.berryParts(h, EN.unitEnergy(ind, FX.effectiveSkill(ind.base.skill, U.versatileTarget(ind.main_skill)), !!o.fav)); return p.own + p.skill; };
const record = (ref) => R.findRecord(data.db, ref);

function uc1Box() {
  const p = record(pos[0]), lv = o.lv ? +o.lv : null;
  const c = { ...X.DETAIL_NEUTRAL, silver: !!o.silver, gold: !!o.gold, mint: !!o.mint, slept: sleptOf(), hb: o.hb != null ? +o.hb : null,
    fevo: !!o.evolve, evo: o.evolve && o.evolve !== "final" && o.evolve !== true ? o.evolve : null };
  const awakeMin = o.awake ? +o.awake : U.DEFAULTS.awake_min, sleepMin = o.sleep ? +o.sleep : U.DEFAULTS.sleep_min;
  const x = X.detailDay(ctx(), p, lv, c, env(), { awakeMin, sleepMin });
  const ja = (k) => U.INGREDIENT_JA[k] ?? k, H = x.H, d = x.d;
  const kinds = Object.entries(H.day.byKind).filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const out = [];
  out.push(`**${p.nickname || p.species_ja}（${x.ind.base.name_ja ?? p.species_ja} Lv${x.ind.level}）のおてつだい**`, "");
  const conds = [lv ? `計算レベル Lv${lv}` : `計算レベル 今（Lv${p.level}）`, c.fevo && `進化 ${c.evo ?? "最終進化"}`, c.silver && "銀種", c.gold && "金種", c.mint && "真っ白ミント",
    c.slept !== "now" && `眠った時間 ${c.slept}h`, o.camp && "いいキャンプチケット", o.sneaky && "常時いつのまに育成", o.fav && "好きなきのみ", o.spd && `おてつだいスピードダウン ${o.spd}%`,
    `おてつだいボーナス ${x.ind.help_bonus}人`, `起床中 ${hmOf(awakeMin)}`, `睡眠中 ${hmOf(sleepMin)}`].filter(Boolean);
  out.push(`条件：${conds.join(" / ")}`);
  if (x.r.assumptions?.length) out.push(`仮定：${x.r.assumptions.join("、")}`);
  out.push("", "| ステータス | 値 |", "|---|---|", `| おてつだい時間 | ${U._ms(Math.floor(d.help_sec))} |`, `| 最大所持数 | ${d.carry} |`,
    `| 食材確率 | ${pyFixed(d.ing_rate * 100, 1)}% |`, `| スキル確率 | ${pyFixed(d.skill_rate * 100, 1)}% |`, "");
  out.push("| 産量 | 起床中 | 睡眠中 | 1日 |", "|---|---|---|---|");
  const row = (name, f, dd = 1) => out.push(`| ${name} | ${num(f(H.aw), dd)} | ${num(f(H.sl), dd)} | ${num(f(H.day), dd)} |`);
  row("きのみ", (h) => h.berry);
  row("きのみのエナジー", (h) => berryE(x.ind, h), 0);
  row("食材（合計）", (h) => h.ing);
  for (const k of kinds) row(`　${ja(k)}`, (h) => h.byKind[k] ?? 0);
  row(`スキル（${x.skillName}）の回数`, (h) => h.skill, 2);
  if (x.ds != null) row("ゆめのかけら", (h) => h.skill * x.ds, 0);
  out.push(`| おてつだいの回数 | ${num(x.a.helps)} | ${num(x.z.helps)} | ${num(x.a.helps + x.z.helps)} |`);
  const sat = (x.z.full_prob ?? 0) >= 0.01 && x.z.full_time_expected_sec != null ? hmOf(Math.round(x.z.full_time_expected_sec / 60)) : null;
  out.push("", sat ? `睡眠中は ${sat} から いつのまに育成` : "睡眠中に いつのまに育成にならない");
  out.push("", "※起床中はおてつだいの度に回収し、げんきは常に 81 以上。睡眠中はげんき 100 から減る。スキルで得るきのみと食材を含む。きのみのエナジーは、きのみとスキルのエナジーの和。値は期待値");
  process.stdout.write(out.join("\n") + "\n");
}

function uc3() {
  const p0 = record(pos[0]), p = X.levelingRecord(p0, !!o.mint);
  const sb = o.sb != null ? +o.sb : X.ownSleepBonus(p0), out = [];
  out.push(`**${p0.nickname || p0.species_ja}（Lv${p0.level}、あと EXP ${p0.exp_to_next ?? "未登録"}、手持ちのアメ ${p0.candy ?? "未登録"}）のレベリング**`, "");
  const goals = X.goalsOf(p).filter((t) => t <= X.LV_CAP);
  if (!goals.length) { out.push("Lv70 に届いているので、レベリングの計算はない"); process.stdout.write(out.join("\n") + "\n"); return; }
  out.push("| 到達地点 | アメだけ | ゆめのかけら（アメだけ） | 睡眠だけ | おひるね島だけ |", "|---|---|---|---|---|");
  for (const t of goals) {
    const x = X.growthPlan(G, p, t, sb);
    out.push(`| Lv${t} | ${pyIntComma(x.c.candy)}個 | ${pyIntComma(x.c.shards)} | ${num(x.s.days)}日 | ${num(Math.max(7, Math.ceil(x.nap.days * 10 - 1e-9) / 10))}日 |`);
  }
  const t = o.to ? +o.to : goals.includes(70) ? 70 : goals.at(-1);
  if (!(t > p.level)) { console.error(`--to は今の Lv${p.level} より上にする`); process.exit(2); }
  const w = { ws: +(o["sleep-weeks"] ?? 0), wn: +(o["nap-weeks"] ?? 0), sb, tickets: +(o.tickets ?? 0), pickup: !!o.pickup };
  const L = X.levelingResult(G, p, t, w);
  out.push("", `目標 Lv${t}、睡眠 ${w.ws}週（睡眠EXPボーナス ${w.sb}人）、おひるね島 ${w.wn}週（リラックスチケット ${w.tickets}枚${w.pickup ? "、ものひろいのアメあり" : ""}）${o.mint ? "、真っ白ミント" : ""}`);
  out.push("", "| 結果 | 値 |", "|---|---|", `| 到達レベル | Lv${L.level} |`, L.reached ? `| アメの残り | ${pyIntComma(L.left)}個 |` : `| アメの不足 | ${pyIntComma(L.short)}個 |`,
    `| 使うゆめのかけら | ${pyIntComma(L.shards)} |`, `| 必要なリソース：アメだけ | ${pyIntComma(L.candyOnly)}個 |`, `| 必要なリソース：睡眠だけ | ${num(L.sleepDays)}日 |`,
    `| 必要なリソース：おひるね島だけ | ${L.napDays == null ? "—" : `${num(L.napDays)}日`} |`);
  if (p0.candy == null) out.push("", "※手持ちのアメが未登録なので 0 個として計算した");
  process.stdout.write(out.join("\n") + "\n");
}

function uc7() {
  // 系統は、種族名（日本語。系統のどの姿でもよい）か、個体の指定（id、ニックネーム）で選ぶ
  const FMd = X.familyModel(data, R), spx = FMd.byJa[pos[0]];
  const fam = spx ? FMd.famOfKey(spx.name) : FMd.famOf(record(pos[0])), fi = FMd.famInfo(fam), list = data.db.pokemon.filter((q) => FMd.famOf(q) === fam);
  if (!list.length) throw new Error(`${fi.root?.name_ja ?? pos[0]}の系統の個体がボックスにいない`);
  const ev = FMd.candEvo(fi, list);
  const evo = o.evolve == null || o.evolve === "final" ? ev.def : o.evolve;
  const c = { ...X.CAND_DEF, lv: o.lv ? +o.lv : 70, silver: !o["no-silver"], gold: !!o.gold, sleep: sleptOf(), hb: +(o.hb ?? 0),
    aw: o.awake ? +o.awake : null, sl: o.sleep ? +o.sleep : null, evo };
  const band = o.band ?? "aw";
  const fit = (q) => ev.fits(q, evo), others = list.filter((q) => !fit(q));
  const items = list.filter(fit).map((q) => ({ p: q, to: ev.to(q, evo), r: X.candDay(ctx(), q, ev.to(q, evo), c, env()) }));
  const T = evo === X.EVO_NOW ? (FMd.byJa[ev.def] ? ev.def : fi.root?.name_ja) : evo, sp = FMd.byJa[T] ?? fi.root;
  const ings = ["ing1", "ing2", "ing3"].map((k) => sp?.[k]?.name).filter((n) => n && n !== "unknown");
  const cols = [["b", "きのみ"], ...ings.map((k) => [k, U.INGREDIENT_JA[k] ?? k]), ["s", "スキル"]];
  const spec = sp?.specialty === "Berries" ? "b" : sp?.specialty === "Skills" ? "s" : ings[0] ?? "b";
  const lensArg = o.lens && o.lens !== true ? (Object.entries(U.INGREDIENT_JA).find(([, v]) => v === o.lens)?.[0] ?? o.lens) : null;
  const lens = lensArg ?? spec;
  const ok = items.filter((x) => x.r.h).sort((a, b) => X.bandVal(b.r.h[band], lens) - X.bandVal(a.r.h[band], lens)), bad = items.filter((x) => !x.r.h);
  const out = [];
  const bandL = { aw: "起床中", sl: "睡眠中", day: "1日" }[band];
  out.push(`**${fi.root?.name_ja ?? "系統"}のレギュラー選抜**`, "");
  out.push(`条件：Lv${c.lv} / 進化 ${evo === X.EVO_NOW ? "なし（今の姿で比べる）" : evo}${c.silver ? " / 銀種" : ""}${c.gold ? " / 金種" : ""}${c.sleep !== "now" ? ` / 眠った時間 ${c.sleep}h` : ""}${o.camp ? " / いいキャンプチケット" : ""}${o.sneaky ? " / 常時いつのまに育成" : ""}${o.spd ? ` / おてつだいスピードダウン ${o.spd}%` : ""}${c.hb ? ` / おてつだいボーナス ${c.hb}人` : ""} / 時間帯 ${bandL}（起床中 ${hmOf(c.aw ?? U.DEFAULTS.awake_min)}、睡眠中 ${hmOf(c.sl ?? U.DEFAULTS.sleep_min)}）`);
  out.push(`視点：${cols.find(([k]) => k === lens)?.[1] ?? lens}`, "");
  out.push(`| 順位 | 個体 | ${cols.map(([, l]) => l).join(" | ")} |`, `|---|---|${cols.map(() => "---|").join("")}`);
  ok.forEach((x, i) => {
    const h = x.r.h[band], nm = `${x.p.nickname || x.p.species_ja}${x.p.status === "candidate" ? "" : " ★"}（${x.to} Lv${Math.max(c.lv, x.p.level)}、${x.p.nature ?? "せいかく未登録"}）`;
    out.push(`| ${i + 1} | ${nm} | ${cols.map(([k]) => num(X.bandVal(h, k), k === "s" ? 2 : 1)).join(" | ")} |`);
  });
  if (bad.length) out.push("", `計算できない：${bad.map((x) => `${x.p.nickname || x.p.species_ja}（${x.r.why}）`).join("、")}`);
  if (others.length) out.push("", `ほかの種族（${T} にたどり着けない）：${others.map((q) => q.nickname || q.species_ja).join("、")}`);
  out.push("", "※★はレギュラー。今の Lv の方が高い子は今の Lv で計算する。値は期待値");
  process.stdout.write(out.join("\n") + "\n");
}

async function js() {
  const fn = new (Object.getPrototypeOf(async () => {}).constructor)("data", "U", "G", "R", "B", "D", "X", pos.join(" "));
  const r = await fn(data, { ...U, ...U.withTeam(TEAM) }, G, R, B, { ...D, ...D.withTeam(TEAM) }, X); // U と D はチームの条件を既定にしたもの（ページと同じ）
  if (r !== undefined) process.stdout.write((typeof r === "string" ? r : JSON.stringify(r, null, 1)) + "\n");
}

const cmds = { uc1, "uc1-dist": uc1Dist, "uc1-box": uc1Box, screen, uc3, boost, "uc5-data": uc5Data, uc5, uc7, js };
if (!cmds[cmd]) {
  process.stderr.write(`使い方: node scripts/pokesleep.mjs ${Object.keys(cmds).join("|")} ...（ファイルの先頭の説明を参照）\n`);
  process.exit(2);
}
try { await cmds[cmd](); } catch (e) { fail(e); }
