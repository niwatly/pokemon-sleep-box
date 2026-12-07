// 持ち主の設定（owner.json。2026-11-29 backlog 33 の段 9。docs/fork.md）の約束：
//   node --test test/owner.test.mjs
// 予定のタスクの見分けの印（owner.json の task_mark）を 2 か所でそろえる：
//  1. ページ（バックアップの面。src/box/app/45-backup.js の BK_MARK に build が入れる）
//  2. 毎朝の書き戻しの予定のタスクの指示の文の 1 行目（ページが「文をコピー」で渡す BK_PROMPT と、書き戻しの差し込み writeback.json の説明。手順書 docs/writeback-runbook.md はテンプレートのもので、1 行目を「[書き戻し <owner>/<repository>]」の形と書く）
// 印がずれると、ページのバックアップの面が「まだ設定されていません」に変わる（地図 H の節 9 の 1）
// 3. 撮影は owner.json を使わない：build:fixed は固定の test/fixtures/owner.json（OWNER_FILE）で作り、場面（test/scenes.json）の偽の予定のタスクの
//    1 行目は __OWNER_TASK_MARK__ と書き、test/app.spec.mjs がその task_mark に置き換える。fork した人は scenes.json と基準画像を書き換えない
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(join(REPO, f), "utf8");
const owner = JSON.parse(read("test/fixtures/owner.json")); // upstream には利用者の owner.json が無い（user/ にある）。固定の値で確かめる
const fixedOwner = JSON.parse(read("test/fixtures/owner.json"));
const wellFormed = (o) => {
  assert.match(o.repository, /^[\w.-]+\/[\w.-]+$/);
  assert.equal(typeof o.task_mark, "string");
  assert.ok(o.task_mark.trim() && !o.task_mark.includes("\n") && o.task_mark === o.task_mark.trim());
};
// build を一時の場所に走らせ、できたボックスのページを返す
const buildPage = (env = {}) => {
  const out = mkdtempSync(join(tmpdir(), "owner-test-"));
  try {
    const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, OWNER_FILE: "test/fixtures/owner.json", DATA_DIR: "test/fixtures/db", DIST_DIR: join(out, "dist"), ...env } });
    assert.equal(r.status, 0, r.stderr);
    return readFileSync(join(out, "dist/box/index.html"), "utf8");
  } finally { rmSync(out, { recursive: true, force: true }); }
};

test("owner.json と固定の test/fixtures/owner.json：repository は <owner>/<name>、task_mark は 1 行", () => {
  wellFormed(owner);
  wellFormed(fixedOwner);
});

test("ページの元は持ち主の値を直に書かず、build が入れる印を使う", () => {
  const src = read("src/box/app/45-backup.js");
  assert.match(src, /const BK_REPO = "__OWNER_REPOSITORY__";/);
  assert.match(src, /const BK_MARK = "__OWNER_TASK_MARK__";/);
  // src、scripts、calc に repository の名前を直に書かない（owner.json から入れる）
  const hits = [];
  const walk = (d) => { for (const e of readdirSync(join(REPO, d))) { const f = `${d}/${e}`; if (statSync(join(REPO, f)).isDirectory()) walk(f); else if (/\.(m?js|html|css|json)$/.test(e) && read(f).includes(owner.repository)) hits.push(f); } };
  for (const d of ["src", "scripts", "calc"]) walk(d);
  assert.deepEqual(hits, []);
});

test("1：build したページの BK_REPO と BK_MARK が owner.json の値", () => {
  const page = buildPage();
  assert.ok(page.includes(`const BK_REPO = ${JSON.stringify(owner.repository)};`));
  assert.ok(page.includes(`const BK_MARK = ${JSON.stringify(owner.task_mark)};`));
  assert.equal(/__OWNER_[A-Z_]+__/.test(page), false, "置き換え残し");
  // 予定のタスクの指示の文（文をコピー）は、印を 1 行目に持つ
  assert.match(page, /const BK_PROMPT = `\$\{BK_MARK\}\n/);
});

test("2：書き戻しの差し込み（writeback.json）が、予定のタスクの指示の 1 行目を owner.json の task_mark と書き、手順書がその形を書く", () => {
  assert.match(JSON.parse(read("writeback.json")).notes, /owner\.json.*task_mark/);
  assert.match(read("docs/writeback-runbook.md").split("\n").slice(0, 5).join("\n"), /\[書き戻し <owner>\/<repository>\]/);
  assert.match(owner.task_mark, /^\[書き戻し [^/\]]+\/[^\]]+\]$/);
});

test("3：撮影の build は固定の持ち主の設定（OWNER_FILE=test/fixtures/owner.json）で作る", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts["build:fixed"], /\bOWNER_FILE=test\/fixtures\/owner\.json\b/);
  // OWNER_FILE が効く（owner.json と違う値の設定で作ると、ページにその値が入る）
  const dir = mkdtempSync(join(REPO, "test/.owner-"));
  try {
    const f = join(dir, "owner.json");
    writeFileSync(f, JSON.stringify({ repository: "someone/fork-x", task_mark: "[書き戻し someone/fork-x]" }));
    const page = buildPage({ OWNER_FILE: f.slice(REPO.length) });
    assert.ok(page.includes('const BK_REPO = "someone/fork-x";'));
    assert.ok(page.includes('const BK_MARK = "[書き戻し someone/fork-x]";'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("3：撮影の場面の偽の予定のタスク（書き戻しのもの）の 1 行目は __OWNER_TASK_MARK__（持ち主の値を直に書かない）", () => {
  const raw = read("test/scenes.json");
  for (const o of [owner, fixedOwner]) assert.equal(raw.includes(o.repository), false, `test/scenes.json に ${o.repository} が直に書いてある`);
  const prompts = [];
  const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { if (k === "prompt" && typeof v === "string") prompts.push(v); else walk(v); } };
  walk(JSON.parse(raw));
  const wb = prompts.map((p) => p.split("\n")[0].trim()).filter((l) => l === "__OWNER_TASK_MARK__" || l.startsWith("[書き戻し"));
  assert.ok(wb.length > 0, "書き戻しの予定のタスクの場面がある");
  assert.deepEqual([...new Set(wb)], ["__OWNER_TASK_MARK__"]);
  // 撮影（test/app.spec.mjs）が固定の task_mark に置き換える
  assert.match(read("test/app.spec.mjs"), /replaceAll\("__OWNER_TASK_MARK__", JSON\.stringify\(fixedOwner\.task_mark\)/);
});
