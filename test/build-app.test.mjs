// このアプリの build（テンプレートの scripts/build.mjs と、このアプリの差し込み scripts/build-app.mjs）の試験（2026-11-29 backlog 30、33 の段 2。
//  2026-11-30 取り込み直しで、テンプレートの test/build.test.mjs に無い、このアプリの中身（食材活用、データ、CSS の範囲）を確かめる試験をここへ分けた）。
//   node --test test/build-app.test.mjs
// build は repository の外の一時の木で撃つ（scripts は写し、src は写して壊す、calc・public・data・apps.json は symlink）。データは固定の控え（test/fixtures/db）
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lintDir } from "../scripts/lint-names.mjs";
import { BOX_CSS, boxCss } from "../scripts/lib/box-css.mjs";

const REPO = new URL("../", import.meta.url).pathname;
const FIXED = join(REPO, "test/fixtures/db");

// 一時の木を作る。src は写す（壊せるように）
function tree() {
  const t = mkdtempSync(join(tmpdir(), "build-test-"));
  mkdirSync(join(t, "scripts"));
  for (const f of ["build.mjs", "build-app.mjs", "fetch-img.mjs", "publish-files.mjs", "lib"]) cpSync(join(REPO, "scripts", f), join(t, "scripts", f), { recursive: true });
  for (const f of ["apps.json", "VERSION", "calc", "public", "data", "node_modules"]) symlinkSync(join(REPO, f), join(t, f)); // data：料理（meals.json）と食材（ingredients.json）は data/db から読む。node_modules：コメントを落とす babel（2026-11-29 段 6）
  cpSync(join(REPO, "src"), join(t, "src"), { recursive: true });
  return t;
}
const run = (t, script, args = [], env = {}) => spawnSync(process.execPath, [join(t, "scripts", script), ...args], { cwd: t, encoding: "utf8", env: { ...process.env, DATA_DIR: FIXED, SLEEPBOX_IMG: "off", ...env } }); // 絵は取りに行かない（scripts/fetch-img.mjs）
const hashDir = (d) => { const r = spawnSync("sh", ["-c", `cd "${d}" && find . -type f | sort | xargs sha1sum`], { encoding: "utf8" }); return createHash("sha1").update(r.stdout).digest("hex"); };
const breakLine = (f, line) => { const L = readFileSync(f, "utf8").split("\n"); L[line - 1] += " ) ("; writeFileSync(f, L.join("\n")); };

test("build：作り終えると dist と build.json があり、一時のディレクトリが残らない", () => {
  const t = tree();
  try {
    const r = run(t, "build.mjs");
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(join(t, "dist/box/index.html")));
    assert.ok(existsSync(join(t, "dist/box/uc5/app.js")));
    const stamp = JSON.parse(readFileSync(join(t, "dist/build.json"), "utf8"));
    assert.deepEqual(stamp.apps, ["box", "catalog"]);
    assert.ok(existsSync(join(t, "dist/catalog/index.html")), "部品のカタログ（2026-11-29 backlog 33 の段 5b）");
    assert.ok(readFileSync(join(t, "dist/box/index.html"), "utf8").includes(`版 v${readFileSync(join(REPO, "VERSION"), "utf8").trim()}`), "一覧の下の版は VERSION（2026-12-07）");
    assert.ok(!existsSync(join(t, "dist.tmp")) && !existsSync(join(t, "dist.old")));
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("build：つないだ JS の構文の誤りで止まり、元のファイル名と行を出し、前の dist を残す", () => {
  const t = tree();
  try {
    assert.equal(run(t, "build.mjs").status, 0);
    const before = hashDir(join(t, "dist"));
    breakLine(join(t, "src/box/app/10-list.js"), 10);
    let r = run(t, "build.mjs");
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /src\/box\/app\/10-list\.js の 10 行目に構文の誤り/);
    assert.equal(hashDir(join(t, "dist")), before, "前の dist がそのまま");
    assert.ok(!existsSync(join(t, "dist.tmp")));
    // 食材活用の画面の JS（window.UC5MOUNT に包む）も同じ
    cpSync(join(REPO, "src/box/app/10-list.js"), join(t, "src/box/app/10-list.js"));
    breakLine(join(t, "src/uc5/app/20-fig.js"), 6);
    r = run(t, "build.mjs");
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /src\/uc5\/app\/20-fig\.js の 6 行目に構文の誤り/);
    assert.equal(hashDir(join(t, "dist")), before);
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("build：途中で止まっても（データが読めない）、欠けた dist を残さず、publish-files --changed は null を出さない", () => {
  const t = tree();
  try {
    assert.equal(run(t, "build.mjs").status, 0);
    assert.equal(run(t, "publish-files.mjs", ["--mark", "box"]).status, 0);
    const before = hashDir(join(t, "dist"));
    // 食材活用の段（scripts/build-app.mjs の after。index.html を書いた後）で読む meal-hidden.json を無くす
    const data = join(t, "db");
    cpSync(FIXED, data, { recursive: true });
    rmSync(join(data, "meal-hidden.json"));
    const r = run(t, "build.mjs", [], { DATA_DIR: data });
    assert.notEqual(r.status, 0);
    assert.equal(hashDir(join(t, "dist")), before, "前の dist がそのまま");
    const p = run(t, "publish-files.mjs", ["--changed", "box"]);
    assert.equal(p.status, 0, p.stderr);
    const out = JSON.parse(p.stdout).box;
    assert.deepEqual(out.files, {});
    assert.equal(out.changed, false);
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("lint-names：今のページの JS は重なり 0、未定義 0", () => {
  for (const r of [lintDir(new URL("src/box/app/", `file://${REPO}`), { label: "box/" }), lintDir(new URL("src/uc5/app/", `file://${REPO}`), { label: "uc5/", globals: ["UC5"], wrap: (b) => `window.UC5MOUNT = (B) => {\n'use strict';\n${b}\n};\n` })]) {
    assert.equal(r.parse, null);
    assert.deepEqual(r.dups, []);
    assert.deepEqual(r.undef, []);
  }
});

// 公開するページのコメントを落とす（2026-11-29 backlog 33 の段 6）：コメントは 0 で、コメントのほかは変えない（構文木の形と名前と値が同じ）
test("build：ページの JS と CSS のコメントを落とし、ほかは変えない", () => {
  const B = createRequire(import.meta.url)(join(REPO, "node_modules/playwright/lib/transform/babelBundleImpl.js"));
  const sig = (code, strings = true) => {
    const out = [];
    B.traverse(B.babelParse(code, "p.js", false), { enter(p) { const n = p.node; out.push(`${n.type}:${n.name ?? ""}:${n.operator ?? ""}:${typeof n.value === "number" || (strings && typeof n.value === "string") ? n.value : ""}:${strings ? n.value?.raw ?? "" : ""}`); } });
    return out;
  };
  const t = tree();
  try {
    assert.equal(run(t, "build.mjs").status, 0);
    // 食材活用の画面の JS：前の形（src/uc5/app/*.js をつないで包んだもの）と同じ構文木で、コメントだけが無い
    const dir = join(REPO, "src/uc5/app"), files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const before = `window.UC5MOUNT = (B) => {\n'use strict';\n${files.map((f) => `// ---- ${f} ----\n` + readFileSync(join(dir, f), "utf8")).join("\n")}\n};\n`;
    const after = readFileSync(join(t, "dist/box/uc5/app.js"), "utf8");
    assert.ok(after.length < before.length * 0.8, `${after.length} / ${before.length}`);
    assert.deepEqual(B.babelParse(after, "p.js", false).comments, []);
    assert.deepEqual(sig(after), sig(before));
    // ボックスのページ：<script> にコメントが無く、構文木はつないだ JS と同じ形（文字列は build が版の印を入れるので比べない）。<style> に /* が無い
    const html = readFileSync(join(t, "dist/box/index.html"), "utf8");
    const mod = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
    assert.deepEqual(B.babelParse(mod, "p.js", false).comments, []);
    const adir = join(REPO, "src/box/app"), body = readdirSync(adir).filter((f) => f.endsWith(".js")).sort().map((f) => readFileSync(join(adir, f), "utf8")).join("\n");
    assert.deepEqual(sig(mod, false), sig(body, false));
    for (const [, css] of html.matchAll(/<style>([\s\S]*?)<\/style>/g)) assert.ok(!css.includes("/*"), css.slice(css.indexOf("/*"), css.indexOf("/*") + 80));
    assert.ok(!readFileSync(join(t, "dist/box/uc5/style.css"), "utf8").includes("/*"));
    // HTML のコメント（<!-- -->）も無い（2026-11-30 backlog 33 の確かめること 6）。<script> の中の "<!--" の文字は数えない
    const outside = html.split(/<(?:script|style)[^>]*>[\s\S]*?<\/(?:script|style)>/g).join("");
    assert.ok(!outside.includes("<!--"), outside.slice(outside.indexOf("<!--"), outside.indexOf("<!--") + 80));
  } finally { rmSync(t, { recursive: true, force: true }); }
});

// ボックスの CSS の範囲（2026-11-30 backlog 33。build の fenceCss を @scope に替えた。docs/design.md「Artifact の構成」の「CSS の範囲」）
const SCOPE = "@scope (:root) to (.uc5 *, .bu *)";
// CSS を頭の段の塊（規則か @ の塊）に分ける。コメントは落とす
function topBlocks(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = []; let i = 0;
  while (i < css.length) {
    if (/\s/.test(css[i])) { i++; continue; }
    const j = css.indexOf("{", i); assert.ok(j > 0, `括弧が無い：${css.slice(i, i + 40)}`);
    let d = 1, k = j + 1; while (d) { if (css[k] === "{") d++; if (css[k] === "}") d--; k++; }
    out.push({ pre: css.slice(i, j).trim(), body: css.slice(j + 1, k - 1) }); i = k;
  }
  return out;
}
const selectors = (body) => { const out = []; const walk = (b) => { for (const x of topBlocks(b)) { if (/^@(media|supports|container)/.test(x.pre)) walk(x.body); else out.push(x.pre); } }; walk(body); return out; };

// @scope で包むのは、要素の選び方だけで食材活用と一括登録の入れ物の中まで届く規則だけ（2026-11-30 段 2。名前は test/css-names.test.mjs が分ける）
const SCOPED = ["html&.wk-now *, html&.wk-now *::before", "h1, h2", ".tchip, .ybands button, button.yv, .seg2 button, button.pt, .drill, .chip"];
test("CSS の範囲：ボックスの CSS（面ごとのファイル）の @scope は、中まで届く規則だけを包む", () => {
  const css = boxCss(new URL("../", import.meta.url));
  const blocks = topBlocks(css);
  const scopes = blocks.filter((b) => b.pre.startsWith("@scope"));
  assert.deepEqual(scopes.map((b) => b.pre), SCOPED.map(() => SCOPE));
  assert.deepEqual(scopes.map((b) => selectors(b.body).join(" | ")), SCOPED);
  const outside = blocks.filter((b) => !b.pre.startsWith("@scope")).flatMap((b) => (/^@(media|supports|container)/.test(b.pre) ? selectors(b.body) : [b.pre]));
  assert.ok(outside.length > 280, `@scope の外の規則が少ない（${outside.length}）`); // 包み忘れて外が空になっていないかの目安（2026-12-04 とくいの絵の規則を消して 299 になったので 300 から下げた）
  for (const s of outside) assert.doesNotMatch(s, /&/, `@scope の外で & は使わない：${s}`);
});

test("CSS の範囲：build は CSS に柵を足さず、ボックスとカタログに @scope をそのまま入れる", () => {
  const t = tree();
  try {
    const r = run(t, "build.mjs");
    assert.equal(r.status, 0, r.stderr);
    for (const app of ["box", "catalog"]) {
      const html = readFileSync(join(t, `dist/${app}/index.html`), "utf8");
      assert.equal(html.split(SCOPE).length - 1, SCOPED.length, `${app} に ${SCOPE} が ${SCOPED.length} つ`);
      assert.ok(!html.includes(":where(:not(.uc5 *"), `${app} に前の柵が残っていない`);
    }
  } finally { rmSync(t, { recursive: true, force: true }); }
});
