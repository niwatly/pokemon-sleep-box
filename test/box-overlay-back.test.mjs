// ボックスの重なりと端末の「戻る」（デザインシステムの「重なりと戻る」。src/lib/overlay-back.js）。
//   node --test test/box-overlay-back.test.mjs
//  開いている重なり（歯車と「⋮」のメニュー、説明の吹き出し、dropdown chip の選ぶ画面、ボックスから外す確認）は、「戻る」で
//  それだけが閉じ、面（html[data-pane]）は動かない（iOS では印を積まず、スワイプは前の面へ戻って重なりも閉じる）。重なりが無ければ「戻る」は前の面へ。メニューの項目から開いた作業の画面は「戻る」で閉じる
// 入力は固定したデータの控え（test/fixtures/db）。撮影の場面は足さない（絵は変わらない）
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "box-ovback-")), dist = join(out, "dist");
test.after(() => rmSync(out, { recursive: true, force: true }));
const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };

test("重なりは「戻る」でそれだけが閉じ、面は動かない", { timeout: 180000 }, async () => {
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: dist } });
  assert.equal(r.status, 0, r.stderr);
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const ctx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    const errors = await openApp(p, { id: "ovback", title: "重なりと戻る", user, db: { docs: {} }, sample: false }, { distRoot: dist + "/", size: { width: 390, height: 720 } });
    await p.goto("https://app.test/");
    const idle = () => waitIdle(p, 30000);
    await idle();
    const back = async () => { await p.goBack({ waitUntil: "commit" }).catch(() => {}); await p.waitForTimeout(250); await idle(); };
    const st = () => p.evaluate(() => ({ pane: document.documentElement.dataset.pane, work: document.documentElement.dataset.work || "", menu: !!document.getElementById("cmenu"), pop: !!document.getElementById("pop"), dd: !!document.querySelector(".ddm"), rm: !!document.querySelector("#rmdlg .cdlg") }));

    await p.locator('#list .tile[data-id="p001"]').click(); await idle();
    assert.equal((await st()).pane, "detail");
    // 歯車のメニュー
    await p.locator("#gear").click();
    assert.equal((await st()).menu, true);
    await back();
    assert.deepEqual(await st(), { pane: "detail", work: "", menu: false, pop: false, dd: false, rm: false }, "歯車のメニューが閉じ、面はおてつだいのまま");
    // 説明の吹き出し
    await p.locator("#detail [data-pre]").first().click();
    assert.equal((await st()).pop, true);
    await back();
    assert.deepEqual(await st(), { pane: "detail", work: "", menu: false, pop: false, dd: false, rm: false }, "吹き出しが閉じ、面はおてつだいのまま");
    // dropdown chip の選ぶ画面（値は替わらない）
    const v0 = await p.locator("#detail .tchip.sel:not([aria-disabled=true]):visible select").first().inputValue();
    await p.locator("#detail .tchip.sel:not([aria-disabled=true]):visible").first().click();
    assert.equal((await st()).dd, true);
    await back();
    assert.deepEqual(await st(), { pane: "detail", work: "", menu: false, pop: false, dd: false, rm: false }, "選ぶ画面が閉じ、面はおてつだいのまま");
    assert.equal(await p.locator("#detail .tchip.sel:not([aria-disabled=true]):visible select").first().inputValue(), v0);
    // Esc で閉じた後の「戻る」は前の面へ（印が残っていない）
    await p.locator("#gear").click(); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
    await back();
    assert.equal((await st()).pane, "list", "重なりが無ければ前の面へ");
    // メニューの項目から開いた作業の画面は、「戻る」で閉じる（項目を押して閉じた印を外し終えてから、作業の項目を積む）
    await p.locator('#list .tile[data-id="p001"]').click(); await idle();
    await p.locator("#gear").click();
    await p.locator('#cmenu [data-act="backup"]').click(); await idle(); await p.waitForTimeout(400);
    assert.equal((await st()).work, "backup");
    await back(); await p.waitForTimeout(400);
    assert.deepEqual(await st(), { pane: "detail", work: "", menu: false, pop: false, dd: false, rm: false }, "作業の画面が閉じ、おてつだいに戻る");
    // 個体情報の「⋮」→「ボックスから外す」の確認は「戻る」で閉じ、外さない
    await p.locator('#detail [data-act="info"]').click(); await idle();
    await p.locator("#growth .info [data-cmenu]").click();
    await p.locator('#cmenu [data-cm="rel"]').click(); await p.waitForTimeout(250);
    assert.equal((await st()).rm, true);
    await back();
    const s = await st();
    assert.deepEqual([s.pane, s.rm, s.menu], ["growth", false, false], "確認が閉じ、面は個体情報のまま");
    assert.equal(await p.evaluate(() => document.querySelectorAll('[data-act="unremove"]').length), 0, "外していない");
    await back();
    assert.equal((await st()).pane, "detail", "次の「戻る」で前の面へ");
    assert.deepEqual([...new Set(errors)], [], "コンソールとページのエラー");
    // iOS（UA が iPhone）：印を積まず、スワイプは前の面へ戻り、メニューは一緒に閉じる
    const ios = await (await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" })).newPage();
    const errI = await openApp(ios, { id: "ovback-ios", title: "重なりと戻る（iOS）", user, db: { docs: {} }, sample: false }, { distRoot: dist + "/", size: { width: 390, height: 720 } });
    await ios.goto("https://app.test/"); await waitIdle(ios, 30000);
    await ios.locator('#list .tile[data-id="p001"]').click(); await waitIdle(ios, 30000);
    await ios.locator("#gear").click();
    await ios.goBack({ waitUntil: "commit" }).catch(() => {}); await ios.waitForTimeout(400); await waitIdle(ios, 30000);
    assert.deepEqual(await ios.evaluate(() => [document.documentElement.dataset.pane, !!document.getElementById("cmenu")]), ["list", false], "iOS：面は一覧へ戻り、メニューは閉じる");
    assert.deepEqual([...new Set(errI)], [], "iOS：コンソールとページのエラー");
  } finally { await browser.close(); }
});
