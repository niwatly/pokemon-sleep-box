// 一括更新の読み取りの、画面を撮らなくても試せる判断（2026-11-21 backlog 07 の 9。前は 47-bulk.js の中に書いてあり、試験が無かった）。
//  - afterBatch：1 組の読み取りが返った後、列をどう回すか（断られたときの待ち方、接続が切れた組の戻し方、1 組ずつ送るか）
//  - splitLog：読み取りの記録（intake/last-<端末>）を DB の 1 文書の上限に収める。収まらなければ画面の中身を別の文書に分ける
//  - joinParts：分けて残した画面の中身を、記録の文書に戻す（前回の読み取り結果から続けるとき）
// ボックス（src/box/app/47-bulk.js）が lib/batch.js として import し、node --test（test/intake-batch.test.mjs）が試す

// 断られた（rate_limited）ときの待ちの秒。1 回目 30 秒、2 回目 60 秒、3 回目 120 秒、4 回目 240 秒。5 回続けて断られたら止める
export const RL_MAX = 4;
export const rlWait = (n) => 30 * 2 ** (n - 1);

// st：列の状態 { rl: 続けて断られた回数, solo: 次は 1 組ずつ送るか }。b：返った組 { state: "done"|"fail", code, tries, stopAll }
// 返す値：{ rl, solo, act, wait }。act は
//  "stop"：残りを送らずに止める（呼べない、断られ続けた）
//  "head"：同じ組を列の頭に戻し、wait 秒待ってから送る（断られた）
//  "tail"：同じ組を列の後ろに戻す（接続が切れた。1 組につき 1 回だけ読み直す）
//  null：組はこれで終わり（読めた、読めないまま）
export function afterBatch(st, b) {
  let rl = st.rl || 0, solo = !!st.solo, act = null, wait = 0;
  // 前面に戻った直後と、失敗した直後は、1 組ずつ送る（読み直しの組と次の組を一度に送って断られた。2026-11-21）。1 組が読めたら並べて送るのに戻す
  if (b.state === "done") solo = false; else if (b.state === "fail") solo = true;
  if (b.stopAll) act = "stop";
  else if (b.state === "fail" && b.code === "rate_limited") {
    // 呼び出しが多すぎると断られた（2026-11-21 iPhone の 11 分の動画）。全部を止めず、待ってから同じ組を列の頭に戻す。待ちは延ばし、続けて断られ過ぎたら止める
    rl += 1;
    if (rl > RL_MAX) act = "stop"; else { act = "head"; wait = rlWait(rl); }
  } else if (b.state === "fail" && b.code === "upstream_error" && (b.tries || 0) < 2) act = "tail";
  if (b.state === "done") rl = 0;
  return { rl, solo, act, wait };
}

// DB の 1 文書は 256KiB まで（.claude/rules/artifact-runtime.md）。少し余裕を持たせた上限
export const LOG_MAX = 240000, PART_MAX = 200000;
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length;

// doc：記録の文書（screens に画面の中身の全部を持つ）。返す値：{ doc, parts }。parts は別の文書（intake/last-<端末>-1、-2…）に書く画面の配列の配列
//  1) 大きすぎるときは、調べるためだけの欄（組、時刻の記録、絵の時刻）から外す。screens は「前回の読み取り結果から続ける」に使うので最後まで残す
//  2) それでも大きいとき（長い動画）は、画面の中身を PART_MAX ほどずつ分け、この文書には要約と分けた数（parts）を残す。まだ大きければ reads も外す
//     （2026-11-21 利用者「おけ、それで進めて」。前は要約だけを残し、11 分の動画で読めなかった個体の原因を追えず、続きからも戻せなかった）
export function splitLog(doc0, { max = LOG_MAX, part = PART_MAX } = {}) {
  const doc = { ...doc0 }, screens = doc0.screens || [];
  for (const k of ["groups", "trace", "frames"]) if (bytes(doc) > max) delete doc[k];
  const parts = [];
  if (bytes(doc) > max) {
    let cur = [], n = 2;
    for (const x of screens) { const k = bytes(x) + 1; if (cur.length && n + k > part) { parts.push(cur); cur = []; n = 2; } cur.push(x); n += k; }
    if (cur.length) parts.push(cur);
    doc.parts = parts.length;
    doc.screens = screens.map((x) => ({ t: x.t, ...(x.pair != null ? { pair: x.pair } : {}), nickname: x.nickname ?? null, level: x.level ?? null, top: x.candy != null || x.sp != null, bottom: x.subskills != null || x.carry_text != null }));
    if (bytes(doc) > max) delete doc.reads;
  }
  return { doc, parts };
}
// 分けた文書の中身（set に渡すもの）
export const partDoc = (doc, parts, k) => ({ at: doc.at, part: k + 1, of: parts.length, screens: parts[k] });

// v：記録の文書、ps：分けた文書（読めなかったものは null）。全部がそろい、同じ回（at）のものなら、画面の中身を戻した文書を返す。そろわなければ v のまま
export function joinParts(v, ps) {
  if (!(v?.parts > 0) || ps.length !== v.parts) return v;
  if (!ps.every((x) => x && x.at === v.at && Array.isArray(x.screens))) return v;
  return { ...v, screens: ps.flatMap((x) => x.screens) };
}
