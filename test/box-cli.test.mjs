// チャットのコマンド（scripts/pokesleep.mjs の uc1-box、uc3、uc7、--pending）が、画面と同じ部品（calc/js/box.js）で計算するかの試し：node --test test/box-cli.test.mjs
//  コマンドの数は、同じ固定データで box.js を直に呼んだ値と、表示の丸め（小数 1 桁）で一致する
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as X from "../calc/js/box.js";
import * as G from "../calc/js/growth.js";

const root = new URL("../", import.meta.url).pathname;
const DATA = "test/fixtures/db";
const run = (...a) => execFileSync("node", ["scripts/pokesleep.mjs", ...a, "--data", DATA], { cwd: root, encoding: "utf8" });
const db = JSON.parse(readFileSync(join(root, DATA, "my-pokemon.json"), "utf8"));
const p005 = db.pokemon.find((p) => p.id === "p005");
const row = (out, name) => out.split("\n").find((l) => l.startsWith(`| ${name} |`))?.split("|").slice(2, -1).map((s) => s.trim());

test("uc1-box は起床中、睡眠中、1日 の産量の表を出す", () => {
  const out = run("uc1-box", "p005");
  for (const name of ["きのみ", "きのみのエナジー", "食材（合計）", "おてつだいの回数"]) {
    const r = row(out, name);
    assert.equal(r?.length, 3, name);
    assert.ok(r.every((v) => Number.isFinite(+v.replace(/,/g, ""))), `${name}：${r}`);
  }
});

test("uc3 は box.js の levelingResult と同じ到達レベルとアメの残りを出す", () => {
  const p = X.levelingRecord(p005, false), L = X.levelingResult(G, p, 70, { ws: 2, wn: 0, sb: X.ownSleepBonus(p005), tickets: 0, pickup: false });
  const out = run("uc3", "p005", "--to", "70", "--sleep-weeks", "2");
  assert.deepEqual(row(out, "到達レベル"), [`Lv${L.level}`]);
  const key = L.reached ? "アメの残り" : "アメの不足";
  assert.deepEqual(row(out, key), [`${(L.reached ? L.left : L.short).toLocaleString("en-US")}個`]);
});

test("uc3 は今の Lv 以下の目標を断る", () => {
  const r = spawnSync("node", ["scripts/pokesleep.mjs", "uc3", "p005", "--to", String(p005.level), "--data", DATA], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 2);
});

test("--fav（好きなきのみ）は、きのみのエナジーだけを 2 倍にする", () => {
  const n = (out, k) => row(out, k).map((v) => +v.replace(/,/g, "")), a = run("uc1-box", "p005"), b = run("uc1-box", "p005", "--fav"); // p005 のスキルはエナジーを出さない
  n(b, "きのみのエナジー").forEach((v, i) => assert.ok(Math.abs(v - 2 * n(a, "きのみのエナジー")[i]) <= 1, `${v}`));
  for (const k of ["きのみ", "食材（合計）", "おてつだいの回数"]) assert.deepEqual(n(b, k), n(a, k));
  assert.match(b, /条件：.*好きなきのみ/);
});

test("uc7 は系統の個体を順位の表に並べる", () => {
  const out = run("uc7", "p005");
  assert.match(out, /レギュラー選抜/);
  assert.ok(row(out, "1"), out);
});

test("--pending は反映待ちの束を重ねてから計算する", () => {
  const dir = mkdtempSync(join(tmpdir(), "pend-"));
  const lv = p005.level - 5;
  writeFileSync(join(dir, "a.json"), JSON.stringify({ id: "20261129T000000-aaaa", created_at: "2026-11-29T00:00:00Z", file: X.WB_FILE, ops: [{ op: "set", at: ["pokemon", { id: "p005" }, "level"], from: p005.level, to: lv }] }));
  const r = spawnSync("node", ["scripts/pokesleep.mjs", "uc1-box", "p005", "--data", DATA, "--pending", dir], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /反映待ちの束 1 個/);
  assert.match(r.stdout, new RegExp(`Lv${lv}`));
});

test("--cond は相談の文書の conditions を引数に読み替え、書いた引数が勝つ", () => {
  const dir = mkdtempSync(join(tmpdir(), "cond-")), f = join(dir, "c.json");
  writeFileSync(f, JSON.stringify({ calcLevel: 70, evoBoost: true, evolve: null, silverSeed: true, goldSeed: false, mint: false, slept: 2000, helpBonus: 2, camp: true, sneaky: false, favBerry: true, speedDown: 1.15, work: { awakeMin: 900, sleepMin: 480 }, band: "aw" }));
  assert.equal(run("uc1-box", "p005", "--cond", f), run("uc1-box", "p005", "--lv", "70", "--evolve", "final", "--silver", "--slept", "2000", "--hb", "2", "--camp", "--fav", "--spd", "15", "--awake", "900", "--sleep", "480"));
  assert.match(run("uc1-box", "p005", "--cond", f, "--hb", "1"), /おてつだいボーナス 1人/);
  assert.match(run("uc7", "p005", "--cond", f), /眠った時間 2000h \/ いいキャンプチケット \/ おてつだいスピードダウン 15%/);
});

test("boost は計画が無いと作り方を案内して止まる", () => {
  const r = spawnSync("node", ["scripts/pokesleep.mjs", "boost", "--data", DATA], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /boost-plan\.json/);
});
