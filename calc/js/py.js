// Python と同じ結果を返すための小さな部品（calc/py を JS に移すときの端数処理と例外の型）。
//
// - pyRound: Python の round(x)（ちょうど半分は偶数へ）。JS の Math.round は .5 を上へ丸めるので使わない
// - pyFixed: f"{x:.Nf}" / f"{x:,.Nf}"。double の正確な 10 進展開から、ちょうど半分は偶数へ丸める（toFixed は上へ）
// - pyG: f"{x:g}"（有効数字 6 桁）
// - pySum: Python 3.12 以降の sum()。浮動小数は Neumaier の補正つきで足す（素直な足し算と末尾の桁が違いうる）
// - 例外: Python の型名（ValueError など）を name に持つ Error。calc_gen の {"error": 型名} に出る

export class PyError extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.pyName || new.target.name;
  }
}
export class ValueError extends PyError {}
export class LookupError extends PyError {}
export class KeyError extends LookupError {
  // str(KeyError(k)) は repr(k)
  constructor(key) {
    super(pyRepr(key));
  }
}
export class IndexError extends LookupError {}
export class ZeroDivisionError extends PyError {}
// JS の組み込みに NotImplementedError は無い。Python の名前にそろえる
export class NotImplementedError extends PyError {}

/** dict.get(k, def)。プロトタイプの名前（constructor など）を拾わない */
export function get(obj, key, def = undefined) {
  return obj != null && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : def;
}

/** d[k]（無ければ KeyError） */
export function item(obj, key) {
  if (obj != null && Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
  throw new KeyError(key);
}

/** list[i]（負の添字は後ろから、範囲外は IndexError） */
export function at(arr, i) {
  const j = i < 0 ? arr.length + i : i;
  if (!Number.isInteger(j) || j < 0 || j >= arr.length) throw new IndexError("list index out of range");
  return arr[j];
}

/** round(x)。ちょうど半分は偶数へ。int を返す */
export function pyRound(x) {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff > 0.5) return f + 1;
  if (diff < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/** sum(iterable)。浮動小数は Neumaier の補正つき（CPython 3.12+ の builtin sum と同じ） */
export function pySum(iterable) {
  let s = 0;
  let c = 0;
  for (const x of iterable) {
    const t = s + x;
    if (Math.abs(s) >= Math.abs(x)) c += (s - t) + x;
    else c += (x - t) + s;
    s = t;
  }
  if (c && Number.isFinite(c)) s += c;
  return s;
}

/** divmod(a, b)（整数、床の割り算） */
export function divmod(a, b) {
  if (b === 0) throw new ZeroDivisionError("integer division or modulo by zero");
  const q = Math.floor(a / b);
  return [q, a - q * b];
}

// double（0 以上、有限）の正確な 10 進展開。[整数部, 小数部（末尾の 0 なし）]
// x = m × 2^e（m は整数）に分け、2^e が負なら m × 5^(-e) ÷ 10^(-e) として 10 進の桁を BigInt で作る
function exactDecimal(x) {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, x);
  const hi = dv.getUint32(0), lo = dv.getUint32(4);
  const bexp = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let e;
  if (bexp === 0) e = -1074; // 非正規化数
  else {
    m |= 1n << 52n;
    e = bexp - 1075;
  }
  if (e >= 0) return [(m << BigInt(e)).toString(), ""];
  const digits = (m * 5n ** BigInt(-e)).toString().padStart(-e + 1, "0");
  const ip = digits.slice(0, digits.length + e);
  const fp = digits.slice(digits.length + e).replace(/0+$/, "");
  return [ip, fp];
}

// 数字の列 kept の後ろに first（次の 1 桁）と tail が続くとき、偶数への丸めで切り上げるか
function roundsUp(kept, first, tail) {
  if (first > "5") return true;
  if (first < "5") return false;
  if (/[1-9]/.test(tail)) return true;
  return kept.length > 0 && Number(kept[kept.length - 1]) % 2 === 1;
}

function incDigits(s) {
  return (BigInt(s) + 1n).toString().padStart(s.length, "0");
}

function groupThousands(intDigits) {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** f"{x:.{nd}f}"。comma=true で f"{x:,.{nd}f}" */
export function pyFixed(x, nd, comma = false) {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  const neg = x < 0 || Object.is(x, -0);
  const [ip, fp] = exactDecimal(Math.abs(x));
  const frac = fp.padEnd(nd + 1, "0");
  let kept = ip + frac.slice(0, nd);
  if (roundsUp(kept, frac[nd], frac.slice(nd + 1))) kept = incDigits(kept);
  let intPart = kept.slice(0, kept.length - nd).replace(/^0+(?=\d)/, "");
  const fracPart = kept.slice(kept.length - nd);
  if (comma) intPart = groupThousands(intPart);
  return (neg ? "-" : "") + intPart + (nd > 0 ? "." + fracPart : "");
}

/** f"{n:,}"（整数） */
export function pyIntComma(n) {
  const s = String(Math.abs(n));
  return (n < 0 ? "-" : "") + groupThousands(s);
}

/** f"{n:+d}"（整数） */
export function pySigned(n) {
  return (n < 0 ? "-" : "+") + String(Math.abs(n));
}

/** f"{x:g}"（有効数字 P 桁。既定 6） */
export function pyG(x, P = 6) {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0" : "0";
  const neg = x < 0;
  const [ip, fp] = exactDecimal(Math.abs(x));
  let all = ip + fp;
  let e10 = ip.length - 1;
  const lead = all.match(/^0*/)[0].length;
  all = all.slice(lead);
  e10 -= lead;
  let kept = all.slice(0, P).padEnd(P, "0");
  if (roundsUp(kept, all[P] ?? "0", all.slice(P + 1))) {
    kept = incDigits(kept);
    if (kept.length > P) {
      kept = kept.slice(0, P);
      e10 += 1;
    }
  }
  const strip = (s) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
  let s;
  if (e10 >= -4 && e10 < P) {
    s = e10 >= 0 ? kept.slice(0, e10 + 1) + "." + kept.slice(e10 + 1) : "0." + "0".repeat(-e10 - 1) + kept;
    s = strip(s);
  } else {
    s = strip(kept[0] + "." + kept.slice(1)) + "e" + (e10 < 0 ? "-" : "+") + String(Math.abs(e10)).padStart(2, "0");
  }
  return (neg ? "-" : "") + s;
}

/** repr(x)（文字列、None、真偽、数、配列（list）、タプルは {tuple: [...]}）。エラー文言に使う分だけ */
export function pyRepr(x) {
  if (x === null || x === undefined) return "None";
  if (x === true) return "True";
  if (x === false) return "False";
  if (typeof x === "number") return String(x);
  if (typeof x === "string") {
    const q = x.includes("'") && !x.includes('"') ? '"' : "'";
    let body = x.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\t", "\\t");
    if (q === "'") body = body.replaceAll("'", "\\'");
    return q + body + q;
  }
  if (x && Array.isArray(x.tuple)) {
    const t = x.tuple;
    return "(" + t.map(pyRepr).join(", ") + (t.length === 1 ? "," : "") + ")";
  }
  if (Array.isArray(x)) return "[" + x.map(pyRepr).join(", ") + "]";
  return String(x);
}

/** str(x) を f-string に埋めたときの表記（None、真偽を Python の書き方に） */
export function pyStr(x) {
  if (x === null || x === undefined) return "None";
  if (x === true) return "True";
  if (x === false) return "False";
  return String(x);
}

/** Python の文字列の比較（sorted）。符号位置の順 */
export function cmpStr(a, b) {
  const A = Array.from(a), B = Array.from(b);
  for (let i = 0; i < Math.min(A.length, B.length); i++) {
    const x = A[i].codePointAt(0), y = B[i].codePointAt(0);
    if (x !== y) return x - y;
  }
  return A.length - B.length;
}
