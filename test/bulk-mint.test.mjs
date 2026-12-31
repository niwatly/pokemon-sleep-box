// 一括更新で、真っ白ミントを使った個体（固定したデータの ろもぽ。画面のせいかくの名前は元のまま）を読んだときの振り分けと、更新のダイアログの見え方。
//   node --test test/bulk-mint.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const dist = mkdtempSync(join(tmpdir(), "bulk-mint-"));
test.after(() => rmSync(dist, { recursive: true, force: true }));
const box = JSON.parse(readFileSync(join(REPO, "test/fixtures/db/my-pokemon.json"), "utf8")).pokemon.find((p) => p.nickname === "ろもぽ");
const read = JSON.parse(readFileSync(join(REPO, "test/fixtures/bulk-all.json"), "utf8"));
// ろもぽの上と下の画面だけを、サブスキルがボックスと同じ個体として読んだことにする。last は最後の枠の名前を替えるとき
const screens = (last = null) => {
  const s = structuredClone(read.screens.filter((x) => x.nickname === "ろもぽ"));
  const names = box.subskills.map((x) => x.name); if (last) names[4] = last;
  s.find((x) => x.nature).subskills = names.map((name) => ({ lock_level: null, name }));
  return s;
};

async function withBulk(bulkScreens, f) {
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const p = await (await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" })).newPage();
    const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };
    const errors = await openApp(p, { id: "bulk-mint", title: "真っ白ミント", user, db: { docs: {} }, sample: { images: true }, bulk: { screens: bulkScreens, seconds: 1 } }, { distRoot: dist + "/", size: { width: 390, height: 844 } });
    await p.goto("https://app.test/"); await waitIdle(p, 60000);
    await p.click("#gear"); await p.click('#cmenu [data-act="bulk"]'); await p.waitForSelector("#bulk .vals");
    await f(p);
    assert.deepEqual([...new Set(errors)], [], "コンソールとページのエラー");
  } finally { await browser.close(); }
}

test("build：固定したデータ", () => {
  assert.equal(box.mint_used, true);
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, SLEEPBOX_IMG: process.env.SLEEPBOX_IMG || "fake", DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: dist } });
  assert.equal(r.status, 0, r.stderr);
});

test("値が合えば「似ている個体」の確認を挟まない", { timeout: 120000 }, async () => {
  await withBulk(screens(), async (p) => { assert.equal(await p.locator("#bulk .bu-rk").count(), 0); });
});

test("更新のダイアログは、更新した後も「真っ白ミント使用済み」のまま", { timeout: 120000 }, async () => {
  // サブスキルを 1 枠だけ変えて、確認の行に入れる
  await withBulk(screens("げんき回復ボーナス"), async (p) => {
    await p.click("#bulk .bu-rk .sli-main"); await p.waitForSelector("#bulk .cdlg.bu-pv");
    const nat = (c) => p.locator(`#bulk .${c} .inat`).textContent();
    assert.match(await nat("bu-cv"), /真っ白ミント使用済み/);
    assert.equal(await nat("bu-cv"), await nat("bu-cb"));
  });
});
