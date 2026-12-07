// 空のボックスから始められる（2026-11-29 backlog 33 の段 9。fork した人は個体が 0 体の DB から始める。docs/fork.md）。
//   node --test test/empty-box.test.mjs
// 入力は test/fixtures/db-empty（個体が 0 体。種族・進化・出さない料理は test/fixtures/db への symlink）。
//  - build が止まらず、食材活用の写し（UC5ORDER、UC5SK）も空で作る
//  - ロジックの健全性（scripts/health-calc.mjs）が 0 体で止まらない
//  - ページ（表示の健全性 health:view 相当）：開いて ready になり、エラーが無く、空の画面（データなし）のボックス更新と、歯車のメニューの 2 つの作業の画面を開ける
// 撮影の場面は足さない（基準画像を持たない。test/lib/page.mjs の偽の閲覧画面で開くだけ）
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const EMPTY = join(REPO, "test/fixtures/db-empty");
const out = mkdtempSync(join(tmpdir(), "empty-box-"));
const dist = join(out, "dist");
const node = (args, env = {}) => spawnSync(process.execPath, args, { cwd: REPO, encoding: "utf8", env: { ...process.env, ...env } });

test.after(() => rmSync(out, { recursive: true, force: true }));

test("空の DB：控えの個体は 0 体", () => {
  const db = JSON.parse(readFileSync(join(EMPTY, "my-pokemon.json"), "utf8"));
  assert.deepEqual(db.pokemon, []);
});

test("空の DB：build が止まらず、dist を作り終える", () => {
  const r = node(["scripts/build.mjs"], { DATA_DIR: EMPTY, DIST_DIR: dist });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(dist, "box/index.html")));
  assert.deepEqual(JSON.parse(readFileSync(join(dist, "box/data/my-pokemon.json"), "utf8")).pokemon, []);
  assert.match(readFileSync(join(dist, "box/uc5/kit/img.js"), "utf8"), /window\.UC5ORDER = \[\];/);
});

test("空の DB：ロジックの健全性が 0 体で止まらない", () => {
  const r = node(["scripts/health-calc.mjs", "--data", EMPTY, "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.individuals, 0);
  assert.deepEqual(j.fails, []);
});

test("空の DB：チャットの食材活用の写し（pokesleep.mjs uc5-data）が 0 体で止まらない", () => {
  const f = join(out, "uc5-data.js");
  let r = node(["scripts/pokesleep.mjs", "uc5-data", "--data", EMPTY, "--write", "--out", f]);
  assert.equal(r.status, 0, r.stderr);
  r = node(["scripts/pokesleep.mjs", "uc5-data", "--data", EMPTY, "--check", "--out", f]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

test("空の DB：ページが起動し、空の画面からボックス更新、歯車からボックス更新とバックアップを開ける", { timeout: 120000 }, async () => {
  assert.ok(existsSync(join(dist, "box/index.html")), "前の試験の build");
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const ctx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    const scene = { id: "empty-box", title: "空のボックス", user: { id: "u_owner", isOwner: true, canEdit: true, canWrite: true }, db: { docs: {} }, sample: false };
    const errors = await openApp(p, scene, { distRoot: dist + "/", size: { width: 390, height: 720 } });
    const pageErrors = [];
    p.on("pageerror", (e) => pageErrors.push(String(e)));
    await p.goto("https://app.test/");
    await waitIdle(p, 20000);
    const state = () => p.evaluate(() => document.documentElement.dataset.state);
    assert.equal(await state(), "ready");
    assert.equal(await p.locator("#list .tile[data-id]").count(), 0, "自分の個体は 0 体");
    // 一覧は空の画面（データなし）。図鑑のタブも持たず、入口は「ボックス更新」だけ（src/box/app/10-list.js）
    assert.equal(await p.locator("#list .empty b").textContent(), "データなし");
    await p.locator('#list .empty [data-act="bulk"]').click();
    await waitIdle(p, 20000);
    assert.equal(await p.evaluate(() => document.documentElement.dataset.work ?? null), "bulk", "空の画面からボックス更新");
    await p.locator(".endb").click();
    await waitIdle(p, 20000);
    // 歯車のメニューから、作業の画面を開いて閉じる
    for (const act of ["bulk", "backup"]) {
      await p.locator("#gear").click();
      await p.locator(`.cmenu [data-act="${act}"]`).click();
      await waitIdle(p, 20000);
      assert.equal(await p.evaluate(() => document.documentElement.dataset.work ?? null), act, `作業の画面 ${act}`);
      await p.locator(".endb").click();
      await waitIdle(p, 20000);
    }
    assert.deepEqual([...new Set([...errors, ...pageErrors])], [], "コンソールとページのエラー");
  } finally { await browser.close(); }
});
