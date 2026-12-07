// ボックスの一覧の受け口と削除待ち（2026-11-29 backlog 33 の段 10、指摘 3・4）。
//   node --test test/box-guards.test.mjs
//  - 図鑑の押せないタイル（.tile.off）を押しても、おてつだいの面へ移らない（70-actions.js の一覧の受け口は個体のタイルだけ）
//  - ボックスの最後の 1 体を外しても、削除待ちのタイルが一覧に残り、取り消せる（10-list.js の空の画面）
// 入力は固定したデータの控え（test/fixtures/db）と、その 1 体だけにした DB（試験の中で作る）。撮影の場面は足さない
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const FIX = join(REPO, "test/fixtures/db");
const out = mkdtempSync(join(tmpdir(), "box-guards-"));
const one = join(out, "db-one"), distOne = join(out, "dist-one"), distFix = join(out, "dist-fix");
const node = (args, env = {}) => spawnSync(process.execPath, args, { cwd: REPO, encoding: "utf8", env: { ...process.env, ...env } });
test.after(() => rmSync(out, { recursive: true, force: true }));

const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };
async function withPage(dist, f) {
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const ctx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    const scene = { id: "box-guards", title: "一覧の受け口", user, db: { docs: {} }, sample: false };
    const errors = await openApp(p, scene, { distRoot: dist + "/", size: { width: 390, height: 720 } });
    await p.goto("https://app.test/");
    await waitIdle(p, 30000);
    await f(p, () => waitIdle(p, 30000));
    assert.deepEqual([...new Set(errors)], [], "コンソールとページのエラー");
  } finally { await browser.close(); }
}

test("build：固定したデータと、1 体だけの DB", () => {
  let r = node(["scripts/build.mjs"], { DATA_DIR: FIX, DIST_DIR: distFix });
  assert.equal(r.status, 0, r.stderr);
  // 1 体だけの DB：個体は p001 だけ。ほかのファイルは控えへの symlink
  mkdirSync(one);
  for (const f of readdirSync(FIX)) if (f !== "my-pokemon.json") symlinkSync(join(FIX, f), join(one, f));
  const db = JSON.parse(readFileSync(join(FIX, "my-pokemon.json"), "utf8"));
  writeFileSync(join(one, "my-pokemon.json"), JSON.stringify({ ...db, pokemon: db.pokemon.filter((p) => p.id === "p001") }));
  r = node(["scripts/build.mjs"], { DATA_DIR: one, DIST_DIR: distOne });
  assert.equal(r.status, 0, r.stderr);
});

test("図鑑の押せないタイル（手持ちの無い系統）を押しても、おてつだいの面へ移らない", { timeout: 120000 }, async () => {
  await withPage(distFix, async (p, idle) => {
    const off = p.locator("#list .tile.off").first();
    assert.ok(await off.count(), "押せないタイルがある");
    await off.scrollIntoViewIfNeeded(); await off.click(); await idle();
    assert.equal(await p.evaluate(() => document.documentElement.dataset.pane ?? "list"), "list");
    assert.equal(await p.evaluate(() => document.documentElement.dataset.flow ?? null), null);
  });
});

test("ボックスの最後の 1 体を外しても、削除待ちのタイルが一覧に残り、取り消せる", { timeout: 120000 }, async () => {
  await withPage(distOne, async (p, idle) => {
    await p.locator('#list .tile[data-id="p001"]').click(); await idle();
    await p.locator('#detail [data-act="info"]').click(); await idle();
    await p.locator("#growth .info [data-cmenu]").click();
    await p.locator('#cmenu [data-cm="rel"]').click();
    await p.locator('[data-rm="yes"]').click();
    await p.locator('[data-act="unremove"]').waitFor(); await idle();
    assert.equal(await p.locator("#list .empty b").textContent(), "データなし");
    assert.equal(await p.locator('#list .tile.rmv[data-id="p001"]').count(), 1, "削除待ちのタイル");
    // 取り消すと、一覧に戻る
    await p.locator('[data-act="unremove"]').first().click(); await idle();
    await p.locator('#list .tile[data-id="p001"]:not(.rmv)').waitFor({ timeout: 10000 });
    assert.equal(await p.locator("#list .tile.rmv").count(), 0);
  });
});

test("ブラウザの長押しメニューと文字の選択を出さない（入力欄と .selectable は残す）", { timeout: 120000 }, async () => {
  await withPage(distFix, async (p) => {
    const r = await p.evaluate(() => {
      const menu = (el) => { const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
      const drag = (el) => { const e = new DragEvent("dragstart", { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
      const img = document.querySelector("#list img"), tile = document.querySelector("#list .tile");
      const sel = document.createElement("p"); sel.className = "selectable"; sel.textContent = "https://example.test/"; document.body.append(sel);
      const inp = document.createElement("input"); document.body.append(inp);
      const us = (el) => getComputedStyle(el).userSelect;
      const out = { img: !!img, imgMenu: menu(img), imgDrag: drag(img), tileMenu: menu(tile), page: us(document.documentElement), tile: us(tile),
        selMenu: menu(sel), sel: us(sel), inpMenu: menu(inp), inp: us(inp) };
      sel.remove(); inp.remove();
      return out;
    });
    assert.deepEqual(r, { img: true, imgMenu: true, imgDrag: true, tileMenu: true, page: "none", tile: "none", selMenu: false, sel: "text", inpMenu: false, inp: "text" });
  });
});
