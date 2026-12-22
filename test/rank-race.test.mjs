// 順位の計算の途中で条件を変えても、古い条件の結果が混ざって残らない（22-rating.js の rankRun）。
//   node --test test/rank-race.test.mjs
//  確率分布の面の稼働時間は、指を動かす間 cond の稼働時間を書き換え、順位の計算し直しは 120ms 待つ。
//  5 時間で計算を始めさせ、その計算が回る間に動かし続け、離れてから 5 時間へ戻す。静かに 5 時間にした順位と同じかを見る
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "rank-race-")), dist = join(out, "dist");
test.after(() => rmSync(out, { recursive: true, force: true }));
const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };

async function ranks(move) {
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const p = await (await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" })).newPage();
    await openApp(p, { id: "rank-race", title: "順位の計算の途中", user, db: { docs: {} }, sample: false }, { distRoot: dist + "/", size: { width: 390, height: 720 } });
    await p.goto("https://app.test/"); await waitIdle(p, 30000);
    await p.click('.tile[data-id="p001"]'); await waitIdle(p, 60000);
    await p.click('#detail [data-det="s"]'); await waitIdle(p, 60000);
    await p.click("#detail .yside .drill"); await waitIdle(p, 60000);
    await p.evaluate(async (move) => {
      const r = document.querySelector("#growth input.dsl"), wait = (ms) => new Promise((f) => setTimeout(f, ms));
      const set = (v) => { r.value = String(v); r.dispatchEvent(new Event("input", { bubbles: true })); };
      set(300); await wait(150);
      if (!move) return;
      for (let i = 0; i < 20; i++) { set(i % 2 ? 120 : 1020); await wait(15); }
      await wait(800); set(300);
    }, move);
    await p.waitForTimeout(400); await waitIdle(p, 60000);
    return await p.evaluate(() => [...document.querySelectorAll("#detail .yrk .odds")].map((e) => e.textContent));
  } finally { await browser.close(); }
}

test("計算の途中で稼働時間を動かして戻した順位は、静かにその稼働時間にした順位と同じ", { timeout: 240000 }, async () => {
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: dist } });
  assert.equal(r.status, 0, r.stderr);
  const calm = await ranks(false);
  assert.equal(calm.length, 3, "3 枠の順位が出ている");
  assert.deepEqual(await ranks(true), calm);
});
