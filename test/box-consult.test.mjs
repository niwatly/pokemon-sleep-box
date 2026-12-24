// ボックスの「チャットで相談」（src/box/app/38-consult.js）。歯車のメニューの一番上の項目。
//   node --test test/box-consult.test.mjs
//  個体か系統を開いているときだけ出し、押すと DB の consult/<id> に面の中身を書き、相談の会話へ知らせ（sendToClaude）を送る。
//  送れないとき（comments が無い）は、要約を入れた新しい会話（claude.ai/new?q=）へのリンクにする。
// 入力は固定したデータの控え（test/fixtures/db）。撮影の場面は足さない（歯車のメニューの絵は撮影の場面が持つ）
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "box-consult-")), dist = join(out, "dist"), distChat = join(out, "dist-chat");
test.after(() => rmSync(out, { recursive: true, force: true }));
const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };

test("チャットで相談：開いている個体の面を DB に書き、知らせを送る。送れないときは新しい会話へのリンク", { timeout: 180000 }, async () => {
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: dist, OWNER_FILE: join(REPO, "test/fixtures/owner.json") } });
  assert.equal(r.status, 0, r.stderr);
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const open = async (extra) => {
      const ctx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 });
      const p = await ctx.newPage();
      const errors = await openApp(p, { id: "consult", title: "チャットで相談", user, db: { docs: {} }, sample: false, ...extra }, { distRoot: dist + "/", size: { width: 390, height: 720 } });
      await p.goto("https://app.test/");
      await waitIdle(p, 30000);
      return { p, errors };
    };
    const item = (p) => p.locator("#cmenu [data-act=consult]");

    // 送れる：一覧では出さず、個体を開くと一番上に出る。押すと文書を書いて知らせを送り、メニューを閉じる
    const { p, errors } = await open({ comments: {} });
    await p.locator("#gear").click();
    assert.equal(await item(p).count(), 0);
    await p.keyboard.press("Escape");
    await p.locator('#list .tile[data-id="p001"]').click(); await waitIdle(p, 30000);
    await p.locator("#gear").click();
    assert.equal(await p.locator("#cmenu [role=menuitem]").first().getAttribute("data-act"), "consult");
    assert.equal(await p.evaluate(() => document.activeElement?.dataset.act), "consult");
    await item(p).click();
    await p.waitForFunction(() => window.__SENT__.length === 1, null, { timeout: 5000 });
    const sent = (await p.evaluate(() => window.__SENT__))[0];
    const m = /^\[ボックスの相談 v1 consult\/([\w-]+)\]\n/.exec(sent.text);
    assert.ok(m, sent.text);
    assert.ok(new TextEncoder().encode(sent.text).length <= 4096);
    assert.ok(sent.anchor, "コメントの位置を付ける");
    // 画面の値は、項目名と値を 1 行にまとめる（innerText のままだと 1 語ずつ割れて読めない）
    assert.match(sent.text, /\nおてつだい時間 \d+分\d+秒\n/);
    assert.match(sent.text, /\nきのみのエナジー [\d,]+（同じ種族の中で [\d.]+ %ile）\n/); // きのみの枠はエナジーと順位
    assert.match(sent.text, /\n時間帯：起床中（起床中 \d+回、睡眠中 \d+回）\n/);
    assert.match(sent.text, /\n条件：中立(\n|$)/);
    await p.waitForFunction((id) => !!window.__MOCK_DB__()[`consult/${id}`], m[1], { timeout: 5000 });
    const doc = (await p.evaluate(() => window.__MOCK_DB__()))[`consult/${m[1]}`];
    assert.equal(doc.v, 1);
    assert.equal(doc.subject.kind, "individual");
    // 産量の枠を開いた形でも、円グラフの真ん中の値を入れる（1.5 秒以内の 2 度目は送らないので、待ってから押す）
    await p.waitForTimeout(1600);
    await p.locator('#detail .yv[data-det="b"]').click(); await waitIdle(p, 30000);
    const val = await p.locator('#detail .yv[aria-expanded="true"] .pc1').textContent();
    await p.locator("#gear").click(); await item(p).click();
    await p.waitForFunction(() => window.__SENT__.length === 2, null, { timeout: 5000 });
    assert.ok((await p.evaluate(() => window.__SENT__))[1].text.includes(val), `枠の値 ${val} が相談の文に無い`);
    assert.equal(doc.subject.id, "p001");
    assert.equal(doc.view.pane, "detail");
    assert.ok(doc.shown.text.length > 0);
    assert.equal(doc.conditions.camp, false);
    await p.waitForFunction(() => !document.getElementById("cmenu"), null, { timeout: 2000 });
    assert.deepEqual(errors, []);

    // レギュラー選抜の表：1 行に順位、個体、列の名前と数をまとめる
    const c = await open({ comments: {} });
    await c.p.locator('.ftile[data-fam="133"]').first().click(); await waitIdle(c.p, 30000);
    await c.p.locator("#gear").click(); await item(c.p).click();
    await c.p.waitForFunction(() => window.__SENT__.length === 1, null, { timeout: 5000 });
    const ct = (await c.p.evaluate(() => window.__SENT__))[0].text;
    assert.match(ct, /\n系統：/);
    assert.match(ct, /\n1位 Lv\d+ \S+ .*：きのみ [\d.]+、.*（視点）/);
    assert.deepEqual(c.errors, []);

    // 送れない（comments が無い）：要約を入れた新しい会話へのリンク
    const b = await open({});
    await b.p.locator('#list .tile[data-id="p001"]').click(); await waitIdle(b.p, 30000);
    await b.p.locator("#gear").click();
    const href = await item(b.p).getAttribute("href");
    assert.match(href, /^https:\/\/claude\.ai\/new\?q=/);
    assert.match(decodeURIComponent(href), /\[ボックスの相談 v1 consult\//);
    assert.equal(await item(b.p).getAttribute("target"), "_blank");
    assert.deepEqual(b.errors, []);
  } finally { await browser.close(); }
});

test("チャットで相談（相談の会話あり）：初めてはボタンで送り、送れたら通知のリンクで会話を開く。2 度目からは会話へのリンク", { timeout: 180000 }, async () => {
  const CHAT = "https://claude.ai/code/project/example?thread=none";
  const owner = join(out, "owner.json");
  writeFileSync(owner, JSON.stringify({ repository: "example/sleepbox", task_mark: "[書き戻し example/sleepbox]", chat: CHAT }));
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: distChat, OWNER_FILE: owner } });
  assert.equal(r.status, 0, r.stderr);
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const ctx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    const errors = await openApp(p, { id: "consult-chat", title: "チャットで相談", user, db: { docs: {} }, sample: false, comments: {} }, { distRoot: distChat + "/", size: { width: 390, height: 720 } });
    await p.goto("https://app.test/");
    await waitIdle(p, 30000);
    await p.locator('#list .tile[data-id="p001"]').click(); await waitIdle(p, 30000);
    await p.locator("#gear").click();
    const item = p.locator("#cmenu [data-act=consult]");
    assert.equal(await item.evaluate((x) => x.tagName), "BUTTON", "初めては会話を開かず、送るだけ（許可の確認を隠さない）");
    await item.click();
    await p.waitForFunction(() => window.__SENT__.length === 1, null, { timeout: 5000 });
    const a = p.locator("#ctoast a");
    await a.waitFor({ timeout: 3000 });
    assert.equal(await a.getAttribute("href"), CHAT);
    assert.equal(await a.getAttribute("target"), "_blank");
    assert.equal((await p.evaluate(() => Object.keys(window.__MOCK_DB__()).filter((k) => k.startsWith("consult/")))).length, 1, "1 回押して文書は 1 つ");
    await p.locator("#gear").click();
    assert.equal(await item.evaluate((x) => x.tagName), "A");
    assert.equal(await item.getAttribute("href"), CHAT);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
