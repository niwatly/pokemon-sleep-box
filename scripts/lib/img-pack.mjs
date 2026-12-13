// 絵の束（build の一部）：ボックスに載せる絵（ポケモン、色違い、料理、食材、きのみ、メインスキル、アイテム、タイプ、性別と色違いの印）を、1 つの JSON にまとめる。
// 1 つの Artifact に置けるファイルは 512 までで、絵を 1 枚ずつ公開すると入らない。Artifact は画像でないバイナリのファイルを置けないので、
// 絵の中身（WebP のバイト）は base64 の文字にして入れる。値に data: の頭は付けない（data URI を数百含むファイルは、組織の外への共有の審査を通らない）。
// git には 1 枚ずつの絵（public/img/<種類>/）と一覧（public/img/index.json）だけを置き、束は build のたびにここで作る。
// ページ（src/box/app/00-base.js の loadPack と imgUrl）は、起動のときに束を読み、絵が要るときに 1 枚ずつ blob の URL にする。
//  前は種類ごとに 64 枚を 1 枚にまとめたシートにし、起動のときに canvas で切り出して PNG にしていたが、スマホで約 5 秒かかった
//  出すもの：{ name: "pack-<中身のハッシュの頭 8 桁>.json", body: { "<種類>/<ファイル名>": "<base64>" } }。名前が中身で決まるので、絵が変わらなければ公開し直さない
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";

export const PACK_KINDS = ["pk", "pk-shiny", "meal", "ing", "berry", "skill", "item", "type", "mark"];

// imgDir：URL。keep(kind, file)：載せる絵だけ true（色違いはボックスにいる系統の分だけ）。並びはパスの順（同じ絵なら同じ中身になる）
export async function packImages({ imgDir, keep = () => true }) {
  const body = {};
  for (const kind of PACK_KINDS) {
    const dir = new URL(`${kind}/`, imgDir);
    if (!existsSync(dir)) continue;
    for (const f of (await readdir(dir)).filter((f) => f.endsWith(".webp") && keep(kind, f)).sort()) body[`${kind}/${f}`] = (await readFile(new URL(f, dir))).toString("base64");
  }
  const text = JSON.stringify(body);
  return { name: `pack-${createHash("sha256").update(text).digest("hex").slice(0, 8)}.json`, body, text };
}
