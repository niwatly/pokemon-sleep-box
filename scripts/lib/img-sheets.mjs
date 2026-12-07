// 絵のシート：ボックスに載せる絵（ポケモン、色違い、料理、食材、きのみ）を、種類ごとに 64 枚ずつ 1 枚の WebP にまとめる（build の一部）。
// 1 つの Artifact に置けるファイルは 512 まで（2026-12-04「manifest exceeds 512 entries」で断られた）で、絵を 1 枚ずつ公開すると入らない。
// git には 1 枚ずつの絵（public/img/<種類>/）と一覧（public/img/index.json）だけを置き、シートは build のたびにここで作る
// （2026-12-06 利用者「スプライト化する処理もソッチの責務にする予定？」に、build の一部として upstream に置くと決めた。前は別の repository の img_sheets.py が作ったシートを置いていた）。
// ページ（src/box/app/00-base.js の loadSheets）は起動のときにシートを読み、1 枚ずつの絵に切り分ける。
//  出すもの：<outDir>/<種類>-<番号>.webp（8 列。並びはファイル名の順）と、戻り値 { "<種類>/<ファイル名>": ["<種類>-<番号>", 列, 行, 一辺の px] }
import { mkdir, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const SHEET_KINDS = ["pk", "pk-shiny", "meal", "ing", "berry"];
const PER = 64, COLS = 8;

// imgDir、outDir：URL。keep(kind, file)：載せる絵だけ true（色違いはボックスにいる系統の分だけ）
export async function packSheets({ imgDir, outDir, keep = () => true }) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const sheet = {};
  for (const kind of SHEET_KINDS) {
    const dir = new URL(`${kind}/`, imgDir);
    if (!existsSync(dir)) continue;
    const files = (await readdir(dir)).filter((f) => f.endsWith(".webp") && keep(kind, f)).sort();
    for (let n = 0; n < files.length; n += PER) {
      const part = files.slice(n, n + PER);
      const metas = await Promise.all(part.map((f) => sharp(fileURLToPath(new URL(f, dir))).metadata()));
      const px = metas[0].width;
      const bad = part.filter((f, i) => metas[i].width !== px || metas[i].height !== px);
      if (bad.length) throw new Error(`${kind} の絵の大きさがそろっていない：${bad.join("、")}`);
      const name = `${kind}-${n / PER}`, rows = Math.ceil(part.length / COLS);
      const composite = part.map((f, i) => ({ input: fileURLToPath(new URL(f, dir)), left: (i % COLS) * px, top: Math.floor(i / COLS) * px }));
      part.forEach((f, i) => { sheet[`${kind}/${f}`] = [name, i % COLS, Math.floor(i / COLS), px]; });
      await sharp({ create: { width: COLS * px, height: rows * px, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite(composite).webp({ quality: 90, effort: 4 }).toFile(fileURLToPath(new URL(`${name}.webp`, outDir)));
    }
  }
  return sheet;
}
