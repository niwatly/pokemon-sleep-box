// 99.9 %ile が出たときの光と星（src/box/app/23-kira.js）。
//   node --test test/kira.test.mjs
//  初めての枠は画面いっぱい、2 回目からは輪の周りだけ。順位が出たときだけ出し、枠を押すと消え、終われば外れる。動きを減らす設定では出さない
// 入力は固定したデータの控え（test/fixtures/db。p004 はきのみの枠が 99.9 %ile、p001 は 99.9 の枠が無い）。撮影は動きを減らす設定なので、場面は足さない
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "box-kira-")), dist = join(out, "dist");
test.after(() => rmSync(out, { recursive: true, force: true }));
const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };

test("99.9 %ile が出たときだけ光と星が出て、2 回目からは小さく、終われば外れる", { timeout: 180000 }, async () => {
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: dist } });
  assert.equal(r.status, 0, r.stderr);
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const p = await (await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 })).newPage();
    const errors = await openApp(p, { id: "kira", title: "光と星", user, db: { docs: {} }, sample: false }, { distRoot: dist + "/", size: { width: 390, height: 720 } });
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.goto("https://app.test/"); await waitIdle(p, 30000);
    const watch = () => p.evaluate(() => { window.__kira = []; window.__kiraOb?.disconnect(); window.__kiraOb = new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.className === "ks") window.__kira.push(n); }); window.__kiraOb.observe(document.body, { childList: true, subtree: true }); });
    const open = (id) => p.evaluate((x) => document.querySelector(`#list .tile[data-id="${x}"]`).click(), id);
    const stars = async (id) => { await watch(); await open(id); await waitIdle(p, 30000); await p.waitForTimeout(1500); return p.evaluate(() => window.__kira.length); };
    const gone = () => p.waitForFunction(() => !document.querySelector(".kira"), null, { timeout: 5000 });

    assert.equal(await stars("p004"), 54, "初めての枠は画面いっぱい"); await gone();
    assert.equal(await stars("p001"), 0, "99.9 が無い個体では出ない");
    assert.equal(await stars("p004"), 14, "2 回目からは輪の周りだけ"); await gone();
    await p.reload(); await waitIdle(p, 30000); await stars("p001");
    assert.equal(await stars("p004"), 14, "開き直しても、見た枠を覚えている"); await gone();
    // 出ている途中で枠を押すと消え、枠はそのまま開く
    await open("p001"); await waitIdle(p, 30000); await open("p004");
    await p.waitForSelector(".kira", { state: "attached", timeout: 10000 });
    await p.evaluate(() => document.querySelector('#detail .yv[data-det="b"]').click()); await p.waitForTimeout(400);
    assert.deepEqual(await p.evaluate(() => [document.querySelectorAll(".kira").length, document.querySelector('#detail .yv[data-det="b"]').getAttribute("aria-expanded")]), [0, "true"]);
    await p.evaluate(() => document.querySelector('#detail .yv[data-det="b"]').click());
    // 時間帯を替えると前の時間帯の光は消え、作業の画面を開いても消える
    const play = async () => { await open("p001"); await waitIdle(p, 30000); await open("p004"); await p.waitForSelector(".kira", { state: "attached", timeout: 10000 }); };
    await play(); assert.equal(await p.evaluate(() => [".cmenu", ".kira"].map((c) => { const e = document.createElement("i"); e.className = c.slice(1); document.getElementById("app-root").append(e); const z = +getComputedStyle(e).zIndex; e.remove(); return z; }).reduce((m, k) => m > k)), true, "メニューより下に重ねる");
    await p.evaluate(() => document.querySelector("[data-act='license']") ? 0 : document.querySelector(".topbar .gear").click());
    await p.evaluate(() => document.querySelector("[data-act='license']").click());
    assert.equal(await p.evaluate(() => document.querySelectorAll(".kira").length), 0, "作業の画面を開くと消える");
    await p.evaluate(() => document.querySelector(".whead button").click()); await p.waitForFunction(() => !document.documentElement.dataset.work);
    await play(); await p.evaluate(() => document.querySelector('#detail [data-band="sl"]').click()); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => document.querySelectorAll('.kira[data-band-on="aw"]').length), 0, "時間帯を替えると消える");
    await p.evaluate(() => document.querySelector('#detail [data-band="aw"]').click()); await gone();
    // 始まる前に送っても、止まってから出る
    await open("p001"); await waitIdle(p, 30000); await watch(); await open("p004");
    await p.waitForFunction(() => document.querySelector("#detail .yv.top")); await p.evaluate(() => dispatchEvent(new Event("scroll")));
    await p.waitForFunction(() => window.__kira.length === 14, null, { timeout: 5000 }); await gone();
    // 動きを減らす設定
    await p.emulateMedia({ reducedMotion: "reduce" }); await stars("p001");
    assert.equal(await stars("p004"), 0, "動きを減らす設定では出ない");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
