// 表示の健全性（docs/design.md「検証」の「テスト戦略」。2026-11-21 backlog 07 の 4）：正本のデータ（npm run build が作る dist/）で主な面を開き、
//  描き終える・console にエラーが無い・区画の決まり（zones.json）に合う・横にはみ出さない・動きが残らない、を確かめる。撮って比べない（正解を持たない）。
//  npm run health:view（毎朝の書き戻しと、公開の前に回す）。基準画像と比べる表示の回帰は test/app.spec.mjs（固定したデータ）
// 面ごとに、個体を替えながら開く：
//  - 一覧、おてつだい（一覧（レギュラー）の全個体。育成候補は比較の面で計算する）
//  - 育成計画、確率分布、個体情報（個体を 12 体おきに。並びはボックスの順）
//  - 食材活用（3 体）
//  - 比較の面（図鑑の全部の系統）
import { test, expect } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openApp, waitIdle, measureAll, checkZones, runningAnimations } from "./lib/page.mjs";
import * as U from "../calc/js/uc1.js";

const distRoot = fileURLToPath(new URL("../dist/", import.meta.url));
// 正本のデータ（dist/ は npm run build がこれで作る）。ページが「計算できません」と出してよい個体を、node の計算で決める（下の calcStop）
// 個体は user/（無ければ user.example/）、ゲームのデータは data/game/
const userDir = existsSync(new URL("../user/my-pokemon.json", import.meta.url)) ? "user" : "user.example";
const rd = (f) => JSON.parse(readFileSync(new URL(`../${f === "my-pokemon.json" ? userDir : "data/game"}/${f}`, import.meta.url), "utf8"));
const data = { db: rd("my-pokemon.json"), species: rd("species.json"), evolution: rd("evolution.json") };
const SIZE = { width: 390, height: 720 };
const owner = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };
const scene = { id: "health", title: "表示の健全性", user: owner, db: { docs: {} }, sample: false };
test.describe.configure({ mode: "parallel" });

// 開いて描き終えるまで。返す値：エラーの配列
const open = async (p) => {
  const errors = await openApp(p, scene, { distRoot, size: SIZE });
  await p.goto("https://app.test/");
  await waitIdle(p, 20000);
  expect(await p.evaluate(() => document.documentElement.dataset.state), "描き終えた状態").toBe("ready");
  return errors;
};
// その個体の計算が node でも止まるなら、その文（health:calc の「理由つきで止まる」と同じ計算：おてつだいの面の uc1Report と、00-base.js の blocker）。止まらなければ null
const calcStop = (id) => {
  try { U.uc1Report(data, id); const [ind] = U.loadIndividual(data, id); const ms = ind.main_skill, vt = U.versatileTarget(ms); U.skillItems(vt ? `オールマイティー（${vt}）` : ms.name, ms.level); return null; }
  catch (e) { return String(e?.message || e); }
};
// 測った値を区画の決まりと突き合わせ、エラーと動きの残りを確かめる。fails を溜めて最後にまとめて出す（どの個体で何が外れたかを一度に見る）
//  want（個体を開いた面）：{ id, notes：「計算できません」の注記を探す入れ物, screen：測れたはずの画面（zones.json の id）, sel：描けたはずの要素 }
//  ページは描画の例外を「計算できません：…」の注記に変えるので、pageerror も console のエラーも出ない（60-render.js）。注記は、node の計算でも同じ文で止まる個体
//  （データの欠け。health:calc が一覧に出す）でだけ許し、ほかは失敗にする。注記が無ければ、その面の画面を測れて、要素があることを確かめる（2026-11-29 backlog 33 の段 10）
const settle = async (p, shots, act, fails, want) => {
  const m = await measureAll(p);
  shots.push({ act, m });
  const run = await runningAnimations(p);
  if (run.length) fails.push(`${act}：動きが残っている（${run.join("、")}）`);
  if (!want) return;
  const notes = !want.notes ? [] : await p.evaluate((sel) => [...document.querySelectorAll(`${sel} .note`)].map((e) => e.textContent.trim()).filter((t) => t.startsWith("計算できません")), want.notes);
  if (notes.length) {
    const stop = calcStop(want.id);
    for (const t of notes) if (!stop || !t.includes(stop)) fails.push(`${act}：${t}${stop ? `（node の計算は別の文で止まる：${stop}）` : "（node の計算は止まらない。描画の例外）"}`);
    return;
  }
  if (want.screen && !(m[want.screen] && !m[want.screen].error)) fails.push(`${act}：画面 ${want.screen} を測れない（zones.json の when に合わない）`);
  if (want.sel && !(await p.locator(want.sel).count())) fails.push(`${act}：${want.sel} が無い`);
};
const done = (errors, shots, fails) => {
  const zc = checkZones(scene.id, "box", SIZE, shots, { steady: false });
  // 何を測ったかを 1 行で（画面ごとに測った回数）。開けていないのに通る、を見つけるため
  const seen = {}; for (const x of shots) for (const k of Object.keys(x.m)) seen[k] = (seen[k] || 0) + 1;
  console.log(`[健全性] ${test.info().title}：${shots.length} 回測った（${Object.entries(seen).map(([k, v]) => `${k} ${v}`).join("、")}）`);
  if (zc.known.length) console.log(`[区画 今は合っていない] 健全性\n  ${[...new Set(zc.known)].join("\n  ")}`);
  expect([...new Set([...fails, ...zc.fails])], "区画の決まり、動きの残り").toEqual([]);
  expect([...new Set(errors)], "コンソールのエラー").toEqual([]);
};
// 一覧に戻る（パンくずの帯の 1 つ目の名前。履歴を積んだ面からも一覧へ）
const toList = async (p) => { const b = p.locator(".crumbs button").first(); if (await b.count() && await b.isVisible()) { await b.click(); await waitIdle(p); } };
const ids = (p) => p.evaluate(() => [...document.querySelectorAll("#list .tile[data-id]")].map((e) => e.dataset.id));
const click = async (p, sel) => { await p.locator(sel).first().click(); await waitIdle(p, 20000); };

test("一覧と、一覧の全個体のおてつだいの面", async ({ page: p }) => {
  test.setTimeout(240000);
  const errors = await open(p), shots = [], fails = [];
  await settle(p, shots, "一覧", fails, { screen: "list" });
  const all = await ids(p);
  expect(all.length, "一覧の個体の数").toBeGreaterThan(0);
  for (const id of all) {
    await click(p, `.tile[data-id="${id}"]`);
    await settle(p, shots, `おてつだい ${id}`, fails, { id, notes: "#detail", screen: "detail" });
    await toList(p);
  }
  done(errors, shots, fails);
});

// 育成計画（2026-11-23 からおてつだいの面の中）：個体を 12 体おきに開き、目標レベルの道の最初の地点を選ぶ（おてつだい結果も育成後で計算し直す）
test("育成計画の目標レベル（個体を 12 体おきに）", async ({ page: p }) => {
  test.setTimeout(180000);
  const errors = await open(p), shots = [], fails = [];
  const all = await ids(p);
  for (const id of all.filter((_, i) => i % 12 === 0)) {
    await click(p, `.tile[data-id="${id}"]`);
    if (await p.locator('#detail [data-clv]:not([data-clv=""]):not(:disabled)').count()) await click(p, '#detail [data-clv]:not([data-clv=""]):not(:disabled)'); // 計算レベル（2026-11-28 から条件の区切りのボタン）
    await settle(p, shots, `育成計画 ${id}`, fails, { id, notes: "#detail", screen: "detail" });
    await toList(p);
  }
  done(errors, shots, fails);
});

for (const [what, act, want] of [["確率分布", "skill", { screen: "skill" }], ["個体情報", "info", { sel: "#growth .irw" }]]) { // 育成計画は 2026-11-23 からおてつだいの面の中（下の「育成計画の目標レベル」）
  test(`${what}（個体を 12 体おきに）`, async ({ page: p }) => {
    test.setTimeout(180000);
    const errors = await open(p), shots = [], fails = [];
    const all = await ids(p);
    for (const id of all.filter((_, i) => i % 12 === 0)) {
      await click(p, `.tile[data-id="${id}"]`);
      if (act === "skill") await click(p, `#detail [data-det="s"]`); // 確率分布の入口はスキルの詳細の中（2026-11-28）
      await click(p, `#detail [data-act="${act}"]`);
      await settle(p, shots, `${what} ${id}`, fails, { id, notes: "#growth", ...want });
      await toList(p);
    }
    done(errors, shots, fails);
  });
}

test("食材活用（3 体）", async ({ page: p }) => {
  test.setTimeout(180000);
  const errors = await open(p), shots = [], fails = [];
  const all = await ids(p);
  for (const id of [all[0], all[Math.floor(all.length / 2)], all.at(-1)]) {
    await click(p, `.tile[data-id="${id}"]`);
    await click(p, `#detail [data-det="i"]`); // 食材活用の入口は食材の詳細の中（2026-11-28）
    await click(p, `#detail [data-act="uc5"]`);
    await p.waitForSelector(".uc5[data-ready]", { timeout: 20000 });
    await waitIdle(p);
    await settle(p, shots, `食材活用 ${id}`, fails, { id, notes: "#growth", screen: "uc5" });
    await toList(p);
  }
  done(errors, shots, fails);
});

test("図鑑と、全部の系統の比較の面", async ({ page: p }) => {
  test.setTimeout(300000);
  const errors = await open(p), shots = [], fails = [];
  await settle(p, shots, "図鑑", fails, { screen: "list" });
  const tiles = await p.evaluate(() => [...document.querySelectorAll("#list .ftile")].map((e) => [e.dataset.fam, e.dataset.fto ?? null]));
  expect(tiles.length, "図鑑の系統の数").toBeGreaterThan(0);
  for (const [fam, to] of tiles) {
    const sel = `#list .ftile[data-fam="${fam}"]${to == null ? ":not([data-fto])" : `[data-fto="${to}"]`}`;
    await click(p, sel);
    await settle(p, shots, `比較の面 ${fam}${to ? `→${to}` : ""}`, fails, { screen: "cand" });
    await toList(p);
  }
  done(errors, shots, fails);
});
