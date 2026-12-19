// JS の element.animate(keyframes, options) が書いた動きの長さを、ソースの文字から読む（test/app.spec.mjs の「動きの長さが --duration 以内」）
//  - keyframes は括弧の対応で読み飛ばす（`translateY(${dy}px)` のような括弧を含む形でも、オプションの duration まで届く）
//  - options は、その場のオブジェクト（{ duration: 200 }）、数（animate(k, 200)）、名前（const o = { duration: d, … }）のどれでも読む
//  - duration の値は、数か、トークン（--duration を読む式。durationMs() も含む）か、同じファイルの定数の名前（const MOVE = 200）をたどった先
//  返す値：[{ at: 行, expr: 書いた式, ms: 長さ（--duration は 200）か null（読めない） }]
const DURATION_TOKEN = 200;

// i の位置の開き括弧に対応する閉じ括弧の位置。文字列とテンプレート（${…} の中も）を読み飛ばす
function close(src, i) {
  const pairs = { "(": ")", "[": "]", "{": "}" }, stack = [];
  for (let k = i; k < src.length; k++) {
    const c = src[k];
    if (c === '"' || c === "'") { k = skipStr(src, k, c); continue; }
    if (c === "`") { k = skipTpl(src, k); continue; }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === ")" || c === "]" || c === "}") { if (stack.pop() !== c) return -1; if (!stack.length) return k; }
  }
  return -1;
}
const skipStr = (src, k, q) => { for (k++; k < src.length && src[k] !== q; k++) if (src[k] === "\\") k++; return k; };
function skipTpl(src, k) {
  for (k++; k < src.length && src[k] !== "`"; k++) {
    if (src[k] === "\\") k++;
    else if (src[k] === "$" && src[k + 1] === "{") k = close(src, k + 1);
  }
  return k;
}
// 深さ 0 の , で区切る（i から end まで）
function splitTop(src, i, end) {
  const out = []; let s = i;
  for (let k = i; k < end; k++) {
    const c = src[k];
    if (c === '"' || c === "'") k = skipStr(src, k, c);
    else if (c === "`") k = skipTpl(src, k);
    else if ("([{".includes(c)) k = close(src, k);
    else if (c === ",") { out.push(src.slice(s, k).trim()); s = k + 1; }
    if (k < 0) return null;
  }
  out.push(src.slice(s, end).trim());
  return out;
}
// 名前の定義の式（const|let|var の宣言、または宣言の並びの「, 名前 = 」）。最後に見つかったもの
function defOf(src, name) {
  const re = new RegExp(`(?:\\b(?:const|let|var)\\s+|,\\s*)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=(?!=)`, "g");
  let m, last = null;
  while ((m = re.exec(src))) last = m.index + m[0].length;
  if (last == null) return null;
  let k = last;
  for (; k < src.length; k++) {
    const c = src[k];
    if (c === ";" || c === "," || c === "\n") break;
    if (c === '"' || c === "'") k = skipStr(src, k, c);
    else if (c === "`") k = skipTpl(src, k);
    else if ("([{".includes(c)) { k = close(src, k); if (k < 0) return null; }
  }
  return src.slice(last, k).trim();
}
// 長さの式を ms に。読めなければ null
function msOf(src, expr, depth = 0) {
  if (expr == null || depth > 5) return null;
  if (/^\d*\.?\d+$/.test(expr)) return +expr;
  // トークンを読む式（後ろの「|| 200」の控えは許す）。トークンに掛けたり足したりした式は読めないとする
  if (/^durationMs\(\)$/.test(expr) || /--duration/.test(expr) && !/[*+/-]/.test(expr.replace(/"[^"]*"|'[^']*'/g, "").replace(/\|\|\s*\d+\s*$/, ""))) return DURATION_TOKEN;
  if (/^[A-Za-z_$][\w$]*$/.test(expr)) return msOf(src, defOf(src, expr), depth + 1);
  return null;
}
// options の式から duration の式を取り出す（数か数の定数ならそのもの、オブジェクトなら duration:、名前ならその定義をたどる）
function durationExpr(src, opt, depth = 0) {
  if (opt == null || depth > 5) return null;
  if (/^\d*\.?\d+$/.test(opt)) return opt;
  if (opt.startsWith("{")) {
    const end = close(opt, 0); if (end < 0) return null;
    const d = (splitTop(opt, 1, end) || []).find((x) => /^duration\s*:/.test(x));
    return d ? d.replace(/^duration\s*:/, "").trim() : null;
  }
  if (/^[A-Za-z_$][\w$]*$/.test(opt)) { const def = defOf(src, opt); return def?.startsWith("{") ? durationExpr(src, def, depth + 1) : opt; }
  return null;
}
export function animateDurations(src) {
  const out = [];
  for (const m of src.matchAll(/\.animate\(/g)) {
    const open = m.index + m[0].length - 1, end = close(src, open);
    const at = src.slice(0, m.index).split("\n").length;
    const args = end < 0 ? null : splitTop(src, open + 1, end);
    if (!args) { out.push({ at, expr: null, ms: null }); continue; }
    const expr = durationExpr(src, args[1] ?? null);
    out.push({ at, expr, ms: msOf(src, expr) });
  }
  return out;
}
