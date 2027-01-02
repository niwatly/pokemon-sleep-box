// ボックスのページの CSS（面ごとのファイル）と、つなぐ順。
//  ボックスのページは、テンプレートの build（scripts/build.mjs）が apps.json の box の css（この並びの後に bulk、info、ident、card）の順につなぎ、src/box.html の <!-- @box-css --> に入れる
//  （並びがそろっているかは test/css-names.test.mjs）。部品のカタログは scripts/build-app.mjs が boxCss で src/catalog.html の <!-- @box-css --> に入れる。
//  デザインシステムの部品の土台 src/ds.css と src/ds-app.css（<!-- @ds-css -->）はこの前に入る。
//  順はカスケードに効く（同じ強さの規則は後が勝つ）。分けたときは前の <style> の順のまま面ごとにまとめ、入れ替わった規則の組のうち
//  同じ要素に同じ強さで同じ性質を競うものが無いことを確かめた。順を変えるとき、規則を別のファイルへ移すときも同じように確かめる
import { readFileSync } from "node:fs";

export const BOX_CSS = ["base", "backup", "list", "cand", "detail", "growth", "uc5", "skill", "analysis"].map((f) => `src/box/${f}.css`);

// root：repository の根の URL（末尾が /）
export const boxCss = (root) => BOX_CSS.map((f) => readFileSync(new URL(f, root), "utf8")).join("");
