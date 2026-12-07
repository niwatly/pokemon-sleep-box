// UC5 のチームの計算（calc/js/uc5/*.js）を node の ESM から動かす入口（node だけで使う。ページは <script> で読む）。
//
// calc/js/uc5/*.js は UMD の包み（ブラウザは window.UC5.*、node は module.exports）で書かれた CommonJS（2026-11-29 calc/py/uc5 から移した）。
// repository の package.json は "type":"module" なので、その場で require すると ESM として読まれて落ちる。
// ページと同じファイルのまま使うので、中身を変えずに .cache/calc/uc5-cjs/ へ写し、{"type":"commonjs"} の package.json を
// 置いてから createRequire で読む（docs/migration.md「UMD の包み」「code/uc5 を node で動かすための commonjs の置き方」）。
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dataJs } from "../../calc/js/uc5data.js";
import { dsmFromMeals } from "../../calc/js/meals.js";

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const UC5_SRC = join(ROOT, "calc", "js", "uc5");
export const UC5_CJS = join(ROOT, ".cache", "calc", "uc5-cjs");
// 料理の一覧。チャットは正本（data/game/meals.json、84 品）で測る（2026-11-29 backlog 33 の不具合 5。前は凍結した旧版の 81 品で、ページと 3 品違った）。
//  基準値（scripts/calc-gen.mjs）は入力を変えないよう、凍結した旧版の一覧（MEALS_LEGACY。81 品。test/calc/fixture に写した）を名指しで渡す
export const MEALS_DB = join(ROOT, "data", "game", "meals.json");
export const MEALS_LEGACY = join(ROOT, "test", "calc", "fixture", "meals-legacy.js");
export { dsmFromMeals };
/** cli.js の --meals に渡すファイル。.json（data/game/meals.json の形）は window.DSM のスクリプトに写して渡す */
function mealsScript(file) {
  if (!file.endsWith(".json")) return file;
  mkdirSync(UC5_CJS, { recursive: true });
  const out = join(UC5_CJS, "meals_all.js"), src = `window.DSM = ${JSON.stringify(dsmFromMeals(JSON.parse(readFileSync(file, "utf8"))))};\n`;
  if (!existsSync(out) || readFileSync(out, "utf8") !== src) writeFileSync(out, src);
  return out;
}

let mods = null;
const written = new Map();

/** calc/js/uc5 の 7 本を写して require する。{world, team, meal, rank, chips, value, cli} */
export function loadUC5() {
  if (mods) return mods;
  mkdirSync(UC5_CJS, { recursive: true });
  const pkg = join(UC5_CJS, "package.json");
  writeFileSync(pkg, JSON.stringify({ type: "commonjs" }) + "\n");
  for (const f of readdirSync(UC5_SRC).filter((f) => f.endsWith(".js"))) {
    const src = readFileSync(join(UC5_SRC, f));
    const dst = join(UC5_CJS, f);
    if (!existsSync(dst) || !readFileSync(dst).equals(src)) writeFileSync(dst, src);
  }
  const require = createRequire(pkg);
  mods = Object.fromEntries(["world", "team", "meal", "rank", "chips", "value", "cli"].map((n) => [n, require(`./${n}.js`)]));
  return mods;
}

/** cli.js の run を、JS で作った DS で動かす。DS は kit/data.js の形で一時的なファイルに書いて --data に渡す。
 *  opts は cli.js の引数（camp, team, meal, src, top, filter。値は文字列）。meals は料理の一覧（既定は正本の data/game/meals.json） */
export function runCli(DS, opts, { meals = MEALS_DB, dataPath = join(UC5_CJS, "data.js") } = {}) {
  const { cli } = loadUC5();
  if (written.get(dataPath) !== DS) { // 同じ DS なら書き直さない
    writeFileSync(dataPath, dataJs(DS));
    written.set(dataPath, DS);
  }
  return cli.run({ ...opts, data: dataPath, meals: mealsScript(meals) });
}
