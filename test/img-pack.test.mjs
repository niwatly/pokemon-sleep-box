// 絵の束（scripts/lib/img-pack.mjs）：種類ごとの WebP を、パスから base64 への 1 つの JSON にまとめ、名前は中身で決まる
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { packImages } from "../scripts/lib/img-pack.mjs";

test("種類ごとの絵を、パスから base64 への束にまとめ、絵でないファイルと他の種類は入れない。色違いは keep で絞れる", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pack-"));
  try {
    for (const k of ["pk", "pk-shiny", "item", "type"]) await mkdir(join(dir, `img/${k}`), { recursive: true });
    await writeFile(join(dir, "img/pk/0002.webp"), Buffer.from([1, 2, 3]));
    await writeFile(join(dir, "img/pk/0001.webp"), Buffer.from([4, 5]));
    await writeFile(join(dir, "img/pk/note.txt"), "x");
    await writeFile(join(dir, "img/pk-shiny/0001.webp"), Buffer.from([6]));
    await writeFile(join(dir, "img/item/shard.webp"), Buffer.from([7]));
    await writeFile(join(dir, "img/type/fire.webp"), Buffer.from([8]));
    const p = await packImages({ imgDir: pathToFileURL(join(dir, "img/")) });
    assert.deepEqual(Object.keys(p.body), ["pk/0001.webp", "pk/0002.webp", "pk-shiny/0001.webp", "item/shard.webp"]);
    const k = await packImages({ imgDir: pathToFileURL(join(dir, "img/")), keep: (kind) => kind !== "pk-shiny" });
    assert.deepEqual(Object.keys(k.body), ["pk/0001.webp", "pk/0002.webp", "item/shard.webp"]);
    assert.equal(p.body["pk/0002.webp"], Buffer.from([1, 2, 3]).toString("base64"));
    assert.ok(!p.text.includes("data:"), "値に data: の頭を付けない");
    assert.match(p.name, /^pack-[0-9a-f]{8}\.json$/);
    // 同じ絵なら同じ名前、絵が変われば名前も変わる
    assert.equal((await packImages({ imgDir: pathToFileURL(join(dir, "img/")) })).name, p.name);
    await writeFile(join(dir, "img/pk/0001.webp"), Buffer.from([4, 6]));
    assert.notEqual((await packImages({ imgDir: pathToFileURL(join(dir, "img/")) })).name, p.name);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("絵が無ければ束は空", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pack-"));
  try {
    assert.deepEqual((await packImages({ imgDir: pathToFileURL(join(dir, "img/")) })).body, {});
  } finally { await rm(dir, { recursive: true, force: true }); }
});
