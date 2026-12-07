// 一括登録の読み取りの記録（ボックスの DB の intake/last-<端末>、intake/live-<端末>）から、1 組の読み取りの待ち時間の内訳を出す
//  （docs/backlog/01-register.md の未決定事項 6。2026-11-09）。
//
//   ArtifactData の list（collection "intake"、out_dir）で落とした JSON を渡す：
//   node scripts/intake-timing.mjs <out_dir>/intake/last-android.json [...]
//
// 切り出しの段の内訳（stats.cut.t）：sig 毎コマの縮めた絵、draw 組の絵への描き込み、pick 札、tile 並べる、jpeg 並べた絵の JPEG（2026-11-12）
// 列：組（通し番号。2026-11-11 より前の記録は、組の最初の 2×2 の絵の番号）、画面の数、絵（JPEG を作る秒）、待ち（呼んでから最初の文字までの秒）、書き（最初の文字から終わりまでの秒）、
//  計（組を始めてから終わりまで）、KB（送った絵）、字（返事の字数）、字/秒（書きの速さ）、回（onText の回数）、段（modelTierApplied）、遅れ（前面で 1 秒の刻みが遅れた最大のミリ秒）。
//  reads が無い古い記録は、trace の「送った」「返った」から、組ごとの計だけを出す
import { readFileSync } from "node:fs";

const files = process.argv.slice(2);
if (!files.length) { console.error("使い方：node scripts/intake-timing.mjs <intake/last-<端末>.json> ..."); process.exit(1); }
const f1 = (x) => (x == null ? "-" : x.toFixed(1));
const med = (xs) => { const a = xs.filter((x) => x != null).sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : null; };

for (const file of files) {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const d = raw.data && !raw.at ? raw.data : raw;
  console.log(`\n== ${file}`);
  console.log(`${d.at || ""}  ${/iPhone|iPad/.test(d.ua || "") ? "iPhone" : /Android/.test(d.ua || "") ? "Android" : "その他"}  動画 ${f1(d.seconds)} 秒  画面 ${Array.isArray(d.screens) ? d.screens.length : d.frames ?? "-"}`);
  // 切り出しの内訳（lib/cut.js の stats.t。2026-11-12 から）：処理ごとの秒の計と 1 回あたりのミリ秒
  const c = d.stats?.cut, t = c?.t;
  if (t) {
    const one = (k, n) => `${k} ${f1(t[k] / 1e3)} 秒（1 回 ${n ? f1(t[k] / n) : "-"} ms）`;
    console.log(`切り出し：組 ${c.done}/${c.groups}、並べた絵 ${c.jpegDone}　${one("sig", t.n)}、${one("draw", c.groups)}、${one("pick", c.done)}、${one("tile", c.jpegDone)}、${one("jpeg", c.jpegDone)}`);
  } else if (c?.ms != null) console.log(`切り出し：組 ${c.done}/${c.groups}、組ごとの処理 ${f1(c.ms / 1e3)} 秒（1 組 ${c.done ? f1(c.ms / c.done) : "-"} ms。内訳の記録なし）`);
  const reads = d.reads || [];
  if (reads.length) {
    console.log(["組", "画面", "絵", "待ち", "書き", "計", "KB", "字", "字/秒", "回", "段", "遅れ", "失敗"].join("\t"));
    for (const r of reads) {
      const jpeg = r.tiled != null ? r.tiled - r.sent : null, wait = r.first != null ? r.first - r.call : null, write = r.first != null && r.end != null ? r.end - r.first : null, all = r.end != null ? r.end - r.sent : null;
      console.log([r.i, r.n, f1(jpeg), f1(wait), f1(write), f1(all), r.kb ?? "-", r.chars ?? "-", write ? Math.round(r.chars / write) : "-", r.chunks ?? "-", r.tier ?? "-", r.lag ?? "-", r.code || ""].join("\t"));
    }
    const pick = (fn) => med(reads.filter((r) => !r.code).map(fn));
    if (d.use) console.log(`Claude ${d.use.calls} 回（うち失敗 ${d.use.fails}）、絵 ${Math.round(d.use.bytes / 1024)}KB、返事 ${d.use.chars} 字、推定 ${d.use.tok} トークン（見積もりの式は src/box/app/47-bulk.js の buCall）`);
    console.log(`中央値：絵 ${f1(pick((r) => r.tiled - r.sent))} 秒、待ち ${f1(pick((r) => r.first != null ? r.first - r.call : null))} 秒、書き ${f1(pick((r) => r.first != null ? r.end - r.first : null))} 秒、計 ${f1(pick((r) => r.end - r.sent))} 秒`);
    continue;
  }
  // reads の無い古い記録：trace の「読み取りの組を送った」「読み取りの組が返った」
  const sent = new Map(), rows = [];
  for (const [t, ev, note] of d.trace || []) {
    const i = Number(String(note).match(/組 (\d+)/)?.[1]);
    if (ev === "読み取りの組を送った") sent.set(i, t);
    else if (ev === "読み取りの組が返った" && sent.has(i)) rows.push([i, t - sent.get(i)]);
  }
  if (!rows.length) { console.log("組の記録が無い"); continue; }
  console.log("reads が無い記録（2026-11-09 より前）。組ごとの計（送ってから返るまで。絵を作る時間を含む）だけ");
  console.log(rows.map(([i, s]) => `組 ${i}：${f1(s)} 秒`).join("\n"));
  console.log(`中央値 ${f1(med(rows.map((r) => r[1])))} 秒`);
}
