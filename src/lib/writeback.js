// 書き戻しの部品（手順は docs/writeback-runbook.md）。ブラウザ（ページ）と node（scripts/apply-changes.mjs）の両方で動く純粋な ES module。
// ページは変更の束を Artifact の DB の changes/<id> に書き（queue）、正本の上に重ねて出す（overlay）。
// 1 日 1 回の予定のタスクが、同じ applyOps で正本に当て、当てた束を消す。
// 束：{ id, created_at, file, ops: [{ op: "set", at, from, to } | { op: "add", at, value } | { op: "remove", at, from }], error, retry }
//   error は「本当に当てられない束」の印（重ねない、当てない。書き戻しは落とした記録に残して消す）。retry は「当てたが確かめか push で止まった束」の印
//   （手順書の 6、7 が書く。ページは反映待ちとして重ね、書き戻しは次の朝に当て直す）。確かめの失敗を error に書くと、ページは隠すのに書き戻しは当て直すので分けた。
//   前の版の手順書が error に書いた「確かめの失敗：」「push の失敗」は retry とみる（bundleError、bundleRetry）
//   at は JSON の中の場所。文字列はキー、{ キー: 値 } は配列の中でその値を持つ要素
//   remove の at は配列の中の要素（例 ["items", { id: "a1" }]）で、その要素を配列から除く。from は除く前の要素の写し（記録と取り消しのため。照らし合わせない。
//   消すのは利用者が選んだ項目なので、その後に値が変わっていても消す）
// 当てるのも重ねるのも「すでにそうなっていれば何もしない」（set で値がもう to、add で同じ id がある、remove でもう無い）
// 当てられない op（食い違い、場所が無い、形の誤り）は、その op だけ落として残りを当てる。落とした op は理由と一緒に返す（dropped）。
//   一括登録の束は百を超える op を持ちうる。1 項目の食い違いで束ごと捨てると、その回の登録がすべて消える
export const COLLECTION = "changes";
const MAX_BYTES = 256 * 1024;
const bytes = (v) => new TextEncoder().encode(JSON.stringify(v)).length; // DB の上限はバイトで決まる（日本語は 1 文字 3 バイト）

const isSel = (k) => k !== null && typeof k === "object" && !Array.isArray(k);
// 値が同じか。オブジェクトのキーの順は見ない（DB に保存するとキーの順が入れ替わる。実機で、束の from が正本と同じ中身なのに「食い違い」になった）
const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

// 場所の 1 段を引く。見つからなければ undefined
function step(node, k) {
  if (node == null) return undefined;
  if (isSel(k)) {
    if (!Array.isArray(node)) return undefined;
    const [[key, val]] = Object.entries(k);
    return node.find((x) => x && x[key] === val);
  }
  return node[k];
}

// 1 つの操作を doc（書き換えてよい写し）に当てる。結果は "applied"、"noop"、または失敗の理由の文
function applyOne(doc, o) {
  if (!o || !Array.isArray(o.at) || !o.at.length) return "形の誤り：at が無い";
  if (o.op === "set") {
    const parent = o.at.slice(0, -1).reduce(step, doc), last = o.at[o.at.length - 1];
    if (parent == null || typeof parent !== "object" || isSel(last)) return `場所が無い：${JSON.stringify(o.at)}`;
    const now = parent[last];
    if (same(now, o.to)) return "noop";
    if (!same(now ?? null, o.from ?? null)) return `食い違い：${JSON.stringify(o.at)} の今の値は ${JSON.stringify(now ?? null)}（束は ${JSON.stringify(o.from ?? null)} から変える）`;
    parent[last] = structuredClone(o.to);
    return "applied";
  }
  if (o.op === "add") {
    const arr = o.at.reduce(step, doc);
    if (!Array.isArray(arr)) return `場所が配列でない：${JSON.stringify(o.at)}`;
    if (!o.value || o.value.id == null) return "形の誤り：add の value に id が無い";
    if (arr.some((x) => x && x.id === o.value.id)) return "noop";
    arr.push(structuredClone(o.value));
    return "applied";
  }
  if (o.op === "remove") {
    const arr = o.at.slice(0, -1).reduce(step, doc), last = o.at[o.at.length - 1];
    if (!isSel(last)) return `形の誤り：remove の at の最後が要素の選び方でない：${JSON.stringify(o.at)}`;
    if (!Array.isArray(arr)) return `場所が配列でない：${JSON.stringify(o.at)}`;
    const [[key, val]] = Object.entries(last);
    const i = arr.findIndex((x) => x && x[key] === val);
    if (i < 0) return "noop";
    arr.splice(i, 1);
    return "applied";
  }
  return `形の誤り：op が ${JSON.stringify(o.op)}`;
}

// 束の ops を doc に当てる。当てられない op は落として残りを当て、落とした op を dropped に { i（束の中の番号）, op, error } で返す（正本に当てるのもページで重ねるのも同じ）。
// strict: true は、1 つでも落ちれば何も変えない（前の形。束の全部か無しかを見たいとき用）。
// 戻り値 { doc, applied, noop, errors, dropped }（doc は新しい写し。元は変えない。errors は dropped の理由の文だけを並べたもの）
// inplace: true は doc を写さずにその場で書き換える（overlay が束ごとに個体の JSON 全体を写すと、300 体で束 3,000 件に 8 秒かかった。strict とは一緒に使わない）
export function applyOps(doc, ops, { strict = false, inplace = false } = {}) {
  const out = inplace && !strict ? doc : structuredClone(doc);
  const r = { doc: out, applied: 0, noop: 0, errors: [], dropped: [] };
  for (const [i, o] of (ops || []).entries()) {
    const res = applyOne(out, o);
    if (res === "applied") r.applied++;
    else if (res === "noop") r.noop++;
    else { r.errors.push(res); r.dropped.push({ i, op: o, error: res }); }
  }
  if (strict && r.errors.length) return { doc: structuredClone(doc), applied: 0, noop: 0, errors: r.errors, dropped: r.dropped };
  return r;
}

// 束を当てた結果の名前：applied（当てた）、partial（当てた op と落とした op がある）、noop（もう当たっていた）、failed（1 つも当てられず落ちた op がある）
export const outcome = (r) => r.dropped.length ? (r.applied || r.noop ? "partial" : "failed") : r.applied ? "applied" : "noop";

// 束の形を確かめる。正しければ null、誤りなら理由
export function checkBundle(b) {
  if (!b || typeof b !== "object") return "形の誤り：束が JSON の文書でない";
  if (typeof b.id !== "string" || !b.id) return "形の誤り：id が無い";
  if (typeof b.file !== "string" || !/^(data|user)\/[\w./-]+\.json$/.test(b.file) || b.file.includes("..")) return `形の誤り：file が data/ か user/ の下の JSON でない（${b.file}）`;
  if (!Array.isArray(b.ops) || !b.ops.length) return "形の誤り：ops が空";
  return null;
}

// 前の版の手順書が error に書いた、止まった理由の印（当てられないのではない）
const LEGACY_RETRY = /^(確かめの失敗|push の失敗)/;
// 束の本当の誤り（当てない、重ねない）。無ければ null
export const bundleError = (b) => (b?.error && !LEGACY_RETRY.test(String(b.error)) ? String(b.error) : null);
// 次の朝に当て直す印（止まった理由）。無ければ null
export const bundleRetry = (b) => b?.retry ? String(b.retry) : b?.error && LEGACY_RETRY.test(String(b.error)) ? String(b.error) : null;

// 束を並べる順：作った時刻、同じなら id（分けた束は id の末尾の番号の順）
export const order = (bundles) => [...bundles].sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)) || String(x.id).localeCompare(String(y.id)));
// ページ：正本の写し（file ごとの JSON）に、DB の束を古い順に重ねる。予定のタスクと同じく、当てられない op だけ落として残りを重ねる。
//  applied（正本に当てた束の id の控え。data/db/applied-changes.json）にある束は、正本にもう入っているので重ねない。
//  retry の束（確かめか push で止まった）は、ほかの束と同じく重ねる（次の朝に当て直すので、反映待ち）。
// 戻り値 { data（file → 重ねた JSON）, pending（重ねた束）, failed（error のある束（bundleError）、形の誤りの束、落とした op がある束。どれも error に理由を入れた写し。
//  落とした op がある束は、残りを重ねたので pending にも入る。failed の写しの dropped に落とした op） }
//  畳んだ束（fold）は、元の束の id を folded に持つ。元の束が DB に残っていても（畳んだ後に消し切れなかった）重ねない
export function overlay(files, bundles, applied = []) {
  const data = { ...files }, pending = [], failed = [], done = new Set(applied), own = new Set();
  for (const b of bundles) for (const id of b?.folded || []) done.add(id);
  for (const b of order(bundles)) {
    if (done.has(b.id)) continue;
    const hard = bundleError(b);
    if (hard) { failed.push({ ...b, error: hard }); continue; }
    const bad = checkBundle(b) || (b.file in data ? null : `正本が無い：${b.file}`);
    if (bad) { failed.push({ ...b, error: bad }); continue; }
    // 正本の写しはファイルごとに 1 回だけ作り、束はその写しにその場で当てる（渡された files は変えない）
    if (!own.has(b.file)) { data[b.file] = structuredClone(data[b.file]); own.add(b.file); }
    const r = applyOps(data[b.file], b.ops, { inplace: true });
    if (r.dropped.length) failed.push({ ...b, error: r.errors.join("。"), dropped: r.dropped });
    if (r.dropped.length === b.ops.length) continue;
    data[b.file] = r.doc;
    pending.push(b);
  }
  return { data, pending, failed };
}

// 束の id：時刻（UTC、秒まで）と短い乱数。古い順に並べられる
export const newId = (now = new Date()) => `${now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "")}-${Math.random().toString(36).slice(2, 6)}`;

// ページ：束を DB に書く。ops が 256KiB（バイト）を超えるなら分けて書く。書いた束の一覧を返す。
//  id は base（省けば newId）に分けた番号を付けたもの。途中で失敗して押し直すときは、同じ base を渡せば同じ文書に書き直す（重複しない）
//  meta は束に添える印（一括登録の kind、数など。当てるときには見ない）。分けた束どうしは batch（base）で 1 つと分かる
export async function queue(db, file, ops, now = new Date(), base = newId(now), meta = null) {
  const chunks = [];
  let cur = [];
  for (const o of ops) {
    cur.push(o);
    if (bytes(cur) > MAX_BYTES - 4096) { if (cur.length > 1) { cur.pop(); chunks.push(cur); cur = [o]; } else { chunks.push(cur); cur = []; } }
  }
  if (cur.length) chunks.push(cur);
  const out = [], coll = db.collection(COLLECTION), tried = [];
  try {
    for (const [k, part] of chunks.entries()) {
      const b = { id: chunks.length > 1 ? `${base}-${String(k + 1).padStart(2, "0")}` : base, created_at: now.toISOString(), file, ops: part, error: null, ...(meta ? { ...meta, batch: base } : {}) };
      tried.push(b.id);
      await coll.doc(b.id).set(b);
      out.push(b);
    }
  } catch (e) {
    // 書きかけの分け目を消す（残すと、翌朝その分け目だけが正本に当たる。押し直しで分け方が変わると、古い分け目が残って外した項目まで当たる）。
    //  失敗した set も、届いていたときのために消す
    for (const id of tried) { try { await coll.doc(id).delete(); } catch (e2) { /* 消せなければ、次の押し直しの掃除に任せる */ } }
    throw e;
  }
  await sweep(coll, base, out.map((b) => b.id));
  return out;
}

// 同じ base の、今回書かなかった分け目（base か base-NN）を消す（前の押し直しの書きかけ、分け方が変わった古い分け目）。一覧が読めなければ何もしない
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function sweep(coll, base, keep) {
  if (typeof coll.get !== "function") return;
  const mine = new RegExp(`^${reEsc(base)}(-\\d{2})?$`), kept = new Set(keep);
  try {
    const snap = await coll.get();
    for (const d of snap.docs) { const id = d.id ?? d.data()?.id; if (id && !kept.has(id) && mine.test(id)) await coll.doc(id).delete(); }
  } catch (e) { /* 掃除だけなので、書いた束はそのまま */ }
}

// ページ：束がまだ DB にあるか（true / false。読めなければ null）。無ければ、毎朝の書き戻しがもう当てて消した（取り消しの前に見る）
export async function queued(db, id) {
  try { return !!(await db.collection(COLLECTION).doc(id).get())?.exists; } catch (e) { return null; }
}

// ページ：DB の束の一覧。DB が全部を読めなかった（大きすぎる、つながらない）ときの答え（metadata.fromCache）は、欠けているかもしれないので投げる
//  （欠けた束で描くと、変えたことが消えたように見える）
export async function pending(db) {
  const snap = await db.collection(COLLECTION).get();
  if (snap?.metadata?.fromCache) throw new Error("束を全部は読めなかった");
  return snap.docs.map((d) => d.data()).filter(Boolean);
}

// 束を畳む：古い束を、順を変えずに少ない束へ詰め直す（中身の結果は同じ）。束が増えると DB の 1 回の読み出しが重くなり、上限に当たるおそれがあるため。
//  畳むのは cutoff（ISO の時刻）より前に作った束で、束は分けずに丸ごと詰め、1 つの束が 256KiB を超えないようにする。
//  error の束は重ねも当てもしないので、飛ばして詰める（消さずに残す）。retry の束と keep(b) が true の束（一括登録の束を取り消せるように残すなど）は
//  そのまま残し、前後の束を 1 つに詰めない（順が入れ替わるので）。
//  畳んだ束は { id: "<最後の元の id>-fNN", created_at: 最後の元の束の時刻, file, ops, folded: [元の id], error: null }。古い順の並び（order）で、元の束のあった所に来る。
//  戻り値 { folds（新しく書く束）, gone（畳んだ元の束の id。畳んだ束を書き終えてから消す） }。詰めても束が減らなければ何もしない
export function fold(bundles, cutoff, { file = null, keep = () => false } = {}) {
  const byFile = new Map();
  // 前に畳んだ束に入っている元の束（消し残し）は、畳んだ束がもう中身を持っているので、もう一度畳まない（畳むと同じ変更が 2 回入る）
  const inFold = new Set(bundles.flatMap((b) => b?.folded || []));
  for (const b of order(bundles)) {
    if (!b || inFold.has(b.id) || (file && b.file !== file) || !(String(b.created_at) < cutoff)) continue;
    byFile.set(b.file, [...(byFile.get(b.file) || []), b]);
  }
  const folds = [], gone = [];
  for (const [f, list] of byFile) {
    const groups = [];
    let cur = null;
    const close = () => { if (cur) groups.push(cur); cur = null; };
    for (const b of list) {
      if (b.error) continue;
      if (b.retry || keep(b) || !Array.isArray(b.ops) || !b.ops.length) { close(); continue; }
      const ids = [...(b.folded || []), b.id];
      if (cur) {
        const next = { ops: [...cur.ops, ...b.ops], folded: [...cur.folded, ...ids] };
        if (bytes({ ...next, file: f, id: `${b.id}-f00`, created_at: b.created_at, error: null }) <= MAX_BYTES - 4096) { cur = { ...next, last: b, n: cur.n + 1 }; continue; }
        close();
      }
      cur = { ops: [...b.ops], folded: ids, last: b, n: 1 };
    }
    close();
    for (const [k, g] of groups.entries()) {
      if (g.n < 2) continue; // 1 つだけの組は詰めても減らない
      folds.push({ id: `${g.last.id}-f${String(k + 1).padStart(2, "0")}`, created_at: g.last.created_at, file: f, ops: g.ops, folded: g.folded, error: null });
      gone.push(...g.folded.filter((id) => bundles.some((b) => b?.id === id)));
    }
  }
  return { folds, gone };
}
