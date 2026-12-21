// 利用者のリポジトリの標準の手順（scripts/user.mjs）を、手元の架空の upstream（bare リポジトリと tag）と利用者のリポジトリで試す。
// build は撃たない（--no-build）。公開と予定のタスクは Claude の道具なので、ここでは出力の形だけを見る
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, copyFileSync, symlinkSync, readlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = new URL("../scripts/user.mjs", import.meta.url).pathname;
const sh = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } }).trim();
const put = (dir, f, s) => { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), typeof s === "string" ? s : JSON.stringify(s, null, 1) + "\n"); };
const box = (n) => ({ schema_version: 3, pokemon: Array.from({ length: n }, (_, i) => ({ nickname: `N${i}`, species_ja: "ピカチュウ" })) });

function run(root, upstream, ...args) {
  try {
    const out = execFileSync("node", [SCRIPT, ...args, "--no-build"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, USER_ROOT: root, UPSTREAM: upstream, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
    return JSON.parse(out.trim().split("\n").pop());
  } catch (e) { return { code: e.status, ...JSON.parse(String(e.stdout).trim().split("\n").pop() || "{}") }; }
}

// 架空の upstream：v0.1.0 と v0.2.0。user/ は .gitignore で外し、雛形は user.example/
function makeUpstream() {
  const w = mkdtempSync(join(tmpdir(), "up-w-")), bare = mkdtempSync(join(tmpdir(), "up-b-"));
  sh(w, "init", "-q", "-b", "main");
  put(w, ".gitignore", "node_modules/\nuser/\n");
  put(w, "VERSION", "0.1.0\n");
  put(w, "app.js", "v1\n");
  put(w, "style.css", "a1\nb\nc\nd\ne\n");
  put(w, "old.js", "消える\n");
  put(w, ".github/workflows/ci.yml", "ci1\n");
  symlinkSync("app.js", join(w, "link.js")); // 相対の symlink（test/fixtures/db-empty の形）
  put(w, "user.example/owner.json", { repository: "", task_mark: "", url: {} });
  put(w, "user.example/my-pokemon.json", box(0));
  sh(w, "add", "-A"); sh(w, "commit", "-q", "-m", "v0.1.0"); sh(w, "tag", "v0.1.0");
  put(w, "VERSION", "0.2.0\n");
  put(w, "app.js", "v2\n");
  put(w, "style.css", "a2\nb\nc\nd\ne\n");
  rmSync(join(w, "old.js"));
  put(w, "new.js", "増える\n");
  put(w, ".github/workflows/ci.yml", "ci2\n");
  sh(w, "add", "-A"); sh(w, "commit", "-q", "-m", "v0.2.0"); sh(w, "tag", "v0.2.0");
  sh(bare, "init", "-q", "--bare");
  sh(w, "push", "-q", bare, "main", "--tags");
  return { w, bare };
}

// 利用者のリポジトリ：v0.1.0 の中身をテンプレートから作った形（履歴は引き継がない）
function makeUser(up, ref = "refs/tags/v0.1.0") {
  const r = mkdtempSync(join(tmpdir(), "user-"));
  sh(r, "init", "-q", "-b", "main");
  sh(r, "fetch", "-q", up.bare, ref);
  sh(r, "read-tree", "-u", "--reset", "FETCH_HEAD");
  sh(r, "commit", "-q", "-m", "Initial commit");
  return r;
}

test("setup：雛形から user/ を作り、.gitignore から外し、設定を書く", () => {
  const up = makeUpstream(), r = makeUser(up);
  const o = run(r, up.bare, "setup", "--repo", "alice/box");
  assert.equal(o.ok, true);
  assert.equal(o.made_user, true);
  assert.ok(!readFileSync(join(r, ".gitignore"), "utf8").includes("user/"));
  const owner = JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8"));
  assert.equal(owner.repository, "alice/box");
  assert.equal(owner.task_mark, "[書き戻し alice/box]");
  // 2 回目は user/ を残す
  put(r, "user/my-pokemon.json", box(3));
  assert.equal(run(r, up.bare, "setup", "--repo", "alice/box").made_user, false);
  assert.equal(JSON.parse(readFileSync(join(r, "user/my-pokemon.json"), "utf8")).pokemon.length, 3);
  // URL と予定のタスクの文
  assert.equal(run(r, up.bare, "set-url", "box", "https://claude.ai/artifact/abc").ok, true);
  assert.equal(JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8")).url.box, "https://claude.ai/artifact/abc");
  assert.equal(run(r, up.bare, "set-url", "box", "https://example.com/x").ok, false);
  // 相談の会話：プロジェクトは ?thread=none を付け直し、クラウドのセッションはそのまま
  const chat = () => JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8")).chat;
  assert.equal(run(r, up.bare, "set-chat", "https://claude.ai/code/project/chan_abc?thread=cmsg_x", "--no-build").ok, true);
  assert.equal(chat(), "https://claude.ai/code/project/chan_abc?thread=none");
  assert.equal(run(r, up.bare, "set-chat", "https://claude.ai/code/session_01abc", "--no-build").ok, true);
  assert.equal(chat(), "https://claude.ai/code/session_01abc");
  assert.equal(run(r, up.bare, "set-chat", "https://example.com/x", "--no-build").ok, false);
  assert.equal(run(r, up.bare, "set-chat", "", "--no-build").ok, true);
  assert.equal(chat(), "");
  const p = execFileSync("node", [SCRIPT, "task-prompt"], { env: { ...process.env, USER_ROOT: r }, encoding: "utf8" });
  assert.match(p, /^\[書き戻し alice\/box\]\n/);
});

const subjects = (r) => sh(r, "log", "--format=%s").split("\n");
const read = (r, f) => readFileSync(join(r, f), "utf8");

test("update：user/ 以外を tag の中身に置き換え、直していなければ当て直さない", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "user/my-pokemon.json", box(4));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  const o = run(r, up.bare, "update", "v0.2.0");
  assert.equal(o.ok, true, o.error);
  assert.equal(o.from, "v0.1.0"); assert.equal(o.to, "v0.2.0");
  assert.deepEqual(o.custom.files, []);
  assert.equal(read(r, "app.js"), "v2\n");
  assert.ok(existsSync(join(r, "new.js")));
  assert.ok(!existsSync(join(r, "old.js")));
  assert.equal(read(r, "VERSION"), "0.2.0\n");
  assert.equal(JSON.parse(read(r, "user/my-pokemon.json")).pokemon.length, 4);
  assert.ok(!read(r, ".gitignore").includes("user/"), "置き換えの後も user/ は git に入る");
  assert.equal(sh(r, "status", "--porcelain"), "");
  assert.equal(subjects(r)[0], "アップデート：v0.1.0 → v0.2.0");
  assert.equal(readlinkSync(join(r, "link.js")), "app.js", "symlink の先は相対のまま（一時の置き場の絶対のパスにしない）");
  // 続けて前の版に戻す：symlink があっても止まらない（前は先の無い symlink で止まった）
  const o2 = run(r, up.bare, "update", "v0.1.0");
  assert.equal(o2.ok, true, JSON.stringify(o2));
  assert.deepEqual(o2.custom.files, []);
  assert.equal(readlinkSync(join(r, "link.js")), "app.js");
  // 無い版、汚れた作業ツリーは止める
  assert.equal(run(r, up.bare, "update", "v9.9.9").ok, false);
  put(r, "app.js", "x\n");
  assert.equal(run(r, up.bare, "update", "v0.2.0").ok, false);
});

test("update：自分好みの直しを新しい版に当て直し、次のアップデートでも残す", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  // 頼まれて直す：style.css の終わりの行を変え、ファイルを足す。メモは user/custom.md
  put(r, "style.css", "a1\nb\nc\nd\n自分の色\n");
  put(r, "mine.js", "足した\n");
  put(r, "user/custom.md", "- 色を変える（style.css、mine.js）\n");
  const c = run(r, up.bare, "custom-commit", "自分好みに直す：色を変える");
  assert.equal(c.ok, true, c.error);
  assert.deepEqual(c.custom.sort(), ["mine.js", "style.css"]);
  assert.deepEqual(run(r, up.bare, "status").custom.sort(), ["mine.js", "style.css"]);
  // 書き戻し（user/ だけ）は直しに数えない
  put(r, "user/my-pokemon.json", box(2));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "書き戻し");
  const o = run(r, up.bare, "update", "v0.2.0");
  assert.equal(o.ok, true, o.error);
  assert.deepEqual(o.custom.files.sort(), ["mine.js", "style.css"]);
  assert.deepEqual(o.custom.conflicts, []);
  assert.equal(o.custom.committed, true);
  assert.equal(read(r, "style.css"), "a2\nb\nc\nd\n自分の色\n", "新しい版の直しと自分の直しの両方が入る");
  assert.equal(read(r, "mine.js"), "足した\n");
  assert.equal(read(r, "app.js"), "v2\n");
  assert.equal(read(r, "user/custom.md"), "- 色を変える（style.css、mine.js）\n");
  assert.equal(sh(r, "status", "--porcelain"), "");
  assert.deepEqual(subjects(r).slice(0, 2), ["自分好みの直しを当て直す：v0.2.0", "アップデート：v0.1.0 → v0.2.0"]);
  assert.equal(sh(r, "show", "HEAD~1:style.css"), "a2\nb\nc\nd\ne", "アップデートの commit は版の中身だけ（次の元になる）");
  // 次の版：元は前のアップデートの commit なので、直しは同じ 2 つのまま
  put(up.w, "VERSION", "0.3.0\n"); put(up.w, "style.css", "a3\nb\nc\nd\ne\n");
  sh(up.w, "add", "-A"); sh(up.w, "commit", "-q", "-m", "v0.3.0"); sh(up.w, "tag", "v0.3.0");
  sh(up.w, "push", "-q", up.bare, "main", "--tags");
  const o2 = run(r, up.bare, "update", "v0.3.0");
  assert.equal(o2.ok, true, o2.error);
  assert.deepEqual(o2.custom.files.sort(), ["mine.js", "style.css"]);
  assert.equal(read(r, "style.css"), "a3\nb\nc\nd\n自分の色\n");
  // 前の版に戻しても直しは残る
  const o3 = run(r, up.bare, "update", "v0.1.0");
  assert.equal(o3.ok, true, o3.error);
  assert.equal(read(r, "style.css"), "a1\nb\nc\nd\n自分の色\n");
  assert.ok(existsSync(join(r, "mine.js")));
});

test("update：ぶつかった直しは作業ツリーに残し、custom-commit で仕上げるか諦める", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  put(r, "app.js", "自分の v1\n");
  put(r, "old.js", "消える版を直した\n");
  put(r, "style.css", "a1\nb\nc\nd\n自分の色\n");
  assert.equal(run(r, up.bare, "custom-commit", "自分好みに直す").ok, true);
  const o = run(r, up.bare, "update", "v0.2.0");
  assert.equal(o.ok, true, o.error);
  assert.deepEqual(o.custom.conflicts.sort(), ["app.js", "old.js"]);
  assert.equal(o.custom.committed, false);
  assert.match(o.custom.next, /custom-commit/);
  assert.equal(subjects(r)[0], "アップデート：v0.1.0 → v0.2.0", "版の中身の commit はできている");
  assert.match(read(r, "app.js"), /^<<<<<<< /m);
  assert.equal(read(r, "style.css"), "a2\nb\nc\nd\n自分の色\n", "ぶつからなかった直しは当たっている");
  // 印が残っていれば止める
  const bad = run(r, up.bare, "custom-commit", "自分好みの直しを当て直す：v0.2.0");
  assert.equal(bad.ok, false); assert.deepEqual(bad.conflicts, ["app.js"]);
  // app.js は Claude が新しい版に合わせて直し、old.js（新しい版で消えた）は諦める
  put(r, "app.js", "自分の v2\n");
  const d = run(r, up.bare, "custom-commit", "自分好みの直しを当て直す：v0.2.0", "--drop", "old.js");
  assert.equal(d.ok, true, d.error);
  assert.ok(!existsSync(join(r, "old.js")));
  assert.deepEqual(d.custom.sort(), ["app.js", "style.css"]);
  assert.equal(sh(r, "status", "--porcelain"), "");
  assert.equal(run(r, up.bare, "custom-commit", "空").ok, false, "変更が無ければ止める");
});

test("align：版と版の間の main から作ったリポジトリは、中身を VERSION の版の tag にそろえてから直しを数える", () => {
  const up = makeUpstream();
  // v0.2.0 の後の main（tag の無い commit）からテンプレートで作る
  put(up.w, "app.js", "v2.1\n");
  sh(up.w, "add", "-A"); sh(up.w, "commit", "-q", "-m", "main だけ");
  sh(up.w, "push", "-q", up.bare, "main");
  const r = makeUser(up, "refs/heads/main");
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  assert.deepEqual(run(r, up.bare, "status").custom, ["app.js"], "そろえる前は、tag に無い main の変更が直しに見える");
  const a = run(r, up.bare, "align");
  assert.equal(a.ok, true, a.error);
  assert.equal(a.version, "v0.2.0"); assert.deepEqual(a.files, ["app.js"]);
  assert.equal(read(r, "app.js"), "v2\n");
  assert.equal(subjects(r)[0], "版をそろえる：v0.2.0");
  assert.deepEqual(run(r, up.bare, "status").custom, []);
  assert.equal(run(r, up.bare, "align").commit, null, "そろっていれば commit しない");
  put(up.w, "VERSION", "0.3.0\n"); put(up.w, "app.js", "v3\n");
  sh(up.w, "add", "-A"); sh(up.w, "commit", "-q", "-m", "v0.3.0"); sh(up.w, "tag", "v0.3.0");
  sh(up.w, "push", "-q", up.bare, "main", "--tags");
  put(r, "new.js", "利用者が変えた\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "手で変える");
  const o = run(r, up.bare, "update", "v0.3.0");
  assert.equal(o.ok, true, o.error);
  assert.deepEqual(o.custom.files, ["new.js"]);
  assert.equal(read(r, "app.js"), "v3\n");
  assert.equal(read(r, "new.js"), "利用者が変えた\n");
});

test("align：テンプレートで作った直後（user/ の無いうち）にそろえてから setup できる", () => {
  const up = makeUpstream();
  put(up.w, "app.js", "v2.1\n");
  sh(up.w, "add", "-A"); sh(up.w, "commit", "-q", "-m", "main だけ");
  sh(up.w, "push", "-q", up.bare, "main");
  const r = makeUser(up, "refs/heads/main");
  const a = run(r, up.bare, "align", "v0.2.0", "--no-build");
  assert.equal(a.ok, true, a.error);
  assert.equal(read(r, "app.js"), "v2\n");
  assert.equal(run(r, up.bare, "setup", "--repo", "alice/box").ok, true);
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  assert.deepEqual(run(r, up.bare, "status").custom, []);
});

test("align：お試しから移すとき、指定した版（お試しと同じ版）にそろえて VERSION も合わせる", () => {
  const up = makeUpstream(), r = makeUser(up, "refs/tags/v0.2.0");
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  const a = run(r, up.bare, "align", "v0.1.0");
  assert.equal(a.ok, true, a.error);
  assert.equal(read(r, "VERSION"), "0.1.0\n");
  assert.ok(existsSync(join(r, "old.js")));
  assert.deepEqual(run(r, up.bare, "status").custom, []);
  assert.equal(run(r, up.bare, "align", "v9.9.9").reason, "no-tag");
});

// 利用者のリポジトリを、直し 1 件とバックアップ 60 件の履歴にする（クラウドの clone の深さより長い）
function longHistory(up) {
  const r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  put(r, "style.css", "a1\nb\nc\nd\n自分の色\n");
  assert.equal(run(r, up.bare, "custom-commit", "自分好みに直す：色").ok, true);
  for (let i = 1; i <= 60; i++) {
    put(r, "user/my-pokemon.json", box(i));
    const d = `2026-01-${String(1 + Math.floor(i / 3)).padStart(2, "0")}T12:00:00Z`;
    sh(r, "add", "-A");
    execFileSync("git", ["commit", "-q", "-m", `書き戻し ${i}`], { cwd: r, env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } });
  }
  return r;
}
const shallow = (r, depth = 1) => { const c = mkdtempSync(join(tmpdir(), "clone-")); sh(c, "clone", "-q", "--depth", String(depth), `file://${r}`, "."); return c; };

test("status：履歴の浅い clone でも、直しを VERSION の版の tag と比べて数える", () => {
  const up = makeUpstream(), r = longHistory(up);
  const c = shallow(r, 1);
  assert.equal(sh(c, "rev-parse", "--is-shallow-repository"), "true");
  assert.deepEqual(run(c, up.bare, "status").custom, ["style.css"]);
  // 浅い clone のままアップデートしても直しは残る
  const o = run(c, up.bare, "update", "v0.2.0");
  assert.equal(o.ok, true, o.error);
  assert.deepEqual(o.custom.files, ["style.css"]);
  assert.equal(read(c, "style.css"), "a2\nb\nc\nd\n自分の色\n");
});

test("status：履歴が 1 件（テンプレートで作った直後に直しを入れて squash した形）でも直しを数える", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "app.js", "自分の v1\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "--amend", "-m", "Initial commit");
  assert.equal(sh(r, "rev-list", "--count", "HEAD"), "1");
  assert.deepEqual(run(r, up.bare, "status").custom, ["app.js"]);
});

test("status：VERSION の版の tag が upstream に無いときは、版は教えて直しは数えず、update はそろえるよう止める", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "VERSION", "0.1.5\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  const o = run(r, up.bare, "status");
  assert.equal(o.ok, true); assert.equal(o.version, "v0.1.5");
  assert.equal(o.custom, null); assert.equal(o.custom_reason, "no-tag");
  const u = run(r, up.bare, "update", "v0.2.0");
  assert.equal(u.ok, false); assert.equal(u.reason, "no-tag"); assert.match(u.error, /align/);
});

test("status と custom-commit：upstream を読めなくても止めず、前に取った tag があれば直しを数える", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  const gone = join(tmpdir(), "no-such-upstream-" + process.pid);
  const s0 = run(r, gone, "status");
  assert.equal(s0.ok, true); assert.equal(s0.custom, null); assert.equal(s0.custom_reason, "no-access");
  put(r, "style.css", "a1\nb\nc\nd\n自分の色\n");
  const c = run(r, gone, "custom-commit", "自分好みに直す：色", "--no-build");
  assert.equal(c.ok, true, c.error); assert.equal(c.custom, null);
  assert.deepEqual(run(r, up.bare, "status").custom, ["style.css"]);
  // 一度取った tag は手元にあるので、読めなくても数えられる
  assert.deepEqual(run(r, gone, "status").custom, ["style.css"]);
});

test("直しの数え方：test/golden/ の画像、.github/workflows/ のワークフロー、custom.md に無い古いファイルは数えず、update で版の中身にする", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  // Muse のアップデートが書けなかった画像と、消せなかった古いファイル
  put(r, "test/golden/linux/a.png", "古い画像\n");
  put(r, ".github/workflows/ci.yml", "ci0（Muse が書けず残った古い版）\n");
  put(r, "leftover.js", "古い版のファイル\n");
  // 頼まれた直し（足したファイルは custom.md に名前がある）
  put(r, "style.css", "a1\nb\nc\nd\n自分の色\n");
  put(r, "mine.js", "足した\n");
  put(r, "user/custom.md", "- 色を変える（style.css、mine.js）\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "自分好みに直す");
  assert.deepEqual(run(r, up.bare, "status").custom.sort(), ["mine.js", "style.css"]);
  const o = run(r, up.bare, "update", "v0.2.0", "--no-build");
  assert.equal(o.ok, true, o.error);
  assert.equal(o.custom.committed, true, JSON.stringify(o.custom));
  assert.ok(!existsSync(join(r, "leftover.js")), "古いファイルは消える");
  assert.ok(!existsSync(join(r, "test/golden/linux/a.png")), "画像は版の中身になる");
  assert.equal(read(r, ".github/workflows/ci.yml"), "ci2\n", "ワークフローは版の中身になる");
  assert.ok(existsSync(join(r, "mine.js")));
  assert.match(read(r, "style.css"), /自分の色/);
});

test("直しの数え方：custom.md のパスは区切りの前後でだけ照らし、日本語の名前も数え、数えなかったファイルを出す", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "src/mine.js", "足した\n");
  put(r, "mine.js", "古い残り\n");
  put(r, "ine.js", "古い残り\n");
  put(r, "src/x/a.js", "書き方の違う足した\n");
  put(r, "メモ.js", "日本語の名前\n");
  put(r, "user/custom.md", "- 足す（src/mine.js、`メモ.js`）\n- src/x の a.js\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "自分好みに直す");
  const o = run(r, up.bare, "status");
  assert.deepEqual(o.custom.sort(), ["src/mine.js", "メモ.js"].sort());
  assert.deepEqual(o.uncounted.sort(), ["ine.js", "mine.js", "src/x/a.js"]);
  const u = run(r, up.bare, "update", "v0.2.0", "--no-build");
  assert.equal(u.ok, true, u.error);
  assert.deepEqual(u.custom.uncounted.sort(), ["ine.js", "mine.js", "src/x/a.js"]);
  assert.ok(existsSync(join(r, "メモ.js"))); assert.ok(existsSync(join(r, "src/mine.js")));
  assert.ok(!existsSync(join(r, "mine.js")));
});

test("update：tag にあるファイルを消した直しも、新しい版で消したまま当て直す", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  rmSync(join(r, "app.js"));
  put(r, "user/custom.md", "- app.js を外す\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "自分好みに直す");
  assert.deepEqual(run(r, up.bare, "status").custom, ["app.js"]);
  const u = run(r, up.bare, "update", "v0.2.0", "--no-build");
  assert.equal(u.ok, true, u.error);
  // v0.2.0 は app.js を変えているので、消した直しとぶつかる（作業ツリーに残して仕上げを任せる）
  assert.deepEqual(u.custom.conflicts, ["app.js"]);
});

test("align --force：直しも消えて版の tag の中身になり、user/ は残る", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "style.css", "a1\nb\nc\nd\n自分の色\n");
  put(r, "user/custom.md", "- 色を変える（style.css）\n");
  put(r, "user/my-pokemon.json", box(3));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "自分好みに直す");
  const a = run(r, up.bare, "align", "--force", "--no-build");
  assert.equal(a.ok, true, a.error); assert.deepEqual(a.files, ["style.css"]);
  assert.equal(read(r, "style.css"), "a1\nb\nc\nd\ne\n");
  assert.ok(existsSync(join(r, "user/custom.md")));
  assert.equal(JSON.parse(read(r, "user/my-pokemon.json")).pokemon.length, 3);
  assert.deepEqual(run(r, up.bare, "status").custom, []);
});

test("status：VERSION が無いときは版も直しも null で、理由を添える", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  rmSync(join(r, "VERSION"));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "VERSION なし");
  const o = run(r, up.bare, "status");
  assert.equal(o.ok, true); assert.equal(o.version, null);
  assert.equal(o.custom, null); assert.equal(o.custom_reason, "no-version");
});

test("align：user/custom.md のあるリポジトリは、直しが消えるので --force が無ければそろえない", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "style.css", "a1\nb\nc\nd\n自分の色\n");
  put(r, "user/custom.md", "- 色を変える（style.css）\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "自分好みに直す");
  const a = run(r, up.bare, "align", "v0.2.0");
  assert.equal(a.ok, false); assert.equal(a.reason, "has-custom");
  assert.match(read(r, "style.css"), /自分の色/);
});

test("restore：履歴の浅い clone でも、先に履歴を全部取って古い日のバックアップに戻す", () => {
  const up = makeUpstream(), r = longHistory(up);
  const c = shallow(r, 1);
  const o = run(c, up.bare, "restore", "2026-01-02");
  assert.equal(o.ok, true, o.error);
  assert.equal(sh(c, "rev-parse", "--is-shallow-repository"), "false");
  assert.equal(o.after, 5, "1 月 2 日の最後のバックアップ（5 体）");
});

test("latest：upstream の一番新しい版を出し、読めない upstream と無い版は理由を分けて止める", () => {
  const up = makeUpstream(), r = makeUser(up);
  sh(up.w, "tag", "v0.10.0"); sh(up.w, "tag", "nightly"); sh(up.w, "push", "-q", up.bare, "--tags");
  const o = run(r, up.bare, "latest");
  assert.equal(o.ok, true, o.error);
  assert.equal(o.latest, "v0.10.0", "数で比べる（文字の順なら v0.2.0）");
  assert.equal(o.current, "v0.1.0");
  assert.equal(o.newer, true);
  assert.deepEqual(o.tags, ["v0.10.0", "v0.2.0", "v0.1.0"]);
  // 読めない upstream
  const gone = join(tmpdir(), "no-such-upstream-" + process.pid);
  const n = run(r, gone, "latest");
  assert.equal(n.ok, false); assert.equal(n.reason, "no-access");
  assert.match(n.error, /ネットワークの設定/);
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  assert.equal(run(r, gone, "update", "v0.2.0").reason, "no-access");
  assert.equal(run(r, up.bare, "update", "v9.9.9").reason, "no-tag");
});

test("latest：ベータ版（末尾が 0 以外）は channel が beta のボックスだけが取る。古い値 test と release も読む", () => {
  const up = makeUpstream(), r = makeUser(up);
  sh(up.w, "tag", "v0.2.1"); sh(up.w, "tag", "v0.2.2"); sh(up.w, "push", "-q", up.bare, "--tags");
  const a = run(r, up.bare, "latest");
  assert.equal(a.latest, "v0.2.0", "user/ が無い（channel が無い）ときは安定版だけ");
  assert.equal(a.channel, "stable");
  assert.deepEqual(a.tags, ["v0.2.0", "v0.1.0"]);
  run(r, up.bare, "setup", "--repo", "alice/box");
  const owner = JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8"));
  const setCh = (ch) => writeFileSync(join(r, "user/owner.json"), JSON.stringify({ ...owner, channel: ch }, null, 1) + "\n");
  for (const [ch, want, latest] of [["beta", "beta", "v0.2.2"], ["test", "beta", "v0.2.2"], ["stable", "stable", "v0.2.0"], ["release", "stable", "v0.2.0"]]) {
    setCh(ch);
    const b = run(r, up.bare, "latest");
    assert.equal(b.latest, latest, ch); assert.equal(b.channel, want, ch);
  }
});

test("restore：前のバックアップの個体に戻し、URL は今のまま", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "user/my-pokemon.json", box(10));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "書き戻し 1");
  run(r, up.bare, "set-url", "box", "https://claude.ai/artifact/new");
  put(r, "user/custom.md", "- 色を変える\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "URL");
  put(r, "user/my-pokemon.json", box(2));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "書き戻し 2（減った）");
  const o = run(r, up.bare, "restore");
  assert.equal(o.ok, true, o.error);
  assert.equal(o.before, 2); assert.equal(o.after, 10);
  assert.equal(JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8")).url.box, "https://claude.ai/artifact/new");
  assert.equal(readFileSync(join(r, "user/custom.md"), "utf8"), "- 色を変える\n", "自分好みの直しのメモは戻さない");
  assert.equal(run(r, up.bare, "restore", "1999-01-01").ok, false);
  assert.equal(run(r, up.bare, "restore", "2026/1/1").ok, false);
});

test("guard：個体が 5 体以上かつ 2 割以上減ったら止める", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "user/my-pokemon.json", box(20));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "c");
  put(r, "user/my-pokemon.json", box(16));
  assert.equal(run(r, up.bare, "guard").ok, true); // 4 体
  put(r, "user/my-pokemon.json", box(15));
  const o = run(r, up.bare, "guard");
  assert.equal(o.ok, false); assert.equal(o.prev, 20); assert.equal(o.now, 15);
});

test("setup（--repo なし）：お試しモード。user/ を雛形から作り、repository は空のまま、.gitignore は変えない。後から --repo で自分専用モードへ移せ、戻せない", () => {
  const up = makeUpstream(), r = makeUser(up);
  const o = run(r, up.bare, "setup");
  assert.equal(o.ok, true); assert.equal(o.trial, true); assert.equal(o.made_user, true);
  assert.ok(readFileSync(join(r, ".gitignore"), "utf8").includes("user/"));
  assert.equal(JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8")).repository, "");
  const m = run(r, up.bare, "setup", "--repo", "alice/box");
  assert.equal(m.made_user, false); assert.equal(m.repository, "alice/box");
  assert.equal(run(r, up.bare, "setup").code, 1, "自分専用モードからお試しには戻さない");
});

test("state：個体の数と指紋を出し、--expect と合わなければ止める。キーの順は見ない", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup");
  put(r, "user/my-pokemon.json", { schema_version: 3, pokemon: [{ id: "a", level: 3 }] });
  const s = run(r, up.bare, "state");
  assert.equal(s.count, 1); assert.match(s.hash, /^sha256:[0-9a-f]{64}$/);
  put(r, "user/my-pokemon.json", { pokemon: [{ level: 3, id: "a" }], schema_version: 3 });
  assert.equal(run(r, up.bare, "state", "--expect", s.hash).match, true);
  put(r, "user/my-pokemon.json", { schema_version: 3, pokemon: [{ id: "a", level: 4 }] });
  const bad = run(r, up.bare, "state", "--expect", s.hash);
  assert.equal(bad.code, 1); assert.equal(bad.ok, false);
});
