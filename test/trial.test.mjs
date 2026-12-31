// お試しモード（自分のリポジトリなし。owner.json の repository が空）のボックス。
//   node --test test/trial.test.mjs
// 入力：控えは空の雛形（test/fixtures/db-empty）、手持ちは偽の DB の束（changes/）にだけある。
//  - DB の束を重ねて手持ちを出し、帯に「お試し」の印、押すとバックアップの面に自分専用モードへの案内と送る文
//  - 手持ちの指紋を DB の meta/state に書き、node で束を当てた手持ち（calc/js/box.js の stateSum）と合う（自分専用モードへ移すとき、束を消す前に比べる）
//  - DB を読めない（断られる、渡らない）ときは 0 体で描かず、読めない面と「読み直す」を出す（Fable のレビュー 2026-12-16）
//  - 自分専用モード（固定の持ち主の設定）では、帯に印を出さない
// 撮影の場面は足さない（基準画像は持ち主の設定を固定した build で撮るため。test/lib/page.mjs の偽の閲覧画面で開くだけ）
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { overlay } from "../src/lib/writeback.js";
import { stateSum } from "../calc/js/box.js";

const REPO = new URL("../", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "trial-"));
const dist = join(out, "dist"), owned = join(out, "owned");
const node = (args, env = {}) => spawnSync(process.execPath, args, { cwd: REPO, encoding: "utf8", env: { ...process.env, ...env } });
test.after(() => rmSync(out, { recursive: true, force: true }));

const FILE = "user/my-pokemon.json";
const base = JSON.parse(readFileSync(join(REPO, "test/fixtures/db-empty/my-pokemon.json"), "utf8"));
const src = JSON.parse(readFileSync(join(REPO, "test/fixtures/db/my-pokemon.json"), "utf8")).pokemon.slice(0, 3);
const at = (m) => new Date(Date.now() - 3600e3 + m * 60e3).toISOString(); // 一括登録は 7 日より前だと取り消しの行を出さないので、今の少し前
const bundles = [
  { id: "b1", created_at: at(1), file: FILE, kind: "bulk", batch: "b1", counts: { add: 3, upd: 0 }, ops: src.map((p) => ({ op: "add", at: ["pokemon"], value: p })), error: null },
  { id: "b2", created_at: at(2), file: FILE, ops: [{ op: "set", at: ["pokemon", { id: src[0].id }, "level"], from: src[0].level, to: src[0].level + 1 }], error: null },
];
const docs = Object.fromEntries(bundles.map((b) => [`changes/${b.id}`, b]));
const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };

test("お試しの build：持ち主の設定の repository が空", () => {
  const trial = join(out, "owner-trial.json");
  writeFileSync(trial, JSON.stringify({ repository: "", task_mark: "", chat: "" }));
  let r = node(["scripts/build.mjs"], { DATA_DIR: join(REPO, "test/fixtures/db-empty"), DIST_DIR: dist, OWNER_FILE: trial, SLEEPBOX_IMG: process.env.SLEEPBOX_IMG || "fake" });
  assert.equal(r.status, 0, r.stderr);
  r = node(["scripts/build.mjs"], { DATA_DIR: join(REPO, "test/fixtures/db-empty"), DIST_DIR: owned, OWNER_FILE: join(REPO, "test/fixtures/owner.json"), SLEEPBOX_IMG: process.env.SLEEPBOX_IMG || "fake" });
  assert.equal(r.status, 0, r.stderr);
});

async function open(scene, root = dist) {
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  const p = await (await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 })).newPage();
  const errors = await openApp(p, { title: "お試し", user, sample: false, ...scene }, { distRoot: root + "/", size: { width: 390, height: 720 } });
  await p.goto("https://app.test/");
  await waitIdle(p, 40000);
  return { p, browser, errors, waitIdle };
}

test("お試し：束から手持ちを出し、帯の印からバックアップの面で自分専用モードを案内し、手持ちの指紋を meta/state に書く", { timeout: 120000 }, async () => {
  const { p, browser, errors, waitIdle } = await open({ id: "trial", db: { docs } });
  try {
    assert.equal(await p.evaluate(() => document.documentElement.dataset.state), "ready");
    assert.equal(await p.locator("#list .tile[data-id]").count(), 3, "束で足した 3 体");
    assert.equal(await p.locator("#trialb").isVisible(), true, "帯にお試しの印");
    assert.match(await p.locator("#list .note.undo").textContent(), /一括登録.*を取り消せます/, "毎朝の反映の時刻を書かない");
    await p.locator("#trialb").click();
    await waitIdle(p, 20000);
    assert.equal(await p.evaluate(() => document.documentElement.dataset.work ?? null), "backup");
    const bk = await p.locator("#backup .bk").textContent();
    assert.match(bk, /お試しモードです/); assert.match(bk, /3 体/);
    assert.equal((await p.locator("#bk-prompt").textContent()).trim(), "自分専用モードにして");
    // 指紋：node で束を当てた手持ちと同じ
    const want = await stateSum(overlay({ [FILE]: base }, bundles).data[FILE]);
    const read = () => p.evaluate(async () => (await (await window.claude.use("db")).doc("meta/state").get()).data() ?? null);
    let got = null;
    for (let i = 0; i < 50 && !got; i++) { got = await read(); if (!got) await p.waitForTimeout(200); } // 一覧を描いて 1 秒後に書く
    assert.ok(got, "meta/state を書いた");
    assert.equal(got.count, 3); assert.equal(got.hash, want.hash);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

for (const [name, db] of [["断られる", { docs, fail: "unavailable" }], ["渡らない", null]]) {
  test(`お試し：DB を${name}ときは 0 体で描かず、読めない面と「読み直す」を出す`, { timeout: 120000 }, async () => {
    const { p, browser } = await open({ id: `trial-${name}`, db });
    try {
      assert.equal(await p.evaluate(() => document.documentElement.dataset.state), "error");
      assert.equal(await p.locator("#list .tile[data-id]").count(), 0);
      assert.match(await p.locator("#list .empty").textContent(), /ボックスの中のデータを読めませんでした/);
      assert.equal(await p.locator('#list [data-act="reload"]').count(), 1);
    } finally { await browser.close(); }
  });
}

test("自分専用モード：帯にお試しの印を出さない", { timeout: 120000 }, async () => {
  const { p, browser } = await open({ id: "owned", db: { docs } }, owned);
  try {
    assert.equal(await p.evaluate(() => document.documentElement.dataset.state), "ready");
    assert.equal(await p.locator("#trialb").isVisible(), false);
  } finally { await browser.close(); }
});
