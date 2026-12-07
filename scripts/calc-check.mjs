// 計算（calc/js）を基準値と突き合わせる（設計書「基本設計」の照合の続け方、R15）。2026-11-29 backlog 33 の段 4 で Python の版（scripts/calc_check.py）から移した。
//
//   node scripts/calc-check.mjs              # 全部（uc1、uc3、uc4、uc5、uc5ds）を基準値と比べる。違えば場面と値を出して終了コード 1
//   node scripts/calc-check.mjs uc1 uc3      # 絞る
//   node scripts/calc-check.mjs --update     # 計算を意図して変えたときだけ、基準値を撮り直す（変えた点は calc/py/CHANGES.md に書く）
//
// 場面は scripts/calc-gen.mjs。入力は凍結した写し（test/calc/fixture）に固定する。基準値は test/calc/<uc>.json。
// 数値は 1e-9 の差まで同じとみなし、文字列は一字一句比べる（長い文は行ごとに違いを出す）。
// 撮り直すときの書き方は、前の Python の json.dump(indent=1, sort_keys=True, ensure_ascii=False) にそろえる。
//  ただし JS の数は整数と小数を分けないので、Python が 3.0 と書いた値は 3 になる（値は同じ。照合は値で比べる）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generate, UCS } from "./calc-gen.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASE = join(ROOT, "test", "calc");
const TOL = 1e-9;

export function diff(a, b, path, out) {
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  if (isObj(a) && isObj(b)) {
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      if (!(k in a)) out.push(`${path}/${k}: 基準値に無い`);
      else if (!(k in b)) out.push(`${path}/${k}: 今の計算に無い`);
      else diff(a[k], b[k], `${path}/${k}`, out);
    }
  } else if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: 長さ ${a.length} → ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${path}[${i}]`, out);
  } else if (typeof a === "number" && typeof b === "number") {
    if (!(a === b || Math.abs(a - b) <= TOL)) out.push(`${path}: ${a} → ${b}`);
  } else if (a !== b && JSON.stringify(a) !== JSON.stringify(b)) {
    const sa = typeof a === "string" ? a : JSON.stringify(a), sb = typeof b === "string" ? b : JSON.stringify(b);
    if (typeof a === "string" && typeof b === "string" && (sa.includes("\n") || sb.includes("\n"))) {
      const la = sa.split("\n"), lb = sb.split("\n");
      for (let i = 0; i < Math.max(la.length, lb.length); i++) {
        const x = i < la.length ? la[i] : "<なし>", y = i < lb.length ? lb[i] : "<なし>";
        if (x !== y) out.push(`${path} ${i + 1}行目: ${JSON.stringify(x)} → ${JSON.stringify(y)}`);
      }
    } else out.push(`${path}: ${sa} → ${sb}`);
  }
}

// Python の repr(float) と同じ書き方（指数は 1e-05、1e+16 の形。指数に変える境は 10^-4 未満と 10^16 以上）
function pyNum(x) {
  if (Number.isInteger(x) && Math.abs(x) < 1e16) return String(x);
  const [m, e] = x.toExponential().split("e"), exp = +e;
  if (exp < -4 || exp >= 16) return `${m}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  return String(x);
}
/** Python の json.dumps(x, indent=1, ensure_ascii=False)（キーは generate が並べてある） */
export function pyDump(x, ind = "") {
  if (x === null) return "null";
  if (typeof x === "number") return pyNum(x);
  if (typeof x !== "object") return JSON.stringify(x);
  const inner = ind + " ";
  if (Array.isArray(x)) return x.length ? `[\n${x.map((v) => inner + pyDump(v, inner)).join(",\n")}\n${ind}]` : "[]";
  const ks = Object.keys(x);
  return ks.length ? `{\n${ks.map((k) => `${inner}${JSON.stringify(k)}: ${pyDump(x[k], inner)}`).join(",\n")}\n${ind}}` : "{}";
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2), update = args.includes("--update");
  const ucs = args.filter((a) => !a.startsWith("--"));
  const bad = ucs.filter((u) => !UCS.includes(u));
  if (bad.length) { console.error(`${bad.join("、")}: 比べられるのは ${UCS.join("、")}`); process.exit(2); }
  mkdirSync(BASE, { recursive: true });
  let ng = 0;
  for (const uc of ucs.length ? ucs : UCS) {
    let now;
    try { now = generate(uc); } catch (e) { console.log(`${uc}: 計算が落ちた\n${e.stack}`); ng++; continue; }
    const p = join(BASE, `${uc}.json`), n = Object.keys(now).length;
    if (update) {
      writeFileSync(p, pyDump(now) + "\n");
      console.log(`${uc}: 基準値を撮り直した（${n} 場面）`);
      continue;
    }
    if (!existsSync(p)) { console.log(`${uc}: 基準値が無い。--update で撮る`); ng++; continue; }
    const out = [];
    diff(JSON.parse(readFileSync(p, "utf-8")), now, uc, out);
    if (out.length) {
      ng++;
      console.log(`${uc}: 違う（${out.length} 件）`);
      for (const l of out.slice(0, 50)) console.log("  " + l);
      if (out.length > 50) console.log(`  ……ほか ${out.length - 50} 件`);
    } else console.log(`${uc}: 一致（${n} 場面）`);
  }
  process.exit(ng ? 1 : 0);
}
