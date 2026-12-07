// テンプレート（claude-app-template）の変更を、作成済みのアプリに取り込み直す。アプリの repository で撃つ。
//   node scripts/template-sync.mjs <テンプレートの場所>                    # 違いを出すだけ（書かない）
//   node scripts/template-sync.mjs <テンプレートの場所> --write            # files のファイルを、テンプレートのものに置き換える
//   node scripts/template-sync.mjs <テンプレートの場所> --write --force    # アプリで書き換えたファイルも置き換える（違いを確かめてから）
// <テンプレートの場所> は、clone したディレクトリか、git の URL（一時のディレクトリに clone する）。
// 取り込むファイルは、テンプレートの template-files.json が決める（新しい版の一覧で取り込む。一覧そのものも取り込む）：
//  - files：テンプレートが正本の、どのアプリでも同じファイル。アプリでは書き換えない。--write で置き換える
//  - manual：アプリが中身を足しているファイル（package.json、CLAUDE.md など）。上書きせず、違う行の数だけを出す。手で合わせる
//  - app：アプリだけの追記の置き場（design-system-app.md、build-app.mjs など）。テンプレートは触らない（あるかを出すだけ）
// files でも、アプリの中身が前に取り込んだ版（template.json の commit）のものと違えば、アプリで書き換えたとみて上書きしない。
// template.json が無い（一度も取り込んでいない）か、その版がテンプレートの git に無いときも、違うファイルは上書きしない。
// そのようなファイルが 1 つでもあれば、--write は何も書かずに止まり、そのファイルを並べる（アプリの追記は app の欄の別ファイルへ移すか、
// 違いを確かめてから --force）。テンプレートの作業木に commit していない変更が files にあるときも、--write は止まる（版と中身がずれるため）。
// 取り込んだら、npm test と npm run test:slow を通してから commit する。アプリで直したくなった files のファイルは、テンプレートで直してから取り込む
// 取り込んだテンプレートの版（git の commit）は template.json に書く（次に取り込むときに、どこから変わったかを git log で見るため。上書きしてよいかの起点にもする）
// アプリに要らない files（例：設計を別の repository でするアプリの design-template.md）は、template.json の skip に並べる。取り込まず、無くても足さない
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2), write = args.includes("--write"), force = args.includes("--force"), from = args.find((a) => !a.startsWith("--"));
if (!from) { console.error("使い方：node scripts/template-sync.mjs <テンプレートのディレクトリか git の URL> [--write [--force]]"); process.exit(2); }

let src = from, tmp = null, code = 0;
if (!existsSync(from)) {
  tmp = mkdtempSync(join(tmpdir(), "template-"));
  // 浅くしない（前に取り込んだ版のファイルを git show で読むため）
  const r = spawnSync("git", ["clone", "--quiet", from, tmp], { encoding: "utf8" });
  if (r.status !== 0) { console.error(`テンプレートを clone できません：${r.stderr}`); process.exit(1); }
  src = tmp;
}
try {
  const listFile = join(src, "template-files.json");
  if (!existsSync(listFile)) { console.error(`${listFile} がありません（テンプレートの場所が違うか、古い版のテンプレート）`); process.exit(1); }
  const list = JSON.parse(readFileSync(listFile, "utf8"));
  const read = (base, f) => (existsSync(join(base, f)) ? readFileSync(join(base, f)) : null);
  const lines = (b) => (b ? b.toString("utf8").split("\n") : []);
  // 違う行の数（大まかな目安。並びの違いは数えない）
  const diffCount = (a, b) => { const x = new Set(lines(a)), y = new Set(lines(b)); return lines(b).filter((l) => !x.has(l)).length + lines(a).filter((l) => !y.has(l)).length; };
  const git = (...a) => spawnSync("git", ["-C", src, ...a], { encoding: "buffer" });
  const isGit = git("rev-parse", "--is-inside-work-tree").status === 0;
  const head = isGit ? git("rev-parse", "HEAD").stdout.toString().trim() || null : null;
  // 前に取り込んだ版。そのときのファイルの中身を、上書きしてよいかの起点にする
  const synced = existsSync(join(root, "template.json")) ? JSON.parse(readFileSync(join(root, "template.json"), "utf8")).commit ?? null : null;
  const baseOk = !!(isGit && synced && git("cat-file", "-e", `${synced}^{commit}`).status === 0);
  const baseOf = (f) => { if (!baseOk) return null; const r = git("show", `${synced}:${f}`); return r.status === 0 ? r.stdout : null; };

  const skip = new Set(existsSync(join(root, "template.json")) ? JSON.parse(readFileSync(join(root, "template.json"), "utf8")).skip ?? [] : []);
  const changed = [], added = [], same = [], kept = [];
  for (const f of list.files || []) {
    if (skip.has(f)) continue;
    const t = read(src, f), a = read(root, f);
    if (!t) { console.log(`テンプレートに無い：${f}（一覧の誤り）`); continue; }
    if (a && a.equals(t)) { same.push(f); continue; }
    if (!a) { added.push({ f, t }); continue; }
    // 書く前に数える（書いた後では、いつも 0 になる）
    const n = diffCount(a, t), base = baseOf(f);
    (base && a.equals(base) ? changed : kept).push({ f, t, n });
  }
  // テンプレートの作業木の、commit していない files の変更（書くと template.json の版と中身がずれる）
  const dirty = isGit && !tmp ? git("status", "--porcelain", "--", ...(list.files || [])).stdout.toString().split("\n").filter(Boolean) : [];
  const stop = write && !force && (kept.length > 0 || dirty.length > 0);
  const did = write && !stop;
  const toWrite = did ? [...changed, ...added, ...(force ? kept : [])] : [];
  for (const { f, t } of toWrite) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); }

  const verb = (w, d) => (did ? w : d);
  if (skip.size) console.log(`skip（template.json。取り込まない）：${[...skip].join("、")}`);
  console.log(`files：同じ ${same.length}、${verb("置き換えた", "違う")} ${changed.length}、${verb("足した", "アプリに無い")} ${added.length}、アプリで書き換えた ${kept.length}`);
  for (const { f, n } of changed) console.log(`  ${verb("置き換えた", "違う")}：${f}（${n} 行ほど）`);
  for (const { f } of added) console.log(`  ${verb("足した", "アプリに無い")}：${f}`);
  if (kept.length) {
    const why = !synced ? "template.json が無く、前に取り込んだ版が分からない" : !baseOk ? `前に取り込んだ版 ${synced} がテンプレートの git に無い` : `前に取り込んだ版 ${synced} のものとも違う`;
    console.log(`アプリで書き換えた files（${why}。${did ? "--force で置き換えた" : "上書きしない"}）：`);
    for (const { f, n } of kept) console.log(`  ${f}（${n} 行ほど）`);
  }
  if (dirty.length) console.log(`テンプレートの作業木に commit していない変更がある（template.json の版と中身がずれる）：\n${dirty.map((l) => `  ${l}`).join("\n")}`);
  const manual = (list.manual || []).filter((f) => { const t = read(src, f), a = read(root, f); return t && !(a && a.equals(t)); });
  if (manual.length) console.log(`manual（手で合わせる。上書きしない）：\n${manual.map((f) => `  ${f}：${read(root, f) ? `違う行 ${diffCount(read(root, f), read(src, f))}` : "アプリに無い"}`).join("\n")}`);
  const app = (list.app || []).filter((f) => existsSync(join(root, f)));
  if (app.length) console.log(`app（アプリだけの追記。触らない）：${app.join("、")}`);
  if (stop) {
    console.error("何も書かずに止めました。アプリの追記は app の欄の別ファイルへ移すか、違いを確かめてから --force を付けてください。テンプレートの変更は commit してから取り込んでください");
    code = 1;
  } else if (did) {
    writeFileSync(join(root, "template.json"), JSON.stringify({ commit: head, ...(dirty.length ? { dirty: true } : {}), ...(skip.size ? { skip: [...skip] } : {}), synced_at: new Date().toISOString().slice(0, 10) }, null, 1) + "\n");
    console.log(`template.json に版 ${head ?? "（git でない）"} を書きました${dirty.length ? "（作業木の変更を含むので dirty: true）" : ""}。npm test と npm run test:slow を通してから commit してください`);
  }
} finally { if (tmp) rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
