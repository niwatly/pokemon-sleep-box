// ボックス 48-remove.js：個体を 1 体消す部品（誤って登録した個体の削除。docs/backlog/01-register.md の 5。育成候補を「手放す」（02）も同じ部品を使う。2026-11-09 親が決定）。
// 複数体をまとめて消す呼び出しは持たない（2026-11-09 利用者「MVP」。02 の手放すも 1 体ずつ）
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 消すのは変更の束の remove（lib/writeback.js）。DB の changes/<id> に書き、ボックスに重ねる。正本（GitHub）から消すのは毎朝の予定のタスク（docs/writeback-runbook.md）。
// それまでは、消した個体を一覧の後ろに「削除待ち」の札で残し、詳細の面から取り消せる（束からその操作を除く）。
//
// 呼び方（02 の「手放す」から使う形）
//   askRemove(id, { after, words })  確認のダイアログを 1 回出し、「削除する」で removeIndividual(id) を呼ぶ。after(bundle) は消し終えた後に呼ぶ（面の描き直しなど）。やめたときは呼ばない。
//                               words はダイアログの文言（{ ask, yes, busy, err }。02 の手放すが「手放しますか」「手放す」にする。無ければ削除の文言）
//   removeIndividual(id)        確認なしで、remove を 1 つ持つ束を DB に書き、ボックスに重ねる。戻り値は書いた束
//   undoRemove(id)              反映待ちの削除を 1 体取り消す（束からその操作を除き、操作が無くなった束は消す。束がもう当たって無ければ、個体を足す束を書く）
//   canRemove()                 DB に書ける画面か（書けない画面では、削除のボタンを出さない）
// 反映待ちの削除は REMOVED（id → { p: 消す前の個体, bundle, was: 消す前から反映待ちだったか }）に持つ。開いたとき（70-actions.js の overlayPending）にも DB の束から作る
const REMOVED = new Map();
const canRemove = () => !!WB?.db?.collection;
// 一覧の並び（sortRows）は 00-base.js（rows の持ち主）
const rmName = (p) => p.nickname || `${p.species_ja}（Lv${p.level}）`;

async function removeIndividual(id) {
  if (!canRemove()) throw new Error("この画面では DB に書けません");
  const p = data.db.pokemon.find((x) => x.id === id);
  if (!p) return null;
  const ops = [{ op: "remove", at: ["pokemon", { id }], from: structuredClone(p) }];
  const [bundle] = await WB.wb.queue(WB.db, WB_FILE, ops, new Date());
  data.db = WB.wb.applyOps(data.db, ops, { strict: false }).doc;
  REMOVED.set(id, { p, bundle, was: PENDING.has(id) }); PENDING.add(id);
  await rmRefresh();
  return bundle;
}
async function undoRemove(id) {
  const r = REMOVED.get(id); if (!r) return;
  const b = r.bundle, ops = b.ops.filter((o) => !(o.op === "remove" && o.at?.[1]?.id === id));
  // 束がもう DB に無ければ、ページを開いている間に毎朝の書き戻しが当てて消した（正本からはもう消えている）。束を直しても戻らないので、
  //  消す前の個体を足す束（add）を書いて戻す（前は無い文書を消して、取り消せたように描いていた。2026-11-29 backlog 33 の段 10 の指摘 9）
  const gone = (await WB.wb.queued?.(WB.db, b.id)) === false;
  if (gone) await WB.wb.queue(WB.db, WB_FILE, [{ op: "add", at: ["pokemon"], value: structuredClone(r.p) }], new Date());
  else {
    const ref = WB.db.collection(WB.wb.COLLECTION).doc(b.id);
    if (ops.length) await ref.set({ ...b, ops }); else await ref.delete();
  }
  b.ops = ops; // 同じ束の、ほかの削除待ちの個体の取り消しでも使う
  REMOVED.delete(id);
  if (!data.db.pokemon.some((p) => p.id === id)) data.db.pokemon.push(structuredClone(r.p));
  if (!r.was && !gone) PENDING.delete(id); // 足す束を書いたときは、反映待ちのまま
  await rmRefresh(true);
}
async function rmRefresh(force = false) {
  clearMemos(); sortRows(); renderList();
  const flow = document.documentElement.dataset.flow;
  if (flow === "ind") { renderDetail(); renderGrowth(); renderTopbar(); }
  else if (flow === "candd") { renderCand(); renderDetail(); renderGrowth(); renderTopbar(); } // レギュラー選抜から開いたおてつだい（35-cand.js）
  else if (flow === "cand") renderCand(); // レギュラー選抜（35-cand.js）
  await uc5Pending(force); // 食材活用の写しも作り直す
}

// 確認のダイアログ（デザインシステムの「確認」と「確かめのダイアログ」の形。Artifact では confirm() が出ない）
let rmAsk = null;
const RM_WORDS = { ask: "ボックスから外しますか", yes: "ボックスから外す", busy: "ボックスから外しています…", err: "ボックスから外せませんでした" }; // 言葉は「ボックスから外す」にそろえる（2026-11-22 利用者「逃がす  -> ボックスから外す、で」。backlog 26）
function askRemove(id, { after = null, words = null } = {}) {
  if (!data.db.pokemon.some((p) => p.id === id)) return;
  rmAsk = { id, after, words: { ...RM_WORDS, ...(words || {}) }, back: document.activeElement, busy: false, error: null };
  // 端末の「戻る」は「やめる」と同じ（デザインシステムの「重なりと戻る」。src/lib/overlay-back.js。外している最中は閉じない）
  rmAsk.ov = overlayOpen(() => { if (rmAsk && !rmAsk.busy) rmClose(); });
  rmDraw();
  requestAnimationFrame(() => $("rmdlg")?.querySelector('[data-rm="no"]')?.focus());
}
function rmDraw() {
  let el = $("rmdlg");
  if (!el) { el = document.createElement("div"); el.id = "rmdlg"; document.body.append(el); }
  const p = data.db.pokemon.find((x) => x.id === rmAsk.id);
  el.innerHTML = `<div class="cdlg" role="dialog" aria-modal="true" aria-labelledby="rm-h"><div>
    <h2 id="rm-h">「${esc(rmName(p))}」を${esc(rmAsk.words.ask)}</h2>
    <p>ボックスから消えます。バックアップに反映されるまでは、一覧の後ろに「削除待ち」で残り、取り消せます。</p>
    ${rmAsk.error ? `<p class="warn">${esc(rmAsk.words.err)}：${esc(rmAsk.error)}</p>` : ""}
    <div class="row"><button type="button" class="btn2" data-rm="no">やめる</button><button type="button" class="btn2 danger" data-rm="yes"${rmAsk.busy ? " disabled" : ""}>${esc(rmAsk.busy ? rmAsk.words.busy : rmAsk.words.yes)}</button></div></div></div>`;
}
function rmClose() {
  const back = rmAsk?.back; overlayClosed(rmAsk?.ov); rmAsk = null; $("rmdlg")?.remove(); // 「戻る」で閉じたときの overlayClosed は何もしない
  if (back?.isConnected) back.focus({ preventScroll: true });
}
document.addEventListener("click", async (e) => {
  const d = e.target.closest("[data-act='remove'], [data-act='unremove'], [data-rm]"); if (!d) return;
  if (d.dataset.act === "remove") { askRemove(current); return; }
  if (d.dataset.act === "unremove") { d.disabled = true; try { await undoRemove(current); } catch (e2) { d.disabled = false; } return; }
  if (!rmAsk) return;
  if (d.dataset.rm === "no") { rmClose(); return; }
  rmAsk.busy = true; rmAsk.error = null; rmDraw();
  busyOn("rm"); // DB に書き終えて面を戻すまで（撮影がこの間に次の操作へ進まないように。2026-11-29 S93 の揺れ）
  try {
    const id = rmAsk.id, b = await removeIndividual(id);
    const after = rmAsk.after; rmClose(); after?.(b);
    // 個体情報（3 枚目）の「⋮」から外したとき、1 枚ずつ見える幅では 3 枚目が空になり、取り消しは見えない 2 枚目にだけ出ていた。2 枚目へ戻す（指摘 6）
    if (document.documentElement.dataset.pane === "growth" && id === current && REMOVED.has(id) && !matchMedia("(min-width: 720px)").matches) {
      rmHold(); showPane("detail"); renderTopbar();
    }
    $("detail")?.querySelector("[data-act='unremove']")?.focus({ preventScroll: true });
  } catch (e2) { if (rmAsk) { rmAsk.busy = false; rmAsk.error = String(e2?.message || e2?.code || e2); rmDraw(); } }
  finally { busyOff("rm"); }
});
// 滑り終え、横のスクロールが 250ms 止まるまで（横の位置から面を決め直す受け手（50-uc5.js、120ms）が動き終えるまで）data-busy を付ける。撮影はこれを待つ
function rmHold() {
  busyOn("rmpane");
  let last = performance.now();
  const on = () => { last = performance.now(); };
  panes.addEventListener("scroll", on, { passive: true });
  const tick = () => {
    if (slide || performance.now() - last < 250) { setTimeout(tick, 50); return; }
    panes.removeEventListener("scroll", on); busyOff("rmpane");
  };
  setTimeout(tick, 50);
}
// Esc は安全な側（やめる）と同じ
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && rmAsk && !rmAsk.busy) rmClose(); });

// 詳細の面：削除のボタン（危険のボタン。面の一番下）と、削除待ちの個体の面（中立の注意書き。2026-12-02 backlog 34 周 6 の問い 3）
function removedView(p) {
  return `<div class="stack">${detailHead(p, "", " rmv")}
    <div class="note neutral"><b>削除待ち</b><p>バックアップに反映されると、ボックスから消えます。</p><button type="button" class="btnt" data-act="unremove">削除を取り消す</button></div></div>`;
}
