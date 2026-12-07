// upstream リポジトリの決まり（設計書 12.2）を機械で止める。CI の lint の job が回す。
//   node scripts/lint-upstream.mjs           … 作業ツリー（git に入るファイル）を見る
//   node scripts/lint-upstream.mjs --dist    … build した dist/ も見る（ファイルの数、外部の URL）
//   node scripts/lint-upstream.mjs --user    … 利用者のリポジトリのアップデートの build（scripts/user.mjs update）。user/ と禁止語は見ず、権利と Artifact の決まりだけ（--dist を含む）
// 禁止語の一覧（開発者のニックネームなど）はリポジトリに書かず、環境変数 FORBIDDEN_WORDS（1 行 1 語）か
// FORBIDDEN_WORDS_FILE（そのファイル）で渡す。CI では GitHub Actions のシークレット FORBIDDEN_WORDS。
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

// 2. 個人を特定できるものを入れない：禁止語（シークレット）と、URL とメールアドレスの形
const words = USER_MODE ? [] : (process.env.FORBIDDEN_WORDS ?? (process.env.FORBIDDEN_WORDS_FILE ? readFileSync(process.env.FORBIDDEN_WORDS_FILE, "utf8") : "")).split("\n").map((w) => w.trim()).filter(Boolean);
if (!words.length && !USER_MODE) {
  if (process.env.CI) err("禁止語", "禁止語の一覧が空（シークレット FORBIDDEN_WORDS を設定する）");
  else console.warn("禁止語の一覧が無いので、禁止語は見ない（FORBIDDEN_WORDS_FILE で渡す）");
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 語の前は文字でないこと、後ろは文字でないか助詞（「〇〇の」「〇〇・」など）。「りんごさんヨーグルト」のような長い語の一部は当てない
const wordRe = words.length ? new RegExp(`(?<![\\p{L}\\p{N}ー])(${words.map(esc).join("|")})(?!(?![のはがをにとでやもへ])[\\p{L}\\p{N}ー])`, "gu") : null;
const SHAPES = [
  [/claude\.ai\/artifact\/[A-Za-z0-9]{8,}/g, "Artifact の URL"],
  [/claude\.ai\/(code\/)?session_[A-Za-z0-9]+/g, "セッションの URL"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "メールアドレス"],
];
const MAIL_OK = /^(noreply@anthropic\.com|[\w.+-]+@users\.noreply\.github\.com|.*@example\.(com|org))$/;
if (!USER_MODE) for (const f of files) {
  if (!TEXT.test(f) || f === "package-lock.json") continue;
  const s = read(f);
  const lineOf = (i) => s.slice(0, i).split("\n").length;
  if (wordRe) for (const m of s.matchAll(wordRe)) err("禁止語", `${f}:${lineOf(m.index)}：禁止語（${m[1].length} 文字）`);
  for (const [re, what] of SHAPES) for (const m of s.matchAll(re)) {
    if (what === "メールアドレス" && MAIL_OK.test(m[0])) continue;
    err("禁止語", `${f}:${lineOf(m.index)}：${what}（${m[0].slice(0, 24)}…）`);
  }
}

// 3. 権利の決まり：絵の素材を置かない。ゲームの絵は repository に置かず、build が配信から取る（scripts/fetch-img.mjs。2026-12-06）。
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
  console.error(`\n${new Set(errs).size} 件。upstream の決まり（設計書 12.2）に当たった`);
  process.exit(1);
}
console.log(`lint:upstream 通った（${files.length} ファイル${words.length ? `、禁止語 ${words.length}` : ""}）`);
