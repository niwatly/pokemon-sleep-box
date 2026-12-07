// 一括更新の試しのページ（別の Artifact「一括更新の試し」）を組み立てる。
// 撮影と同じ固定のデータ（test/.dist/box。npm run build:fixed）と偽の window.claude（test/mock-claude.js）で、ボックス更新の画面を開いた状態から始める。保存しない。
// 読み取りの結果は、一括更新の全部の形（確かめるの 2 つのカード、スキップ、新規、更新、変わる所なし）が 1 枚に出る test/fixtures/bulk-all.json（撮影の場面 S190 と同じ）。
//   2026-12-01 利用者「見本一枚で全てのuiパターンが確認できるようなモックデータを用意して再公開して。これは今後も使う」。前は 3 組を切り替えていた
// 使い方：npm run build:fixed の後、test/.dist/box を作業用のフォルダ <P> に写してから
//   node scripts/bulk-preview.mjs <P> → <P>/index.html を bulk-preview.html にして、使う絵（scripts/bulk-preview-check.mjs が出す used.json）と一緒に公開する
import { readFileSync, writeFileSync } from "node:fs";
const P = process.argv[2];
const scenes = JSON.parse(readFileSync("test/scenes.json", "utf8"));
const s = scenes.find((x) => x.id === "S190");
const scene = { ...s, bulk: JSON.parse(readFileSync("test/" + s.bulkFile, "utf8")) };
delete scene.actions; delete scene.title;
const mock = readFileSync("test/mock-claude.js", "utf8") + "\n" + readFileSync("test/mock-claude-app.js", "utf8");
const auto = `(() => { let done = false; const go = () => { if (done || document.documentElement.dataset.state !== "ready") return; done = true;
  setTimeout(() => { document.getElementById("gear")?.click(); setTimeout(() => document.querySelector('#cmenu [data-act="bulk"]')?.click(), 50); }, 100); };
  new MutationObserver(go).observe(document.documentElement, { attributes: true, attributeFilter: ["data-state"] }); })();`;
const badge = `<div style="position:fixed;z-index:99;right:8px;top:52px;padding:2px 8px;border-radius:999px;background:var(--warn-soft);color:var(--warn);font:600 12px/20px system-ui;pointer-events:none">試し（固定のデータ。保存されません）</div>`;
const head = `${badge}<script>window.__SCENE__ = ${JSON.stringify(scene)};\n${mock}\n${auto}</script>`;
// 閲覧画面が window.claude を自分のもので置き換えるので、偽物は別の名前に置き、ページの window.claude をその名前に差し替える
const fake = (t) => t.split("window.claude").join("window.__fakeClaude");
writeFileSync(P + "/index.html", fake(head) + fake(readFileSync(P + "/index.html", "utf8")));
