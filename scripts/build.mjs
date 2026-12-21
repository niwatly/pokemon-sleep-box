// アプリごとに、src/<app>.html と src/tokens.css を 1 枚にまとめ、Artifact に公開するファイル dist/<app>/index.html を作る。
// アプリは apps.json に並べる（キーがアプリの名前。1 つでも複数でもよい）。
// Artifact は公開時に doctype、head、body の骨組みで包むので、ここでは骨組みを付けない（src の断片のまま）。
// ページと一緒に公開するファイル（データの JSON、写真など）は、public/ に置けば各アプリの dist/<app>/ に同じパスで写す。
// ページの JS を面ごとのファイル（src/<app>/app/*.js）に分けたアプリは、名前の順につないで <!-- @<app>-app --> の位置に入れる
//  （1 つの scope を共有する。ファイルをまたぐ名前の重なりと未定義の参照は scripts/lint-names.mjs が見る）。
// src/lib/*.js（書き戻しの部品 writeback.js など、ページが import する部品）は、各アプリの dist/<app>/lib/ に写す。
// ページの中の置き換え：
// - __ASSET_V__：public/ の中身の短いハッシュ。画像などを同じパスで差し替えても、端末が前のものを使い続けないよう、URL に ?v=__ASSET_V__ を付ける
// - __BUILD__：作った日時（日本時間、分まで）。端末がどの版を出しているかを確かめるため、ページの下に出す（撮影では html.shoot の下で隠す）
// - __APP_URL_<app>__：apps.json のそのアプリの URL（未公開なら "#"）。アプリどうしのリンクに使う
// 安全網：
// - ページの <script> と src/lib の JS を node --check に通す。構文の誤りがあれば、元のファイルと行を出して止まる（撮影が全部止まると原因が見えにくいため）
// - 一時のディレクトリ（<dist>.tmp）に作り、終えてから dist と置き換える。途中で止まっても前の dist が欠けずに残る（欠けた dist から publish-files --changed が消す指示（null）を出さない）
// - 終えたら <dist>/build.json に、作ったアプリと __BUILD__ に入れた日時を書く。publish-files はこれが無い dist を断り、ハッシュから日時を除く
// 環境変数：DATA_DIR（アプリのデータの置き場。既定 data/db。撮影は固定の控え test/fixtures/db で作る）、DIST_DIR（書き出す先。既定 dist。撮影は test/.dist）
// アプリだけの処理（正本のデータから作るデータ、計算の JS を写すなど）は scripts/build-app.mjs に書く（無くてよい。テンプレートの取り込み直しで上書きされない）：
//   export async function page({ name, html, root, dataDir, tools })        置き換えの前の html を受けて、直した html を返す
//   export async function files({ name, out, root, dataDir, built, tools })  out（dist/<app>/ の URL）にファイルを書く
//   export async function after({ dist, apps, root, dataDir, built, tools }) 全アプリを書いた後に一度
//   tools：build の部品 { checkSyntax(code, { module, label, dirLabel }), stripJs(code, module = true), stripCss(css), fv(css) }。アプリだけのファイル（ページの外の JS と CSS）も
//    同じ形で構文を確かめ、コメントを落とすため。fv は部品のカタログの :focus-visible に .cat-fv を足す形（カタログでないアプリでは何もしない。page と files だけ）
// ページと一緒に公開するファイル（public/）を、あるアプリに写したくないとき（部品のカタログなど）は、apps.json のそのアプリに "public": false と書く
// アプリだけのトークン（src/tokens-app.css。無くてよい）は、共通のトークン（src/tokens.css）の後に足す
// CSS の置き場（どれも無くてよい。ページに印が無ければ入れない）：
// - <!-- @ds-css -->：デザインシステムの部品の土台 src/ds.css と、アプリだけの部品 src/ds-app.css（その後）を 1 つの <style> で入れる
// - <!-- @<app>-css -->：ページの CSS を面ごとのファイル（src/<app>/*.css）に分けたアプリは、apps.json のそのアプリの css（ファイルの名前の並び。拡張子なし）の順に
//   つないで 1 つの <style> で入れる（css が無ければ名前の順）。順はカスケードに効く（同じ強さの規則は後が勝つ）。並びに無いファイルと、並びにあって無いファイルは止める
// 部品のカタログ（apps.json のそのアプリに "catalog": true）：入れる CSS の :focus-visible に .cat-fv を足し（フォーカスの見え方を、押さずに並べて見せる）、
//  <!-- @catalog-themes --> の位置に、src/tokens.css（と src/tokens-app.css）の :root（ライト）と :root[data-theme="dark"]（ダーク）の値を .cat-light と .cat-dark に写す（両方を並べて見せる）
// 公開するページからコメントを落とす：src のコメント（経緯、日付）がそのまま公開したページに載らないように。ページの <script> と <style> の中身、src/lib の JS、
//  その外の HTML のコメント（<!-- -->。つなぐ位置の印を使い終えた最後に）。JS は playwright に同梱の babel（scripts/lint-names.mjs と同じ取り込み方。新しい依存は足さない）で読み、
//  コメントの場所だけを消す（minify しない）。1 行まるごとのコメントは行ごと、行末のコメントは前の空白ごと消し、行の途中のコメントは空白 1 つ（改行を含むものは改行 1 つ。
//  改行は ASI に効く）に置き換える。CSS は文字列の外の /* */ を同じ形で消す（前後のどちらにも空白が無い行の途中のコメントは、字句の切れ目なので残す）。
//  構文の確かめはコメントを落とす前の形で撃ち（誤りを元のファイルと行に引き戻すため）、落とした後の形でも撃つ
import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const dataDir = new URL(`${(process.env.DATA_DIR || (existsSync(fileURLToPath(new URL("../user/my-pokemon.json", import.meta.url))) ? "user" : "user.example")).replace(/\/?$/, "/")}`, root);
const finalDist = new URL(`${(process.env.DIST_DIR || "dist").replace(/\/?$/, "/")}`, root);
// 書く先は一時のディレクトリ。最後に finalDist と置き換える。途中で投げたら消して、前の dist はそのまま
const dist = new URL(finalDist.href.replace(/\/$/, ".tmp/"));
let finished = false;
process.on("exit", () => { if (!finished) rmSync(dist, { recursive: true, force: true }); });
await rm(dist, { recursive: true, force: true });

const at = (p) => new URL(p, root);
const apps = JSON.parse(await readFile(at("apps.json"), "utf8"));
const tokens = await readFile(at("src/tokens.css"), "utf8");
const tokensApp = existsSync(at("src/tokens-app.css")) ? await readFile(at("src/tokens-app.css"), "utf8") : "";
const hook = existsSync(at("scripts/build-app.mjs")) ? await import(at("scripts/build-app.mjs")) : {};
const marker = "<!-- @tokens -->";
const readIf = (p) => (existsSync(at(p)) ? readFileSync(at(p), "utf8") : "");
const dsCss = readIf("src/ds.css") + readIf("src/ds-app.css");
const built = new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const assetVersion = (() => {
  const h = createHash("sha1"), top = fileURLToPath(at("public/"));
  const walk = (d) => { if (!existsSync(d)) return; for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const f = join(d, e.name); if (e.isDirectory()) walk(f); else h.update(f.slice(top.length)).update(readFileSync(f)); } };
  walk(top);
  return h.digest("hex").slice(0, 8);
})();

// 構文の確かめ：code を node --check に通す（module は .mjs）。誤りの行が、つないだ部分（// ---- <file> ---- の行で区切る。dirLabel の下のファイル）にあれば、元のファイルと行に引き戻して出す
function checkSyntax(code, { module, label, dirLabel }) {
  const tmp = mkdtempSync(join(tmpdir(), "build-check-"));
  try {
    const f = join(tmp, `s.${module ? "mjs" : "js"}`);
    writeFileSync(f, code);
    const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
    if (r.status === 0) return;
    const line = Number(r.stderr.match(/s\.m?js:(\d+)/)?.[1]);
    let where = `${label} の ${line} 行目`;
    if (dirLabel && line) {
      const lines = code.split("\n");
      for (let i = line - 1; i >= 0; i--) {
        const m = lines[i].match(/^\/\/ ---- (.+\.js) ----$/);
        if (!m) continue;
        const rel = line - 1 - i, n = readFileSync(at(dirLabel + m[1]), "utf8").split("\n").length;
        if (rel <= n) where = `${dirLabel}${m[1]} の ${rel} 行目`;
        break;
      }
    }
    throw new Error(`${where}に構文の誤りがあります（build を止めました。前の dist はそのまま）\n${r.stderr.split(f).join(label)}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// コメントを落とす（頭の注釈の「公開するページからコメントを落とす」）
let babel = null;
const babelOf = () => (babel ??= createRequire(import.meta.url)(fileURLToPath(new URL("node_modules/playwright/lib/transform/babelBundleImpl.js", root))));
const isSp = (c) => c === " " || c === "\t";
function dropRanges(code, ranges, mid) {
  let out = "", pos = 0;
  for (const [s, e, multi] of ranges) {
    let ls = s; while (ls > pos && isSp(code[ls - 1])) ls--;
    let le = e; while (le < code.length && isSp(code[le])) le++;
    const lineStart = ls === 0 || code[ls - 1] === "\n", lineEnd = le >= code.length || code[le] === "\n";
    if (lineStart && lineEnd) { out += code.slice(pos, ls); pos = le < code.length ? le + 1 : le; } // 行ごと（その行の改行も）
    else if (lineEnd) { out += code.slice(pos, ls); pos = le; } // 行末：前の空白ごと
    else { out += code.slice(pos, s) + mid(s, e, multi); pos = e; } // 行の途中
  }
  return out + code.slice(pos);
}
function stripJs(code, module = true) {
  const cs = babelOf().babelParse(code, module ? "page.mjs" : "page.js", false).comments ?? [];
  return dropRanges(code, cs.map((c) => [c.start, c.end, c.type === "CommentBlock" && c.value.includes("\n")]), (s, e, multi) => (multi ? "\n" : " "));
}
function stripCss(css) {
  const rs = [];
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < css.length && css[j] !== ch) { if (css[j] === "\\") j++; j++; } i = j; continue; }
    if (css.startsWith("/*", i)) { const j = css.indexOf("*/", i + 2); if (j < 0) throw new Error("CSS のコメントが閉じていない"); rs.push([i, j + 2]); i = j + 1; }
  }
  return dropRanges(css, rs, (s, e) => (/\s/.test(css[s - 1] ?? " ") || /\s/.test(css[e] ?? " ") ? "" : css.slice(s, e)));
}
// HTML のコメントを、消した後に新しく「<!--」ができなくなるまで落とす
function dropComments(s) {
  for (let prev; prev !== s; ) { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ""); }
  return s;
}
// ページの <script>（src のものは除く）と <style> の中身のコメントと、その外の HTML のコメントを落とす。label は構文の確かめの名前
function stripPage(html, label) {
  let n = 0;
  const parts = html.split(/(<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)\b[^>]*>)/gi); // 奇数番目が <script>／<style> の塊。その外だけ HTML のコメントを落とす
  html = parts.map((x, i) => (i % 2 ? x : dropComments(x))).join("");
  return html.replace(/<(script|style)([^>]*)>([\s\S]*?)<\/\1>/g, (all, tag, attrs, body) => {
    if (tag === "style") return `<${tag}${attrs}>${stripCss(body)}</${tag}>`;
    n++;
    if (/\bsrc=/.test(attrs) || !body.trim()) return all;
    const module = /type=["']?module/.test(attrs), js = stripJs(body, module);
    checkSyntax(js, { module, label: `${label} の <script> ${n} 個目（コメントを落とした後）` });
    return `<${tag}${attrs}>${js}</${tag}>`;
  });
}
// ページの CSS を面ごとのファイルに分けたアプリ（src/<app>/*.css）の、つなぐ順のファイルの並び（頭の注釈の「CSS の置き場」）
function appCssFiles(name) {
  const dir = at(`src/${name}/`);
  const have = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".css")).sort() : [];
  const order = apps[name].css;
  if (!order) return have.map((f) => `src/${name}/${f}`);
  const want = order.map((f) => `${f}.css`);
  const lost = want.filter((f) => !have.includes(f)), extra = have.filter((f) => !want.includes(f));
  if (lost.length || extra.length) throw new Error(`apps.json の ${name} の css と src/${name}/*.css が合いません（${[...lost.map((f) => `無い ${f}`), ...extra.map((f) => `並びに無い ${f}`)].join("、")}）`);
  return want.map((f) => `src/${name}/${f}`);
}
const catalogThemes = () => {
  // アプリだけのトークン（src/tokens-app.css）に同じ塊があれば、その値も続けて写す
  const block = (re) => { const m = tokens.match(re); if (!m) throw new Error(`src/tokens.css に ${re} がありません`); return m[1] + (tokensApp.match(re)?.[1] ?? ""); };
  return `<style>\n.cat-light {${block(/^:root \{([^}]*)\}/m)} color-scheme: light; }\n.cat-dark {${block(/^:root\[data-theme="dark"\] \{([^}]*)\}/m)}}\n</style>`;
};

// 前の build の残りを files に載せないよう、毎回作り直す（一時のディレクトリに一から作る）
for (const name of Object.keys(apps)) {
  const out = new URL(`${name}/`, dist);
  await mkdir(out, { recursive: true });
  let html = await readFile(at(`src/${name}.html`), "utf8");
  if (!html.includes(marker)) throw new Error(`src/${name}.html に ${marker} がありません`);
  let joined = null;
  const dir = at(`src/${name}/app/`), jsMarker = `<!-- @${name}-app -->`;
  if (existsSync(dir)) {
    if (!html.includes(jsMarker)) throw new Error(`src/${name}.html に ${jsMarker} がありません（src/${name}/app/ をつなぐ位置）`);
    joined = readdirSync(dir).filter((f) => f.endsWith(".js")).sort().map((f) => `// ---- ${f} ----\n` + readFileSync(new URL(f, dir), "utf8")).join("\n").replace(/\n$/, "");
    html = html.replace(jsMarker, () => joined);
  }
  // CSS の置き場（頭の注釈の「CSS の置き場」）。部品のカタログは :focus-visible に .cat-fv を足す
  const fv = apps[name].catalog ? (css) => css.replaceAll(":focus-visible", ":is(:focus-visible, .cat-fv)") : (css) => css;
  const tools = { checkSyntax, stripJs, stripCss, fv };
  if (hook.page) html = await hook.page({ name, html, root, dataDir, tools });
  const cssFiles = appCssFiles(name), cssMarker = `<!-- @${name}-css -->`;
  if (cssFiles.length && !html.includes(cssMarker)) throw new Error(`src/${name}.html に ${cssMarker} がありません（src/${name}/*.css をつなぐ位置）`);
  html = html.replace(cssMarker, () => `<style>\n${fv(cssFiles.map((f) => readFileSync(at(f), "utf8")).join(""))}</style>`)
    .replace("<!-- @ds-css -->", () => `<style>\n${fv(dsCss)}</style>`);
  if (apps[name].catalog) html = html.replace("<!-- @catalog-themes -->", catalogThemes);
  html = html.replace(marker, () => `<style>\n${tokens}${tokensApp}</style>`)
    .replace(/__APP_URL_(\w+)__/g, (_, k) => apps[k]?.url ?? "#")
    .replaceAll("__ASSET_V__", assetVersion).replaceAll("__BUILD__", built);
  [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)].forEach(([, attrs, code], i) => {
    if (/\bsrc=/.test(attrs) || !code.trim()) return;
    checkSyntax(code, { module: /type=["']?module/.test(attrs), label: `src/${name}.html の <script> ${i + 1} 個目`, dirLabel: joined ? `src/${name}/app/` : null });
  });
  html = stripPage(html, `src/${name}.html`);
  await writeFile(new URL("index.html", out), html);
  if (apps[name].public !== false && existsSync(at("public/"))) await cp(at("public/"), out, { recursive: true });
  const lib = at("src/lib/");
  for (const f of existsSync(lib) ? readdirSync(lib).filter((f) => f.endsWith(".js")).sort() : []) {
    const code = readFileSync(new URL(f, lib), "utf8");
    checkSyntax(code, { module: true, label: `src/lib/${f}` });
    const bare = stripJs(code);
    checkSyntax(bare, { module: true, label: `src/lib/${f}（コメントを落とした後）` });
    await mkdir(new URL("lib/", out), { recursive: true });
    await writeFile(new URL(`lib/${f}`, out), bare);
  }
  if (hook.files) await hook.files({ name, out, root, dataDir, built, tools });
}
if (hook.after) await hook.after({ dist, apps, root, dataDir, built, tools: { checkSyntax, stripJs, stripCss } });
// 作り終えた印（publish-files が見る）。dist の直下に置く（アプリの中でないので公開の files に入らない）
await writeFile(new URL("build.json", dist), JSON.stringify({ apps: Object.keys(apps), built }, null, 1) + "\n");
// 一時のディレクトリを dist と置き換える（前の dist を <dist>.old へ退けてから。退けたものは消す）
{
  const old = new URL(finalDist.href.replace(/\/$/, ".old/"));
  await rm(old, { recursive: true, force: true });
  if (existsSync(finalDist)) await rename(finalDist, old);
  await rename(dist, finalDist);
  finished = true;
  await rm(old, { recursive: true, force: true });
}
console.log(`${finalDist.pathname.slice(root.pathname.length)} に ${Object.keys(apps).join("、")} を書きました`);
