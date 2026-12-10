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
  put(w, "old.js", "消える\n");
  symlinkSync("app.js", join(w, "link.js")); // 相対の symlink（test/fixtures/db-empty の形）
  put(w, "user.example/owner.json", { repository: "", task_mark: "", url: {} });
  put(w, "user.example/my-pokemon.json", box(0));
  sh(w, "add", "-A"); sh(w, "commit", "-q", "-m", "v0.1.0"); sh(w, "tag", "v0.1.0");
  put(w, "VERSION", "0.2.0\n");
  put(w, "app.js", "v2\n");
  rmSync(join(w, "old.js"));
  put(w, "new.js", "増える\n");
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

test("update：user/ 以外を tag の中身に置き換え、手で変えたファイルを知らせる", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "user/my-pokemon.json", box(4));
  put(r, "app.js", "利用者が変えた\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  const o = run(r, up.bare, "update", "v0.2.0");
  assert.equal(o.ok, true, o.error);
  assert.equal(o.from, "v0.1.0"); assert.equal(o.to, "v0.2.0");
  assert.deepEqual(o.overwritten, ["app.js"]);
  assert.equal(readFileSync(join(r, "app.js"), "utf8"), "v2\n");
  assert.ok(existsSync(join(r, "new.js")));
  assert.ok(!existsSync(join(r, "old.js")));
  assert.equal(readFileSync(join(r, "VERSION"), "utf8"), "0.2.0\n");
  assert.equal(JSON.parse(readFileSync(join(r, "user/my-pokemon.json"), "utf8")).pokemon.length, 4);
  assert.ok(!readFileSync(join(r, ".gitignore"), "utf8").includes("user/"), "置き換えの後も user/ は git に入る");
  assert.equal(sh(r, "status", "--porcelain"), "");
  assert.equal(readlinkSync(join(r, "link.js")), "app.js", "symlink の先は相対のまま（一時の置き場の絶対のパスにしない）");
  // 続けて前の版に戻す：symlink があっても手で変えたファイルの検出が止まらない（前は先の無い symlink で止まった）
  const o2 = run(r, up.bare, "update", "v0.1.0");
  assert.equal(o2.ok, true, JSON.stringify(o2));
  assert.deepEqual(o2.overwritten, []);
  assert.equal(readlinkSync(join(r, "link.js")), "app.js");
  // 無い版、汚れた作業ツリーは止める
  assert.equal(run(r, up.bare, "update", "v9.9.9").ok, false);
  put(r, "app.js", "x\n");
  assert.equal(run(r, up.bare, "update", "v0.2.0").ok, false);
});

test("update：版と版の間の main から作ったリポジトリでも、触っていないファイルを手で変えたと知らせない", () => {
  const up = makeUpstream();
  // v0.2.0 の後の main（tag の無い commit）からテンプレートで作る
  put(up.w, "app.js", "v2.1\n");
  sh(up.w, "add", "-A"); sh(up.w, "commit", "-q", "-m", "main だけ");
  sh(up.w, "push", "-q", up.bare, "main");
  const r = makeUser(up, "refs/heads/main");
  run(r, up.bare, "setup", "--repo", "alice/box");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "セットアップ");
  put(up.w, "VERSION", "0.3.0\n"); put(up.w, "app.js", "v3\n");
  sh(up.w, "add", "-A"); sh(up.w, "commit", "-q", "-m", "v0.3.0"); sh(up.w, "tag", "v0.3.0");
  sh(up.w, "push", "-q", up.bare, "main", "--tags");
  put(r, "new.js", "利用者が変えた\n");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "手で変える");
  const o = run(r, up.bare, "update", "v0.3.0");
  assert.equal(o.ok, true, o.error);
  assert.deepEqual(o.overwritten, ["new.js"], "app.js は最初の commit のまま（tag の v0.2.0 とは違う）なので数えない");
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

test("latest：PATCH の版（試す版）は channel が test のボックスだけが取る", () => {
  const up = makeUpstream(), r = makeUser(up);
  sh(up.w, "tag", "v0.2.1"); sh(up.w, "tag", "v0.2.2"); sh(up.w, "push", "-q", up.bare, "--tags");
  const a = run(r, up.bare, "latest");
  assert.equal(a.latest, "v0.2.0", "user/ が無い（channel が無い）ときは出した版だけ");
  assert.equal(a.channel, "release");
  assert.deepEqual(a.tags, ["v0.2.0", "v0.1.0"]);
  run(r, up.bare, "setup", "--repo", "alice/box");
  const owner = JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8"));
  writeFileSync(join(r, "user/owner.json"), JSON.stringify({ ...owner, channel: "test" }, null, 1) + "\n");
  const b = run(r, up.bare, "latest");
  assert.equal(b.latest, "v0.2.2");
  assert.equal(b.channel, "test");
});

test("restore：前のバックアップの個体に戻し、URL は今のまま", () => {
  const up = makeUpstream(), r = makeUser(up);
  run(r, up.bare, "setup", "--repo", "alice/box");
  put(r, "user/my-pokemon.json", box(10));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "書き戻し 1");
  run(r, up.bare, "set-url", "box", "https://claude.ai/artifact/new");
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "URL");
  put(r, "user/my-pokemon.json", box(2));
  sh(r, "add", "-A"); sh(r, "commit", "-q", "-m", "書き戻し 2（減った）");
  const o = run(r, up.bare, "restore");
  assert.equal(o.ok, true, o.error);
  assert.equal(o.before, 2); assert.equal(o.after, 10);
  assert.equal(JSON.parse(readFileSync(join(r, "user/owner.json"), "utf8")).url.box, "https://claude.ai/artifact/new");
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
