// build（scripts/build.mjs）と公開に渡す対応表（scripts/publish-files.mjs）、名前の解析（scripts/lint-names.mjs）の試験。
//   node --test test/build.test.mjs（npm run test:build）
// build は repository の外の一時の木で撃つ（scripts と src と apps.json は写して壊す。public は写す）。アプリの雛形（src/app.html）に、
// JS を面ごとのファイルに分けた 2 つ目のアプリ（two）を足した木で確かめる
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lintDir } from "../scripts/lint-names.mjs";

const REPO = new URL("../", import.meta.url).pathname;

function tree() {
  const t = mkdtempSync(join(tmpdir(), "build-test-"));
  mkdirSync(join(t, "scripts"));
  for (const f of ["build.mjs", "publish-files.mjs"]) cpSync(join(REPO, "scripts", f), join(t, "scripts", f));
  symlinkSync(join(REPO, "node_modules"), join(t, "node_modules")); // build がコメントを落とすのに使う babel（playwright に同梱）
  cpSync(join(REPO, "src"), join(t, "src"), { recursive: true });
  const apps = JSON.parse(readFileSync(join(REPO, "apps.json"), "utf8"));
  const first = Object.keys(apps)[0];
  writeFileSync(join(t, "apps.json"), JSON.stringify({ ...apps, two: { title: "二つ目", url: null, icon: null } }));
  // two：面ごとのファイルを <!-- @two-app --> の位置につなぐ形。1 つ目のアプリの URL を __APP_URL_<app>__ で引く
  writeFileSync(join(t, "src/two.html"), `<!-- @tokens -->\n<a href="__APP_URL_${first}__">戻る</a><img src="img/a.png?v=__ASSET_V__"><p>版 __BUILD__</p>\n<script type="module">\n<!-- @two-app -->\n</script>\n`);
  mkdirSync(join(t, "src/two/app"), { recursive: true });
  writeFileSync(join(t, "src/two/app/00-base.js"), "const shared = 1;\nfunction draw() { return shared; }\n");
  writeFileSync(join(t, "src/two/app/10-view.js"), "// 描く\nconst view = () => draw(); // 行末の注釈\nview();\ndocument.documentElement.dataset.state = \"ready\";\n");
  mkdirSync(join(t, "public/img"), { recursive: true });
  writeFileSync(join(t, "public/img/a.png"), "a");
  writeFileSync(join(t, "public/data.json"), "{}");
  return { t, first };
}
const run = (t, script, args = [], env = {}) => spawnSync(process.execPath, [join(t, "scripts", script), ...args], { cwd: t, encoding: "utf8", env: { ...process.env, ...env } });
const hashDir = (d) => { const r = spawnSync("sh", ["-c", `cd "${d}" && find . -type f | sort | xargs sha1sum`], { encoding: "utf8" }); return createHash("sha1").update(r.stdout).digest("hex"); };
const breakLine = (f, line) => { const L = readFileSync(f, "utf8").split("\n"); L[line - 1] += " ) ("; writeFileSync(f, L.join("\n")); };

test("build：アプリごとに dist/<app>/ を作り、build.json を書き、一時のディレクトリを残さない", () => {
  const { t, first } = tree();
  try {
    const r = run(t, "build.mjs");
    assert.equal(r.status, 0, r.stderr);
    const stamp = JSON.parse(readFileSync(join(t, "dist/build.json"), "utf8"));
    assert.deepEqual(stamp.apps, [...Object.keys(JSON.parse(readFileSync(join(REPO, "apps.json"), "utf8"))), "two"]);
    const conf = JSON.parse(readFileSync(join(t, "apps.json"), "utf8"));
    for (const a of stamp.apps) { assert.ok(existsSync(join(t, `dist/${a}/index.html`))); assert.equal(existsSync(join(t, `dist/${a}/data.json`)), conf[a].public !== false, "public/ を各アプリに写す（\"public\": false のアプリには写さない）"); }
    const two = readFileSync(join(t, "dist/two/index.html"), "utf8");
    const url = JSON.parse(readFileSync(join(REPO, "apps.json"), "utf8"))[first].url ?? "#";
    assert.ok(two.includes(`版 ${stamp.built}`) && two.includes(`href="${url}"`) && /\?v=[0-9a-f]{8}"/.test(two), "__BUILD__、__APP_URL__（未公開なら #）、__ASSET_V__ を置き換える");
    assert.ok(two.indexOf("const shared") < two.indexOf("const view") && two.includes("const view"), "src/two/app/*.js を名前の順につなぐ");
    assert.ok(!/描く|行末の注釈/.test(two) && !two.includes("<!--"), "JS のコメントと HTML のコメントを落とす");
    assert.ok(two.includes("--act"), "トークンを入れる");
    if (existsSync(join(REPO, "src/lib/writeback.js"))) assert.ok(existsSync(join(t, `dist/${first}/lib/writeback.js`)), "src/lib を写す");
    assert.ok(!existsSync(join(t, "dist.tmp")) && !existsSync(join(t, "dist.old")));
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("build：コメントを落とす。CSS は ds.css と ds-app.css を <!-- @ds-css --> に、src/<app>/*.css を apps.json の css の順に <!-- @<app>-css --> に入れる", () => {
  const { t } = tree();
  try {
    const apps = JSON.parse(readFileSync(join(t, "apps.json"), "utf8"));
    writeFileSync(join(t, "apps.json"), JSON.stringify({ ...apps, two: { ...apps.two, css: ["list", "base"] } }));
    writeFileSync(join(t, "src/two.html"), `<!-- @tokens -->\n<!-- @ds-css -->\n<!-- @two-css -->\n<!-- 説明 -->\n<style>/* 経緯 */\n.a { color: var(--ink); } /* 行末 */\n.b{color:red}/**/.c{}\n</style>\n<script type="module">\n<!-- @two-app -->\n/* 塊の\n注釈 */ const z = "// 文字列の中は残す";\n</script>\n`);
    writeFileSync(join(t, "src/ds-app.css"), ".mine { color: var(--act); } /* アプリだけ */\n");
    writeFileSync(join(t, "src/two/base.css"), ".base { color: var(--ink2); }\n");
    writeFileSync(join(t, "src/two/list.css"), "/* 一覧 */\n.list { color: var(--ink3); }\n");
    const r = run(t, "build.mjs");
    assert.equal(r.status, 0, r.stderr);
    const two = readFileSync(join(t, "dist/two/index.html"), "utf8");
    assert.ok(two.includes(".btn1") && two.indexOf(".btn1") < two.indexOf(".mine"), "ds.css の後に ds-app.css");
    assert.ok(two.indexOf(".list") < two.indexOf(".base"), "apps.json の css の順");
    assert.ok(!/経緯|行末|一覧|アプリだけ|説明|塊の/.test(two), "CSS、JS、HTML のコメントを落とす");
    assert.ok(two.includes('"// 文字列の中は残す"') && two.includes(".b{color:red}/**/.c{}"), "文字列の中と、字句の切れ目のコメントは残す");
    assert.ok(!two.includes("--ct-") || two.includes(".ct-head"), "部品の土台を入れた");
    // 並びに無いファイル、並びにあって無いファイルは止める
    writeFileSync(join(t, "src/two/extra.css"), ".x {}\n");
    const e = run(t, "build.mjs");
    assert.notEqual(e.status, 0);
    assert.match(e.stderr, /並びに無い extra\.css/);
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("build：部品のカタログ（\"catalog\": true）は :focus-visible に .cat-fv を足し、ライトとダークのトークンを .cat-light と .cat-dark に写す", { skip: existsSync(join(REPO, "src/catalog.html")) ? false : "src/catalog.html が無い" }, () => {
  const { t, first } = tree();
  try {
    writeFileSync(join(t, "src/tokens-app.css"), ":root {\n  --mine: #123456;\n}\n:root[data-theme=\"dark\"] {\n  --mine: #654321;\n}\n");
    assert.equal(run(t, "build.mjs").status, 0);
    const cat = readFileSync(join(t, "dist/catalog/index.html"), "utf8"), app = readFileSync(join(t, `dist/${first}/index.html`), "utf8");
    assert.match(cat, /\.cat-light \{[^}]*--mine: #123456/, "アプリだけのトークンも写す");
    assert.match(cat, /\.cat-dark \{[^}]*--mine: #654321/);
    assert.match(cat, /\.btn1:is\(:focus-visible, \.cat-fv\)/);
    assert.match(cat, /\.cat-light \{[^}]*--bg: #F4F3F0/);
    assert.match(cat, /\.cat-dark \{[^}]*--bg: #121316/);
    assert.ok(!app.includes(".cat-fv"), "カタログでないアプリには足さない");
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("build：アプリの差し込みは build の部品（tools）を受け取る。\"public\": false のアプリには public/ を写さない", () => {
  const { t } = tree();
  try {
    const apps = JSON.parse(readFileSync(join(t, "apps.json"), "utf8"));
    writeFileSync(join(t, "apps.json"), JSON.stringify({ ...apps, two: { ...apps.two, public: false } }));
    writeFileSync(join(t, "scripts/build-app.mjs"), `export async function page({ name, html, tools }) { return name === "two" ? html.replace("</p>", "</p><style>" + tools.fv(".z:focus-visible {}") + "</style>") : html; }
export async function files({ name, out, tools }) {
  if (name !== "two") return;
  const { writeFile } = await import("node:fs/promises");
  const js = "// 注釈\\nconst a = 1; /* 中 */\\nexport { a };\\n";
  tools.checkSyntax(js, { module: true, label: "extra.js" });
  await writeFile(new URL("extra.js", out), tools.stripJs(js));
  await writeFile(new URL("extra.css", out), tools.stripCss("/* 注釈 */\\n.a { color: var(--ink); }\\n"));
}
export async function after({ dist, tools }) { tools.checkSyntax("const ok = 1;", { module: false, label: "after" }); }
`);
    const r = run(t, "build.mjs");
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(t, "dist/two/data.json")) && !existsSync(join(t, "dist/two/img/a.png")), "public/ を写さない");
    assert.equal(readFileSync(join(t, "dist/two/extra.js"), "utf8"), "const a = 1;\nexport { a };\n");
    assert.equal(readFileSync(join(t, "dist/two/extra.css"), "utf8"), ".a { color: var(--ink); }\n");
    assert.ok(readFileSync(join(t, "dist/two/index.html"), "utf8").includes(".z:focus-visible"), "カタログでないアプリの fv は何もしない");
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("build：構文の誤りで止まり、元のファイル名と行を出し、前の dist を残す", () => {
  const { t, first } = tree();
  try {
    assert.equal(run(t, "build.mjs").status, 0);
    const before = hashDir(join(t, "dist"));
    breakLine(join(t, "src/two/app/10-view.js"), 3);
    let r = run(t, "build.mjs");
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /src\/two\/app\/10-view\.js の 3 行目に構文の誤り/);
    assert.equal(hashDir(join(t, "dist")), before, "前の dist がそのまま");
    assert.ok(!existsSync(join(t, "dist.tmp")));
    // つないでいないページの <script> は、ページと何個目かで出す
    writeFileSync(join(t, "src/two/app/10-view.js"), "view();\n");
    const page = join(t, "src/two.html");
    writeFileSync(page, readFileSync(page, "utf8") + "<script>\n  const x = ;\n</script>\n");
    r = run(t, "build.mjs");
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /src\/two\.html の <script> 2 個目 の \d+ 行目に構文の誤り/);
    assert.equal(hashDir(join(t, "dist")), before);
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("build：アプリの差し込み（scripts/build-app.mjs）が途中で止めても、欠けた dist を残さず、publish-files --changed は null を出さない", () => {
  const { t, first } = tree();
  try {
    writeFileSync(join(t, "scripts/build-app.mjs"), `export async function files({ name, out }) {\n  const { writeFile } = await import("node:fs/promises");\n  await writeFile(new URL("made.json", out), JSON.stringify({ name }));\n  if (process.env.FAIL === name) throw new Error("データが読めない");\n}\n`);
    assert.equal(run(t, "build.mjs").status, 0);
    assert.ok(existsSync(join(t, "dist/two/made.json")), "差し込みが書いたファイル");
    assert.equal(run(t, "publish-files.mjs", ["--mark", first]).status, 0);
    const before = hashDir(join(t, "dist"));
    const r = run(t, "build.mjs", [], { FAIL: "two" });
    assert.notEqual(r.status, 0);
    assert.equal(hashDir(join(t, "dist")), before, "前の dist がそのまま");
    const p = run(t, "publish-files.mjs", ["--changed", first]);
    assert.equal(p.status, 0, p.stderr);
    const out = JSON.parse(p.stdout)[first];
    assert.deepEqual(out.files, {});
    assert.equal(out.changed, false);
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("publish-files：作り終えた印の無い dist は断る。無くなったファイルだけ null。版の日時だけの違いは changed にしない", () => {
  const { t } = tree();
  try {
    assert.equal(run(t, "build.mjs").status, 0);
    assert.equal(run(t, "publish-files.mjs", ["--mark", "two"]).status, 0);
    const idx = join(t, "dist/two/index.html"), sj = join(t, "dist/build.json");
    const stamp = JSON.parse(readFileSync(sj, "utf8"));
    const other = stamp.built === "1/1 00:00" ? "1/2 00:00" : "1/1 00:00";
    writeFileSync(idx, readFileSync(idx, "utf8").split(stamp.built).join(other));
    writeFileSync(sj, JSON.stringify({ ...stamp, built: other }));
    let out = JSON.parse(run(t, "publish-files.mjs", ["--changed", "two"]).stdout).two;
    assert.equal(out.changed, false);
    assert.equal(out.file_path, "dist/two/index.html");
    writeFileSync(idx, readFileSync(idx, "utf8") + "\n<!-- x -->");
    out = JSON.parse(run(t, "publish-files.mjs", ["--changed", "two"]).stdout).two;
    assert.equal(out.changed, true);
    assert.deepEqual(out.files, {});
    rmSync(join(t, "dist/two/data.json"));
    writeFileSync(join(t, "dist/two/img/a.png"), "b");
    out = JSON.parse(run(t, "publish-files.mjs", ["--changed", "two"]).stdout).two;
    assert.deepEqual(out.files, { "img/a.png": "dist/two/img/a.png", "data.json": null });
    // 初回（--changed なし）はすべて
    out = JSON.parse(run(t, "publish-files.mjs", ["two"]).stdout).two;
    assert.ok("img/a.png" in out.files && !("index.html" in out.files));
    rmSync(sj);
    const p = run(t, "publish-files.mjs", ["--changed", "two"]);
    assert.notEqual(p.status, 0);
    assert.equal(p.stdout, "");
    assert.match(p.stderr, /build\.json/);
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("publish-files：前に公開した絵（img/sheet/）がいまの build に無ければ、--changed は公開を止める", () => {
  const t = mkdtempSync(join(tmpdir(), "publish-noimg-"));
  try {
    mkdirSync(join(t, "scripts"));
    cpSync(join(REPO, "scripts/publish-files.mjs"), join(t, "scripts/publish-files.mjs"));
    writeFileSync(join(t, "apps.json"), JSON.stringify({ one: { url: null, icon: null } }));
    mkdirSync(join(t, "dist/one/img/sheet"), { recursive: true });
    writeFileSync(join(t, "dist/build.json"), JSON.stringify({ apps: ["one"], built: "1/1 00:00" }));
    writeFileSync(join(t, "dist/one/index.html"), "<p>絵あり</p>");
    writeFileSync(join(t, "dist/one/img/index.json"), "{}");
    writeFileSync(join(t, "dist/one/img/sheet/pk-0.webp"), "x");
    const go = (...a) => spawnSync(process.execPath, [join(t, "scripts/publish-files.mjs"), ...a], { cwd: t, encoding: "utf8" });
    assert.equal(go("--mark", "one").status, 0);
    // 絵を取れなかった build
    rmSync(join(t, "dist/one/img/sheet"), { recursive: true });
    writeFileSync(join(t, "dist/one/index.html"), "<p>絵なし</p>");
    let p = go("--changed", "one");
    assert.equal(p.status, 1);
    assert.equal(JSON.parse(p.stdout).reason, "no-img");
    assert.match(p.stderr, /絵が消える/);
    p = go("--changed", "--allow-no-img", "one");
    assert.equal(p.status, 0, p.stderr);
    assert.equal(JSON.parse(p.stdout).one.files["img/sheet/pk-0.webp"], null);
    // 初回の公開（前の控えが無い）は止めない
    rmSync(join(t, "published.json"));
    assert.equal(go("--changed", "one").status, 0);
  } finally { rmSync(t, { recursive: true, force: true }); }
});

test("publish-files：repository のパスに空白や日本語があっても、files のパスがずれない（--mark と --changed も通る）", () => {
  const base = mkdtempSync(join(tmpdir(), "publish-path-")), t = join(base, "my app 個人");
  try {
    mkdirSync(join(t, "scripts"), { recursive: true });
    cpSync(join(REPO, "scripts/publish-files.mjs"), join(t, "scripts/publish-files.mjs"));
    writeFileSync(join(t, "apps.json"), JSON.stringify({ one: { url: null, icon: null } }));
    mkdirSync(join(t, "dist/one/sub 図"), { recursive: true });
    writeFileSync(join(t, "dist/build.json"), JSON.stringify({ apps: ["one"], built: "1/1 00:00" }));
    writeFileSync(join(t, "dist/one/index.html"), "<p>1/1 00:00</p>");
    writeFileSync(join(t, "dist/one/sub 図/x.js"), "x");
    const go = (...a) => spawnSync(process.execPath, [join(t, "scripts/publish-files.mjs"), ...a], { cwd: t, encoding: "utf8" });
    let p = go("one");
    assert.equal(p.status, 0, p.stderr);
    assert.deepEqual(JSON.parse(p.stdout).one.files, { "sub 図/x.js": "dist/one/sub 図/x.js" });
    assert.equal(go("--mark", "one").status, 0);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(t, "published.json"), "utf8")).one).sort(), ["index.html", "sub 図/x.js"]);
    p = go("--changed", "one");
    assert.equal(p.status, 0, p.stderr);
    assert.equal(JSON.parse(p.stdout).one.changed, false);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("lint-names：ファイルをまたぐ重なりと綴り違いを、元のファイルと行で見つける", () => {
  const d = mkdtempSync(join(tmpdir(), "lint-test-"));
  try {
    writeFileSync(join(d, "00-a.js"), "var shared = 1;\nfunction draw() { return shared + window.innerWidth; }\n");
    writeFileSync(join(d, "10-b.js"), "// b\nvar shared = 2;\nconst x = drwa();\nif (typeof maybe === 'undefined') draw();\n");
    const r = lintDir(new URL(`file://${d}/`), { label: "" });
    assert.deepEqual(r.dups, [{ name: "shared", at: ["00-a.js:1", "10-b.js:2"] }]);
    assert.deepEqual(r.undef, [{ name: "drwa", at: ["10-b.js:3"] }]);
    // 関数に包んでつなぐ形（wrap）と、ほかのファイルが window に置く名前（globals）
    const w = lintDir(new URL(`file://${d}/`), { label: "", globals: ["drwa"], wrap: (b) => `window.MOUNT = () => {\n${b}\n};\n` });
    assert.deepEqual(w.undef, []);
    writeFileSync(join(d, "20-c.js"), "let x = 2;\n");
    assert.match(lintDir(new URL(`file://${d}/`), { label: "" }).parse, /^20-c\.js:1: /);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
