// デザインシステムの「部品」の表（.claude/rules/design-system.md）と、部品のカタログ（src/catalog.html。apps.json で "catalog": true のアプリ）の項目が 1 対 1 か。
//   node --test test/catalog.test.mjs（npm test に入る。カタログのアプリが無ければ飛ばす）
// 表の行：design-system.md の「## 部品」の表の行（最後の列が「実装」）。アプリの側の追記（.claude/rules/design-system-app.md。無くてよい）に、
//  最初の列が「部品」で最後の列が「実装」の表があれば、同じ名前の行の実装をその値に替え、無い名前の行はアプリだけの部品として足す。
// カタログの項目（<article class="cat-item">）は、表の行の「部品」の名前を data-ds に持つ。トークンの項目（#tokens の中）だけは data-ds を持たない。
//  - 表の行ごとに、data-ds がその名前の項目がちょうど 1 つある。data-ds は表に無い名前を持たない
//  - 表で「未実装」の行の項目は .cat-none（「未実装」の札）を持ち、実装のある行の項目は持たない
//  - 表の「実装」の列が名指すファイル（src/…）を、項目の「実装」（.cat-impl）も名指す
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => readFileSync(at(p), "utf8");
const apps = JSON.parse(read("apps.json"));
const catalog = Object.keys(apps).find((k) => apps[k].catalog);

// md の表（最初の列が「部品」、最後の列が「実装」）の行：[{ name, impl }]
export function partRows(md) {
  const out = [];
  let inTable = false;
  for (const line of md.split("\n")) {
    if (/^\|[-| ]+\|$/.test(line)) continue; // 区切りの行
    if (!line.startsWith("| ")) { inTable = false; continue; }
    const cells = line.split(" | ").map((c) => c.replace(/^\| /, "").replace(/ \|$/, "").trim());
    if (cells[0] === "部品") { inTable = cells.at(-1).startsWith("実装"); continue; }
    if (inTable) out.push({ name: cells[0], impl: cells.at(-1) });
  }
  return out;
}
const rows = (() => {
  const md = read(".claude/rules/design-system.md");
  const sec = md.slice(md.indexOf("\n## 部品\n"), md.indexOf("\n## ", md.indexOf("\n## 部品\n") + 1));
  const base = partRows(sec);
  const app = existsSync(at(".claude/rules/design-system-app.md")) ? partRows(read(".claude/rules/design-system-app.md")) : [];
  for (const a of app) { const r = base.find((b) => b.name === a.name); if (r) r.impl = a.impl; else base.push(a); }
  return base.map((r) => ({ ...r, none: r.impl.startsWith("未実装") }));
})();

const items = () => {
  const html = read(`src/${catalog}.html`);
  const tokens = html.slice(html.indexOf('id="tokens"'), html.indexOf("</section>", html.indexOf('id="tokens"')));
  return [...html.matchAll(/<article class="cat-item"( data-ds="([^"]*)")?>([\s\S]*?)<\/article>/g)].map((m) => ({ ds: m[2], html: m[3], token: tokens.includes(m[0]) }));
};
const opt = { skip: catalog ? false : "カタログのアプリが無い（apps.json に \"catalog\": true のアプリが無い）" };

test("部品の表を読めた", () => {
  assert.ok(rows.length >= 30, `表の行が ${rows.length}`);
  assert.equal(new Set(rows.map((r) => r.name)).size, rows.length, "表の部品の名前が重なる");
  assert.ok(rows.every((r) => r.impl), "どの行にも実装の列がある（無いものは「未実装」）");
});

test("トークンの項目のほかは、どの項目も data-ds（表の部品の名前）を持つ", opt, () => {
  const it = items();
  assert.deepEqual(it.filter((i) => !i.token && !i.ds).map((i) => i.html.match(/<h3>(.*?)<\/h3>/)?.[1]), []);
  assert.deepEqual(it.filter((i) => i.token && i.ds).map((i) => i.ds), []);
});

test("表の行とカタログの項目が 1 対 1", opt, () => {
  const ds = items().filter((i) => i.ds).map((i) => i.ds);
  const names = rows.map((r) => r.name);
  assert.deepEqual(ds.filter((d, k) => ds.indexOf(d) !== k), [], "同じ部品の項目が 2 つある");
  assert.deepEqual(names.filter((n) => !ds.includes(n)), [], "表にあってカタログに無い");
  assert.deepEqual(ds.filter((d) => !names.includes(d)), [], "カタログにあって表に無い");
});

test("未実装の行の項目だけが「未実装」の札を持つ", opt, () => {
  const byName = new Map(items().filter((i) => i.ds).map((i) => [i.ds, i]));
  const wrong = rows.filter((r) => byName.has(r.name) && byName.get(r.name).html.includes('class="cat-none"') !== r.none).map((r) => `${r.name}（表は${r.none ? "未実装" : "実装あり"}）`);
  assert.deepEqual(wrong, []);
});

test("表の実装の列が名指すファイルを、カタログの項目の実装も名指し、そのファイルがある", opt, () => {
  const byName = new Map(items().filter((i) => i.ds).map((i) => [i.ds, i]));
  const miss = [];
  for (const r of rows.filter((r) => !r.none)) {
    const impl = byName.get(r.name)?.html.match(/<p class="cat-impl">([\s\S]*?)<\/p>/)?.[1] ?? "";
    for (const f of new Set(r.impl.match(/src\/[\w./-]+\.(?:html|css|js)/g) || [])) {
      if (!impl.includes(f)) miss.push(`${r.name}：${f}（カタログの実装に無い）`);
      if (!existsSync(at(f))) miss.push(`${r.name}：${f}（ファイルが無い）`);
    }
  }
  assert.deepEqual(miss, []);
});
