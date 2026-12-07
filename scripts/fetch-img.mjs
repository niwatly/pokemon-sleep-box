// ゲームの絵を build の前に用意する（2026-12-06。絵は repository に置かず、配信の Worker から取る）。
// 絵（public/img/<種類>/*.webp と public/img/svg.json）は git に入れない（.gitignore）。一覧（public/img/index.json）だけを置き、
// その bundle に書いた名前の束（tar.gz）を IMG_BASE から取り、一覧の sha256 と照らしてから public/img/ に開く。
// 取れないとき（通信の許可が無い、配信が止まった）は絵なしで続ける。ページは、無い絵を名前とタイプの色の印で描く。
//
// 使い方：
//   node scripts/fetch-img.mjs          絵を用意する（build が呼ぶ。そろっていれば何もしない）
//   node scripts/fetch-img.mjs --fake   仮の絵（色の丸）を作る（試験と撮影。ゲームの絵を写さない）
// 環境変数：SLEEPBOX_IMG_BASE（配信の置き場。既定は下の IMG_BASE）、SLEEPBOX_IMG=off（取りに行かない）、SLEEPBOX_IMG=fake（仮の絵）。CI（環境変数 CI）では既定で取りに行かない
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

export const IMG_BASE = process.env.SLEEPBOX_IMG_BASE || "https://sleepbox-img.nwapps.workers.dev"; // SLEEPBOX_IMG_BASE：試験で手元の配信を指す
const root = new URL("../", import.meta.url);
const at = (p) => new URL(p, root);
const IMG = at("public/img/");
const sha = (b) => createHash("sha256").update(b).digest("hex");

export const readIndex = () => JSON.parse(readFileSync(new URL("index.json", IMG), "utf8"));

export function imgKey() {
  const v = readFileSync(at("VERSION"), "utf8").trim(), self = readFileSync(fileURLToPath(import.meta.url));
  return createHash("sha256").update(`sleepbox-img\n${v}\n${readIndex().bundle || ""}\n`).update(self).digest("hex").slice(0, 32);
}

// 一覧の絵がそろっているか（中身まで照らす）
function complete(idx) {
  if (!existsSync(new URL("svg.json", IMG))) return false;
  return (idx.files || []).every((e) => { const f = new URL(e.path, IMG); return existsSync(f) && sha(readFileSync(f)) === e.sha256; });
}

// tar（ustar）の普通のファイルだけを読む
function untar(buf) {
  const out = [];
  for (let o = 0; o + 512 <= buf.length; ) {
    const h = buf.subarray(o, o + 512);
    if (h.every((x) => x === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString("utf8").replace(/\0.*$/s, "");
    const name = (str(345, 500) ? str(345, 500) + "/" : "") + str(0, 100), size = parseInt(str(124, 136).trim() || "0", 8), type = str(156, 157);
    if (type === "0" || type === "") out.push([name.replace(/^\.\//, ""), buf.subarray(o + 512, o + 512 + size)]);
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

function clear() {
  for (const e of readdirSync(IMG, { withFileTypes: true })) if (e.isDirectory() || e.name === "svg.json") rmSync(new URL(e.name, IMG), { recursive: true, force: true });
}

export async function fetchImages({ log = console.error } = {}) {
  const idx = readIndex();
  if (!idx.bundle) return log("絵：一覧に束の名前（bundle）が無いので、絵なしで作ります");
  if (complete(idx)) return;
  let buf;
  try {
    const res = await fetch(`${IMG_BASE}/${idx.bundle}`, { headers: { "x-sleepbox-key": imgKey(), "user-agent": "sleepbox-build" }, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    return log(`絵：${IMG_BASE} から取れなかったので、絵なしで作ります（${e.cause?.message || e.message}。環境の Allowed domains に ${new URL(IMG_BASE).host} があるかを確かめてください）`);
  }
  if (sha(buf) !== idx.bundle_sha256) return log("絵：取った束が一覧と合わないので、絵なしで作ります");
  const want = new Map((idx.files || []).map((e) => [e.path, e.sha256]));
  clear();
  let n = 0;
  for (const [name, body] of untar(gunzipSync(buf))) {
    if (name !== "svg.json" && want.get(name) !== sha(body)) continue; // 一覧に無い、中身の違う絵は置かない
    mkdirSync(new URL(name.replace(/[^/]+$/, ""), IMG), { recursive: true });
    writeFileSync(new URL(name, IMG), body); n++;
  }
  log(`絵：${n} 個を用意しました`);
}

// 仮の絵：一覧の絵と同じ名前と大きさの、色の丸（色は名前から決める）。タイプとスキルも仮の SVG
const PX = { pk: 128, "pk-shiny": 128, meal: 64, ing: 64, berry: 48, item: 64 };
export async function fakeImages() {
  const { default: sharp } = await import("sharp");
  const idx = readIndex();
  clear();
  const hue = (s) => parseInt(sha(s).slice(0, 4), 16) % 360;
  for (const e of idx.files || []) {
    const px = PX[e.path.split("/")[0]] || 64, r = px * 0.4;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${r}" fill="hsl(${hue(e.path)},55%,60%)"/><circle cx="${px / 2}" cy="${px / 2}" r="${r / 2.5}" fill="hsl(${hue(e.path)},55%,35%)"/></svg>`;
    mkdirSync(new URL(e.path.replace(/[^/]+$/, ""), IMG), { recursive: true });
    await sharp(Buffer.from(svg)).webp({ quality: 90 }).toFile(fileURLToPath(new URL(e.path, IMG)));
  }
  const icon = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="hsl(${hue(n)},50%,50%)"/></svg>`;
  const svg = Object.fromEntries(["type", "skill"].map((k) => [k, Object.fromEntries((idx.svg_names?.[k] || []).map((n) => [n, icon(`${k}/${n}`)]))]));
  writeFileSync(new URL("svg.json", IMG), JSON.stringify(svg));
}

// build が呼ぶ：SLEEPBOX_IMG と CI で振り分ける
export async function prepareImages() {
  const mode = process.env.SLEEPBOX_IMG || (process.env.CI ? "off" : "fetch");
  if (mode === "fake") return fakeImages();
  if (mode === "off") return;
  return fetchImages();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv[2];
  if (a === "--key") console.log(imgKey());
  else if (a === "--fake") await fakeImages();
  else await fetchImages();
}
