// Artifact ツールの公開に渡すもの（url、file_path、files）を、アプリごとに JSON で出す。npm run build の後に撃つ。
//   node scripts/publish-files.mjs                  # 全アプリ。files はすべて（初回の公開）
//   node scripts/publish-files.mjs <app>            # 1 つだけ
//   node scripts/publish-files.mjs --changed <app>    # files は前に公開したとき（published.json）から変わったか増えたものと、無くなったもの（null）だけ。
//                                                   #   changed は、ページ（index.html）か files のどれかが変わったか（false なら公開し直さなくてよい。毎朝の書き戻しはこれで公開し直すかを決める。docs/writeback-runbook.md）
//                                                   #   index.html は「版」の日時（__BUILD__）を除いて比べる。build が作り終えていない dist（dist/build.json が無い）は断る
//                                                   #   前に公開した絵（img/sheet/）がいまの build に無ければ、終了コード 1 と reason "no-img" で止める（--allow-no-img で止めない）
//   node scripts/publish-files.mjs --mark <app>       # 公開し終えたら撃ち、いまの dist/<app>/ の中身を published.json に書く（commit する）
// files は dist/<app>/ の index.html 以外のファイル（public/ から写したもの、build が写したデータと計算）。
// 公開し直しで、ページ以外の変わったファイル（計算の JS、画像、index.json など）を files に入れ忘れると、古いまま残る。
// Artifact ツールは、読んでいないファイルの上書きを断るので、--changed の出力のうち公開済みのものは read で読んでから送る。
// url が null のアプリは未公開。初回の公開の後、返った URL を apps.json に書いて commit する。
import { readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const apps = JSON.parse(await readFile(new URL("apps.json", root), "utf8"));
// 利用者のリポジトリ（user/ がある）では、公開した URL は user/owner.json の url、公開の控えは user/published.json（どちらも利用者の領域。アップデートで消えない）
const userDir = existsSync(new URL("user/owner.json", root));
const ownerUrl = userDir ? JSON.parse(await readFile(new URL("user/owner.json", root), "utf8")).url ?? {} : {};
const manifestUrl = new URL(userDir ? "user/published.json" : "published.json", root);
const flags = process.argv.slice(2).filter((a) => a.startsWith("--")), args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const names = args.length ? args : Object.keys(apps);
const manifest = existsSync(manifestUrl) ? JSON.parse(await readFile(manifestUrl, "utf8")) : {};
// build が作り終えた印（dist/build.json）。無い、またはアプリが載っていない dist は、途中で止まったか古い形の build なので断る
//  （欠けた dist から --changed を撃つと、無いファイルを null（公開で消す）にしてしまう）
const stampUrl = new URL("dist/build.json", root);
const stamp = existsSync(stampUrl) ? JSON.parse(await readFile(stampUrl, "utf8")) : null;
for (const name of names) if (!stamp?.apps?.includes(name)) {
  console.error(`dist/ に ${name} を作り終えた印（dist/build.json）がありません。npm run build を撃ち直してください`);
  process.exit(1);
}
const out = {};
for (const name of names) {
  const dir = new URL(`dist/${name}/`, root);
  const hashes = {};
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    // パスは fileURLToPath で戻してから比べる（URL の pathname は空白や日本語を %xx にするので、readdir の返すパスと長さが合わない）
    const abs = join(e.parentPath ?? e.path, e.name), rel = relative(fileURLToPath(dir), abs).split(sep).join("/");
    let body = await readFile(abs);
    // index.html の作った日時（__BUILD__ に入れたもの）はハッシュから除く。分が変わるだけで changed にしない
    if (rel === "index.html" && stamp.built) body = body.toString("utf8").split(stamp.built).join("__BUILD__");
    hashes[rel] = createHash("sha1").update(body).digest("hex");
  }
  if (flags.includes("--mark")) { manifest[name] = hashes; continue; }
  const prev = flags.includes("--changed") ? manifest[name] ?? {} : {};
  // 前は絵（img/sheet/）を公開していたのに、いまの build に絵が無い（配信から取れなかった）ときは止める。
  //  そのまま公開し直すと、絵を消して（null）名前と色の印だけのボックスに替えてしまう（2026-12-07 の通し試験）
  const sheets = (h) => Object.keys(h).some((rel) => rel.startsWith("img/sheet/"));
  if (sheets(prev) && !sheets(hashes) && !flags.includes("--allow-no-img")) {
    console.error(`${name}：前に公開した絵が、いまの build にありません（build の出力の「絵：」の行が理由）。このまま公開し直すとボックスから絵が消えるので、公開せずに止めます。絵を取れるようにしてから build し直してください`);
    console.log(JSON.stringify({ ok: false, reason: "no-img", app: name }));
    process.exit(1);
  }
  const files = {};
  for (const [rel, h] of Object.entries(hashes)) if (rel !== "index.html" && prev[rel] !== h) files[rel] = `dist/${name}/${rel}`;
  // 前に公開して、いまの dist に無いファイルは null（Artifact ツールの files で null はそのパスを消す。ファイルをやめたときに、公開に古いものを残さない）
  if (flags.includes("--changed")) for (const rel of Object.keys(prev)) if (rel !== "index.html" && !(rel in hashes)) files[rel] = null;
  out[name] = { url: (userDir ? ownerUrl[name] : apps[name].url) || null, title: apps[name].title, file_path: `dist/${name}/index.html`, files, icon: apps[name].icon, ...(apps[name].capabilities ? { capabilities: apps[name].capabilities } : {}) };
  if (flags.includes("--changed")) out[name].changed = prev["index.html"] !== hashes["index.html"] || Object.keys(files).length > 0;
}
if (flags.includes("--mark")) {
  await writeFile(manifestUrl, JSON.stringify(manifest, null, 1) + "\n");
  console.log(`${userDir ? "user/" : ""}published.json に ${names.join("、")} を書きました`);
} else console.log(JSON.stringify(out, null, 1));
