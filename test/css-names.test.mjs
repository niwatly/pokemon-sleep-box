// CSS の 3 系統（ボックス、食材活用、動画・画像での更新）で、同じ名前の class を別の物に使っていないか（2026-11-30 backlog 33 の CSS の整理 段 2）。
//  ボックス：面ごとの CSS（scripts/lib/box-css.mjs の BOX_CSS）と src/box/info.css。食材活用：src/uc5/style.css（.uc5 の中）。更新：src/box/bulk.css（.bu の中）。
//  どの系統の中でも同じ形で効く部品の土台は src/ds.css と src/ds-app.css（デザインシステムの部品）と src/box/ident.css（個体の識別）。
//  食材活用と更新の CSS が持つ名前は、ほかの系統（ボックス、部品の土台、もう一方）と重ならない。重ねてよいのは、部品の土台の部品を
//  そのまま使い、置き場だけを足す名前（SHARED）と、入れ物そのもの（.uc5、.bu）だけ。食材活用の名前は uc5-、更新の名前は bu- を付けて分ける
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BOX_CSS } from "../scripts/lib/box-css.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// 選び方（{ の前の文字。@ の規則の前置きと @keyframes の段は除く）にある class の名前
export function classNames(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
  const names = new Set();
  let last = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "{") {
      const pre = css.slice(last, i).trim();
      if (pre && !pre.startsWith("@") && !/^(from|to|[\d.]+%)\b/.test(pre)) for (const m of pre.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) names.add(m[1]);
      last = i + 1;
    } else if (c === "}" || c === ";") last = i + 1;
  }
  return names;
}

const boxStyle = BOX_CSS.map(read).join("\n"); // ボックスの面ごとの CSS（scripts/lib/box-css.mjs。2026-11-30 段 3 で src/box.html の <style> から分けた）
const systems = {
  box: new Set([...classNames(boxStyle ?? ""), ...classNames(read("src/box/info.css"))]),
  uc5: classNames(read("src/uc5/style.css")),
  bu: classNames(read("src/box/bulk.css")),
};
const base = { ds: classNames(read("src/ds.css") + "\n" + read("src/ds-app.css")), ident: classNames(read("src/box/ident.css")) }; // 部品の土台（テンプレートの src/ds.css とこのアプリの src/ds-app.css。2026-11-30 src/box/ds.css から分けた）
// 部品の土台の部品で、食材活用か更新の CSS が置き場を足すもの
const SHARED = new Set(["btn1", "btn2", "btnt", "cdlg", "note", "pbar", "kv", "vals", "val", "res", "steps", "stepno", "stx", "seg2", "qb", "idt", "idig", "idpb", "idpk", "idh", "sli", "sli-row", "sli-ck", "open", "dock", "show"]);
const ROOTS = new Set(["uc5", "bu"]);

test("3 系統の CSS を読めた", () => {
  assert.ok(boxStyle, "ボックスの CSS（src/box/*.css）を読めた");
  for (const [k, s] of Object.entries({ ...systems, ...base })) assert.ok(s.size > 10, `${k} の class が読めた（${s.size}）`);
});

test("食材活用と更新の CSS の名前は、ほかの系統と部品の土台に重ならない（部品をそのまま使うものと入れ物を除く）", () => {
  const others = (me) => Object.entries({ ...systems, ...base }).filter(([k]) => k !== me);
  const bad = [];
  for (const me of ["uc5", "bu"]) {
    for (const c of systems[me]) {
      if (SHARED.has(c) || ROOTS.has(c)) continue;
      const hit = others(me).filter(([, s]) => s.has(c)).map(([k]) => k);
      if (hit.length) bad.push(`${me} の .${c}（${hit.join("、")} にもある）`);
    }
  }
  assert.deepEqual(bad, [], `同じ名前が残っている。食材活用は uc5-、更新は bu- を付けた名前にする：\n${bad.join("\n")}`);
});

test("重ねてよい名前は、部品の土台が持つ部品", () => {
  for (const c of SHARED) assert.ok(base.ds.has(c) || base.ident.has(c), `.${c} は src/ds.css、src/ds-app.css か src/box/ident.css にある`);
});

// 食材活用と更新の JS が組み立てる class の名前（class="…" の地の文字と、' name' のように頭に空白を付けて足す名前）も、ボックスの CSS の名前に重ならない
//  （ボックスの規則が中の要素に当たらないように。2026-11-30 に、食材活用の行の印 grp2 がボックスの .grp2 に当たっていたのを uc5-grp2 にした）
function markupNames(js) {
  const out = new Set();
  for (const m of js.matchAll(/class="([^"]*)"/g)) for (const w of m[1].replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, " ").replace(/\$\{[\s\S]*$/, "").split(/\s+/)) if (/^[a-z][\w-]*$/i.test(w)) out.add(w);
  for (const m of js.matchAll(/['"`] ([a-z][\w-]*)['"`]/gi)) out.add(m[1]);
  return out;
}
test("食材活用と更新の JS が付ける class の名前は、ボックスの CSS の名前に重ならない", () => {
  const files = { uc5: ["00-base", "10-meals", "20-fig", "30-bars", "40-list", "50-pick", "60-actions"].map((f) => `src/uc5/app/${f}.js`), bu: ["src/box/app/47-bulk.js"] };
  const bad = [];
  for (const [me, fs] of Object.entries(files)) for (const f of fs) for (const c of markupNames(read(f))) {
    if (SHARED.has(c) || ROOTS.has(c) || base.ds.has(c) || base.ident.has(c)) continue;
    if (systems.box.has(c)) bad.push(`${f} の ${c}`);
  }
  assert.deepEqual(bad, [], bad.join("\n"));
});

test("apps.json の box の css の並びは、ボックスの面ごとの CSS（BOX_CSS）の後に一括更新、個体情報、個体の識別", () => {
  const apps = JSON.parse(read("apps.json"));
  assert.deepEqual(apps.box.css.map((f) => `src/box/${f}.css`), [...BOX_CSS, "src/box/bulk.css", "src/box/info.css", "src/box/ident.css"]);
});
