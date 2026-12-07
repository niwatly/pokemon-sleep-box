// 食材活用のエースの行と札（2026-11-29 backlog 33 段 10 の指摘 11〜13）。
//  11：写しに無い育成候補をエースにしたとき、表示名が同じボックスの個体と札（world の byKey、keyOf）がぶつからない
//  12：エースの行を作る条件（ミント、たね、進化、眠った時間）を変えたら、入れ物の鍵（uc5CondKey）が変わる。今の Lv でも既定と違えば行を作る
//  13：今の Lv で開いた育成候補のエースの Lv が null にならない
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as D from "../calc/js/uc5data.js";

const root = new URL("../", import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const text = (f) => readFileSync(new URL(f, root), "utf8");

// calc/js/uc5/*.js は UMD。ブラウザと同じく 1 つの文脈に順に読む
const win = {}; win.window = win; vm.createContext(win);
for (const x of ["team", "meal", "rank", "world"]) vm.runInContext(text(`calc/js/uc5/${x}.js`), win, { filename: `${x}.js` });
const world = win.UC5.world;

// src/box/app/50-uc5.js の頭（エースの行と名前の部品。DOM に触る所の前まで）を、ボックスの名前を差し込んで読む
const src = text("src/box/app/50-uc5.js"), head = src.slice(0, src.indexOf("// 食材活用の CSS と JS"));
const box = (env) => new Function(...Object.keys(env), head + "\nreturn { setD5: (x) => { D5 = x; }, setUC5: (x) => { UC5 = x; }, uc5AceRows, uc5CondKey, uc5NowCustom, uc5AceName };")(...Object.values(env));

const db = read("test/fixtures/db/my-pokemon.json");
const ds0 = D.buildDS({ db, species: read("test/fixtures/db/species.json"), evolution: read("test/fixtures/db/evolution.json"), dex: read("calc/js/uc5-dex.json") });

test("11：育成候補のエースと、表示名が同じボックスの個体の札がぶつからない", () => {
  const cand = db.pokemon.find((p) => p.status === "candidate" && p.nickname === "ろちり");
  const twin = ds0.members.find((m) => m.individual === "ろちり");
  assert.ok(cand && twin, "控えに、同じ名前の育成候補とボックスの個体がいる");
  const { uc5AceName } = box({});
  const nm = uc5AceName({ id: cand.id, name: "ろちり" }, ds0.members);
  assert.equal(nm, `ろちり（${cand.id}）`, "写しの表示名と重なれば「名前（id）」");
  assert.equal(uc5AceName({ id: cand.id, name: "だれでもない名前" }, ds0.members), "だれでもない名前");
  // 名前がぶつかったままでも、札は id なので別々になる
  for (const name of [nm, "ろちり"]) {
    const ds = structuredClone(ds0);
    for (const k of ["members", "rates", "helps"]) ds[k] = ds[k].concat(ds[k].filter((x) => x.id === twin.id).map((x) => ({ ...x, id: cand.id, ...(k === "members" ? { individual: name } : {}) })));
    for (const camp of [true, false]) {
      const w = world.build(ds, [], camp);
      const a = w.keyOf.get(twin.id), b = w.keyOf.get(cand.id);
      assert.notEqual(a, b);
      assert.equal(w.byKey.get(a).id, twin.id);
      assert.equal(w.byKey.get(b).id, cand.id);
      assert.equal(w.byKey.size, w.box.length + w.dex.length, "札が 1 体に 1 つ");
    }
  }
});

test("11：キャンチケを替えても、ボックスの個体の札は同じ", () => {
  const W = world.buildAll(ds0, []);
  for (const m of W[true].box) assert.equal(W[true].keyOf.get(m.id), W[false].keyOf.get(m.id));
});

// cond と loadInd と食材活用の計算（D5）の代わり
const ID = "p001", CAND = "c001";
const mk = (SPD = 1) => {
  const st = {};
  const cond = (id) => (st[id] ??= { lv: null, silver: false, gold: false, fevo: false, mint: false, evo: null, slept: "now" });
  const calls = [];
  const loadInd = (id, lv) => { calls.push([id, lv]); return [{ level: lv ?? 25, ingredients: [] }, { record: { species_ja: "ピカチュウ", verified: true, specialty: "きのみ" } }]; };
  const env = { cond, loadInd, data: { species: { species: [] }, evolution: {}, db: { pokemon: [{ id: CAND, nickname: "こうほ" }] } }, U: { INGREDIENT_JA: {} }, esc: (s) => s, IMG: null, IV: "t", SPD };
  const b = box(env);
  b.setUC5({ ok: new Set([ID]), why: new Map([[CAND, "育成検討中"]]) });
  b.setD5({ analyze: () => ({ hph: 1, type: "electric", species: "pikachu", rate: {} }), pattern: () => "", opened: () => [] });
  return { ...b, cond, calls };
};

test("12：エースの行を作る条件を変えたら、入れ物の鍵が変わる（今の Lv でも目標レベルでも）", () => {
  const b = mk();
  const flip = (k, v) => { const c = b.cond(ID), save = c[k], k0 = b.uc5CondKey(ID); c[k] = v; const k1 = b.uc5CondKey(ID); c[k] = save; return k0 !== k1; };
  for (const [k, v] of [["mint", true], ["silver", true], ["gold", true], ["fevo", true], ["slept", "500"]]) assert.ok(flip(k, v), `今の Lv：${k}`);
  b.cond(ID).lv = 60;
  for (const [k, v] of [["mint", true], ["silver", true], ["gold", true], ["fevo", true], ["slept", "500"]]) assert.ok(flip(k, v), `Lv60：${k}`);
  assert.ok(!flip("evo", "ライチュウ"), "進化ブーストがオフなら進化先は効かない");
  b.cond(ID).fevo = true; assert.ok(flip("evo", "ライチュウ"), "Lv60：進化ブーストのオンで進化先");
});

test("周 9：おてつだいスピードダウンを替えたら、入れ物の鍵が変わる（開き直して写しの回数を割り直す）", () => {
  assert.notEqual(mk(1).uc5CondKey(ID), mk(1.15).uc5CondKey(ID));
  const a = mk(1), b = mk(1.35); a.cond(ID).lv = 60; b.cond(ID).lv = 60;
  assert.notEqual(a.uc5CondKey(ID), b.uc5CondKey(ID));
});

test("12：今の Lv でも、既定と違う条件があればエースの行を作る", () => {
  const b = mk();
  assert.equal(b.uc5AceRows(ID), null, "既定なら写しの行のまま");
  for (const [k, v] of [["mint", true], ["silver", true], ["gold", true], ["fevo", true], ["slept", "500"]]) {
    const c = b.cond(ID), save = c[k]; c[k] = v;
    const r = b.uc5AceRows(ID);
    assert.ok(r, k); assert.equal(r.lv, null, "今の Lv なので育成後の Lv の印は出さない");
    c[k] = save;
  }
});

test("13：今の Lv で開いた育成候補のエースの Lv は個体の Lv（null にならない）", () => {
  const b = mk();
  const r = b.uc5AceRows(CAND);
  assert.ok(r);
  for (const m of r.members) assert.equal(m.level, 25);
  b.cond(CAND).lv = 60;
  for (const m of b.uc5AceRows(CAND).members) assert.equal(m.level, 60);
});
