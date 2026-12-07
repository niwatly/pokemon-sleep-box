// つないだページの JS の、名前の重なりと未定義の参照を見つける。
//   node scripts/lint-names.mjs          # apps.json の各アプリの src/<app>/app/ を調べる。見つかれば元のファイルと行を出して 1 で終わる
// src/<app>/app/*.js は build が名前の順につなぎ、1 つの scope（<script type="module"> の top-level など）を共有する。
// ファイルをまたいで同じ名前を 2 度宣言する（重なり）と、ページが起動しない（let／const）か、黙って上書きする（var、function）。
// 綴り違いの名前（未定義）は、その行を通るまで分からない。どちらも撮影を待たずに、ここで機械的に見つける。
// 解析は playwright に同梱の babel（node_modules/playwright/lib/transform/babelBundleImpl.js）を使う（新しい依存は足さない）。
// 未定義に数えないもの：ブラウザと JS の組み込み（下の BROWSER と、node の globalThis にあるもの）、typeof の中の名前。
// アプリだけの調べる先（関数に包んでつなぐ JS、window に置く名前など）は、scripts/lint-names-app.mjs が TARGETS の名前で export する配列に足す（無くてよい）。
//   形：{ dir: URL, label: "src/x/app/", globals: ["名前"], wrap: (body) => 包んだ文字列 }
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const B = createRequire(import.meta.url)(fileURLToPath(new URL("node_modules/playwright/lib/transform/babelBundleImpl.js", root)));

// ブラウザにだけある名前（node の globalThis に無いもの）。ページが使うものと、よく使う DOM の名前
const BROWSER = new Set(`window document location history navigator screen localStorage sessionStorage matchMedia getComputedStyle getSelection
requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback MutationObserver ResizeObserver IntersectionObserver
DOMMatrix DOMMatrixReadOnly DOMRect CSS innerHeight innerWidth outerHeight outerWidth devicePixelRatio scrollX scrollY scrollTo scrollBy visualViewport
addEventListener removeEventListener dispatchEvent alert confirm prompt open close print createImageBitmap
HTMLElement HTMLDetailsElement HTMLInputElement HTMLCanvasElement HTMLVideoElement HTMLImageElement Element Node NodeList Text DocumentFragment
Image ImageData OffscreenCanvas FileReader VideoDecoder VideoFrame EncodedVideoChunk AudioContext
KeyboardEvent PointerEvent MouseEvent TouchEvent CustomEvent InputEvent FocusEvent`.split(/\s+/));
const KNOWN = new Set([...BROWSER, ...Object.getOwnPropertyNames(globalThis)]);

// 1 つの区画（src/<app>/app/）を build と同じ形につなぎ、scope の最上段の名前を調べる。wrap はつないだものを包む形（関数の中に包むアプリだけ）、
// globals はページのほかのファイルが window に置く名前（未定義に数えない）
export function lintDir(dir, { wrap = (s) => s, label = dir, globals = [] } = {}) {
  const known = new Set([...KNOWN, ...globals]);
  const files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
  const body = files.map((f) => `// ---- ${f} ----\n` + readFileSync(new URL(f, dir), "utf8")).join("\n");
  const code = wrap(body);
  // 行 → 元のファイルと行（// ---- <file> ---- の行で区切る）
  const lines = code.split("\n"), marks = [];
  lines.forEach((l, i) => { const m = l.match(/^\/\/ ---- (.+) ----$/); if (m) marks.push([i + 1, m[1]]); });
  const where = (line) => { let m = null; for (const x of marks) if (x[0] <= line) m = x; else break; return m ? `${label}${m[1]}:${line - m[0]}` : `${label}(包み):${line}`; };
  let ast;
  try { ast = B.babelParse(code, "page.js", false); } catch (e) {
    return { files: files.length, top: 0, dups: [], undef: [], parse: `${e.loc ? where(e.loc.line) : label}: ${e.message.split("\n")[0]}` };
  }
  // 区画の scope：ふつうは Program、wrap で包んだものは包んだ関数の中
  let prog, scope;
  B.traverse(ast, { Program(p) { prog = p; p.stop(); } });
  scope = prog.scope;
  let stmts = prog.node.body;
  if (wrap(" ") !== " ") B.traverse(ast, { "ArrowFunctionExpression|FunctionExpression"(p) { scope = p.scope; stmts = p.node.body.body; p.stop(); } });
  // 重なり：最上段の宣言（var、let、const、function、class、import）の名前を数える。let と const の重なりは構文の誤りで上の parse が先に止まる
  const decl = {};
  const add = (id) => (decl[id.name] ??= []).push(where(id.loc.start.line));
  for (const s of stmts) {
    const d = s.type === "ExportNamedDeclaration" ? s.declaration : s;
    if (!d) continue;
    if (d.type === "VariableDeclaration" || d.type === "FunctionDeclaration" || d.type === "ClassDeclaration" || d.type === "ImportDeclaration") for (const id of Object.values(B.types.getBindingIdentifiers(d, false, true))) add(id);
  }
  const dups = Object.entries(decl).filter(([, v]) => v.length > 1).map(([name, at]) => ({ name, at }));
  // 未定義：どの scope にも束縛が無く、組み込みでもない参照
  const undef = {};
  B.traverse(ast, {
    ReferencedIdentifier(p) {
      const n = p.node.name;
      if (p.scope.hasBinding(n, true) || known.has(n)) return;
      if (p.parentPath.isUnaryExpression({ operator: "typeof" })) return;
      (undef[n] ??= []).push(where(p.node.loc.start.line));
    },
  });
  return { files: files.length, top: Object.keys(scope.bindings).length, dups, undef: Object.entries(undef).map(([name, at]) => ({ name, at })), parse: null };
}

const apps = existsSync(new URL("apps.json", root)) ? Object.keys(JSON.parse(readFileSync(new URL("apps.json", root), "utf8"))) : [];
const extra = existsSync(new URL("scripts/lint-names-app.mjs", root)) ? (await import(new URL("scripts/lint-names-app.mjs", root))).TARGETS || [] : [];
export const TARGETS = [
  ...apps.map((a) => ({ dir: new URL(`src/${a}/app/`, root), label: `src/${a}/app/` })).filter((x) => existsSync(x.dir)),
  ...extra,
];

if (import.meta.url === new URL(process.argv[1], "file://").href) {
  let bad = 0;
  if (!TARGETS.length) console.log("つないだ JS（src/<app>/app/）が無いので、調べるものはありません");
  for (const t of TARGETS) {
    const r = lintDir(t.dir, t);
    if (r.parse) { bad++; console.log(`${t.label}: 解析できません（構文の誤り） ${r.parse}`); continue; }
    console.log(`${t.label}: ${r.files} ファイル、最上段の名前 ${r.top}、重なり ${r.dups.length}、未定義 ${r.undef.length}`);
    for (const d of r.dups) console.log(`  重なり ${d.name}: ${d.at.join(" ")}`);
    for (const u of r.undef) console.log(`  未定義 ${u.name}: ${u.at.slice(0, 5).join(" ")}${u.at.length > 5 ? ` ほか ${u.at.length - 5}` : ""}`);
    bad += r.dups.length + r.undef.length;
  }
  process.exit(bad ? 1 : 0);
}
