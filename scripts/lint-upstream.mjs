// upstream リポジトリの決まりを機械で止める。CI の lint の job が回す。
//   node scripts/lint-upstream.mjs           … 作業ツリー（git に入るファイル）を見る
//   node scripts/lint-upstream.mjs --dist    … build した dist/ も見る（ファイルの数、外部の URL）
//   node scripts/lint-upstream.mjs --user    … 利用者のリポジトリのアップデートの build（scripts/user.mjs update）。user/ と本文の形は見ず、権利と Artifact の決まりだけ（--dist を含む）
//   node scripts/lint-upstream.mjs --text    … 標準入力の文（Pull Request の本文と commit の本文）を、漏れると取り返せない形だけで見る
// 漏れると取り返せないもの（鍵とトークン、メールアドレス、Artifact の URL、画面収録とスクリーンショット）だけを止める。
// それ以外（ニックネーム、セッションの URL、開発の内情の説明）は止めず、見つけたら後から直す。
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../", import.meta.url).pathname;
const USER_MODE = process.argv.includes("--user");
const errs = [];
const err = (rule, msg) => errs.push(`[${rule}] ${msg}`);
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean).filter((f) => existsSync(join(ROOT, f)));
const TEXT = /\.(m?js|json|css|html|md|ya?ml|txt|py|sh)$/;
const read = (f) => readFileSync(join(ROOT, f), "utf8");

// 1. 個体のデータを入れない：user/ と、個体の形をした JSON（架空の固定データの置き場の外）
const FIXTURE_DIRS = ["test/fixtures/", "test/calc/", "test/scenes.json", "user.example/"];
if (!USER_MODE) for (const f of files) {
  if (f.startsWith("user/")) err("個体のデータ", `${f}：user/ は upstream に入れない`);
  if (!f.endsWith(".json") || FIXTURE_DIRS.some((d) => f.startsWith(d))) continue;
  const s = read(f);
  if (/"nickname"\s*:/.test(s) && /"species(_ja)?"\s*:/.test(s)) err("個体のデータ", `${f}：個体の形のデータ（nickname と species）。架空の固定データは test/fixtures/ に置く`);
}

// 2. 漏れると取り返せないもの：鍵とトークン、メールアドレス、Artifact の URL の形
const SHAPES = [
  [/claude\.ai\/(public\/)?artifacts?\/[A-Za-z0-9-]{8,}/g, "Artifact の URL"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "メールアドレス"],
  [/\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/g, "GitHub のトークン"],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/g, "Anthropic の鍵"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "AWS の鍵"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/g, "Google の鍵"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "Slack のトークン"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, "秘密鍵"],
];
const MAIL_OK = /^(noreply@anthropic\.com|[\w.+-]+@users\.noreply\.github\.com|.*@example\.(com|org))$/;
const scan = (s, where) => {
  const lineOf = (i) => s.slice(0, i).split("\n").length;
  for (const [re, what] of SHAPES) for (const m of s.matchAll(re)) {
    if (what === "メールアドレス" && MAIL_OK.test(m[0])) continue;
    err("漏れると取り返せないもの", `${where}:${lineOf(m.index)}：${what}（${m[0].slice(0, 12)}…）`);
  }
};
if (process.argv.includes("--text")) {
  scan(readFileSync(0, "utf8"), "本文");
  if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
  console.log("lint:upstream --text 通った");
  process.exit(0);
}
if (!USER_MODE) for (const f of files) {
  if (/\.(mp4|mov|webm|m4v|jpe?g|heic)$/i.test(f)) err("漏れると取り返せないもの", `${f}：画面収録やスクリーンショットを置かない`);
  if (f.endsWith(".png") && !f.startsWith("test/golden/")) err("漏れると取り返せないもの", `${f}：画像は基準画像（test/golden/）のほかに置かない`);
  if (!TEXT.test(f) || f === "package-lock.json") continue;
  scan(read(f), f);
}

// 3. 権利の決まり：絵の素材を置かない。ゲームの絵は repository に置かず、build が配信から取る。
//  public/img に置くのは一覧（index.json）だけ。取って開いた絵（public/img/<種類>/、svg.json）は .gitignore で外れるので、ここには出てこない
for (const f of files) if (f.startsWith("assets/")) err("絵", `${f}：素材の置き場 assets/ は使わない`);
for (const f of files) if (f.startsWith("public/img/") && f !== "public/img/index.json") err("絵", `${f}：ゲームの絵を repository に置かない（build が配信から取る。scripts/fetch-img.mjs）`);
const imgIdx = join(ROOT, "public/img/index.json");
if (existsSync(imgIdx)) {
  const idx = JSON.parse(readFileSync(imgIdx, "utf8"));
  if (idx.svg) err("絵", "public/img/index.json：svg（タイプとスキルの絵）を一覧に置かない（配信の束の svg.json）");
  for (const e of idx.files ?? []) if (typeof e !== "object" || Object.keys(e).some((k) => k !== "path" && k !== "sha256")) { err("絵", "public/img/index.json：files の項目は { path, sha256 } だけ（出所を書かない）"); break; }
}

// 3b. 文書の URL は [文字](URL) か <URL> の形にする（裸の URL は、すぐ後の全角の括弧や日本語まで GitHub がリンクに含める）。コードの中（``` と `…`）は見ない
if (!USER_MODE) for (const f of files) {
  if (!f.endsWith(".md")) continue;
  const s = read(f).replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, " ")).replace(/`[^`\n]*`/g, (m) => " ".repeat(m.length));
  for (const m of s.matchAll(/https?:\/\/[^\s)>\]]+/g)) {
    const before = s.slice(Math.max(0, m.index - 2), m.index);
    if (before === "](" || before.endsWith("<")) continue;
    err("文書", `${f}:${s.slice(0, m.index).split("\n").length}：裸の URL（${m[0].slice(0, 40)}）。[文字](URL) の形にする`);
  }
}

// 4. Artifact の制限：1 つの Artifact のファイルは 512 まで、外部の URL は許したものだけ
if (process.argv.includes("--dist") || USER_MODE) {
  const dist = join(ROOT, "dist");
  if (!existsSync(dist)) err("Artifact", "dist/ が無い（先に npm run build）");
  else {
    const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
    const ALLOW = new Set(["http://www.w3.org", "https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net", "https://claude.ai"]);
    for (const app of readdirSync(dist).filter((n) => statSync(join(dist, n)).isDirectory())) {
      const all = walk(join(dist, app));
      if (all.length > 512) err("Artifact", `dist/${app}：${all.length} ファイル（512 まで）`);
      for (const p of all.filter((p) => /\.(html|js|css|json)$/.test(p))) {
        for (const m of readFileSync(p, "utf8").matchAll(/https?:\/\/[A-Za-z0-9.-]+/g)) if (!ALLOW.has(m[0])) err("Artifact", `${p.slice(ROOT.length)}：許していない外部の URL ${m[0]}`);
      }
    }
  }
}

if (errs.length) {
  console.error([...new Set(errs)].join("\n"));
  console.error(`\n${new Set(errs).size} 件。upstream の決まり（CLAUDE.md の「upstream の規則」）に当たった`);
  process.exit(1);
}
console.log(`lint:upstream 通った（${files.length} ファイル）`);
