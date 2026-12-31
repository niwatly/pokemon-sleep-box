// Muse 版の束（scripts/build-muse.mjs が作る dist/muse/）を、Muse のフルスタックのスペースに似せた偽の配信で開く。
//   node --test test/muse.test.mjs
// 似せる所（docs/platform-muse.md の制約）：
//  - 配信は index.html と box.bundle.js と公開アクション（./actions への POST）だけ。相対パスのファイル（data/、calc/、lib/、img/、uc5/）は 404
//  - 入口の div[data-generated-space-root] が body にあり、ページはその中に描く
//  - 束を読み終えた後に window.fetch を入れ替える（入れ替えた fetch は ./actions しか通さない）
//  - 入口が束より先に window.__spaceActions（SDK のアクション呼び出し。ここでは ./actions への POST で真似る）を置く
//  - 公開アクションは DB（db_load / db_put / db_del）と絵（put_frame / get_frame / del_frame）を、この試験の中の表で答える
// 確かめること：一覧が描けて（html[data-state]=ready）、エラーが無く、根が入口の div の中にあり、窓口が Muse の名前と値を出し、DB と絵の書き込みがアクションに届く
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "muse-"));
const node = (args, env = {}) => spawnSync(process.execPath, args, { cwd: REPO, encoding: "utf8", env: { ...process.env, ...env } });
test.after(() => rmSync(out, { recursive: true, force: true }));

test("build:muse：固定したデータで束を作る", () => {
  let r = node(["scripts/build.mjs"], { DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: out, OWNER_FILE: join(REPO, "test/fixtures/owner.json"), SLEEPBOX_IMG: process.env.SLEEPBOX_IMG || "fake" });
  assert.equal(r.status, 0, r.stderr);
  r = node(["scripts/build-muse.mjs"], { DIST_DIR: out });
  assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(join(out, "muse/index.html"), "utf8");
  assert.ok(html.includes('<script src="box.bundle.js"></script>') && !html.includes('type="module"'), "index.html は束を 1 本だけ読む");
});

test("偽のスペースで開く", async () => {
  const { chromium } = await import("@playwright/test");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  const db = { "backup/last": { at: "2026-12-14T00:03:00Z", applied: 3, dropped: 1 } }, frames = {}, calls = [], miss = [];
  const act = {
    db_load: () => ({ docs: db }),
    db_put: ({ path, data }) => { db[path] = data; return { ok: true }; },
    db_del: ({ path }) => { delete db[path]; return { ok: true }; },
    put_frame: ({ id, mime, b64 }) => { if (!b64) throw new Error("B64: Required."); frames[id] = { mime, b64 }; return { ok: true }; },
    get_frame: ({ id }) => frames[id] || null,
    del_frame: ({ id }) => { delete frames[id]; return { ok: true }; },
    get_answer: () => null,
    put_job: () => ({ ok: true }),
    clear_jobs: () => ({ ok: true }),
  };
  try {
    const p = await (await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 })).newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.setViewportSize({ width: 390, height: 720 });
    await p.route("https://fonts.googleapis.com/**", (r) => r.fulfill({ contentType: "text/css", body: "" }));
    const page = readFileSync(join(out, "muse/index.html"), "utf8");
    const swap = `<script>{const f=window.fetch;window.fetch=(u,o)=>/\\/actions$/.test(String(u))?f(u,o):Promise.resolve(new Response("",{status:404}))}</script>`;
    await p.route("https://space.test/**", async (r) => {
      const u = new URL(r.request().url());
      if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta charset="utf-8"></head><body><script>{const f=window.fetch.bind(window);window.__spaceActions=new Proxy({},{get:(o,k)=>typeof k==="string"?async(a)=>{window.__sa=(window.__sa||0)+1;const j=await (await f("./actions",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:k,args:a,actionCallId:"t"})})).json();if(j.error)throw new Error(j.error.message);return j.data}:undefined})}</script><div data-generated-space-root style="position:fixed;inset:0;overflow:auto"></div>${page}${swap}</body></html>` });
      if (u.pathname === "/box.bundle.js") return r.fulfill({ contentType: "text/javascript", path: join(out, "muse/box.bundle.js") });
      if (u.pathname === "/actions" && r.request().method() === "POST") {
        const { action, args } = r.request().postDataJSON();
        calls.push(action);
        try {
          if (!act[action]) throw new Error(`no action ${action}`);
          return r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: act[action](args || {}) }) });
        } catch (e) { return r.fulfill({ contentType: "application/json", body: JSON.stringify({ error: { message: e.message } }) }); }
      }
      miss.push(u.pathname);
      return r.fulfill({ status: 404, body: "" });
    });
    await p.goto("https://space.test/");
    await p.waitForFunction(() => ["ready", "signed-out", "error"].includes(document.documentElement.dataset.state), null, { timeout: 60000 });
    assert.equal(await p.evaluate(() => document.documentElement.dataset.state), "ready");
    assert.ok(await p.locator("#list .tile").count() > 0, "一覧にタイルがある");
    assert.ok(await p.evaluate(() => !!document.querySelector("[data-generated-space-root]#app-root")), "入口の div が根になる");
    const w = await p.evaluate(async () => {
      const c = window.claude, d = await c.use("db"), a = await c.use("assets");
      await d.collection("test").doc("x").set({ v: 1 });
      const up = await a.upload(new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }));
      const back = new Uint8Array(await (await window.__boxFetch(up.url)).arrayBuffer());
      await a.delete(up.id);
      await c.hints.forgetReads();
      return { infra: c.infra, par: c.hints.readParallel, jpeg: typeof c.hints.jpeg, comments: await c.use("comments"), back: [...back] };
    });
    assert.deepEqual(w, { infra: "Muse", par: 64, jpeg: "function", comments: null, back: [1, 2, 3] });
    assert.deepEqual(await p.evaluate(() => window.claude.hints.ask), { consult: "ボックスの相談を読んで", backup: "ボックスをバックアップして" });
    // 束に入れたスクリプトと CSS は、ページが足すと配信へ取りに行かずに読み終える（食材活用、一括更新の engine、mp4box）
    const loaded = await p.evaluate(async () => {
      const got = (el) => new Promise((y, n) => { el.onload = () => y(true); el.onerror = () => n(new Error(el.src || el.href)); });
      const s = document.createElement("script"); s.src = "lib/engine.js"; const a = got(s); document.head.append(s);
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "uc5/style.css"; const b = got(l); document.body.append(l);
      await Promise.all([a, b]);
      return { mp4box: typeof window.MP4Box, style: [...document.querySelectorAll("style")].some((x) => x.textContent.includes("#uc5list")) };
    });
    assert.deepEqual(loaded, { mp4box: "object", style: true });
    assert.deepEqual(db["test/x"], { v: 1 }, "db の書き込みが db_put に届く");
    assert.deepEqual(frames, {}, "絵は del_frame で消える");
    assert.ok(calls.includes("db_load"), "開くときに db_load を呼ぶ");
    assert.ok(calls.includes("clear_jobs"), "forgetReads は clear_jobs を呼ぶ");
    assert.equal(await p.evaluate(() => window.__sa), calls.length, "アクションは入口が置いた window.__spaceActions を通る");
    // Muse では履歴を積まない：面を開いて戻しても履歴の数は変わらず、html にだけ overscroll-behavior-y: contain
    const hist = await p.evaluate(async () => {
      const n0 = history.length, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      document.querySelector("#list .tile").click(); await sleep(800);
      const pane = document.documentElement.dataset.pane;
      document.querySelector("#crumbs button, #crumbs a")?.click(); await sleep(800);
      return { pane, grew: history.length - n0, state: history.state, ob: getComputedStyle(document.documentElement).overscrollBehaviorY, body: getComputedStyle(document.body).overscrollBehaviorY };
    });
    assert.notEqual(hist.pane, "list", "タイルでおてつだいへ進む");
    assert.deepEqual({ grew: hist.grew, state: hist.state, ob: hist.ob, body: hist.body }, { grew: 0, state: null, ob: "contain", body: "auto" });
    // 相談：会話へ知らせる道が無いので、写しを consult/<id> に書き、チャットに送る文を通知で頼む（claude.ai へのリンクにしない）
    await p.locator("#list .tile").first().click();
    await p.waitForFunction(() => document.documentElement.dataset.pane !== "list");
    await p.locator("#gear").click();
    const item = p.locator("#cmenu [data-act=consult]");
    assert.equal(await item.evaluate((x) => x.tagName), "BUTTON", "相談の項目はリンクでなくボタン");
    await item.click();
    await p.waitForFunction(() => document.querySelector("#ctoast")?.textContent.includes("ボックスの相談を読んで"));
    assert.match(await p.locator("#ctoast").textContent(), /Muse のチャットに「ボックスの相談を読んで」と送ってください/);
    const cs = Object.keys(db).filter((k) => k.startsWith("consult/"));
    assert.equal(cs.length, 1, "相談の写しを 1 つ書く");
    assert.equal(db[cs[0]].v, 1);
    // バックアップの面：予定のタスクは無く、チャットに送る文と前回（backup/last）を出す
    await p.locator("#gear").click();
    await p.locator("#cmenu [data-act=backup]").click();
    await p.waitForFunction(() => document.querySelector("#backup #bk-prompt"));
    const bk = await p.locator("#backup").textContent();
    assert.ok(bk.includes("ボックスをバックアップして") && bk.includes("当てた 3 件、落とした 1 件") && !bk.includes("Claude Code Remote"), bk);
    assert.deepEqual(miss, [], "相対パスのファイルを配信に取りに行かない");
    assert.deepEqual([...new Set(errors)], [], "コンソールとページのエラー");
  } finally { await browser.close(); }
});
