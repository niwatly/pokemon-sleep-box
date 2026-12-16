// ボックス（dist/box）を、Muse（Meta）のフルスタックのスペースに置く形 dist/muse/ にまとめる。npm run build の後に npm run build:muse で作る。
// スペースはクライアントの JS を 1 束しか受けず、相対パスの fetch と <script src> も届かないので、次の順に 1 つの box.bundle.js へつなぐ：
//  1. window.__MUSE_FILES__：ページが fetch するファイル（データの JSON、絵、uc5/kit/data.js、uc5/style.css）を持つ表（文字のファイルは文字のまま、ほかは base64）
//  2. window.__MUSE_SCRIPTS__：ページが <script src> で足すスクリプトの名前（下の 4〜6 を束に入れたので、足さずに読み終えたことにする）
//  3. src/host/muse.js：Muse 用の window.claude（基盤の違いはここに閉じる。スペースの仕様は docs/platform-muse.md）
//  4. mp4box（frames.js が jsDelivr から読むものと同じ版。node_modules から）
//  5. lib/engine.js（一括更新が script で読む）
//  6. 食材活用のスクリプト（50-uc5.js の UC5FILES の順）
//  7. ページの module（dist/box/index.html の <script type="module">）を esbuild で iife にしたもの。import と import() は束の中に入る
// ページの fetch は window.__boxFetch に置き換える（esbuild の define）。スペースは束を読んだ後に window.fetch を入れ替えるので、
//  起動時に留めた muse.js の fetch を通さないと、相対パスのファイルを配信に取りに行って 404 になる。
// dist/muse/index.html は dist/box/index.html の module を <script src="box.bundle.js"> に替えたもの。
// 環境変数：DIST_DIR（読む先と書く先の親。既定 dist）、MUSE_PREPEND（束の一番頭に足す JS のパス。測りや調べの部品を実機で使うとき。: で区切って複数）
import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, relative, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const distDir = resolve(root, process.env.DIST_DIR || "dist");
const box = join(distDir, "box"), out = join(distDir, "muse");
if (!existsSync(join(box, "index.html"))) throw new Error(`${relative(root, box)}/index.html が無い。先に npm run build を走らせる`);

const rd = (p) => readFile(p, "utf8");
const html = await rd(join(box, "index.html"));
const mod = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!mod) throw new Error("dist/box/index.html に <script type=\"module\"> が無い");

// 食材活用のスクリプトの名前と順は、ページの UC5FILES から取る（二重に持たない）
const uc5src = await rd(join(root, "src/box/app/50-uc5.js"));
const UC5FILES = JSON.parse(uc5src.match(/const UC5FILES = (\[[^\]]*\]);/)?.[1] ?? "null");
if (!UC5FILES) throw new Error("50-uc5.js に UC5FILES が無い");
const MP4BOX_URL = (await rd(join(root, "src/lib/intake/frames.js"))).match(/const MP4BOX_URL = "([^"]+)"/)?.[1];
if (!MP4BOX_URL) throw new Error("frames.js に MP4BOX_URL が無い");
const ENGINE = "lib/engine.js";

// 1. ページが fetch するファイル。束に入れる JS（module の部品と script）は除く
const TYPES = { ".json": "application/json", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const walk = async (d) => (await Promise.all((await readdir(d, { withFileTypes: true })).map((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])))).flat();
const files = {};
for (const f of (await walk(box)).sort()) {
  const p = relative(box, f).split("\\").join("/");
  if (p === "index.html" || p === "build.json") continue;
  if (extname(p) === ".js" && p !== "uc5/kit/data.js") continue; // data.js だけは fetch して文字で読む（70-actions.js）
  const t = TYPES[extname(p)];
  if (!t) throw new Error(`${p} の種類が分からない（TYPES に足す）`);
  // 文字のファイルは文字のまま入れる（base64 を開くのは遅い。2026-12-14 絵の束 2MB で、手元の Chromium でも 270ms かかった）
  files[p] = /^(text\/|application\/json)/.test(t) ? { t, s: await readFile(f, "utf8") } : { t, d: (await readFile(f)).toString("base64") };
}

// 7. ページの module を iife に。entry は dist/box の中に置き、./lib/… と ./calc/… の import を解く
const entry = join(box, ".muse-entry.mjs");
await writeFile(entry, mod[1]);
let main;
try {
  const r = await build({ entryPoints: [entry], bundle: true, format: "iife", charset: "utf8", write: false, logLevel: "warning", define: { fetch: "__boxFetch" } });
  main = r.outputFiles[0].text;
} finally { await rm(entry, { force: true }); }

const require = createRequire(import.meta.url);
const mp4 = (await rd(require.resolve("mp4box/dist/mp4box.all.min.js"))).replace(/\/\/# sourceMappingURL=.*$/m, "");
const muse = await rd(join(root, "src/host/muse.js"));
const engine = await rd(join(box, ENGINE));
const uc5 = await Promise.all(UC5FILES.map((f) => rd(join(box, f))));

const head = `window.__MUSE_FILES__=${JSON.stringify(files)};\nwindow.__MUSE_SCRIPTS__=${JSON.stringify([MP4BOX_URL, ENGINE, ...UC5FILES])};\n`;
// スクリプトは 1 つずつ { } で包まず、; で区切ってつなぐ（script で読んだときと同じく、最上段の宣言をほかのスクリプトから見えるようにする）。
//  engine だけは { } で包む（最上段の名前が食材活用のスクリプトとぶつからないように。ページは window に置いた名前だけを使う）
const pre = await Promise.all((process.env.MUSE_PREPEND || "").split(":").filter(Boolean).map((f) => rd(resolve(f))));
const bundle = [...pre, head, muse, mp4, `{\n${engine}\n}`, ...uc5, main].join("\n;\n");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await writeFile(join(out, "box.bundle.js"), bundle);
await writeFile(join(out, "index.html"), html.replace(mod[0], () => '<script src="box.bundle.js"></script>'));
console.log(`${relative(root, out)}/box.bundle.js ${(bundle.length / 1e6).toFixed(2)}MB（ファイル ${Object.keys(files).length}、スクリプト ${UC5FILES.length + 2}）`);
