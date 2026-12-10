// 状態の持ち主：つないだページの JS（apps.json の各アプリの src/<app>/app/*.js）の最上段の let と var のうち、宣言したファイル（持ち主）の外で
//  書き換えられる名前を数える。面ごとにファイルを分けたページで、どの面が状態を変えるかを持ち主のファイルに集めるため。
//   node scripts/state-owners.mjs          # 持ち主の外の書き換えを、名前ごとにファイルと行で出す。1 つでもあれば 1 で終わる
// 書き換えは、名前そのものへの代入（=、+= など）、++／--、分割代入、for of の左。名前の先のプロパティを書く（data.db = …）のは数えない
// 持ち主の外から書くときは、持ち主のファイルに置いた関数（setX など）を呼ぶ。試験は test/state-owners.test.mjs
// 解析は scripts/lint-names.mjs と同じ playwright に同梱の babel（つなぎ方も build と同じ名前の順）
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const B = createRequire(import.meta.url)(fileURLToPath(new URL("node_modules/playwright/lib/transform/babelBundleImpl.js", root)));

// 1 つの区画（src/<app>/app/）の、最上段の let と var と、持ち主の外の書き換え
export function stateOwners(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
  const starts = [];
  let line = 1;
  const parts = files.map((f) => {
    const s = readFileSync(new URL(f, dir), "utf8");
    starts.push([line, f]);
    line += s.split("\n").length;
    return s;
  });
  const code = parts.join("\n");
  const at = (l) => { let m = starts[0]; for (const x of starts) if (x[0] <= l) m = x; else break; return [m[1], l - m[0] + 1]; };
  const ast = B.babelParse(code, "page.js", false);
  let prog;
  B.traverse(ast, { Program(p) { prog = p; p.stop(); } });
  const names = [], outside = [];
  for (const [name, b] of Object.entries(prog.scope.bindings)) {
    if (b.kind !== "let" && b.kind !== "var") continue;
    const [owner] = at(b.identifier.loc.start.line);
    const writes = b.constantViolations.map((p) => at(p.node.loc.start.line));
    const out = writes.filter(([f]) => f !== owner);
    names.push({ name, owner, writes: writes.length });
    if (out.length) outside.push({ name, owner, at: out.map(([f, l]) => `${f}:${l}`) });
  }
  return { files: files.length, lets: names.length, names, outside };
}

// apps.json の各アプリのうち、src/<app>/app/ があるもの
export function appDirs() {
  const apps = existsSync(new URL("apps.json", root)) ? Object.keys(JSON.parse(readFileSync(new URL("apps.json", root), "utf8"))) : [];
  return apps.map((a) => ({ label: `src/${a}/app/`, dir: new URL(`src/${a}/app/`, root) })).filter((x) => existsSync(x.dir));
}

if (import.meta.url === new URL(process.argv[1], "file://").href) {
  const dirs = appDirs();
  if (!dirs.length) { console.log("つないだ JS（src/<app>/app/）が無いので、調べるものはありません"); process.exit(0); }
  let bad = 0;
  for (const { label, dir } of dirs) {
    const r = stateOwners(dir);
    bad += r.outside.length;
    console.log(`${label}: ${r.files} ファイル、最上段の let と var ${r.lets}、持ち主の外で書き換えられる名前 ${r.outside.length}`);
    for (const o of r.outside) console.log(`  ${o.name}（持ち主 ${o.owner}）: ${o.at.join(" ")}`);
  }
  process.exit(bad ? 1 : 0);
}
