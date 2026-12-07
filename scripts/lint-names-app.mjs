// 名前の解析（テンプレートの scripts/lint-names.mjs）に足す、このアプリだけの調べる先（テンプレートの取り込み直しで上書きされない）。
// 食材活用の画面の JS（src/uc5/app/*.js）は、build（scripts/build-app.mjs）が名前の順につなぎ、window.UC5MOUNT の関数の中に包む（ボックスの src/box/app/ はテンプレートが調べる）。
// UC5 は calc/js/uc5/*.js（UMD）が window.UC5 に置く（dist/box/uc5/uc5/*.js。50-uc5.js が先に読む）
const root = new URL("../", import.meta.url);
export const TARGETS = [
  { dir: new URL("src/uc5/app/", root), label: "src/uc5/app/", globals: ["UC5"], wrap: (body) => `window.UC5MOUNT = (B) => {\n'use strict';\n${body}\n};\n` },
];
