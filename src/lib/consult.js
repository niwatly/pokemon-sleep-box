// 会話へ相談を渡す部品（相談の会話へ、ページの面の中身を持って移る）。ブラウザ（ページ）と node（試験）の両方で動く純粋な ES module。
// 流れ：押し下げ（pointerdown）で consultPrep が DB の consult/<id> に文書を書き、コメントの位置（anchorFor）を用意する。
//   押した（click）ときに consultSend が待たずに comments.sendToClaude を呼ぶ。同じ押す動作で、ページの <a target="_blank"> が相談の会話を開く。
//   sendToClaude は閲覧者の操作の中で待たずに呼ばないと断られ（claude_unavailable）、claude.ai へのリンクは <a target="_blank"> でないと開かない。
//   挙動の正本は .claude/rules/artifact-runtime.md の「会話との行き来」。
// 送れないとき（canSendToClaude が available でない）は fallbackUrl の https://claude.ai/new?q= で新しい会話を開く。
// 受け取る側は、知らせの 1 行目（head）で相談と見分け、DB の文書を読む。部品はドメインの言葉を持たず、1 行目の名前（label）はアプリが渡す。
export const COLLECTION = "consult";
export const TEXT_MAX = 4096; // sendToClaude の文の上限（バイト）
export const Q_MAX = 8000; // ?q= に入れる文の上限（文字）。URL 16,000 字までは開いた（実地）ので、エンコードで伸びる分の余裕を取る
export const KEEP_DAYS = 7;
export const KEEP_MAX = 10;

const bytes = (s) => new TextEncoder().encode(s).length;
const p2 = (n) => String(n).padStart(2, "0");

// 文書の id：端末の時刻（秒まで）と端末の印。例 20261210-023108-ios
export function consultId(now = new Date(), dev = "other") {
  const d = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}`;
  const t = `${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  return `${d}-${t}-${dev}`;
}

// 知らせの 1 行目。例 [アプリの相談 v1 consult/20261210-023108-ios]
export const consultHead = (label, v, id) => `[${label} v${v} ${COLLECTION}/${id}]`;

// 知らせの文：1 行目と要約の行。上限を超えるなら、要約の行を後ろから落とす（1 行目は残す）
export function consultText(head, lines, max = TEXT_MAX) {
  const ls = [...lines];
  let text = [head, ...ls].join("\n");
  while (ls.length && bytes(text) > max) { ls.pop(); text = [head, ...ls].join("\n"); }
  return text;
}

// 送れないときに開く新しい会話の URL。文は q_max 文字で切る
export const fallbackUrl = (text, max = Q_MAX) => `https://claude.ai/new?q=${encodeURIComponent([...text].slice(0, max).join(""))}`;

// 消す文書の id：days 日より古いものと、新しい方から数えて keep を超えるもの。docs は { id, at }（at は ISO 8601）
export function consultPrune(docs, now = new Date(), { days = KEEP_DAYS, keep = KEEP_MAX } = {}) {
  const limit = now.getTime() - days * 86400000;
  const sorted = [...docs].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return sorted.filter((d, i) => i >= keep || !(Date.parse(d.at) >= limit)).map((d) => d.id);
}

// 送れるか：comments が無いか、canSendToClaude が available でなければ false
export async function canConsult(comments) {
  if (!comments || !comments.canSendToClaude) return false;
  try { return (await comments.canSendToClaude()) === "available"; } catch { return false; }
}

// 押し下げで呼ぶ：古い文書を消し、文書を書き、コメントの位置を用意する。返り値を consultSend に渡す。
// 書き込みと掃除は待たない（押した後の click に間に合わなくても、文書の id は知らせの 1 行目で先に決まっている）
export function consultPrep({ db, comments, el, doc, now = new Date() }) {
  const id = doc.id;
  const write = db ? db.doc(`${COLLECTION}/${id}`).set(doc).catch((e) => e) : Promise.resolve();
  const prune = db ? db.collection(COLLECTION).get().then((q) => {
    const ids = consultPrune(q.docs.map((d) => ({ id: d.id, at: d.data().at })).filter((d) => d.id !== id), now, { keep: KEEP_MAX - 1 });
    return Promise.all(ids.map((x) => db.doc(`${COLLECTION}/${x}`).delete()));
  }).catch((e) => e) : Promise.resolve();
  let anchor = null;
  const ready = comments && comments.anchorFor ? Promise.resolve(comments.anchorFor(el)).then((a) => { anchor = a; }).catch(() => {}) : Promise.resolve();
  return { id, write, prune, ready, get anchor() { return anchor; } };
}

// 押した（click）ときに呼ぶ：待たずに sendToClaude を呼ぶ。位置が間に合っていなければ位置なしで送る。失敗はページが通知に使う
export function consultSend(comments, prep, text) {
  if (!comments || !comments.sendToClaude) return Promise.reject(Object.assign(new Error("unavailable"), { code: "unavailable" }));
  const a = prep && prep.anchor;
  return comments.sendToClaude(a ? { anchor: a, text } : { text });
}
