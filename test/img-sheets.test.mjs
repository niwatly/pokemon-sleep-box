// 絵のシート（scripts/lib/img-sheets.mjs）：種類ごとに 64 枚ずつ 8 列に詰め、一覧の位置が合い、大きさのそろわない絵で止まる
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { packSheets } from "../scripts/lib/img-sheets.mjs";

const dot = (file, px, g) => sharp({ create: { width: px, height: px, channels: 4, background: { r: 0, g, b: 0, alpha: 1 } } }).webp({ lossless: true }).toFile(file);

test("70 枚の絵は 2 枚のシートになり、色違いは keep で絞れる", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sheets-"));
  try {
    await mkdir(join(dir, "img/pk"), { recursive: true });
    await mkdir(join(dir, "img/pk-shiny"), { recursive: true });
    for (let i = 0; i < 70; i++) await dot(join(dir, `img/pk/${String(i).padStart(4, "0")}.webp`), 16, i);
    for (const n of ["0001", "0002"]) await dot(join(dir, `img/pk-shiny/${n}.webp`), 16, 9);
    const imgDir = pathToFileURL(join(dir, "img/")), outDir = pathToFileURL(join(dir, "out/"));
    const sheet = await packSheets({ imgDir, outDir, keep: (k, f) => k !== "pk-shiny" || f === "0002.webp" });
    assert.deepEqual(sheet["pk/0000.webp"], ["pk-0", 0, 0, 16]);
    assert.deepEqual(sheet["pk/0063.webp"], ["pk-0", 7, 7, 16]);
    assert.deepEqual(sheet["pk/0069.webp"], ["pk-1", 5, 0, 16]);
    assert.deepEqual(sheet["pk-shiny/0002.webp"], ["pk-shiny-0", 0, 0, 16]);
    assert.equal(sheet["pk-shiny/0001.webp"], undefined);
    const m = await sharp(join(dir, "out/pk-1.webp")).metadata();
    assert.deepEqual([m.width, m.height], [128, 16]);
    const px = await sharp(join(dir, "out/pk-1.webp")).extract({ left: 5 * 16 + 8, top: 8, width: 1, height: 1 }).raw().toBuffer();
    assert.ok(Math.abs(px[1] - 69) <= 4, `緑 ${px[1]}`);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("大きさのそろわない絵があれば止まる", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sheets-"));
  try {
    await mkdir(join(dir, "img/meal"), { recursive: true });
    await dot(join(dir, "img/meal/a.webp"), 16, 0);
    await dot(join(dir, "img/meal/b.webp"), 8, 0);
    await assert.rejects(packSheets({ imgDir: pathToFileURL(join(dir, "img/")), outDir: pathToFileURL(join(dir, "out/")) }), /そろっていない/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
