// 書き戻し：変更の束（Artifact の DB の changes/<id> を JSON にしたもの）を正本に当てる（docs/writeback-runbook.md の手順 4）。
//   node scripts/apply-changes.mjs <束の JSON のファイル>...   束を古い順に当てる
//   node scripts/apply-changes.mjs --check <束の JSON>...      当てずに、当てられるかだけを見る
// 束ごとに 1 行の JSON を出す：{ id, result: "applied" | "partial" | "noop" | "failed", applied, noop, dropped: [{ i, op, error }], error }
//   当てられない op（食い違いなど）は、その op だけ落として残りを当てる（partial）。1 つも当てられなければ failed。束の形の誤りも failed（dropped は空）
//   error のある束（本当に当てられない印。src/lib/writeback.js の bundleError）は当てずに failed。retry の束（確かめか push で止まった）は、ほかの束と同じく当て直す
//   （ページも retry の束は重ね、error の束は重ねない）
// 落とした op と failed の束は user/dropped-changes.json に足す（手順書の 8 で DB の束を消した後も、git に残る。同じ id は 1 回だけ）
// 正本の JSON は、元の字下げ（1 か 2）と末尾の改行をそのまま保つ。当てた束の id は user/applied-changes.json に足す（控えにある束は noop）。
// 畳んだ束（ページが古い束を詰め直したもの。folded に元の束の id）を当てたら、元の束の id も控えに足す。元の束が残っていても当てない（noop）。
// 正本と控えは、全部の束を当て終えてから 1 回だけ書く（束ごとに書き直すと、束が数千件のとき遅い）
// 終了コードは、failed か partial の束があれば 1（ほかの束は続ける）
import fs from "node:fs";
import { applyOps, bundleError, checkBundle, order, outcome } from "../src/lib/writeback.js";

const root = new URL("../", import.meta.url);
const args = process.argv.slice(2);
const check = args[0] === "--check";
const files = check ? args.slice(1) : args;
if (!files.length) { console.error("使い方：node scripts/apply-changes.mjs [--check] <束の JSON>..."); process.exit(2); }

const read = (f) => fs.readFileSync(f, "utf8");
const indentOf = (t) => (t.match(/^\{\n( +)/)?.[1].length) || 1;
// 当てた束の id の控え（同じ commit に書く）。控えにある束は、もう正本に入っているので何もしない（予定のタスクが消す前に止まっても、2 回は当てない）
const LEDGER = new URL("user/applied-changes.json", root);
const ledger = fs.existsSync(LEDGER) ? JSON.parse(read(LEDGER)) : { notes: "書き戻しで正本に当てた変更の束の id（scripts/apply-changes.mjs が書く。docs/writeback-runbook.md）", ids: [] };
// 落とした op の記録（同じ commit に書く。ページには同梱しない）
const DROPS = new URL("user/dropped-changes.json", root);
const drops = fs.existsSync(DROPS) ? JSON.parse(read(DROPS)) : { notes: "書き戻しで当てられずに落とした op と束（scripts/apply-changes.mjs が書く。docs/writeback-runbook.md の手順 4）。DB の束は消えた後なので、取り戻すときはここから読む", bundles: [] };
const now = new Date().toISOString();
const docs = new Map(); // --check のときは、写しの上で順に当てる（後の束は前の束を前提にしている）
const bundles = order(files.map((f) => { try { return JSON.parse(read(f)); } catch (e) { return { id: f, _bad: `形の誤り：JSON でない（${e.message}）` }; } }));
let bad = 0, dropsChanged = false;
const foldedIn = new Set(bundles.flatMap((b) => (Array.isArray(b.folded) ? b.folded : [])));
const touched = new Map(); // 書き直す正本：url → 元の文字列（字下げと末尾の改行を保つ）
let ledgerChanged = false;
const logDrop = (b, out) => {
  if (check || drops.bundles.some((x) => x.id === out.id)) return;
  const { _bad, ...raw } = b;
  drops.bundles.push({ id: out.id, file: b.file ?? null, created_at: b.created_at ?? null, dropped_at: now, result: out.result, error: out.error,
    ...(out.dropped.length ? { dropped: out.dropped } : { bundle: raw }) });
  dropsChanged = true;
};
for (const b of bundles) {
  const err = b._bad || checkBundle(b);
  const out = { id: b.id ?? null, result: "failed", applied: 0, noop: 0, dropped: [], error: err };
  if (!err && (ledger.ids.includes(b.id) || foldedIn.has(b.id))) Object.assign(out, { result: "noop", error: null });
  else if (!err && bundleError(b)) out.error = bundleError(b);
  else if (!err) {
    const url = new URL(b.file, root);
    if (!fs.existsSync(url)) out.error = `正本が無い：${b.file}`;
    else {
      if (!docs.has(b.file)) { const text = read(url); docs.set(b.file, JSON.parse(text)); touched.set(b.file, { url, text, changed: false }); }
      // 写しにその場で当てる（failed は 1 つも当てていないので、写しは変わらない）
      const r = applyOps(docs.get(b.file), b.ops, { inplace: true });
      Object.assign(out, { result: outcome(r), applied: r.applied, noop: r.noop, dropped: r.dropped, error: r.errors.length ? r.errors.join("。") : null });
      if (out.result !== "failed" && !check) {
        if (r.applied) touched.get(b.file).changed = true;
        ledger.ids.push(b.id, ...(Array.isArray(b.folded) ? b.folded.filter((id) => !ledger.ids.includes(id)) : []));
        ledgerChanged = true;
      }
    }
  }
  if (out.result === "failed" || out.result === "partial") { bad++; logDrop(b, out); }
  console.log(JSON.stringify(out));
}
if (!check) for (const [f, t] of touched) if (t.changed) fs.writeFileSync(t.url, JSON.stringify(docs.get(f), null, indentOf(t.text)) + (t.text.endsWith("\n") ? "\n" : ""));
if (ledgerChanged) fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 1) + "\n");
if (dropsChanged) fs.writeFileSync(DROPS, JSON.stringify(drops, null, 1) + "\n");
process.exit(bad ? 1 : 0);
