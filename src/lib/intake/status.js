// 一括更新の進みに出す「基盤の状態」。ボックスを動かす基盤（Claude の Artifact、ほかの基盤の差し込み）の違いを、共通の状態に当てはめて出す。
//  ボックス（src/box/app/47-bulk.js）が lib/status.js として import し、node --test（test/intake-status.test.mjs）が試す
//
// 状態は、ボックスが基盤に頼むこと（what）ごとに 1 つ持つ：
//  "save"：途中の保存（切り出した絵と組を DB に置く）
//  "read"：読み取り（絵を読んで答えを返してもらう）
// 状態の種類（kind）：
//  "ask"：人の手が要る（例：基盤のチャットに送る文がある）。copy に送る文を持てる
//  "wait"：基盤の答えを待っている（人の手は要らない）
//  "retry"：呼び出しが通らなかった（接続が切れた、結果を確かめられなかった）ので、やり直している（n 回目 / max 回まで）。reason に基盤の言葉を持てる
//  "refused"：呼び出しが多いと断られたので、until（Date.now() の物差しのミリ秒）まで待ってから続ける
//  "failed"：やり直しても通らなかった。reason に基盤の言葉を持てる
// who：基盤の名前（画面に出す。「Claude」「Muse」など）
//
// 差し込み（ページの外の基盤の部品）は、window に EVENT の CustomEvent を送って知らせる。detail は { key, state }（state が null なら消す）。
//  key は知らせる側が決める（同じ key の状態は上書きする）。ボックスは自分の状態も同じ形で持つ
export const EVENT = "box-infra";
export const KINDS = ["ask", "refused", "retry", "failed", "wait"]; // 並べる順（人の手が要るものを先に）
const WHAT = { save: "途中の保存", read: "読み取り" };

// 状態 1 つを、画面の 1 行（tone、text、copy）にする。tone は "act"（人の手が要る）、"warn"（うまくいっていない）、"neutral"（待っているだけ）
export function lineOf(s, now = Date.now()) {
  if (!s || !KINDS.includes(s.kind)) return null;
  const what = WHAT[s.what] || "呼び出し", who = s.who || "基盤";
  if (s.kind === "ask") return { tone: "act", text: s.copy ? `${who} のチャットに「${s.copy}」と送ってください${s.n ? `（待ち ${s.n} 組）` : ""}` : s.text || `${who} の操作を待っています`, copy: s.copy || null };
  if (s.kind === "wait") return { tone: "neutral", text: s.text || `${who} の答えを待っています${s.n ? `（${s.n} 組）` : ""}` };
  if (s.kind === "retry") return { tone: "warn", text: `${who} で${what}が通らなかったので、やり直しています${s.n ? `（${s.n}${s.max ? ` / ${s.max}` : ""} 回目）` : ""}${s.reason ? `。${s.reason}` : ""}` };
  if (s.kind === "refused") { const sec = s.until ? Math.max(0, Math.ceil((s.until - now) / 1000)) : null; return { tone: "warn", text: `${who} に呼び出しが多いと断られたので、${sec ? `${sec} 秒待ってから` : "少し待ってから"}続けます` }; }
  // failed：途中の保存は読み取りを止めないので、閉じると最初からになることを添える
  const tail = s.what === "save" ? "。読み取りは続けますが、閉じると最初からになります" : "";
  return { tone: "warn", text: `${who} で${what}ができませんでした${s.reason ? `（${s.reason}）` : ""}${tail}` };
}

// 持っている状態（key → state の Map か、state の配列）を、出す順に並べた行にする。期限の過ぎた refused は出さない
export function linesOf(states, now = Date.now()) {
  const list = [...(states instanceof Map ? states.values() : states || [])].filter((s) => s && !(s.kind === "refused" && s.until && s.until <= now));
  list.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  return list.map((s) => lineOf(s, now)).filter(Boolean);
}

// Claude の sample が返す失敗の code を、共通の状態にする（ボックスが自分の読み取りに使う）。当てはまらなければ null
export function fromClaudeCode(code, extra = {}) {
  const who = "Claude";
  if (code === "rate_limited") return { what: "read", who, kind: "refused", until: extra.until || null };
  if (code === "upstream_error") return { what: "read", who, kind: "retry", n: extra.n || null, max: extra.max || null, reason: "接続が切れました" };
  if (["not_granted", "sampling_disabled", "images_unavailable"].includes(code)) return { what: "read", who, kind: "failed", reason: code === "not_granted" ? "許可がありません" : code === "images_unavailable" ? "画像を渡せません" : "呼び出しが止められています" };
  return null;
}
